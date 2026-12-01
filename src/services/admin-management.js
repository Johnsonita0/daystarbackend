import { HttpError } from '../utils/http.js'
import {
  validateContentPost,
  validateContentStatus,
  validateDepartment,
  validateDepartmentPosition,
  validateLiveStream,
  validateMemberUpdate,
  validateParishAd,
  validateUuid,
} from '../validators/admin.js'
import { getSupabaseConfig, supabaseRestRequest } from './supabase.js'

const profileFields = 'id,display_name,phone,email,role,status,created_at,updated_at'
const publicContentTypes = new Set(['sermon', 'sunday_school', 'devotional', 'announcement'])

async function readRows(response, message, { notFound = false } = {}) {
  if (!response.ok) {
    if (response.status === 409) throw new HttpError(409, 'That record conflicts with an existing record.')
    if (notFound && response.status === 404) throw new HttpError(404, 'The requested record was not found.')
    console.error('Supabase admin management request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    return await response.json()
  } catch {
    throw new HttpError(502, message)
  }
}

function rowsToMembers(rows) {
  return rows.map((row) => ({
    id: row.id,
    displayName: row.display_name,
    phone: row.phone,
    email: row.email,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }))
}

export async function searchAdminMembers(search = '', limitValue = '30') {
  const term = String(search).trim()
  if (term.length > 80 || (term && !/^[\p{L}\p{N} @.+’'-]+$/u.test(term))) {
    throw new HttpError(400, 'Search with a name, email, or phone using standard letters and numbers.')
  }
  const parsedLimit = Number(limitValue)
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
    throw new HttpError(400, 'Member search limit must be a positive whole number.')
  }
  const limit = Math.min(parsedLimit, 100)
  const baseQuery = {
    select: profileFields,
    order: 'created_at.desc',
    limit: String(limit),
  }

  if (!term) {
    const response = await supabaseRestRequest('user_profiles', { query: baseQuery })
    return rowsToMembers(await readRows(response, 'Members could not be loaded.'))
  }

  const encodedTerm = `*${term}*`
  const responses = await Promise.all([
    supabaseRestRequest('user_profiles', {
      query: { ...baseQuery, display_name: `ilike.${encodedTerm}` },
    }),
    supabaseRestRequest('user_profiles', {
      query: { ...baseQuery, email: `ilike.${encodedTerm}` },
    }),
    supabaseRestRequest('user_profiles', {
      query: { ...baseQuery, phone: `ilike.${encodedTerm}` },
    }),
  ])
  const resultSets = await Promise.all(responses.map((response) =>
    readRows(response, 'Member search could not be completed.'),
  ))
  const uniqueRows = new Map()
  for (const row of resultSets.flat()) uniqueRows.set(row.id, row)
  return rowsToMembers([...uniqueRows.values()].slice(0, limit))
}

export async function updateAdminMember(profileId, body, actorId) {
  const id = validateUuid(profileId, 'Member ID')
  const changes = validateMemberUpdate(body)
  const existingResponse = await supabaseRestRequest('user_profiles', {
    query: { select: 'id,role,status', id: `eq.${id}`, limit: '1' },
  })
  const existingRows = await readRows(existingResponse, 'The member profile could not be loaded.')
  const existing = existingRows[0]
  if (!existing) throw new HttpError(404, 'That member could not be found.')
  if (id === actorId) {
    throw new HttpError(403, 'You cannot change your own administrator account.')
  }
  if (existing.role === 'admin') {
    throw new HttpError(403, 'Administrator access cannot be changed here.')
  }

  const response = await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    body: changes,
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The member profile could not be updated.')
  if (!rows[0]) throw new HttpError(404, 'That member could not be found.')
  return rowsToMembers(rows)[0]
}

export async function listAdminDepartments() {
  const response = await supabaseRestRequest('departments', {
    query: {
      select: 'id,name,description,created_at,members:department_memberships(id,position,profile:user_profiles(id,display_name,email,role,status))',
      order: 'name.asc',
    },
  })
  const rows = await readRows(response, 'Departments could not be loaded.')
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
    members: (row.members || []).map((member) => ({
      id: member.id,
      position: member.position,
      profile: member.profile,
    })),
  }))
}

export async function createAdminDepartment(body, actorId) {
  const department = validateDepartment(body)
  const response = await supabaseRestRequest('departments', {
    method: 'POST',
    body: { ...department, created_by: actorId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The department could not be created.')
  return rows[0]
}

export async function assignDepartmentMember(departmentId, profileId, body) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const validProfileId = validateUuid(profileId, 'Member ID')
  const position = validateDepartmentPosition(body.position)
  const profileResponse = await supabaseRestRequest('user_profiles', {
    query: { select: 'id,status', id: `eq.${validProfileId}`, limit: '1' },
  })
  const profileRows = await readRows(profileResponse, 'The member profile could not be verified.')
  if (!profileRows[0]) throw new HttpError(404, 'That member could not be found.')
  if (profileRows[0].status !== 'active') {
    throw new HttpError(409, 'Only active members can be assigned to a department.')
  }
  const response = await supabaseRestRequest('department_memberships', {
    method: 'POST',
    query: { on_conflict: 'department_id,profile_id' },
    body: {
      department_id: validDepartmentId,
      profile_id: validProfileId,
      position,
    },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'The department assignment could not be saved.')
  return rows[0]
}

export async function removeDepartmentMember(departmentId, profileId) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const validProfileId = validateUuid(profileId, 'Member ID')
  const response = await supabaseRestRequest('department_memberships', {
    method: 'DELETE',
    query: { department_id: `eq.${validDepartmentId}`, profile_id: `eq.${validProfileId}` },
  })
  if (!response.ok) {
    console.error('Supabase department member removal failed with status:', response.status)
    throw new HttpError(502, 'The department member could not be removed.')
  }
  return { removed: true }
}

export async function listAdminAds() {
  const response = await supabaseRestRequest('parish_ads', {
    query: {
      select: 'id,title,category,description,target_url,status,created_at',
      order: 'created_at.desc',
      limit: '100',
    },
  })
  return readRows(response, 'Admin adverts could not be loaded.')
}

export async function createAdminAd(body, actorId) {
  const ad = validateParishAd(body)
  const response = await supabaseRestRequest('parish_ads', {
    method: 'POST',
    body: { ...ad, created_by: actorId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The advert could not be created.')
  return rows[0]
}

export async function updateAdminAdStatus(adId, status) {
  const id = validateUuid(adId, 'Advert ID')
  if (!['active', 'archived'].includes(status)) {
    throw new HttpError(400, 'Choose active or archived for the advert.')
  }
  const response = await supabaseRestRequest('parish_ads', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    body: { status, updated_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The advert could not be updated.')
  if (!rows[0]) throw new HttpError(404, 'That advert could not be found.')
  return rows[0]
}

export async function listAdminContent(contentType) {
  if (contentType && !publicContentTypes.has(contentType)) {
    throw new HttpError(400, 'Choose a supported parish content type.')
  }
  const response = await supabaseRestRequest('parish_content', {
    query: {
      select: 'id,content_type,title,body,scripture_reference,status,created_at,updated_at,published_at',
      ...(contentType ? { content_type: `eq.${contentType}` } : {}),
      order: 'created_at.desc',
      limit: '100',
    },
  })
  return readRows(response, 'Parish content could not be loaded.')
}

export async function listPublishedContent(contentType) {
  if (!publicContentTypes.has(contentType)) {
    throw new HttpError(400, 'Choose a supported parish content type.')
  }
  const response = await supabaseRestRequest('parish_content', {
    query: {
      select: 'id,content_type,title,body,scripture_reference,published_at',
      content_type: `eq.${contentType}`,
      status: 'eq.published',
      order: 'published_at.desc',
      limit: '50',
    },
  })
  return readRows(response, 'Published parish content could not be loaded.')
}

export async function createAdminContent(body, actorId) {
  const content = validateContentPost(body)
  const response = await supabaseRestRequest('parish_content', {
    method: 'POST',
    body: { ...content, created_by: actorId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The parish content could not be published.')
  return rows[0]
}

export async function updateAdminContentStatus(contentId, status) {
  const id = validateUuid(contentId, 'Content ID')
  const nextStatus = validateContentStatus(status)
  const response = await supabaseRestRequest('parish_content', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    body: {
      status: nextStatus,
      updated_at: new Date().toISOString(),
      published_at: nextStatus === 'published' ? new Date().toISOString() : null,
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The parish content status could not be updated.')
  if (!rows[0]) throw new HttpError(404, 'That content could not be found.')
  return rows[0]
}

function createStreamView(row) {
  if (!row) return null
  let embedUrl = null
  if (row.is_live && row.platform === 'youtube') {
    const url = new URL(row.stream_url)
    const videoId = url.hostname === 'youtu.be'
      ? url.pathname.split('/')[1]
      : url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|live)\/([^/]+)/)?.[1]
    embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`
  } else if (row.is_live && row.platform === 'facebook') {
    embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(row.stream_url)}&show_text=false`
  }
  return {
    title: row.title,
    platform: row.platform,
    streamUrl: row.stream_url,
    isLive: row.is_live,
    updatedAt: row.updated_at,
    embedUrl,
  }
}

async function getStreamSettings() {
  const response = await supabaseRestRequest('live_stream_settings', {
    query: { select: 'id,title,platform,stream_url,is_live,updated_at', id: 'eq.1', limit: '1' },
  })
  const rows = await readRows(response, 'The livestream settings could not be loaded.')
  return rows[0] || null
}

export async function getPublicLiveStream() {
  const settings = await getStreamSettings()
  return createStreamView(settings?.is_live ? settings : null)
}

export async function getAdminLiveStream() {
  return createStreamView(await getStreamSettings())
}

export async function updateAdminLiveStream(body, actorId) {
  const stream = validateLiveStream(body)
  const response = await supabaseRestRequest('live_stream_settings', {
    method: 'POST',
    query: { on_conflict: 'id' },
    body: { id: 1, ...stream, updated_by: actorId, updated_at: new Date().toISOString() },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'The livestream settings could not be saved.')
  return createStreamView(rows[0])
}
