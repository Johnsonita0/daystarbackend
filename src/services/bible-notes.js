import { HttpError } from '../utils/http.js'
import { isBibleTranslationAvailable } from './bible.js'
import { supabaseRestRequest } from './supabase.js'

function validateReference(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'Choose a valid Bible chapter.')
  }
  const { translationId, bookId, chapterId } = input
  if (
    !isBibleTranslationAvailable(translationId) ||
    typeof bookId !== 'string' ||
    !/^[A-Z0-9]{2,4}$/.test(bookId) ||
    typeof chapterId !== 'string' ||
    !new RegExp(`^${bookId}\\d{2,3}$`).test(chapterId)
  ) {
    throw new HttpError(400, 'Choose a valid Bible chapter.')
  }
  return { translation_id: translationId, book_id: bookId, chapter_id: chapterId }
}

function validateVerseNumber(value) {
  const verseNumber = Number(value)
  if (!Number.isSafeInteger(verseNumber) || verseNumber < 1 || verseNumber > 200) {
    throw new HttpError(400, 'Choose a valid Bible verse.')
  }
  return verseNumber
}

async function readRows(response, message) {
  if (!response.ok) {
    console.error('Bible note storage request failed with status:', response.status)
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

export async function listBibleNotes(profileId, reference) {
  const chapter = reference ? validateReference(reference) : null
  const query = {
    select: 'translation_id,book_id,chapter_id,verse_number,note,updated_at',
    profile_id: `eq.${profileId}`,
    order: chapter ? 'verse_number.asc' : 'updated_at.desc',
  }
  if (chapter) {
    Object.assign(query, {
      translation_id: `eq.${chapter.translation_id}`,
      book_id: `eq.${chapter.book_id}`,
      chapter_id: `eq.${chapter.chapter_id}`,
    })
  }
  const response = await supabaseRestRequest('bible_notes', {
    query,
  })
  const rows = await readRows(response, 'Your Bible notes could not be loaded.')
  return rows.map((row) => ({
    ...(!chapter ? {
      translationId: row.translation_id,
      bookId: row.book_id,
      chapterId: row.chapter_id,
    } : {}),
    verseNumber: row.verse_number,
    note: row.note,
    updatedAt: row.updated_at,
  }))
}

export async function saveBibleNote(profileId, input) {
  const reference = validateReference(input)
  const verseNumber = validateVerseNumber(input.verseNumber)
  const note = typeof input.note === 'string' ? input.note.trim() : ''
  if (!note || note.length > 3000) {
    throw new HttpError(400, 'Notes must contain between 1 and 3000 characters.')
  }

  const response = await supabaseRestRequest('bible_notes', {
    method: 'POST',
    query: { on_conflict: 'profile_id,translation_id,book_id,chapter_id,verse_number' },
    body: {
      profile_id: profileId,
      ...reference,
      verse_number: verseNumber,
      note,
      updated_at: new Date().toISOString(),
    },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'Your Bible note could not be saved.')
  const row = rows[0]
  if (!row) throw new HttpError(502, 'Your Bible note could not be saved.')
  return { verseNumber: row.verse_number, note: row.note, updatedAt: row.updated_at }
}

export async function deleteBibleNote(profileId, input) {
  const reference = validateReference(input)
  const verseNumber = validateVerseNumber(input.verseNumber)
  const response = await supabaseRestRequest('bible_notes', {
    method: 'DELETE',
    query: {
      profile_id: `eq.${profileId}`,
      ...Object.fromEntries(Object.entries(reference).map(([key, value]) => [key, `eq.${value}`])),
      verse_number: `eq.${verseNumber}`,
    },
  })
  if (!response.ok) {
    console.error('Bible note deletion failed with status:', response.status)
    throw new HttpError(502, 'Your Bible note could not be deleted.')
  }
  return { deleted: true, verseNumber }
}
