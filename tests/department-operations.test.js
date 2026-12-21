import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createDepartmentOperation,
  removeManagedDepartmentMember,
  updateManagedDepartmentMember,
} from '../src/services/department-operations.js'

const departmentId = 'cce7f63b-b76b-4c72-8b10-aeb54aab402d'
const actorId = '9a8b10e7-64b5-4586-b96a-47dfc7a6c610'
const targetId = '8446f7d1-1f12-4788-985d-806ac229e0e5'

async function withSupabaseResponses(responses, run) {
  const originalFetch = globalThis.fetch
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  let requestIndex = 0
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  globalThis.fetch = async () => {
    const body = responses[requestIndex]
    requestIndex += 1
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  try {
    await run(() => requestIndex)
  } finally {
    globalThis.fetch = originalFetch
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
}

test('department members without Head position cannot edit the roster', async () => {
  await withSupabaseResponses([[{ position: 'member' }]], async (requestCount) => {
    await assert.rejects(
      updateManagedDepartmentMember(departmentId, targetId, 'executive', actorId),
      { statusCode: 403, message: 'Head of this department access is required.' },
    )
    assert.equal(requestCount(), 1)
  })

})

test('a department Head can assign an Assistant position', async () => {
  await withSupabaseResponses([
    [{ position: 'head' }],
    [{ position: 'member' }],
    [{ id: 'membership-id', position: 'assistant' }],
  ], async (requestCount) => {
    const result = await updateManagedDepartmentMember(departmentId, targetId, 'assistant', actorId)
    assert.equal(result.position, 'assistant')
    assert.equal(requestCount(), 3)
  })
})

test('a Head cannot remove another department Head', async () => {
  await withSupabaseResponses([
    [{ position: 'head' }],
    [{ position: 'head' }],
  ], async (requestCount) => {
    await assert.rejects(
      removeManagedDepartmentMember(departmentId, targetId, actorId),
      { statusCode: 403, message: 'Only an administrator can remove a department head.' },
    )
    assert.equal(requestCount(), 2)
  })
})

test('department members can create operation logs', async () => {
  await withSupabaseResponses([
    [{ position: 'member' }],
    [{
      id: 'operation-id',
      department_id: departmentId,
      menu_item: 'Service roster',
      title: 'Sunday usher roster',
      details: 'Assign ushers for the next service.',
      status: 'planned',
      due_at: null,
      created_by: actorId,
    }],
  ], async (requestCount) => {
    const result = await createDepartmentOperation(departmentId, {
      menuItem: 'Service roster',
      title: 'Sunday usher roster',
      details: 'Assign ushers for the next service.',
      status: 'planned',
    }, actorId)
    assert.equal(result.menu_item, 'Service roster')
    assert.equal(result.status, 'planned')
    assert.equal(requestCount(), 2)
  })
})
