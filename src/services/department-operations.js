import { HttpError } from '../utils/http.js'
import { validateUuid } from '../validators/admin.js'
import { supabaseRestRequest } from './supabase.js'
import { dispatchPushNotification } from './push-notifications.js'

async function readRows(response, message) {
  if (!response.ok) {
    if (response.status === 409) throw new HttpError(409, 'A matching department record already exists.')
    let responseError
    try {
      responseError = await response.clone().json()
    } catch {
      responseError = null
    }
    if (responseError?.code === '42P01') {
      if (String(responseError.message).includes('department_operation_logs')) {
        throw new HttpError(503, 'Department operation logs are not set up yet. Apply the department operations database migration.')
      }
      if (String(responseError.message).includes('department_affiliation_requests')) {
        throw new HttpError(503, 'Department affiliation is not set up yet. Apply the department affiliation database migration.')
      }
      if (String(responseError.message).includes('evangelism_reports')) {
        throw new HttpError(503, 'Department operations are not set up yet. Apply the department operations database migration.')
      }
    }
    if (responseError?.code === '42703' && String(responseError.message).includes('menu_items')) {
      throw new HttpError(503, 'Department menus are not set up yet. Apply the department operations database migration.')
    }
    console.error('Department operations request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid department response')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

async function missingMenuItemsColumn(response) {
  if (response.status !== 400) return false
  try {
    const error = await response.clone().json()
    return error.code === '42703' && String(error.message).includes('menu_items')
  } catch {
    return false
  }
}

async function getMembership(departmentId, profileId, message = 'Department membership could not be verified.') {
  const response = await supabaseRestRequest('department_memberships', {
    query: {
      select: 'id,position,profile_id,department_id',
      department_id: `eq.${departmentId}`,
      profile_id: `eq.${profileId}`,
      limit: '1',
    },
  })
  const rows = await readRows(response, message)
  return rows[0] || null
}

async function requireDepartmentHead(departmentId, actorId) {
  const membership = await getMembership(departmentId, actorId, 'Your department access could not be checked.')
  if (!['head', 'senior_pastor'].includes(membership?.position)) {
    throw new HttpError(403, 'Head of this department access is required.')
  }
}

async function requireDepartmentMember(departmentId, actorId) {
  const membership = await getMembership(departmentId, actorId, 'Your department access could not be checked.')
  if (!membership) throw new HttpError(403, 'Department membership is required.')
  return membership
}

function validateOperationBody(body) {
  const menuItem = String(body?.menuItem || '').trim()
  const title = String(body?.title || '').trim()
  const details = String(body?.details || '').trim()
  if (!menuItem || menuItem.length > 80) {
    throw new HttpError(400, 'Choose a valid department operation.')
  }
  if (!title || title.length > 150) {
    throw new HttpError(400, 'Enter an operation title between 1 and 150 characters.')
  }
  if (details.length > 2000) {
    throw new HttpError(400, 'Operation details must be 2,000 characters or fewer.')
  }
  if (!['planned', 'in_progress', 'done'].includes(body?.status)) {
    throw new HttpError(400, 'Choose planned, in progress, or done.')
  }
  let dueAt = null
  if (body?.dueAt) {
    const parsed = new Date(body.dueAt)
    if (Number.isNaN(parsed.getTime())) {
      throw new HttpError(400, 'Choose a valid operation date.')
    }
    dueAt = parsed.toISOString()
  }
  return {
    menu_item: menuItem,
    title,
    details,
    status: body.status,
    due_at: dueAt,
  }
}

async function getDepartmentOperation(departmentId, operationId) {
  const response = await supabaseRestRequest('department_operation_logs', {
    query: {
      select: 'id,department_id,menu_item,title,details,status,due_at,created_by,created_at,updated_at',
      department_id: `eq.${departmentId}`,
      id: `eq.${operationId}`,
      limit: '1',
    },
  })
  const rows = await readRows(response, 'The department operation could not be loaded.')
  return rows[0] || null
}

export async function listManagedDepartments(actorId) {
  const queryManaged = (includeMenuItems) => supabaseRestRequest('department_memberships', {
    query: {
      select: includeMenuItems
        ? 'department:departments(id,name,description,menu_items)'
        : 'department:departments(id,name,description)',
      profile_id: `eq.${actorId}`,
      position: 'in.(head,senior_pastor)',
      order: 'created_at.asc',
    },
  })
  let includeMenuItems = true
  let response = await queryManaged(includeMenuItems)
  if (await missingMenuItemsColumn(response)) {
    console.error('Department operations menu column is missing; apply the department operations migration.')
    includeMenuItems = false
    response = await queryManaged(includeMenuItems)
  }
  const rows = await readRows(response, 'Your department workspace could not be loaded.')
  const departments = rows.map((row) => row.department).filter(Boolean)

  return Promise.all(departments.map(async (department) => {
    const [requestResponse, memberResponse] = await Promise.all([
      supabaseRestRequest('department_affiliation_requests', {
        query: {
          select: 'id,created_at,profile_id,profile:user_profiles(id,display_name,email,phone,role,avatar_url)',
          department_id: `eq.${department.id}`,
          status: 'eq.pending',
          order: 'created_at.asc',
        },
      }),
      supabaseRestRequest('department_memberships', {
        query: {
          select: 'id,position,profile:user_profiles(id,display_name,email,phone,role,avatar_url)',
          department_id: `eq.${department.id}`,
          order: 'created_at.asc',
        },
      }),
    ])
    const [requests, memberships] = await Promise.all([
      readRows(requestResponse, 'Department affiliation requests could not be loaded.'),
      readRows(memberResponse, 'Department members could not be loaded.'),
    ])
    return {
      ...department,
      menuItems: includeMenuItems && Array.isArray(department.menu_items) ? department.menu_items : [],
      requests: requests.map((request) => ({
        id: request.id,
        profile: request.profile,
        createdAt: request.created_at,
      })),
      members: memberships.map((membership) => ({
        id: membership.id,
        position: membership.position,
        profile: membership.profile,
      })),
    }
  }))
}

export async function listMyDepartmentWorkspaces(actorId) {
  const response = await supabaseRestRequest('department_memberships', {
    query: {
      select: 'position,department:departments(id,name,description,menu_items)',
      profile_id: `eq.${actorId}`,
      order: 'created_at.asc',
    },
  })
  const rows = await readRows(response, 'Your department workspaces could not be loaded.')
  return rows
    .filter((row) => row.department)
    .map((row) => ({
      ...row.department,
      menuItems: Array.isArray(row.department.menu_items) ? row.department.menu_items : [],
      position: row.position,
    }))
}

export async function listDepartmentOperations(departmentId, menuItem, actorId) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  await requireDepartmentMember(validDepartmentId, actorId)
  const normalizedMenuItem = String(menuItem || '').trim()
  if (!normalizedMenuItem || normalizedMenuItem.length > 80) {
    throw new HttpError(400, 'Choose a valid department operation.')
  }
  const response = await supabaseRestRequest('department_operation_logs', {
    query: {
      select: 'id,department_id,menu_item,title,details,status,due_at,created_by,created_at,updated_at',
      department_id: `eq.${validDepartmentId}`,
      menu_item: `eq.${normalizedMenuItem}`,
      order: 'due_at.asc,created_at.desc',
      limit: '100',
    },
  })
  return readRows(response, 'Department operations could not be loaded.')
}

export async function createDepartmentOperation(departmentId, body, actorId) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  await requireDepartmentMember(validDepartmentId, actorId)
  const operation = validateOperationBody(body)
  const response = await supabaseRestRequest('department_operation_logs', {
    method: 'POST',
    body: {
      ...operation,
      department_id: validDepartmentId,
      created_by: actorId,
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The department operation could not be saved.')
  return rows[0]
}

export async function updateDepartmentOperation(departmentId, operationId, body, actorId) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const validOperationId = validateUuid(operationId, 'Operation ID')
  const membership = await requireDepartmentMember(validDepartmentId, actorId)
  const operation = await getDepartmentOperation(validDepartmentId, validOperationId)
  if (!operation) throw new HttpError(404, 'That department operation could not be found.')
  if (
    operation.created_by !== actorId
    && !['head', 'senior_pastor'].includes(membership.position)
  ) {
    throw new HttpError(403, 'Only the creator or a department Head can update this operation.')
  }
  const changes = validateOperationBody({
    menuItem: operation.menu_item,
    title: body?.title ?? operation.title,
    details: body?.details ?? operation.details,
    status: body?.status ?? operation.status,
    dueAt: body?.dueAt ?? operation.due_at,
  })
  const response = await supabaseRestRequest('department_operation_logs', {
    method: 'PATCH',
    query: { id: `eq.${validOperationId}`, department_id: `eq.${validDepartmentId}` },
    body: { ...changes, updated_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The department operation could not be updated.')
  return rows[0]
}

export async function deleteDepartmentOperation(departmentId, operationId, actorId) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const validOperationId = validateUuid(operationId, 'Operation ID')
  const membership = await requireDepartmentMember(validDepartmentId, actorId)
  const operation = await getDepartmentOperation(validDepartmentId, validOperationId)
  if (!operation) throw new HttpError(404, 'That department operation could not be found.')
  if (
    operation.created_by !== actorId
    && !['head', 'senior_pastor'].includes(membership.position)
  ) {
    throw new HttpError(403, 'Only the creator or a department Head can delete this operation.')
  }
  const response = await supabaseRestRequest('department_operation_logs', {
    method: 'DELETE',
    query: { id: `eq.${validOperationId}`, department_id: `eq.${validDepartmentId}` },
  })
  if (!response.ok) {
    console.error('Department operation deletion failed with status:', response.status)
    throw new HttpError(502, 'The department operation could not be deleted.')
  }
  return { deleted: true }
}

export async function createWorkerAffiliationRequest(profileId, departmentId, actorId) {
  const validProfileId = validateUuid(profileId, 'Member ID')
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const profileResponse = await supabaseRestRequest('user_profiles', {
    query: {
      select: 'id,role,status',
      id: `eq.${validProfileId}`,
      limit: '1',
    },
  })
  const profiles = await readRows(profileResponse, 'The worker profile could not be verified.')
  if (!profiles[0]) throw new HttpError(404, 'That worker could not be found.')
  if (profiles[0].role !== 'worker' || profiles[0].status !== 'active') {
    throw new HttpError(409, 'Only active workers can request department affiliation.')
  }

  const departmentResponse = await supabaseRestRequest('departments', {
    query: { select: 'id', id: `eq.${validDepartmentId}`, limit: '1' },
  })
  if (!(await readRows(departmentResponse, 'The selected department could not be verified.'))[0]) {
    throw new HttpError(404, 'The selected department could not be found.')
  }

  const membership = await getMembership(validDepartmentId, validProfileId)
  if (membership) throw new HttpError(409, 'This worker is already affiliated with that department.')

  const existingResponse = await supabaseRestRequest('department_affiliation_requests', {
    query: {
      select: 'id,status',
      department_id: `eq.${validDepartmentId}`,
      profile_id: `eq.${validProfileId}`,
      status: 'eq.pending',
      limit: '1',
    },
  })
  const existing = (await readRows(existingResponse, 'The affiliation request could not be checked.'))[0]
  if (existing) return { id: existing.id, status: 'pending', alreadyPending: true }

  const response = await supabaseRestRequest('department_affiliation_requests', {
    method: 'POST',
    body: {
      department_id: validDepartmentId,
      profile_id: validProfileId,
      requested_by: actorId,
    },
    prefer: 'return=representation',
  })
  const requests = await readRows(response, 'The department affiliation request could not be submitted.')
  return { id: requests[0].id, status: requests[0].status, alreadyPending: false }
}

export async function reviewWorkerAffiliationRequest(requestId, decision, actorId) {
  const validRequestId = validateUuid(requestId, 'Request ID')
  if (!['approved', 'rejected'].includes(decision)) {
    throw new HttpError(400, 'Choose approve or reject for this affiliation request.')
  }
  const requestResponse = await supabaseRestRequest('department_affiliation_requests', {
    query: {
      select: 'id,department_id,profile_id',
      id: `eq.${validRequestId}`,
      status: 'eq.pending',
      limit: '1',
    },
  })
  const requests = await readRows(requestResponse, 'The affiliation request could not be loaded.')
  const affiliation = requests[0]
  if (!affiliation) throw new HttpError(404, 'This department request is no longer pending.')
  await requireDepartmentHead(affiliation.department_id, actorId)

  const response = await supabaseRestRequest('rpc/review_department_affiliation', {
    method: 'POST',
    body: {
      p_actor_id: actorId,
      p_request_id: validRequestId,
      p_decision: decision,
    },
  })
  if (!response.ok) {
    console.error('Department affiliation review failed with status:', response.status)
    throw new HttpError(response.status === 404 ? 404 : 502, 'The department request could not be reviewed.')
  }
  const result = await response.json()
  await dispatchPushNotification([affiliation.profile_id], {
    title: 'Department request update',
    body: decision === 'approved'
      ? 'Your request to join a department was approved.'
      : 'Your request to join a department was declined.',
    url: '/app/workers/',
    tag: `department-request-${validRequestId}`,
  })
  return result
}

export async function updateManagedDepartmentMember(departmentId, profileId, position, actorId) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const validProfileId = validateUuid(profileId, 'Member ID')
  if (![
    'member',
    'assistant',
    'executive',
    'assistant_pastor',
    'deacon',
    'deaconess',
    'secretary',
    'financial_secretary',
    'treasurer',
  ].includes(position)) {
    throw new HttpError(400, 'Choose a valid department member position.')
  }
  await requireDepartmentHead(validDepartmentId, actorId)
  const membership = await getMembership(validDepartmentId, validProfileId)
  if (!membership) throw new HttpError(404, 'That member is not in this department.')
  if (['head', 'senior_pastor'].includes(membership.position)) {
    throw new HttpError(403, 'Only an administrator can change the department head.')
  }

  const response = await supabaseRestRequest('department_memberships', {
    method: 'PATCH',
    query: { department_id: `eq.${validDepartmentId}`, profile_id: `eq.${validProfileId}` },
    body: { position },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The department position could not be updated.')
  await dispatchPushNotification([validProfileId], {
    title: 'Daystar department update',
    body: 'Your role in a parish department has been updated.',
    url: '/app/',
    tag: `department-role-${validDepartmentId}`,
  })
  return rows[0]
}

export async function removeManagedDepartmentMember(departmentId, profileId, actorId) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const validProfileId = validateUuid(profileId, 'Member ID')
  await requireDepartmentHead(validDepartmentId, actorId)
  const membership = await getMembership(validDepartmentId, validProfileId)
  if (!membership) throw new HttpError(404, 'That member is not in this department.')
  if (['head', 'senior_pastor'].includes(membership.position)) {
    throw new HttpError(403, 'Only an administrator can remove a department head.')
  }

  const response = await supabaseRestRequest('department_memberships', {
    method: 'DELETE',
    query: { department_id: `eq.${validDepartmentId}`, profile_id: `eq.${validProfileId}` },
  })
  if (!response.ok) {
    console.error('Department member removal failed with status:', response.status)
    throw new HttpError(502, 'The department member could not be removed.')
  }
  return { removed: true }
}
