import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deleteBibleNote,
  listBibleNotes,
  saveBibleNote,
} from '../src/services/bible-notes.js'
import { HttpError } from '../src/utils/http.js'
import apiHandler from '../api/v1/[...route].js'

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value
    },
    writeHead(statusCode, headers = {}) {
      this.statusCode = statusCode
      Object.assign(this.headers, headers)
    },
    end(body = '') {
      this.body = body
    },
  }
}

async function withSupabaseConfig(callback) {
  const saved = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  try {
    return await callback()
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test('Bible notes are scoped to the signed-in profile and selected chapter', async (t) => {
  await withSupabaseConfig(async () => {
    let requestUrl
    t.mock.method(globalThis, 'fetch', async (input) => {
      requestUrl = new URL(input)
      return new Response(JSON.stringify([{
        verse_number: 3,
        note: 'Read this again.',
        updated_at: '2026-12-01T12:00:00.000Z',
      }]), { status: 200 })
    })

    const notes = await listBibleNotes('00000000-0000-4000-8000-000000000001', {
      translationId: 'yor',
      bookId: 'GEN',
      chapterId: 'GEN01',
    })

    assert.deepEqual(notes, [{
      verseNumber: 3,
      note: 'Read this again.',
      updatedAt: '2026-12-01T12:00:00.000Z',
    }])
    assert.equal(
      requestUrl.searchParams.get('profile_id'),
      'eq.00000000-0000-4000-8000-000000000001',
    )
    assert.equal(requestUrl.searchParams.get('chapter_id'), 'eq.GEN01')
  })
})

test('Bible notes can be listed across chapters for the signed-in profile', async (t) => {
  await withSupabaseConfig(async () => {
    let requestUrl
    t.mock.method(globalThis, 'fetch', async (input) => {
      requestUrl = new URL(input)
      return new Response(JSON.stringify([{
        translation_id: 'yor',
        book_id: 'GEN',
        chapter_id: 'GEN01',
        verse_number: 3,
        note: 'Read this again.',
        updated_at: '2026-12-01T12:00:00.000Z',
      }]), { status: 200 })
    })

    const notes = await listBibleNotes('00000000-0000-4000-8000-000000000001')

    assert.deepEqual(notes, [{
      translationId: 'yor',
      bookId: 'GEN',
      chapterId: 'GEN01',
      verseNumber: 3,
      note: 'Read this again.',
      updatedAt: '2026-12-01T12:00:00.000Z',
    }])
    assert.equal(
      requestUrl.searchParams.get('profile_id'),
      'eq.00000000-0000-4000-8000-000000000001',
    )
    assert.equal(requestUrl.searchParams.has('chapter_id'), false)
    assert.equal(requestUrl.searchParams.get('order'), 'updated_at.desc')
  })
})

test('Bible notes are upserted by profile and verse reference', async (t) => {
  await withSupabaseConfig(async () => {
    let requestUrl
    let requestOptions
    t.mock.method(globalThis, 'fetch', async (input, options) => {
      requestUrl = new URL(input)
      requestOptions = options
      return new Response(JSON.stringify([{
        verse_number: 5,
        note: 'A personal note.',
        updated_at: '2026-12-01T12:00:00.000Z',
      }]), { status: 201 })
    })

    const note = await saveBibleNote('00000000-0000-4000-8000-000000000001', {
      translationId: 'kjv',
      bookId: 'JHN',
      chapterId: 'JHN03',
      verseNumber: 5,
      note: '  A personal note.  ',
    })

    assert.equal(requestOptions.method, 'POST')
    assert.equal(
      requestUrl.searchParams.get('on_conflict'),
      'profile_id,translation_id,book_id,chapter_id,verse_number',
    )
    const requestBody = JSON.parse(requestOptions.body)
    const { updated_at: updatedAt, ...savedValues } = requestBody
    assert.deepEqual(savedValues, {
      profile_id: '00000000-0000-4000-8000-000000000001',
      translation_id: 'kjv',
      book_id: 'JHN',
      chapter_id: 'JHN03',
      verse_number: 5,
      note: 'A personal note.',
    })
    assert.equal(new Date(updatedAt).toISOString(), updatedAt)
    assert.equal(note.verseNumber, 5)
    assert.equal(note.note, 'A personal note.')
  })
})

test('Bible notes reject invalid references and oversized note text', async () => {
  await assert.rejects(
    saveBibleNote('profile-123', {
      translationId: 'niv',
      bookId: 'GEN',
      chapterId: 'GEN01',
      verseNumber: 1,
      note: 'Not an available translation.',
    }),
    (error) => error instanceof HttpError && error.statusCode === 400,
  )

  await assert.rejects(
    saveBibleNote('profile-123', {
      translationId: 'yor',
      bookId: 'GEN',
      chapterId: 'GEN01',
      verseNumber: 1,
      note: 'x'.repeat(3001),
    }),
    (error) => error instanceof HttpError && error.statusCode === 400,
  )
})

test('Bible notes can be deleted only for the signed-in profile and verse', async (t) => {
  await withSupabaseConfig(async () => {
    let requestUrl
    let requestOptions
    t.mock.method(globalThis, 'fetch', async (input, options) => {
      requestUrl = new URL(input)
      requestOptions = options
      return new Response(null, { status: 204 })
    })

    const result = await deleteBibleNote('00000000-0000-4000-8000-000000000001', {
      translationId: 'web',
      bookId: 'JHN',
      chapterId: 'JHN03',
      verseNumber: 16,
    })

    assert.equal(requestOptions.method, 'DELETE')
    assert.equal(requestUrl.searchParams.get('profile_id'), 'eq.00000000-0000-4000-8000-000000000001')
    assert.equal(requestUrl.searchParams.get('verse_number'), 'eq.16')
    assert.deepEqual(result, { deleted: true, verseNumber: 16 })
  })
})

test('Bible note routes require sign-in', async () => {
  const saved = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    VERCEL: process.env.VERCEL,
  }
  delete process.env.SUPABASE_URL
  delete process.env.SUPABASE_ANON_KEY
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  delete process.env.VERCEL
  try {
    const response = createResponse()
    await apiHandler({
      method: 'GET',
      url: '/api/v1/bible/notes?translationId=yor&bookId=GEN&chapterId=GEN01',
      headers: {},
    }, response)
    assert.equal(response.statusCode, 401)
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
