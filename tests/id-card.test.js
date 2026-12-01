import assert from 'node:assert/strict'
import test from 'node:test'
import { getOwnIdCard } from '../src/services/id-card.js'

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

test('worker ID card includes only the signed-in worker department assignments', async (t) => {
  await withSupabaseConfig(async () => {
    let requestUrl
    t.mock.method(globalThis, 'fetch', async (input) => {
      requestUrl = new URL(input)
      return new Response(JSON.stringify([
        { position: 'head', department: { name: 'Media' } },
        { position: 'member', department: { name: 'Choir' } },
      ]), { status: 200 })
    })

    const user = {
      id: '00000000-0000-4000-8000-000000000001',
      displayName: 'Daystar Worker',
      role: 'worker',
      workerId: 'WORK-0001',
      avatarUrl: 'https://images.example/avatar.png',
      createdAt: '2025-01-10T00:00:00.000Z',
    }
    const card = await getOwnIdCard(user)

    assert.equal(card.id, user.id)
    assert.match(card.cardNumber, /^[A-Z0-9]{6}$/)
    assert.equal(card.displayName, user.displayName)
    assert.equal(card.role, user.role)
    assert.equal(card.avatarUrl, user.avatarUrl)
    assert.equal(card.membershipSince, user.createdAt)
    assert.deepEqual(card.departments, [
      { department: 'Media', position: 'head' },
      { department: 'Choir', position: 'member' },
    ])
    assert.equal(card.workerId, undefined)
    assert.equal((await getOwnIdCard(user)).cardNumber, card.cardNumber)
    assert.equal(requestUrl.pathname, '/rest/v1/department_memberships')
    assert.equal(requestUrl.searchParams.get('profile_id'), `eq.${user.id}`)
  })
})

test('member ID card does not request worker department assignments', async (t) => {
  let requestCount = 0
  t.mock.method(globalThis, 'fetch', async () => {
    requestCount += 1
    throw new Error('Members do not need department membership data.')
  })

  const card = await getOwnIdCard({
    id: '00000000-0000-4000-8000-000000000002',
    displayName: 'Daystar Member',
    role: 'member',
    workerId: null,
    avatarUrl: null,
    createdAt: '2024-06-15T00:00:00.000Z',
  })

  assert.match(card.cardNumber, /^[A-Z0-9]{6}$/)
  assert.equal(card.membershipSince, '2024-06-15T00:00:00.000Z')
  assert.deepEqual(card.departments, [])
  assert.equal(requestCount, 0)
})
