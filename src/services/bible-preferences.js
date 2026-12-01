import { HttpError } from '../utils/http.js'
import { isBibleTranslationAvailable } from './bible.js'
import { supabaseRestRequest } from './supabase.js'

async function readRows(response, message) {
  if (!response.ok) {
    console.error('Bible preference storage request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  let rows
  try {
    rows = await response.json()
  } catch {
    throw new HttpError(502, message)
  }
  if (!Array.isArray(rows)) throw new HttpError(502, message)
  return rows
}

export async function getBiblePreference(profileId) {
  const response = await supabaseRestRequest('bible_preferences', {
    query: {
      select: 'default_translation_id',
      profile_id: `eq.${profileId}`,
      limit: '1',
    },
  })
  const rows = await readRows(response, 'Your Bible settings could not be loaded.')
  return { defaultTranslationId: rows[0]?.default_translation_id ?? 'kjv' }
}

export async function saveBiblePreference(profileId, input) {
  const defaultTranslationId = input?.defaultTranslationId
  if (!isBibleTranslationAvailable(defaultTranslationId)) {
    throw new HttpError(400, 'Choose an available Bible translation.')
  }

  const response = await supabaseRestRequest('bible_preferences', {
    method: 'POST',
    query: { on_conflict: 'profile_id' },
    body: {
      profile_id: profileId,
      default_translation_id: defaultTranslationId,
      updated_at: new Date().toISOString(),
    },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'Your Bible settings could not be saved.')
  const row = rows[0]
  if (!row) throw new HttpError(502, 'Your Bible settings could not be saved.')
  return { defaultTranslationId: row.default_translation_id }
}
