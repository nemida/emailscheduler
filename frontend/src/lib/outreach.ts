export const stages = ['Researching', 'Contacted', 'Replied', 'Interviewing', 'Closed'] as const
export type Stage = typeof stages[number]

export interface ContactInput {
  name: string
  company: string
  role: string
  email: string
  stage: Stage
  followUpOn: string
}

export interface Contact extends ContactInput {
  id: string
  version: number
}

export interface Activity {
  id: string
  label: string
  note: string
  createdAt: string
  emailId?: string
}

export const emptyContact: ContactInput = {
  name: '', company: '', role: '', email: '', stage: 'Researching', followUpOn: '',
}

export function localDay(value = new Date()) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function displayDay(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function isDue(contact: Contact, today: string) {
  return contact.stage !== 'Closed' && Boolean(contact.followUpOn) && contact.followUpOn <= today
}

export function changeLabel(previous: Contact | undefined, next: ContactInput) {
  if (!previous) return 'Contact added'
  if (previous.stage !== next.stage) return `Moved to ${next.stage.toLowerCase()}`
  if (previous.followUpOn !== next.followUpOn) {
    return next.followUpOn ? `Follow-up set for ${displayDay(next.followUpOn)}` : 'Follow-up cleared'
  }
  return 'Contact updated'
}
