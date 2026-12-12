import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db';
import { contacts, emails, outreachEvents, outreachStages } from '../db/schema';
import type { User } from '../db/schema';

const router = Router();
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const emailAddress = /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/;
type ContactValues = Pick<typeof contacts.$inferInsert, 'name' | 'company' | 'role' | 'email' | 'stage' | 'followUpOn'>;

function readContact(body: unknown): ContactValues | null {
  if (!body || typeof body !== 'object') return null;
  const { name, company, role, email, stage, followUpOn } = body as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim() || name.length > 100
    || typeof company !== 'string' || !company.trim() || company.length > 100
    || typeof role !== 'string' || role.length > 120
    || typeof email !== 'string' || !emailAddress.test(email.trim()) || email.length > 254
    || !outreachStages.some(value => value === stage)
    || typeof followUpOn !== 'string') return null;

  if (followUpOn) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(followUpOn) || followUpOn.startsWith('0000-')) return null;
    const date = new Date(followUpOn);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== followUpOn) return null;
  }
  return { name: name.trim(), company: company.trim(), role: role.trim(), email: email.trim().toLowerCase(),
    stage: stage as ContactValues['stage'], followUpOn: followUpOn || null };
}

function ownedContact(req: Request) {
  return and(eq(contacts.id, req.params.id), eq(contacts.userId, (req.user as User).id));
}

function view(contact: typeof contacts.$inferSelect) {
  const { id, name, company, role, email, stage, followUpOn, version } = contact;
  return { id, name, company, role, email, stage, followUpOn: followUpOn ?? '', version };
}

function handle(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(error => {
      if (error?.code === '23505' && error?.constraint_name === 'outreach_contacts_owner_email') {
        res.status(409).json({ error: 'That email already belongs to a contact.' });
        return;
      }
      next(error);
    });
  };
}

router.param('id', (_req, res, next, id: string) => {
  if (!uuid.test(id)) { res.status(404).json({ error: 'Contact not found.' }); return; }
  next();
});

router.get('/', handle(async (req, res) => {
  const rows = await db.select().from(contacts)
    .where(eq(contacts.userId, (req.user as User).id)).orderBy(desc(contacts.updatedAt));
  res.json(rows.map(view));
}));

router.post('/', handle(async (req, res) => {
  const fields = readContact(req.body);
  if (!fields) { res.status(400).json({ error: 'Check the contact fields and follow-up date.' }); return; }
  const contact = await db.transaction(async tx => {
    const [created] = await tx.insert(contacts).values({ ...fields, userId: (req.user as User).id }).returning();
    await tx.insert(outreachEvents).values({ contactId: created.id, label: 'Contact added' });
    return created;
  });
  res.status(201).json(view(contact));
}));

router.patch('/:id', handle(async (req, res) => {
  const fields = readContact(req.body);
  const version = req.body?.version;
  if (!fields || !Number.isSafeInteger(version) || version < 1 || version >= 2147483647) {
    res.status(400).json({ error: 'Check the contact fields and follow-up date.' });
    return;
  }
  const result = await db.transaction(async tx => {
    const [previous] = await tx.select().from(contacts).where(ownedContact(req));
    if (!previous) return { status: 404 as const, error: 'Contact not found.' };
    const [updated] = await tx.update(contacts).set({ ...fields, version: sql`${contacts.version} + 1`, updatedAt: new Date() })
      .where(and(ownedContact(req), eq(contacts.version, version))).returning();
    if (!updated) return { status: 409 as const, error: 'This contact changed. Review the latest values and reopen the editor.' };
    const label = updated.stage !== previous.stage ? `Moved to ${updated.stage.toLowerCase()}`
      : updated.followUpOn !== previous.followUpOn ? (updated.followUpOn ? 'Follow-up date updated' : 'Follow-up cleared')
      : 'Contact updated';
    await tx.insert(outreachEvents).values({
      contactId: updated.id, label,
      note: updated.followUpOn !== previous.followUpOn ? updated.followUpOn ?? '' : '',
    });
    return { status: 200 as const, contact: updated };
  });
  if (result.status !== 200) { res.status(result.status).json({ error: result.error }); return; }
  res.json(view(result.contact));
}));

router.get('/:id/activity', handle(async (req, res) => {
  const [contact] = await db.select({ id: contacts.id }).from(contacts).where(ownedContact(req));
  if (!contact) { res.status(404).json({ error: 'Contact not found.' }); return; }
  const [events, messages] = await Promise.all([
    db.select({ id: outreachEvents.id, label: outreachEvents.label, note: outreachEvents.note, createdAt: outreachEvents.createdAt })
      .from(outreachEvents).where(eq(outreachEvents.contactId, contact.id)).orderBy(desc(outreachEvents.createdAt)).limit(100),
    db.select({ id: emails.id, subject: emails.subject, status: emails.status, createdAt: emails.createdAt, sentAt: emails.sentAt })
      .from(emails).where(and(eq(emails.contactId, contact.id), eq(emails.userId, (req.user as User).id)))
      .orderBy(desc(sql`coalesce(${emails.sentAt}, ${emails.createdAt})`)).limit(100),
  ]);
  const emailActivity = messages.map(message => ({
    id: message.id, emailId: message.id,
    label: { scheduled: 'Email scheduled', sent: 'Email sent to test inbox', failed: 'Email failed' }[message.status],
    note: message.subject, createdAt: message.sentAt ?? message.createdAt,
  }));
  res.json([...events, ...emailActivity].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 100));
}));

router.post('/:id/activity', handle(async (req, res) => {
  const note = req.body?.note;
  if (typeof note !== 'string' || !note.trim() || note.length > 2000) {
    res.status(400).json({ error: 'Enter a note of up to 2,000 characters.' }); return;
  }
  const [created] = await db.insert(outreachEvents).select(
    db.select({ id: sql`gen_random_uuid()`, contactId: contacts.id, label: sql`'Note added'`,
      note: sql`${note.trim()}`, createdAt: sql`now()` }).from(contacts).where(ownedContact(req)),
  ).returning({ id: outreachEvents.id, label: outreachEvents.label, note: outreachEvents.note, createdAt: outreachEvents.createdAt });
  if (!created) { res.status(404).json({ error: 'Contact not found.' }); return; }
  res.status(201).json(created);
}));

export default router;
