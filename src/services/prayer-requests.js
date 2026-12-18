import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'
import { dispatchActivityNotification } from './notifications.js'

async function readRows(response, message) {
  if (!response.ok) {
    let responseError
    try {
      responseError = await response.clone().json()
    } catch {
      responseError = null
    }
    if (responseError?.code === '42P01') {
      throw new HttpError(503, 'Prayer requests are not set up yet. Apply the prayer requests database migration.')
    }
    if (responseError?.code === '42501' || response.status === 403) {
      throw new HttpError(503, 'Prayer request database access is not configured. Apply the latest prayer requests migration.')
    }
    if (response.status === 300) {
      throw new HttpError(502, 'Prayer request database relations are ambiguous. Apply the latest prayer requests migration.')
    }
    console.error('Prayer requests request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  const text = await response.text()
  if (!text.trim()) return []
  let rows
  try {
    rows = JSON.parse(text)
  } catch {
    throw new HttpError(502, 'Invalid prayer requests response.')
  }
  if (!Array.isArray(rows)) throw new HttpError(502, 'Invalid prayer requests response.')
  return rows
}

function mapRequest(row) {
  return {
    id: row.id,
    profileId: row.profile_id,
    departmentId: row.department_id,
    request: row.request,
    isAnonymous: row.is_anonymous,
    status: row.status,
    prayerNote: row.prayer_note,
    prayedBy: row.prayed_by,
    prayedAt: row.prayed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    profile: row.profile,
  }
}

export async function createPrayerRequest(profileId, body) {
  const request = String(body?.request || '').trim()
  if (request.length < 3) throw new HttpError(400, 'Write at least 3 characters for your prayer request.')
  if (request.length > 2000) throw new HttpError(400, 'Prayer requests must be 2000 characters or fewer.')

  const departmentResponse = await supabaseRestRequest('departments', {
    query: { select: 'id', name: 'ilike.Prayer', limit: '1' },
  })
  const departments = await readRows(departmentResponse, 'The Prayer department could not be found.')
  if (!departments.length) throw new HttpError(503, 'The Prayer department is not set up yet.')

  const response = await supabaseRestRequest('prayer_requests', {
    method: 'POST',
    headers: { prefer: 'return=representation' },
    body: [{
      profile_id: profileId,
      department_id: departments[0].id,
      request,
      is_anonymous: body?.isAnonymous === true,
    }],
  })
  const rows = await readRows(response, 'Your prayer request could not be submitted.')
  const saved = rows[0]
  if (saved) {
    const memberResponse = await supabaseRestRequest('department_memberships', {
      query: {
        select: 'profile_id',
        department_id: `eq.${departments[0].id}`,
        limit: '100',
      },
    })
    const members = await readRows(memberResponse, 'Prayer department members could not be notified.')
    await dispatchActivityNotification(members.map((member) => member.profile_id), {
      actorId: profileId,
      type: 'info',
      message: 'A new prayer request was submitted.',
      title: 'New prayer request',
      body: request,
      tag: 'prayer-request',
      destination: 'Prayer Requests',
    })
    return mapRequest(saved)
  }
  return {
    id: null,
    request,
    isAnonymous: body?.isAnonymous === true,
    status: 'pending',
    prayerNote: '',
    prayedBy: null,
    prayedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    profile: null,
  }
}

export async function getPrayerDepartmentAccess(user) {
  if (user.role === 'admin') return { canManage: true, departmentId: null }
  if (!['member', 'worker'].includes(user.role)) return { canManage: false, departmentId: null }

  const response = await supabaseRestRequest('department_memberships', {
    query: {
      select: 'position,department:departments(id,name)',
      profile_id: `eq.${user.id}`,
      limit: '100',
    },
  })
  const rows = await readRows(response, 'Prayer request access could not be checked.')
  const membership = rows.find((row) => String(row.department?.name || '').toLowerCase() === 'prayer')
  if (!membership) return { canManage: false, departmentId: null }
  return {
    canManage: ['head', 'executive', 'member'].includes(membership.position),
    departmentId: membership.department.id,
  }
}

export async function canManagePrayerRequests(user) {
  const access = await getPrayerDepartmentAccess(user)
  return access.canManage
}

export async function listPrayerRequests(user) {
  const access = await getPrayerDepartmentAccess(user)
  const query = {
    select: 'id,profile_id,request,is_anonymous,status,prayer_note,prayed_by,prayed_at,created_at,updated_at,profile:user_profiles!prayer_requests_profile_id_fkey(id,display_name,avatar_url)',
    order: 'created_at.desc',
  }
  if (!access.canManage) query.profile_id = `eq.${user.id}`
  if (access.departmentId) query.department_id = `eq.${access.departmentId}`

  const response = await supabaseRestRequest('prayer_requests', { query })
  const rows = await readRows(response, 'Prayer requests could not be loaded.')
  return { requests: rows.map(mapRequest), canManage: access.canManage }
}

async function getPrayerRequest(requestId) {
  const response = await supabaseRestRequest('prayer_requests', {
    query: {
      select: 'id,profile_id,department_id,request,is_anonymous,status,prayer_note,prayed_by,prayed_at,created_at,updated_at',
      id: `eq.${requestId}`,
      limit: '1',
    },
  })
  const rows = await readRows(response, 'The prayer request could not be loaded.')
  return rows[0] || null
}

export async function updatePrayerRequest(requestId, actor, body) {
  const access = await getPrayerDepartmentAccess(actor)
  const existing = await getPrayerRequest(requestId)
  if (!existing) throw new HttpError(404, 'Prayer request not found.')
  if (existing.profile_id !== actor.id && !access.canManage) {
    throw new HttpError(403, 'You do not have permission to update this prayer request.')
  }

  const update = { updated_at: new Date().toISOString() }
  if (body?.request !== undefined) {
    const request = String(body.request || '').trim()
    if (request.length < 3) throw new HttpError(400, 'Write at least 3 characters for your prayer request.')
    if (request.length > 2000) throw new HttpError(400, 'Prayer requests must be 2000 characters or fewer.')
    update.request = request
    if (body?.isAnonymous !== undefined) update.is_anonymous = body.isAnonymous === true
  }

  if (access.canManage && body?.status !== undefined) {
    const status = String(body.status || '')
    if (!['pending', 'prayed', 'closed'].includes(status)) {
      throw new HttpError(400, 'Choose a valid prayer request status.')
    }
    update.status = status
    update.prayer_note = String(body?.prayerNote || '').trim().slice(0, 1000)
    if (status === 'prayed') {
      update.prayed_by = actor.id
      update.prayed_at = new Date().toISOString()
    }
  }

  const query = { id: `eq.${requestId}` }

  const response = await supabaseRestRequest('prayer_requests', {
    method: 'PATCH',
    query,
    headers: { prefer: 'return=representation' },
    body: update,
  })
  const rows = await readRows(response, 'The prayer request could not be updated.')
  if (!rows.length) throw new HttpError(404, 'Prayer request not found.')
  return mapRequest(rows[0])
}

export async function deletePrayerRequest(requestId, actor) {
  const access = await getPrayerDepartmentAccess(actor)
  const existing = await getPrayerRequest(requestId)
  if (!existing) throw new HttpError(404, 'Prayer request not found.')
  if (existing.profile_id !== actor.id && !access.canManage) {
    throw new HttpError(403, 'You do not have permission to delete this prayer request.')
  }

  const query = { id: `eq.${requestId}` }
  const response = await supabaseRestRequest('prayer_requests', {
    method: 'DELETE',
    query,
    headers: { prefer: 'return=minimal' },
  })
  if (!response.ok) {
    let responseError
    try {
      responseError = await response.clone().json()
    } catch {
      responseError = null
    }
    if (response.status === 403 || responseError?.code === '42501') {
      throw new HttpError(503, 'Prayer request delete permission is not configured.')
    }
    throw new HttpError(502, 'The prayer request could not be deleted.')
  }
  return { deleted: true }
}
