import assert from 'node:assert/strict'
import test from 'node:test'
import {
  listCommunityRoomMembers,
  listCommunityMessages,
  listCommunityRooms,
  removeCommunityMessage,
} from '../src/services/community.js'

const roomId = 'cce7f63b-b76b-4c72-8b10-aeb54aab402d'
const actorId = '9a8b10e7-64b5-4586-b96a-47dfc7a6c610'
const messageId = '8446f7d1-1f12-4788-985d-806ac229e0e5'

async function withSupabaseResponses(responses, run) {
  const originalFetch = globalThis.fetch
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const requests = []
  let requestIndex = 0
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  globalThis.fetch = async (input, options) => {
    requests.push({ url: String(input), options })
    const body = responses[requestIndex]
    requestIndex += 1
    return body instanceof Response ? body : Response.json(body)
  }
  try {
    await run({ requests, requestCount: () => requestIndex })
  } finally {
    globalThis.fetch = originalFetch
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
}

test('members outside an assigned group cannot read its chat', async () => {
  await withSupabaseResponses([
    [{ id: roomId, name: 'Teenagers & Youth', kind: 'youth', department_id: null }],
    [],
  ], async ({ requestCount }) => {
    await assert.rejects(
      listCommunityMessages(roomId, { id: actorId, role: 'member' }),
      { statusCode: 403, message: 'You are not a member of this community room.' },
    )
    assert.equal(requestCount(), 2)
  })
})

test('a department Head can remove a message from their own department room', async () => {
  await withSupabaseResponses([
    [{ id: roomId, name: 'Media', kind: 'department', department_id: roomId }],
    [{ position: 'head' }],
    [{ id: messageId }],
  ], async ({ requests }) => {
    const result = await removeCommunityMessage(
      roomId,
      messageId,
      { id: actorId, role: 'member' },
    )
    assert.deepEqual(result, { removed: true })
    assert.equal(requests[2].options.method, 'DELETE')
    assert.match(requests[2].url, /room_id=eq\./)
  })
})

test('admin community rooms do not load all membership rows at once', async () => {
  await withSupabaseResponses([
    [{ id: roomId, name: 'Youth', kind: 'youth', department_id: null }],
  ], async ({ requests, requestCount }) => {
    const rooms = await listCommunityRooms({ id: actorId, role: 'admin' })
    assert.deepEqual(rooms, [{
      id: roomId,
      name: 'Youth',
      kind: 'youth',
      departmentId: null,
    }])
    assert.equal(requestCount(), 1)
    assert.doesNotMatch(requests[0].url, /community_room_memberships/)
  })
})

test('community room member pages request a bounded range and return the total', async () => {
  await withSupabaseResponses([
    [{ id: roomId, name: 'Youth', kind: 'youth', department_id: null }],
    Response.json(
      [{ profile: { id: actorId, display_name: 'Member', email: 'member@example.test', role: 'member' } }],
      { headers: { 'content-range': '100-149/15000' } },
    ),
  ], async ({ requests }) => {
    const result = await listCommunityRoomMembers(roomId, { limit: '50', offset: '100' })
    assert.deepEqual(result, {
      members: [{
        id: actorId,
        display_name: 'Member',
        email: 'member@example.test',
        role: 'member',
      }],
      total: 15_000,
    })
    assert.match(requests[1].url, /limit=50/)
    assert.match(requests[1].url, /offset=100/)
    assert.equal(requests[1].options.headers.prefer, 'count=exact')
  })
})
