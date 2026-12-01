import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getBiblePreference,
  saveBiblePreference,
} from '../src/services/bible-preferences.js'
import { HttpError } from '../src/utils/http.js'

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

test('Bible preference defaults to KJV for a profile without a saved choice', async (t) => {
  await withSupabaseConfig(async () => {
    let requestUrl
    t.mock.method(globalThis, 'fetch', async (input) => {
      requestUrl = new URL(input)
      return new Response('[]', { status: 200 })
    })

    const preference = await getBiblePreference('00000000-0000-4000-8000-000000000001')

    assert.deepEqual(preference, { defaultTranslationId: 'kjv' })
    assert.equal(
      requestUrl.searchParams.get('profile_id'),
      'eq.00000000-0000-4000-8000-000000000001',
    )
  })
})

test('Bible preference saves the selected translation to the signed-in profile', async (t) => {
  await withSupabaseConfig(async () => {
    let requestUrl
    let requestOptions
    t.mock.method(globalThis, 'fetch', async (input, options) => {
      requestUrl = new URL(input)
      requestOptions = options
      return new Response(JSON.stringify([{ default_translation_id: 'web' }]), { status: 201 })
    })

    const preference = await saveBiblePreference(
      '00000000-0000-4000-8000-000000000001',
      { defaultTranslationId: 'web' },
    )

    assert.equal(requestOptions.method, 'POST')
    assert.equal(requestUrl.searchParams.get('on_conflict'), 'profile_id')
    assert.equal(JSON.parse(requestOptions.body).profile_id, '00000000-0000-4000-8000-000000000001')
    assert.deepEqual(preference, { defaultTranslationId: 'web' })
  })
})

test('Bible preference rejects translations that are not available', async () => {
  await assert.rejects(
    saveBiblePreference('profile-123', { defaultTranslationId: 'niv' }),
    (error) => error instanceof HttpError && error.statusCode === 400,
  )
})
