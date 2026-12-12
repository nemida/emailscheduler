import { changeLabel, localDay } from './outreach'
import type { Activity, Contact, ContactInput } from './outreach'

type DemoData = { contacts: Contact[]; activity: Record<string, Activity[]> }
const storageKey = 'outbox-outreach-demo-v1'

function daysAway(offset: number) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return localDay(date)
}

function seed(): DemoData {
  const examples: [string, string, string, string, Contact['stage'], number | null][] = [
    ['Maya Chen', 'Northstar', 'Backend Engineer', 'maya', 'Replied', null],
    ['Julian Park', 'Studio Finch', 'Software Engineer', 'julian', 'Contacted', 0],
    ['Amara Okafor', 'Formwork', 'Platform Engineer', 'amara', 'Interviewing', 3],
    ['Theo Martin', 'Daybreak', 'Backend Engineer', 'theo', 'Researching', 5],
    ['Sofia Reyes', 'Interval', 'Full Stack Engineer', 'sofia', 'Contacted', -2],
    ['Nadia Ali', 'Kite Labs', 'Infrastructure Engineer', 'nadia', 'Closed', null],
  ]
  const contacts = examples.map(([name, company, role, id, stage, offset]) => ({
    id, name, company, role, stage, email: `${id}@example.com`,
    followUpOn: offset === null ? '' : daysAway(offset), version: 1,
  }))
  const activity = Object.fromEntries(contacts.map(contact => [contact.id, [{
    id: contact.id, label: contact.stage === 'Researching' ? 'Contact added' : `Moved to ${contact.stage.toLowerCase()}`,
    note: contact.id === 'maya' ? 'Maya asked for a résumé and a few times to chat.' : '',
    createdAt: new Date().toISOString(),
  }]]))
  return { contacts, activity }
}

let fallback: DemoData | undefined

function load(): DemoData {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) return JSON.parse(saved) as DemoData
  } catch {
    // Storage can be disabled in embedded browsers.
  }
  return fallback ??= seed()
}

function persist(data: DemoData) {
  fallback = data
  try {
    localStorage.setItem(storageKey, JSON.stringify(data))
  } catch {
    // The demo remains usable for the current session.
  }
}

export const demoOutreach = {
  async list() { return load().contacts },
  async history(id: string) { return load().activity[id] ?? [] },
  async save(input: ContactInput, previous?: Contact) {
    const data = load()
    const email = input.email.trim().toLowerCase()
    if (data.contacts.some(contact => contact.email === email && contact.id !== previous?.id)) {
      throw new Error('That email already belongs to a contact.')
    }
    const id = previous?.id ?? crypto.randomUUID()
    const contact = { ...input, email, id, version: (previous?.version ?? 0) + 1 }
    const activity = { id: crypto.randomUUID(), label: changeLabel(previous, input), note: '', createdAt: new Date().toISOString() }
    persist({
      contacts: [contact, ...data.contacts.filter(item => item.id !== id)],
      activity: { ...data.activity, [id]: [activity, ...(data.activity[id] ?? [])] },
    })
    return contact
  },
  async addNote(id: string, note: string) {
    const data = load()
    const activity = { id: crypto.randomUUID(), label: 'Note added', note, createdAt: new Date().toISOString() }
    persist({ ...data, activity: { ...data.activity, [id]: [activity, ...(data.activity[id] ?? [])] } })
    return activity
  },
  async schedule(id: string, subject: string, at: Date) {
    const data = load()
    const activity = {
      id: crypto.randomUUID(), label: 'Demo email scheduled',
      note: `${subject} · ${at.toLocaleString()}`, createdAt: new Date().toISOString(),
    }
    persist({ ...data, activity: { ...data.activity, [id]: [activity, ...(data.activity[id] ?? [])] } })
    return activity
  },
}
