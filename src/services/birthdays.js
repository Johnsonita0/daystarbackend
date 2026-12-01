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
