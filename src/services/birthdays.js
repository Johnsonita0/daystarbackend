import { HttpError } from '../utils/http.js'
import { validateProfileBirthday } from '../validators/admin.js'
import { supabaseRestRequest } from './supabase.js'

async function readRows(response, message) {
  if (!response.ok) {
    console.error('Birthday profile request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid profile response')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

export async function updateOwnBirthday(body, profileId) {
  const changes = validateProfileBirthday(body)
  const response = await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${profileId}` },
    body: changes,
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your birthday could not be saved.')
  if (!rows[0]) throw new HttpError(404, 'Your profile could not be found.')
  return { birthDate: rows[0].birth_date }
}

function getLagosDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

async function queryBirthdayCelebrants(errorMessage) {
  const queryProfiles = (includeBirthdayPhoto) => supabaseRestRequest('user_profiles', {
    query: {
      select: includeBirthdayPhoto
        ? 'id,display_name,avatar_url,birthday_photo_url,birth_date'
        : 'id,display_name,avatar_url,birth_date',
      role: 'in.(member,worker)',
      status: 'eq.active',
      birth_date: 'not.is.null',
      order: 'display_name.asc',
      limit: '1000',
    },
  })
  let includeBirthdayPhoto = true
  let response = await queryProfiles(includeBirthdayPhoto)
  if (!response.ok && response.status === 400) {
    let error
    try {
      error = await response.clone().json()
    } catch {
      error = null
    }
    if (error?.code === '42703' && String(error.message).includes('birthday_photo_url')) {
      console.error('Birthday photo database column is missing; apply the updated birthdays migration.')
      includeBirthdayPhoto = false
      response = await queryProfiles(includeBirthdayPhoto)
    }
  }
  const rows = await readRows(response, errorMessage)
  return {
    rows,
    includeBirthdayPhoto,
  }
}

function mapBirthdayCelebrant(row, includeBirthdayPhoto) {
  return {
    id: row.id,
    displayName: String(row.display_name || '')
      .replace(/^E{2,}(?=[A-Za-z])/i, 'E')
      .replace(/\s+worker$/i, '')
      .replace(/worker$/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim(),
    photoUrl: (includeBirthdayPhoto ? row.birthday_photo_url : null) || row.avatar_url || '',
    dayMonth: row.birth_date.slice(5),
  }
}

export async function listTodayBirthdayCelebrants(date = new Date()) {
  const today = getLagosDate(date)
  const { rows, includeBirthdayPhoto } = await queryBirthdayCelebrants('Today’s birthdays could not be loaded.')
  const february29MovesToMarch1 = today.slice(5) === '03-01'
    && new Date(`${today.slice(0, 4)}-02-29T00:00:00.000Z`).getUTCDate() !== 29
  return rows
    .filter((row) => row.birth_date?.slice(5) === today.slice(5)
      || (february29MovesToMarch1 && row.birth_date?.slice(5) === '02-29'))
    .map((row) => mapBirthdayCelebrant(row, includeBirthdayPhoto))
}

export async function listUpcomingBirthdayCelebrants(date = new Date(), days = 3) {
  const today = getLagosDate(date)
  const todayDate = new Date(`${today}T12:00:00.000Z`)
  const targetDates = Array.from({ length: days }, (_, index) => {
    const target = new Date(todayDate)
    target.setUTCDate(target.getUTCDate() + index + 1)
    return {
      dateKey: target.toISOString().slice(0, 10),
      daysUntil: index + 1,
    }
  })
  const { rows, includeBirthdayPhoto } = await queryBirthdayCelebrants('Upcoming birthdays could not be loaded.')

  return targetDates.flatMap(({ dateKey, daysUntil }) => {
    const monthDay = dateKey.slice(5)
    const february29MovesToMarch1 = monthDay === '03-01'
      && new Date(`${dateKey.slice(0, 4)}-02-29T00:00:00.000Z`).getUTCDate() !== 29

    return rows
      .filter((row) => row.birth_date?.slice(5) === monthDay
        || (february29MovesToMarch1 && row.birth_date?.slice(5) === '02-29'))
      .map((row) => ({
        ...mapBirthdayCelebrant(row, includeBirthdayPhoto),
        daysUntil,
      }))
  })
}

export async function listAdminBirthdays() {
  const response = await supabaseRestRequest('user_profiles', {
    query: {
      select: 'id,display_name,role,birth_date',
      role: 'in.(member,worker)',
      status: 'eq.active',
      birth_date: 'not.is.null',
      order: 'birth_date.asc',
      limit: '1000',
    },
  })
  const rows = await readRows(response, 'Upcoming birthdays could not be loaded.')
  return rows.map((row) => ({
    id: row.id,
    displayName: String(row.display_name || '')
      .replace(/^E{2,}(?=[A-Za-z])/i, 'E')
      .replace(/\s+worker$/i, '')
      .replace(/worker$/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim(),
    role: row.role,
    birthDate: row.birth_date,
  }))
}
