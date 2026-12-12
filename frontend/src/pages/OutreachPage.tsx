import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { demoOutreach } from '../lib/demoOutreach'
import { displayDay, emptyContact, isDue, localDay, stages } from '../lib/outreach'
import type { Activity, Contact, ContactInput } from '../lib/outreach'
import './outreach.css'

type DataSource = Pick<typeof demoOutreach, 'list' | 'history' | 'save' | 'addNote'>
type View = 'All contacts' | 'Follow-ups' | 'Pipeline'

const glyphs = {
  logo: 'M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z M3 7.5 12 12l9-4.5 M12 12v9 M7.5 5.2l9 4.5',
  contacts: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 4a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.9 M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 6v6l4 2',
  board: 'M3 5h18v14H3z M9 5v14 M15 5v14',
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
  plus: 'M12 5v14 M5 12h14',
  search: 'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  close: 'm6 6 12 12 M18 6 6 18',
  reply: 'm9 10-5 5 5 5 M4 15h12a5 5 0 0 0 0-10h-3',
}

export function Icon({ name, size = 18 }: { name: keyof typeof glyphs; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={glyphs[name]} /></svg>
}

const stageClass = (stage: string) => stage.toLowerCase()
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'

function Status({ stage }: { stage: Contact['stage'] }) {
  return <span className={`ob-status ${stageClass(stage)}`}><i />{stage}</span>
}

function Avatar({ contact }: { contact: Contact }) {
  const initials = contact.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
  return <span className={`ob-avatar ${stageClass(contact.stage)}`} aria-hidden="true">{initials}</span>
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <dialog className="ob-dialog" ref={dialog => { if (dialog && !dialog.open) dialog.showModal() }}
      aria-label={title} onCancel={event => { event.preventDefault(); onClose() }}>
      <div className="ob-dialog-title"><h2>{title}</h2><button type="button" className="ob-icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
      {children}
    </dialog>
  )
}

export default function OutreachPage({ source = demoOutreach, demo = true, account }: {
  source?: DataSource
  demo?: boolean
  account?: ReactNode
}) {
  const [contacts, setContacts] = useState<Contact[] | null>(null)
  const [view, setView] = useState<View>('All contacts')
  const [query, setQuery] = useState('')
  const [stage, setStage] = useState('All stages')
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<ContactInput | null>(null)
  const [history, setHistory] = useState<Activity[] | null>(null)
  const [note, setNote] = useState('')
  const [schedule, setSchedule] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    source.list().then(rows => { if (active) { setContacts(rows); setListError('') } })
      .catch(error => { if (active) setListError(errorMessage(error)) })
    return () => { active = false }
  }, [source, reload])

  useEffect(() => {
    if (!selected) return
    let active = true
    source.history(selected).then(rows => { if (active) setHistory(rows) })
      .catch(error => { if (active) { setHistory([]); setError(errorMessage(error)) } })
    return () => { active = false }
  }, [source, selected])

  const rows = contacts ?? []
  const current = rows.find(contact => contact.id === selected)
  const today = localDay()
  const due = rows.filter(contact => isDue(contact, today))
  const replies = rows.filter(contact => contact.stage === 'Replied' || contact.stage === 'Interviewing').length
  const filtered = (view === 'Follow-ups' ? [...due].sort((a, b) => a.followUpOn.localeCompare(b.followUpOn)) : rows)
    .filter(contact => (stage === 'All stages' || stage === contact.stage)
      && [contact.name, contact.company, contact.role, contact.email].some(value => value.toLowerCase().includes(query.trim().toLowerCase())))

  function selectContact(id: string | null) {
    setSelected(id)
    setEditing(null)
    setHistory(null)
    setNote('')
    setError('')
    setSchedule(false)
  }

  function selectView(next: View) {
    setView(next)
    setStage('All stages')
    setQuery('')
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() }
    catch (error) { setError(errorMessage(error)); setReload(value => value + 1) }
    finally { setBusy(false) }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    const input = { ...editing, name: editing.name.trim(), company: editing.company.trim(), role: editing.role.trim(), email: editing.email.trim() }
    if (!input.name || !input.company) { setError('Enter a name and company.'); return }
    void perform(async () => {
      const saved = await source.save(input, current)
      setContacts(rows => current ? (rows ?? []).map(row => row.id === saved.id ? saved : row) : [saved, ...(rows ?? [])])
      if (current) setHistory(await source.history(saved.id))
      else selectContact(saved.id)
      setEditing(null)
    })
  }

  function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!current || !note.trim()) return
    void perform(async () => {
      const item = await source.addNote(current.id, note.trim())
      setHistory(previous => [item, ...(previous ?? [])])
      setNote('')
    })
  }

  function scheduleDemo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!current) return
    const data = new FormData(event.currentTarget)
    const at = new Date(String(data.get('sendAt')))
    const subject = String(data.get('subject')).trim()
    if (!subject || !Number.isFinite(at.getTime()) || at.getTime() <= Date.now()) {
      setError('Enter a subject and a future send time.')
      return
    }
    void perform(async () => {
      const item = await demoOutreach.schedule(current.id, subject, at)
      setHistory(previous => [item, ...(previous ?? [])])
      setSchedule(false)
    })
  }

  return (
    <div className="ob-shell">
      <aside className="ob-sidebar">
        <Link to={demo ? '/demo' : '/outreach'} className="ob-brand"><span><Icon name="logo" size={21} /></span> Outbox</Link>
        <nav aria-label="Workspace" className="ob-nav">
          {([['All contacts', 'contacts'], ['Follow-ups', 'clock'], ['Pipeline', 'board']] as const).map(([label, icon]) => (
            <button key={label} onClick={() => selectView(label)} aria-current={view === label ? 'page' : undefined}>
              <Icon name={icon} />{label}{label === 'Follow-ups' && due.length > 0 && <span className="ob-nav-count">{due.length}</span>}
            </button>
          ))}
          {!demo && <Link to="/dashboard/scheduled"><Icon name="mail" /> Email queue</Link>}
        </nav>
        <div className="ob-sidebar-footer">
          {demo ? <Link to="/login"><span className="ob-avatar researching">D</span><span><strong>Demo workspace</strong><small>Sign in to Outbox</small></span><Icon name="arrow" size={15} /></Link> : account}
        </div>
      </aside>

      <main className="ob-main">
        <div className="ob-top"><span>Workspace <b>/</b> {view}</span>{demo && <span className="ob-demo"><i /> Interactive demo</span>}</div>
        <div className="ob-content">
          <header className="ob-page-heading">
            <div><h1>{view === 'All contacts' ? 'Outreach overview' : view}</h1>
              <p>{view === 'Follow-ups' ? 'Contacts with a follow-up due today or earlier.' : view === 'Pipeline' ? 'See where each conversation stands.' : 'Keep track of the people behind your job search.'}</p>
            </div>
            <button className="ob-button ob-primary" disabled={contacts === null} onClick={() => { selectContact(null); setEditing(emptyContact) }}><Icon name="plus" /> Add contact</button>
          </header>

          <div className="ob-metrics">
            <button className="ob-metric" onClick={() => selectView('All contacts')}><span><Icon name="contacts" /> Total contacts</span><strong>{contacts ? rows.length : '–'}</strong><small>Across all stages</small></button>
            <button className="ob-metric" onClick={() => selectView('Follow-ups')}><span><Icon name="clock" /> Follow-ups due</span><strong>{contacts ? due.length : '–'}</strong><small>Today and overdue</small></button>
            <button className="ob-metric" onClick={() => selectView('Pipeline')}><span><Icon name="reply" /> Active responses</span><strong>{contacts ? replies : '–'}</strong><small>Replied or interviewing</small></button>
          </div>

          <section className="ob-panel" aria-label={view}>
            <div className="ob-toolbar">
              <h2>{view === 'All contacts' ? 'Contacts' : view} <small>{filtered.length}</small></h2>
              <div className="ob-filters">
                <label className="ob-search"><Icon name="search" size={16} /><input aria-label="Search contacts" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search contacts" /></label>
                {view !== 'Pipeline' && <select aria-label="Filter by stage" value={stage} onChange={event => setStage(event.target.value)}><option>All stages</option>{stages.map(value => <option key={value}>{value}</option>)}</select>}
              </div>
            </div>
            {listError ? <div className="ob-empty" role="alert">{listError} <button className="ob-button" onClick={() => setReload(value => value + 1)}>Retry</button></div>
              : contacts === null ? <p className="ob-empty" role="status">Loading contacts…</p>
              : !filtered.length ? <p className="ob-empty">{query || stage !== 'All stages' ? 'No contacts match your filters.' : view === 'Follow-ups' ? 'You’re caught up on follow-ups.' : 'Add a contact to start tracking your outreach.'}</p>
              : view === 'Pipeline' ? (
                <div className="ob-board">
                  {stages.map(label => {
                    const group = filtered.filter(contact => contact.stage === label)
                    return <div key={label} className="ob-lane"><header><Status stage={label} /><span>{group.length}</span></header>
                      {group.map(contact => <button key={contact.id} onClick={() => selectContact(contact.id)}><strong>{contact.name}</strong><small>{contact.company}</small>{contact.followUpOn && <small>{`Follow up ${displayDay(contact.followUpOn)}`}</small>}</button>)}
                    </div>
                  })}
                </div>
              ) : (
                <div className="ob-table-wrap">
                  <table className="ob-table"><thead><tr><th scope="col">Contact</th><th scope="col">Company / role</th><th scope="col">Stage</th><th scope="col">Follow-up</th><th scope="col"><span className="sr-only">Open contact</span></th></tr></thead>
                    <tbody>{filtered.map(contact => (
                      <tr key={contact.id}>
                        <td><button className="ob-person" onClick={() => selectContact(contact.id)}><Avatar contact={contact} /><span><strong>{contact.name}</strong><small>{contact.email}</small></span></button></td>
                        <td><strong>{contact.company}</strong><small>{contact.role || '—'}</small></td>
                        <td><Status stage={contact.stage} /></td>
                        <td className={isDue(contact, today) ? 'ob-due' : ''}>{contact.followUpOn ? displayDay(contact.followUpOn) : '—'}</td>
                        <td><button className="ob-icon-button" aria-label={`Open ${contact.name}`} onClick={() => selectContact(contact.id)}><Icon name="arrow" size={16} /></button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
          </section>
        </div>
      </main>

      {(current || editing) && (
        <Modal title={editing ? current ? 'Edit contact' : 'Add contact' : schedule ? 'Schedule demo email' : current?.name ?? 'Contact'}
          onClose={() => { if (!busy) selectContact(null) }}>
          {error && <p className="ob-error" role="alert">{error}</p>}
          {editing ? (
            <form onSubmit={save} className="ob-form">
              <div className="ob-form-grid">
                {([['name', 'Full name', 'text', 100], ['company', 'Company', 'text', 100], ['role', 'Target role', 'text', 120], ['email', 'Email', 'email', 254]] as const).map(([key, label, type, max]) => (
                  <label key={key}>{label}<input type={type} maxLength={max} required={key !== 'role'} value={editing[key]} onChange={event => setEditing({ ...editing, [key]: event.target.value })} /></label>
                ))}
                <label>Stage<select value={editing.stage} onChange={event => setEditing({ ...editing, stage: event.target.value as Contact['stage'] })}>{stages.map(label => <option key={label}>{label}</option>)}</select></label>
                <label>Follow-up date<input type="date" value={editing.followUpOn} onChange={event => setEditing({ ...editing, followUpOn: event.target.value })} /></label>
              </div>
              <div className="ob-actions"><button type="button" className="ob-button" disabled={busy} onClick={() => { setEditing(null); setError('') }}>Cancel</button><button className="ob-button ob-primary" disabled={busy}>{busy ? 'Saving…' : 'Save contact'}</button></div>
            </form>
          ) : schedule ? (
            <form onSubmit={scheduleDemo} className="ob-form">
              <p className="ob-muted">This places a simulated email in the contact’s activity.</p>
              <label>Subject<input name="subject" required maxLength={200} /></label>
              <label>Send at<input name="sendAt" type="datetime-local" required /></label>
              <div className="ob-actions"><button type="button" className="ob-button" disabled={busy} onClick={() => { setSchedule(false); setError('') }}>Cancel</button><button className="ob-button ob-primary" disabled={busy}>Schedule</button></div>
            </form>
          ) : current && (
            <div className="ob-detail">
              <p>{current.company}{current.role && ` · ${current.role}`}</p><p className="ob-muted">{current.email}</p>
              <div className="ob-detail-meta"><Status stage={current.stage} />{current.followUpOn && <span>Follow up {displayDay(current.followUpOn)}</span>}</div>
              <div className="ob-actions">
                <button className="ob-button" disabled={busy} onClick={() => { setEditing(current); setError('') }}>Edit contact</button>
                {demo ? <button className="ob-button ob-primary" disabled={busy} onClick={() => { setSchedule(true); setError('') }}><Icon name="mail" /> Schedule email</button>
                  : <Link className="ob-button ob-primary" to={`/compose?to=${encodeURIComponent(current.email)}`}><Icon name="mail" /> Schedule email</Link>}
              </div>
              <h3>Activity</h3>
              <form className="ob-form" onSubmit={saveNote}>
                <label className="sr-only" htmlFor="outreach-note">Contact note</label>
                <textarea id="outreach-note" maxLength={2000} value={note} onChange={event => setNote(event.target.value)} placeholder="Log a reply or add a note…" />
                <div className="ob-actions"><button className="ob-button" disabled={busy || !note.trim()}>Add note</button></div>
              </form>
              {history === null ? <p role="status">Loading activity…</p> : history.length === 0 ? <p className="ob-muted">No activity yet.</p>
                : <ol className="ob-history">{history.map(item => <li key={item.id}>
                  <strong>{item.emailId ? <Link to={`/email/${item.emailId}`}>{item.label}</Link> : item.label}</strong>
                  <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                  {item.note && <p>{item.note}</p>}
                </li>)}</ol>}
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
