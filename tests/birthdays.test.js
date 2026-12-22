import assert from 'node:assert/strict'
import test from 'node:test'
import { listTodayBirthdayCelebrants, listUpcomingBirthdayCelebrants } from '../src/services/birthdays.js'

test('dashboard birthday results expose only month and day and use the birthday photo', async () => {
  const originalFetch = globalThis.fetch
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  globalThis.fetch = async () => new Response(JSON.stringify([
    {
      id: '98b0e2b2-ec59-45f2-a728-94883a058013',
      display_name: 'Birthday Member',
      birth_date: '1980-03-01',
      avatar_url: 'https://images.example/profile.jpg',
      birthday_photo_url: 'https://images.example/birthday.jpg',
    },
    {
      id: '7f84731c-46c9-4c54-9f35-74e3523b4854',
      display_name: 'Different Day',
      birth_date: '1990-03-02',
      avatar_url: null,
      birthday_photo_url: null,
    },
  ]), { status: 200, headers: { 'content-type': 'application/json' } })

  try {
    const celebrants = await listTodayBirthdayCelebrants(new Date('2026-03-01T10:00:00.000Z'))
    assert.deepEqual(celebrants, [{
      id: '98b0e2b2-ec59-45f2-a728-94883a058013',
      displayName: 'Birthday Member',
      photoUrl: 'https://images.example/birthday.jpg',
      dayMonth: '03-01',
    }])
    assert.equal('birthDate' in celebrants[0], false)
  } finally {
    globalThis.fetch = originalFetch
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})

test('dashboard birthday results move February 29 birthdays to March 1 in non-leap years', async () => {
  const originalFetch = globalThis.fetch
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  globalThis.fetch = async () => new Response(JSON.stringify([{
    id: '98b0e2b2-ec59-45f2-a728-94883a058013',
    display_name: 'Leap Day Member',
    birth_date: '2000-02-29',
    avatar_url: null,
    birthday_photo_url: null,
  }]), { status: 200, headers: { 'content-type': 'application/json' } })

  try {
    const celebrants = await listTodayBirthdayCelebrants(new Date('2026-03-01T10:00:00.000Z'))
    assert.equal(celebrants.length, 1)
    assert.equal(celebrants[0].dayMonth, '02-29')
  } finally {
    globalThis.fetch = originalFetch
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})

test('dashboard birthdays use profile photos until the birthday photo column is migrated', async (t) => {
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  const selections = []
  t.mock.method(console, 'error', () => {})
  t.mock.method(globalThis, 'fetch', async (input) => {
    const select = new URL(String(input)).searchParams.get('select')
    selections.push(select)
    if (select.includes('birthday_photo_url')) {
      return Response.json({
        code: '42703',
        message: 'column user_profiles.birthday_photo_url does not exist',
      }, { status: 400 })
    }
    return Response.json([{
      id: '98b0e2b2-ec59-45f2-a728-94883a058013',
      display_name: 'Birthday Member',
      birth_date: '1980-03-01',
      avatar_url: 'https://images.example/profile.jpg',
    }])
  })

  try {
    const celebrants = await listTodayBirthdayCelebrants(new Date('2026-03-01T10:00:00.000Z'))
    assert.equal(selections.length, 2)
    assert.equal(celebrants[0].photoUrl, 'https://images.example/profile.jpg')
  } finally {
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})

test('dashboard birthday results include celebrants in the next three days', async () => {
  const originalFetch = globalThis.fetch
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  globalThis.fetch = async () => Response.json([
    {
      id: '98b0e2b2-ec59-45f2-a728-94883a058013',
      display_name: 'Tomorrow Member',
      birth_date: '1980-03-02',
      avatar_url: null,
      birthday_photo_url: null,
    },
    {
      id: '7f84731c-46c9-4c54-9f35-74e3523b4854',
      display_name: 'Three Days Member',
      birth_date: '1990-03-04',
      avatar_url: null,
      birthday_photo_url: null,
    },
    {
      id: 'c031f8d9-1b70-462c-98a7-892947678bb5',
      display_name: 'Today Member',
      birth_date: '2000-03-01',
      avatar_url: null,
      birthday_photo_url: null,
    },
  ])

  try {
    const celebrants = await listUpcomingBirthdayCelebrants(new Date('2026-03-01T10:00:00.000Z'))
    assert.deepEqual(celebrants.map(({ displayName, daysUntil }) => ({ displayName, daysUntil })), [
      { displayName: 'Tomorrow Member', daysUntil: 1 },
      { displayName: 'Three Days Member', daysUntil: 3 },
    ])
  } finally {
    globalThis.fetch = originalFetch
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})
