import { HttpError } from '../utils/http.js'

function parseCount(value, field) {
  const count = Number(value)
  if (!Number.isSafeInteger(count) || count < 0 || count > 100000) {
    throw new HttpError(400, `${field} must be a whole number between 0 and 100000.`)
  }
  return count
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateEvangelismReport(body, weekStart, weekEnd, today) {
  if (typeof body?.noActivity !== 'boolean') {
    throw new HttpError(400, 'Choose whether you did any Evangelism activity this week.')
  }
  const notes = typeof body.notes === 'string' ? body.notes.trim() : ''
  if (notes.length > 2000) throw new HttpError(400, 'Report notes must be 2000 characters or fewer.')

  if (body.noActivity) {
    return {
      no_activity: true,
      outreach_date: null,
      location: '',
      people_contacted: 0,
      first_time_decisions: 0,
      follow_ups: 0,
      notes,
    }
  }

  if (!validDate(body.outreachDate) || body.outreachDate < weekStart || body.outreachDate > today) {
    throw new HttpError(400, 'Choose an outreach date within this week and not in the future.')
  }
  if (typeof body.location !== 'string' || body.location.trim().length < 2 || body.location.trim().length > 120) {
    throw new HttpError(400, 'Enter an outreach location between 2 and 120 characters.')
  }
  const peopleContacted = parseCount(body.peopleContacted, 'People contacted')
  const firstTimeDecisions = parseCount(body.firstTimeDecisions, 'First-time decisions')
  const followUps = parseCount(body.followUps, 'Follow-ups')
  if (firstTimeDecisions > peopleContacted) {
    throw new HttpError(400, 'First-time decisions cannot exceed the number of people contacted.')
  }
  return {
    no_activity: false,
    outreach_date: body.outreachDate,
    location: body.location.trim(),
    people_contacted: peopleContacted,
    first_time_decisions: firstTimeDecisions,
    follow_ups: followUps,
    notes,
  }
}

export function validateEvangelismReportReview(body) {
  if (!['submitted', 'reviewed', 'follow_up'].includes(body?.status)) {
    throw new HttpError(400, 'Choose Submitted, Reviewed, or Follow-up required for this report.')
  }
  const adminNote = typeof body.adminNote === 'string' ? body.adminNote.trim() : ''
  if (adminNote.length > 1000) throw new HttpError(400, 'Admin notes must be 1000 characters or fewer.')
  return { status: body.status, admin_note: adminNote }
}

export function validateReportWeekStart(value) {
  if (!validDate(value)) throw new HttpError(400, 'Choose a valid report week.')
  const weekday = new Date(`${value}T00:00:00.000Z`).getUTCDay()
  if (weekday !== 1) throw new HttpError(400, 'Report weeks must start on Monday.')
  return value
}
