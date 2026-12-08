import assert from 'node:assert/strict'
import test from 'node:test'
import { listRecentBirthdayCelebrants } from '../src/services/birthdays.js'

test('dashboard birthday results expose recent birthdays and use the birthday photo', async () => {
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
    const celebrants = await listRecentBirthdayCelebrants(new Date('2026-03-01T10:00:00.000Z'))
    assert.deepEqual(celebrants, [{
      id: '98b0e2b2-ec59-45f2-a728-94883a058013',
      displayName: 'Birthday Member',
      photoUrl: 'https://images.example/birthday.jpg',
      dayMonth: '03-01',
      daysSinceBirthday: 0,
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

test('dashboard birthday results keep February 29 birthdays for six days after March 1 in non-leap years', async () => {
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
    const celebrants = await listRecentBirthdayCelebrants(new Date('2026-03-01T10:00:00.000Z'))
    assert.equal(celebrants.length, 1)
    assert.equal(celebrants[0].dayMonth, '02-29')
    assert.equal(celebrants[0].daysSinceBirthday, 0)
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
    const celebrants = await listRecentBirthdayCelebrants(new Date('2026-03-01T10:00:00.000Z'))
    assert.equal(selections.length, 2)
    assert.equal(celebrants[0].photoUrl, 'https://images.example/profile.jpg')
  } finally {
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})

test('dashboard birthday results include the six-day window and exclude older and future birthdays', async (t) => {
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  t.mock.method(globalThis, 'fetch', async () => Response.json([
    { id: 'today', display_name: 'Today', birth_date: '1990-03-01', avatar_url: null, birthday_photo_url: null },
    { id: 'six-days', display_name: 'Six Days Ago', birth_date: '1990-02-23', avatar_url: null, birthday_photo_url: null },
    { id: 'seven-days', display_name: 'Seven Days Ago', birth_date: '1990-02-22', avatar_url: null, birthday_photo_url: null },
    { id: 'future', display_name: 'Tomorrow', birth_date: '1990-03-02', avatar_url: null, birthday_photo_url: null },
  ]))

  try {
    const celebrants = await listRecentBirthdayCelebrants(new Date('2026-03-01T10:00:00.000Z'))
    assert.deepEqual(celebrants.map(({ id, daysSinceBirthday }) => ({ id, daysSinceBirthday })), [
      { id: 'today', daysSinceBirthday: 0 },
      { id: 'six-days', daysSinceBirthday: 6 },
    ])
  } finally {
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})
