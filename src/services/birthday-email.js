import { timingSafeEqual } from 'node:crypto'
import { HttpError } from '../utils/http.js'
import { sendBirthdayWishEmail } from './transactional-email.js'
import { supabaseRestRequest } from './supabase.js'

const TIME_ZONE = 'Africa/Lagos'
const PAGE_SIZE = 1000

export function getBirthdayEmailDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function isCronAuthorized(authorization, secret = process.env.CRON_SECRET) {
  if (!secret || typeof authorization !== 'string') return false
  const match = authorization.match(/^Bearer\s+(.+)$/i)
  if (!match) return false
  const provided = Buffer.from(match[1])
  const expected = Buffer.from(secret)
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

async function readProfileRows(response) {
  if (!response.ok) {
    console.error('Birthday email profile query failed with status:', response.status)
    throw new HttpError(502, 'Birthday celebrants could not be loaded.')
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid profile response')
    return rows
  } catch {
    throw new HttpError(502, 'Birthday celebrants could not be loaded.')
  }
}

async function listTodayCelebrants(today) {
  const celebrants = []
  for (let start = 0; ; start += PAGE_SIZE) {
    const response = await supabaseRestRequest('user_profiles', {
      query: {
        select: 'id,display_name,email,avatar_url,birth_date',
        role: 'in.(member,worker)',
        status: 'eq.active',
        birth_date: 'not.is.null',
        order: 'id.asc',
      },
      range: `${start}-${start + PAGE_SIZE - 1}`,
    })
    const rows = await readProfileRows(response)
    celebrants.push(...rows.filter((row) => row.birth_date?.slice(5) === today.slice(5)))
    if (rows.length < PAGE_SIZE) return celebrants
  }
}

async function claimEmail(profileId, year) {
  const response = await supabaseRestRequest('birthday_email_log', {
    method: 'POST',
    query: { on_conflict: 'profile_id,birthday_year' },
    body: { profile_id: profileId, birthday_year: year, status: 'sending' },
    prefer: 'resolution=ignore-duplicates,return=representation',
  })
  const rows = await readProfileRows(response)
  return rows.length > 0
}

async function completeEmail(profileId, year) {
  const response = await supabaseRestRequest('birthday_email_log', {
    method: 'PATCH',
    query: {
      profile_id: `eq.${profileId}`,
      birthday_year: `eq.${year}`,
      status: 'eq.sending',
    },
    body: { status: 'sent', sent_at: new Date().toISOString() },
    prefer: 'return=minimal',
  })
  if (!response.ok) {
    console.error('Birthday email log update failed with status:', response.status)
    throw new HttpError(502, 'Birthday email was sent but its delivery record could not be updated.')
  }
}

async function releaseEmailClaim(profileId, year) {
  const response = await supabaseRestRequest('birthday_email_log', {
    method: 'DELETE',
    query: {
      profile_id: `eq.${profileId}`,
      birthday_year: `eq.${year}`,
      status: 'eq.sending',
    },
  })
  if (!response.ok) {
    console.error('Birthday email claim cleanup failed with status:', response.status)
  }
}

export async function sendTodayBirthdayEmails(date = new Date()) {
  const today = getBirthdayEmailDate(date)
  const year = Number(today.slice(0, 4))
  const celebrants = await listTodayCelebrants(today)
  let sent = 0
  let skipped = 0
  const failures = []

  for (const celebrant of celebrants) {
    if (!celebrant.email) {
      skipped += 1
      continue
    }

    let claimed
    let delivered = false
    try {
      claimed = await claimEmail(celebrant.id, year)
      if (!claimed) {
        skipped += 1
        continue
      }
      const result = await sendBirthdayWishEmail({
        email: celebrant.email,
        displayName: celebrant.display_name,
        avatarUrl: celebrant.avatar_url,
      })
      if (!result.sent) {
        await releaseEmailClaim(celebrant.id, year)
        failures.push({ id: celebrant.id, reason: result.reason || 'email_not_sent' })
        continue
      }
      delivered = true
      await completeEmail(celebrant.id, year)
      sent += 1
    } catch (error) {
      if (claimed && !delivered) await releaseEmailClaim(celebrant.id, year)
      console.error('Birthday email delivery failed for profile:', celebrant.id, error)
      failures.push({ id: celebrant.id, reason: 'delivery_failed' })
    }
  }

  if (failures.length) {
    console.error('Birthday emails were not delivered to all celebrants:', failures.length)
    throw new HttpError(502, 'Some birthday emails could not be delivered.')
  }
  return { date: today, sent, skipped }
}
