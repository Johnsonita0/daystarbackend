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

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function getDaysSinceBirthday(birthDate, today) {
  if (typeof birthDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null

  const [year, month, day] = today.split('-').map(Number)
  const todayOrdinal = Date.UTC(year, month - 1, day)
  const monthDay = birthDate.slice(5)
  const occurrenceForYear = (birthdayYear) => {
    let [birthdayMonth, birthdayDay] = monthDay.split('-').map(Number)
    if (birthdayMonth === 2 && birthdayDay === 29 && !isLeapYear(birthdayYear)) {
      birthdayMonth = 3
      birthdayDay = 1
    }
    return Date.UTC(birthdayYear, birthdayMonth - 1, birthdayDay)
  }

  let birthdayOrdinal = occurrenceForYear(year)
  if (birthdayOrdinal > todayOrdinal) birthdayOrdinal = occurrenceForYear(year - 1)
  return Math.round((todayOrdinal - birthdayOrdinal) / 86400000)
}

export async function listRecentBirthdayCelebrants(date = new Date()) {
  const today = getLagosDate(date)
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
  const rows = await readRows(response, 'Recent birthdays could not be loaded.')
  return rows
    .map((row) => ({ row, daysSinceBirthday: getDaysSinceBirthday(row.birth_date, today) }))
    .filter(({ daysSinceBirthday }) => daysSinceBirthday !== null && daysSinceBirthday <= 6)
    .map(({ row, daysSinceBirthday }) => ({
      id: row.id,
      displayName: row.display_name,
      photoUrl: (includeBirthdayPhoto ? row.birthday_photo_url : null) || row.avatar_url || '',
      dayMonth: row.birth_date.slice(5),
      daysSinceBirthday,
    }))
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
    displayName: row.display_name,
    role: row.role,
    birthDate: row.birth_date,
  }))
}
