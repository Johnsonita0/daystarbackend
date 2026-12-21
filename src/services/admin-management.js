import { randomBytes, randomUUID } from 'node:crypto'
import { HttpError } from '../utils/http.js'
import {
  validateContentPost,
  validateContentStatus,
  validateDepartment,
  validateDepartmentPosition,
  validateLiveStream,
  validateMemberAccount,
  validateMemberImport,
  validateMemberApplication,
  validateMemberApplicationDecision,
  validateMemberUpdate,
  validateParishAd,
  validateSermonUpload,
  validateUuid,
} from '../validators/admin.js'
import {
  getSupabaseConfig,
  supabaseAuthAdminRequest,
  supabaseRestRequest,
  supabaseStorageRequest,
} from './supabase.js'
import { sendChurchEmail } from './transactional-email.js'
import { createPasswordSetupLink } from './password-setup.js'
import { dispatchPushNotification, dispatchPushNotificationToAll } from './push-notifications.js'
import { validateNewPassword } from '../validators/auth.js'
import { setAdminLockPin } from './lock-screen.js'
import { sendBulkSmsNigeria } from './bulk-sms-nigeria.js'
import { isAdminRole } from '../utils/roles.js'

const profileFields = 'id,display_name,phone,email,worker_id,avatar_url,birth_date,role,status,must_change_password,created_at,updated_at'
const publicContentTypes = new Set(['sermon', 'sunday_school', 'devotional', 'announcement'])
const sermonMediaBucket = 'sermon-media'
const landingMediaBucket = 'landing-media'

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

async function responseHasMissingColumn(response, column) {
  if (response.status !== 400) return false
  try {
    const error = await response.clone().json()
    return error.code === '42703' && String(error.message).includes(column)
  } catch {
    return false
  }
}

function rowsToMembers(rows) {
  return rows.map((row) => ({
    id: row.id,
    displayName: row.display_name,
    phone: row.phone,
    email: row.email,
    workerId: row.worker_id,
    avatarUrl: row.avatar_url,
    birthDate: row.birth_date,
    role: row.role,
    status: row.status,
    mustChangePassword: row.must_change_password === true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }))
}

async function addMemberPresence(rows) {
  const members = rowsToMembers(rows)
  if (!members.length) return members

  const response = await supabaseRestRequest('member_activity_sessions', {
    query: {
      select: 'profile_id,ended_at,last_seen_at',
      profile_id: `in.(${members.map((member) => member.id).join(',')})`,
      order: 'last_seen_at.desc',
      limit: '1000',
    },
  })
  const sessions = await readRows(response, 'Member activity status could not be loaded.')
  const latestByProfile = new Map()
  for (const session of sessions) {
    if (!latestByProfile.has(session.profile_id)) {
      latestByProfile.set(session.profile_id, session)
    }
  }

  const now = Date.now()
  return members.map((member) => {
    const latest = latestByProfile.get(member.id)
    const lastSeenAt = latest?.last_seen_at || null
    return {
      ...member,
      isOnline: Boolean(
        latest
        && !latest.ended_at
        && lastSeenAt
        && now - new Date(lastSeenAt).getTime() < 2 * 60 * 1000,
      ),
      lastSeenAt,
    }
  })
}

function createTemporaryPassword() {
  return `${randomBytes(7).toString('base64url').slice(0, 9)}A1!`
}

async function sendAccountWelcomeEmail(member) {
  if (!member.email) return { sent: false, reason: 'email_not_available' }
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return { sent: false, reason: 'email_not_configured' }
  }
  try {
    const setupUrl = await createPasswordSetupLink(member.id)
    return await sendChurchEmail({
      to: member.email,
      subject: 'Your Daystar Connect account is ready',
      preheader: 'Your RCCG Daystar Parish account has been created.',
      title: 'Welcome to Daystar Connect',
      paragraphs: [
        `Hello ${member.displayName},`,
        'Your Daystar Connect account is ready. Use the secure button below to choose your personal password.',
        `This one-time setup link expires in 3 days. Sign in with ${member.workerId ? `your worker ID (${member.workerId})` : 'your email address'} or the phone number on your account.`,
        'Your temporary password remains available until you choose a new password. Your administrator will share it privately; it is not included in this email.',
      ],
      buttonUrl: setupUrl,
      buttonLabel: 'Set your password',
    })
  } catch (error) {
    console.error('New-account email notification failed:', error)
    return { sent: false, reason: 'delivery_failed' }
  }
}

async function responseJson(response, message) {
  try {
    return await response.json()
  } catch {
    throw new HttpError(502, message)
  }
}

async function deleteAuthUser(userId) {
  const response = await supabaseAuthAdminRequest(`users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  })
  if (!response.ok) {
    console.error('Supabase Auth user cleanup failed with status:', response.status)
  }
}

async function createProvisionedMember(account) {
  const authPhone = /^\+[1-9]\d{7,14}$/.test(account.phone || '') ? account.phone : null
  if (!account.email && !authPhone) {
    throw new HttpError(400, 'An email address or phone number with its country code is required to activate the account.')
  }
  const temporaryPassword = createTemporaryPassword()
  const createResponse = await supabaseAuthAdminRequest('users', {
    body: {
      ...(account.email ? { email: account.email, email_confirm: true } : {}),
      ...(authPhone ? { phone: authPhone, phone_confirm: true } : {}),
      password: temporaryPassword,
      user_metadata: {
        display_name: account.display_name,
        full_name: account.display_name,
      },
    },
  })

  if (!createResponse.ok) {
    if ([409, 422].includes(createResponse.status)) {
      throw new HttpError(409, 'An account already uses that email address or phone number.')
    }
    console.error('Supabase Auth account creation failed with status:', createResponse.status)
    throw new HttpError(502, 'The member account could not be created.')
  }

  const authData = await responseJson(createResponse, 'The member account could not be created.')
  const authUser = authData.user || authData
  if (!authUser.id) throw new HttpError(502, 'Supabase returned an invalid member account.')

  try {
    const profileResponse = await supabaseRestRequest('user_profiles', {
      method: 'PATCH',
      query: { id: `eq.${authUser.id}` },
      body: {
        display_name: account.display_name,
        email: account.email,
        phone: account.phone,
        role: account.role,
        status: 'active',
        must_change_password: true,
        sms_opt_in: true,
        updated_at: new Date().toISOString(),
      },
      prefer: 'return=representation',
    })
    const rows = await readRows(profileResponse, 'The member account profile could not be activated.')
    if (!rows[0]) throw new HttpError(502, 'The new member profile could not be activated.')
    const member = rowsToMembers(rows)[0]
    const emailNotification = await sendAccountWelcomeEmail(member)
    let smsNotification = { sent: false, reason: 'phone_not_available' }
    if (member.phone) {
      try {
        const loginName = member.workerId || member.email || member.phone
        await sendBulkSmsNigeria(
          member.phone,
          `Welcome to RCCG Daystar Parish. Username: ${loginName}. Temporary password: ${temporaryPassword}. Login: ${process.env.SITE_URL || 'https://www.rccgdaystar.com.ng'}/app/signin. Change your password after sign-in.`,
        )
        smsNotification = { sent: true, reason: '' }
      } catch (error) {
        console.error('New-member welcome SMS failed:', error)
        smsNotification = { sent: false, reason: error.message }
      }
    }
    return { member, temporaryPassword, emailNotification, smsNotification }
  } catch (error) {
    try {
      await deleteAuthUser(authUser.id)
    } catch (cleanupError) {
      console.error('Supabase Auth account cleanup failed:', cleanupError)
    }
    throw error
  }
}

async function updateApplicationStatus(id, expectedStatus, changes) {
  const response = await supabaseRestRequest('member_applications', {
    method: 'PATCH',
    query: { id: `eq.${id}`, status: `eq.${expectedStatus}` },
    body: changes,
    prefer: 'return=representation',
  })
  return readRows(response, 'The membership application could not be updated.')
}

async function resetApplicationForRetry(id) {
  try {
    const rows = await updateApplicationStatus(id, 'processing', {
      status: 'pending_review',
      reviewed_by: null,
    })
    if (!rows[0]) {
      console.error('Membership application could not be returned to the review queue.')
    }
  } catch (error) {
    console.error('Membership application recovery failed:', error)
  }
}

export async function createMemberApplication(body) {
  const application = validateMemberApplication(body)
  const response = await supabaseRestRequest('member_applications', {
    method: 'POST',
    body: application,
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'Your membership application could not be submitted.')
  return { id: rows[0].id, status: rows[0].status }
}

export async function listMemberApplications() {
  const response = await supabaseRestRequest('member_applications', {
    query: {
      select: 'id,display_name,email,phone,message,status,created_at',
      status: 'eq.pending_review',
      order: 'created_at.asc',
      limit: '100',
    },
  })
  return readRows(response, 'Membership applications could not be loaded.')
}

export async function createAdminMember(body) {
  return createProvisionedMember(validateMemberAccount(body))
}

export async function importAdminMembers(body) {
  const rows = validateMemberImport(body)
  const results = []
  let stopAfterCurrentRow = false

  for (const row of rows) {
    if (row.error) {
      results.push({ rowNumber: row.rowNumber, status: 'failed', error: row.error })
      continue
    }
    if (stopAfterCurrentRow) {
      results.push({
        rowNumber: row.rowNumber,
        status: 'not_attempted',
        error: 'Not attempted because account creation stopped after a service error.',
      })
      continue
    }

    try {
      const provisioned = await createProvisionedMember(row.account)
      results.push({
        rowNumber: row.rowNumber,
        status: 'created',
        member: provisioned.member,
        temporaryPassword: provisioned.temporaryPassword,
        emailNotification: provisioned.emailNotification,
        smsNotification: provisioned.smsNotification,
      })
    } catch (error) {
      const isClientError = error instanceof HttpError && error.statusCode < 500
      if (!isClientError) {
        console.error('Member CSV import stopped after an account creation error:', error)
        stopAfterCurrentRow = true
      }
      results.push({
        rowNumber: row.rowNumber,
        status: 'failed',
        error: error instanceof HttpError
          ? error.message
          : 'Account creation failed because of a server error.',
      })
    }
  }

  const createdCount = results.filter((result) => result.status === 'created').length
  return {
    createdCount,
    failedCount: results.length - createdCount,
    results,
  }
}

export async function reviewMemberApplication(applicationId, body, actorId) {
  const id = validateUuid(applicationId, 'Application ID')
  const { decision, role } = validateMemberApplicationDecision(body)

  if (decision === 'reject') {
    const rows = await updateApplicationStatus(id, 'pending_review', {
      status: 'rejected',
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString(),
    })
    if (!rows[0]) throw new HttpError(409, 'That application is no longer waiting for review.')
    return { application: rows[0], account: null }
  }

  const claimRows = await updateApplicationStatus(id, 'pending_review', {
    status: 'processing',
    reviewed_by: actorId,
  })
  const application = claimRows[0]
  if (!application) throw new HttpError(409, 'That application is no longer waiting for review.')

  let provisioned
  try {
    provisioned = await createProvisionedMember({
      display_name: application.display_name,
      email: application.email,
      phone: application.phone,
      role,
    })
    const rows = await updateApplicationStatus(id, 'processing', {
      status: 'approved',
      auth_user_id: provisioned.member.id,
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString(),
    })
    if (!rows[0]) throw new HttpError(409, 'The application status changed before activation completed.')
    return {
      application: rows[0],
      account: provisioned.member,
      temporaryPassword: provisioned.temporaryPassword,
      emailNotification: provisioned.emailNotification,
      smsNotification: provisioned.smsNotification,
    }
  } catch (error) {
    if (provisioned?.member?.id) {
      try {
        await deleteAuthUser(provisioned.member.id)
      } catch (cleanupError) {
        console.error('Supabase Auth account rollback failed:', cleanupError)
      }
    }
    await resetApplicationForRetry(id)
    throw error
  }
}

export async function createSermonUploadUrl(body) {
  const file = validateSermonUpload(body)
  const { url, anonKey } = getSupabaseConfig({ requireAnonKey: true })
  const mediaPath = `${randomUUID()}${file.extension}`
  const storagePath = `/${sermonMediaBucket}/${mediaPath}`
  const response = await supabaseStorageRequest(`/object/upload/sign${storagePath}`)
  if (!response.ok) {
    console.error('Supabase signed upload URL request failed with status:', response.status)
    throw new HttpError(502, 'A sermon upload link could not be created.')
  }
  const signedData = await responseJson(response, 'A sermon upload link could not be created.')
  if (typeof signedData.url !== 'string') {
    throw new HttpError(502, 'Supabase returned an invalid sermon upload link.')
  }

  return {
    uploadUrl: new URL(signedData.url.replace(/^\/+/, ''), `${url}/storage/v1/`).toString(),
    mediaPath,
    mediaType: file.mediaType,
    mediaMimeType: file.mimeType,
    publicApiKey: anonKey,
    publicUrl: `${url}/storage/v1/object/public/${sermonMediaBucket}/${mediaPath}`,
  }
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
    status: 'neq.pending',
    order: 'created_at.desc',
    limit: String(limit),
  }

  if (!term) {
    const response = await supabaseRestRequest('user_profiles', { query: baseQuery })
    return addMemberPresence(await readRows(response, 'Members could not be loaded.'))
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
    supabaseRestRequest('user_profiles', {
      query: { ...baseQuery, worker_id: `ilike.${encodedTerm}` },
    }),
  ])
  const resultSets = await Promise.all(responses.map((response) =>
    readRows(response, 'Member search could not be completed.'),
  ))
  const uniqueRows = new Map()
  for (const row of resultSets.flat()) uniqueRows.set(row.id, row)
  return addMemberPresence([...uniqueRows.values()].slice(0, limit))
}

export async function updateAdminMember(profileId, body, actorId) {
  const id = validateUuid(profileId, 'Member ID')
  const changes = validateMemberUpdate(body)
  const existingResponse = await supabaseRestRequest('user_profiles', {
    query: { select: 'id,role,status,must_change_password,worker_id', id: `eq.${id}`, limit: '1' },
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

  const isPromotion = existing.role !== 'worker' && changes.role === 'worker'
  const response = await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    body: isPromotion
      ? { ...changes, must_change_password: true }
      : changes,
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The member profile could not be updated.')
  if (!rows[0]) throw new HttpError(404, 'That member could not be found.')
  const member = rowsToMembers(rows)[0]
  if (!isPromotion) return { member, temporaryPassword: null }

  const temporaryPassword = createTemporaryPassword()
  try {
    const authResponse = await supabaseAuthAdminRequest(`users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: { password: temporaryPassword },
    })
    if (!authResponse.ok) {
      console.error('Worker account password reset failed with status:', authResponse.status)
      throw new HttpError(502, 'The member role could not be changed because a temporary worker password could not be set.')
    }
  } catch (error) {
    try {
      const rollbackResponse = await supabaseRestRequest('user_profiles', {
        method: 'PATCH',
        query: { id: `eq.${id}` },
        body: {
          role: existing.role,
          status: existing.status,
          must_change_password: existing.must_change_password,
          worker_id: existing.worker_id,
          updated_at: new Date().toISOString(),
        },
        prefer: 'return=minimal',
      })
      if (!rollbackResponse.ok) {
        console.error('Worker promotion rollback failed with status:', rollbackResponse.status)
      }
    } catch (rollbackError) {
      console.error('Worker promotion rollback failed:', rollbackError)
    }
    throw error
  }

  return {
    member,
    temporaryPassword,
    emailNotification: await sendAccountWelcomeEmail(member),
    smsNotification: member.phone ? await (async () => {
      try {
        await sendBulkSmsNigeria(
          member.phone,
          `Welcome to RCCG Daystar Parish. Username: ${member.workerId || member.email || member.phone}. Temporary password: ${temporaryPassword}. Login: ${process.env.SITE_URL || 'https://www.rccgdaystar.com.ng'}/app/signin.`,
        )
        return { sent: true, reason: '' }
      } catch (error) {
        return { sent: false, reason: error.message }
      }
    })() : { sent: false, reason: 'phone_not_available' },
  }
}

async function getManageableMember(profileId, actorId) {
  const id = validateUuid(profileId, 'Member ID')
  const response = await supabaseRestRequest('user_profiles', {
    query: { select: 'id,role,must_change_password', id: `eq.${id}`, limit: '1' },
  })
  const rows = await readRows(response, 'The member profile could not be loaded.')
  const member = rows[0]
  if (!member) throw new HttpError(404, 'That member could not be found.')
  if (id === actorId) throw new HttpError(403, 'You cannot change your own administrator account.')
  if (member.role === 'admin') throw new HttpError(403, 'Administrator access cannot be changed here.')
  return { id, member }
}

async function restorePasswordChangeRequirement(profileId, required) {
  try {
    const response = await supabaseRestRequest('user_profiles', {
      method: 'PATCH',
      query: { id: `eq.${profileId}` },
      body: { must_change_password: required, updated_at: new Date().toISOString() },
      prefer: 'return=minimal',
    })
    if (!response.ok) {
      console.error('Member password setup flag rollback failed with status:', response.status)
    }
  } catch (error) {
    console.error('Member password setup flag rollback failed:', error)
  }
}

export async function setAdminMemberPassword(profileId, body, actorId) {
  const password = validateNewPassword(body?.password)
  const { id, member } = await getManageableMember(profileId, actorId)

  const profileResponse = await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    body: { must_change_password: true, updated_at: new Date().toISOString() },
    prefer: 'return=representation',
  })
  const profileRows = await readRows(profileResponse, 'The member password could not be updated.')
  if (!profileRows[0]) throw new HttpError(404, 'That member could not be found.')

  let authResponse
  try {
    authResponse = await supabaseAuthAdminRequest(`users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: { password },
    })
  } catch (error) {
    await restorePasswordChangeRequirement(id, member.must_change_password === true)
    throw error
  }
  if (!authResponse.ok) {
    console.error('Admin member password update failed with status:', authResponse.status)
    await restorePasswordChangeRequirement(id, member.must_change_password === true)
    throw new HttpError(502, 'The member password could not be updated.')
  }

  return { updated: true, mustChangePassword: true }
}

export async function generateAdminMemberTemporaryPassword(profileId, actorId) {
  const temporaryPassword = createTemporaryPassword()
  const result = await setAdminMemberPassword(profileId, { password: temporaryPassword }, actorId)
  const { member } = await getManageableMember(profileId, actorId)
  return {
    updated: result.updated,
    mustChangePassword: result.mustChangePassword,
    temporaryPassword,
    member,
  }
}

export async function setAdminMemberPin(profileId, body, actorId) {
  const { id } = await getManageableMember(profileId, actorId)
  return setAdminLockPin(id, body?.pin)
}

export async function listAdminDepartments() {
  const queryDepartments = (includeMenuItems) => supabaseRestRequest('departments', {
    query: {
      select: `id,name,description,${includeMenuItems ? 'menu_items,' : ''}created_at,members:department_memberships(id,position,profile:user_profiles(id,display_name,email,role,status))`,
      order: 'name.asc',
    },
  })
  let includeMenuItems = true
  let response = await queryDepartments(includeMenuItems)
  if (await responseHasMissingColumn(response, 'menu_items')) {
    console.error('Department operations menu column is missing; apply the department operations migration.')
    includeMenuItems = false
    response = await queryDepartments(includeMenuItems)
  }
  const rows = await readRows(response, 'Departments could not be loaded.')
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    menuItems: includeMenuItems ? row.menu_items || [] : [],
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

export async function updateAdminDepartment(departmentId, body) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const department = validateDepartment(body)
  const response = await supabaseRestRequest('departments', {
    method: 'PATCH',
    query: { id: `eq.${validDepartmentId}` },
    body: department,
    prefer: 'return=representation',
  })
  if (await responseHasMissingColumn(response, 'menu_items')) {
    throw new HttpError(503, 'Department menus are not set up yet. Apply the department operations database migration.')
  }
  const rows = await readRows(response, 'The department could not be updated.')
  if (!rows[0]) throw new HttpError(404, 'The department could not be found.')
  return rows[0]
}

export async function assignDepartmentMember(departmentId, profileId, body) {
  const validDepartmentId = validateUuid(departmentId, 'Department ID')
  const validProfileId = validateUuid(profileId, 'Member ID')
  const position = validateDepartmentPosition(body.position)
  const profileResponse = await supabaseRestRequest('user_profiles', {
    query: { select: 'id,status,role', id: `eq.${validProfileId}`, limit: '1' },
  })
  const profileRows = await readRows(profileResponse, 'The member profile could not be verified.')
  if (!profileRows[0]) throw new HttpError(404, 'That member could not be found.')
  if (profileRows[0].status !== 'active') {
    throw new HttpError(409, 'Only active members can be assigned to a department.')
  }
  const departmentResponse = await supabaseRestRequest('departments', {
    query: { select: 'id,name', id: `eq.${validDepartmentId}`, limit: '1' },
  })
  const departmentRows = await readRows(departmentResponse, 'The department could not be verified.')
  if (!departmentRows[0]) throw new HttpError(404, 'That department could not be found.')
  const isPastoralDepartment = departmentRows[0].name?.trim().toLowerCase() === 'pastoral team'
  if (
    isPastoralDepartment
    && position !== 'member'
    && profileRows[0].role !== 'pastoral_team'
  ) {
    throw new HttpError(403, 'Pastoral team positions require a pastoral team account.')
  }
  if (!isPastoralDepartment && profileRows[0].role === 'member' && position !== 'member') {
    throw new HttpError(403, 'Member accounts can only be assigned as department members.')
  }
  const response = await supabaseRestRequest('rpc/assign_department_member', {
    method: 'POST',
    body: {
      p_department_id: validDepartmentId,
      p_profile_id: validProfileId,
      p_position: position,
    },
  })
  const rows = await readRows(response, 'The department assignment could not be saved.')
  await dispatchPushNotification([validProfileId], {
    title: 'Daystar department update',
    body: 'You have been added to a parish department.',
    url: '/app/',
    tag: `department-assignment-${validDepartmentId}`,
  })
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
      select: 'id,content_type,title,body,scripture_reference,media_type,media_source,media_url,media_path,media_mime_type,status,created_at,updated_at,published_at',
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
      select: 'id,content_type,title,body,scripture_reference,media_type,media_source,media_url,media_path,media_mime_type,published_at',
      content_type: `eq.${contentType}`,
      status: 'eq.published',
      order: 'published_at.desc',
      limit: '50',
    },
  })
  const rows = await readRows(response, 'Published parish content could not be loaded.')
  return rows.map((row) => {
    if (row.media_source === 'google_drive' && row.media_url) {
      const id = row.media_url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)?.[1]
      return {
        ...row,
        media_embed_url: id ? `https://drive.google.com/file/d/${id}/preview` : null,
        media_download_url: id
          ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`
          : null,
      }
    }
    if (row.media_source === 'supabase' && row.media_url && row.media_type !== 'image') {
      const downloadUrl = new URL(row.media_url)
      downloadUrl.searchParams.set('download', 'true')
      return {
        ...row,
        media_embed_url: null,
        media_download_url: downloadUrl.toString(),
      }
    }
    return { ...row, media_embed_url: null, media_download_url: null }
  })
}

export async function createAdminContent(body, actorId) {
  const content = validateContentPost(body)
  if (content.media_source === 'supabase') {
    const { url } = getSupabaseConfig()
    const bucket = content.media_type === 'image' ? landingMediaBucket : sermonMediaBucket
    content.media_url = `${url}/storage/v1/object/public/${bucket}/${content.media_path}`
  }
  const response = await supabaseRestRequest('parish_content', {
    method: 'POST',
    body: { ...content, created_by: actorId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The parish content could not be published.')
  if (rows[0]?.content_type === 'announcement' && rows[0]?.status === 'published') {
    await dispatchPushNotificationToAll({
      title: 'New parish announcement',
      body: rows[0].title,
      url: '/app/',
      tag: `announcement-${rows[0].id}`,
    })
  }
  return rows[0]
}

export async function updateAdminContent(contentId, body) {
  const id = validateUuid(contentId, 'Content ID')
  const content = validateContentPost(body)
  const existingResponse = await supabaseRestRequest('parish_content', {
    query: { select: 'id,content_type,status', id: `eq.${id}`, limit: '1' },
  })
  const existingRows = await readRows(existingResponse, 'The parish content could not be loaded.')
  const existing = existingRows[0]
  if (!existing) throw new HttpError(404, 'That content could not be found.')
  if (existing.content_type !== content.content_type) {
    throw new HttpError(400, 'The parish content type cannot be changed.')
  }
  if (content.media_source === 'supabase') {
    const { url } = getSupabaseConfig()
    const bucket = content.media_type === 'image' ? landingMediaBucket : sermonMediaBucket
    content.media_url = `${url}/storage/v1/object/public/${bucket}/${content.media_path}`
  }
  const response = await supabaseRestRequest('parish_content', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    body: {
      ...content,
      updated_at: new Date().toISOString(),
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The parish content could not be updated.')
  if (!rows[0]) throw new HttpError(404, 'That content could not be found.')
  if (
    existing.content_type === 'announcement'
    && existing.status !== 'published'
    && content.status === 'published'
  ) {
    await dispatchPushNotificationToAll({
      title: 'New parish announcement',
      body: rows[0].title,
      url: '/app/',
      tag: `announcement-${rows[0].id}`,
    })
  }
  return rows[0]
}

export async function deleteAdminContent(contentId) {
  const id = validateUuid(contentId, 'Content ID')
  const existingResponse = await supabaseRestRequest('parish_content', {
    query: { select: 'id', id: `eq.${id}`, limit: '1' },
  })
  const existingRows = await readRows(existingResponse, 'The parish content could not be loaded.')
  if (!existingRows[0]) throw new HttpError(404, 'That content could not be found.')
  const response = await supabaseRestRequest('parish_content', {
    method: 'DELETE',
    query: { id: `eq.${id}` },
  })
  if (!response.ok) {
    console.error('Parish content deletion failed with status:', response.status)
    throw new HttpError(502, 'The parish content could not be deleted.')
  }
  return { deleted: true }
}

export async function updateAdminContentStatus(contentId, status) {
  const id = validateUuid(contentId, 'Content ID')
  const nextStatus = validateContentStatus(status)
  const existingResponse = await supabaseRestRequest('parish_content', {
    query: { select: 'id,content_type,status', id: `eq.${id}`, limit: '1' },
  })
  const existingRows = await readRows(existingResponse, 'The parish content could not be loaded.')
  if (!existingRows[0]) throw new HttpError(404, 'That content could not be found.')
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
  if (
    existingRows[0].content_type === 'announcement'
    && existingRows[0].status !== 'published'
    && nextStatus === 'published'
  ) {
    await dispatchPushNotificationToAll({
      title: 'New parish announcement',
      body: rows[0].title,
      url: '/app/',
      tag: `announcement-${rows[0].id}`,
    })
  }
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
  const previousSettings = stream.is_live ? await getStreamSettings() : null
  const response = await supabaseRestRequest('live_stream_settings', {
    method: 'POST',
    query: { on_conflict: 'id' },
    body: { id: 1, ...stream, updated_by: actorId, updated_at: new Date().toISOString() },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'The livestream settings could not be saved.')
  let notificationResult = null
  if (stream.is_live && !previousSettings?.is_live) {
    notificationResult = await dispatchPushNotificationToAll({
      title: 'Daystar is live',
      body: stream.title || 'Join the live parish service now.',
      url: '/app/',
      tag: 'daystar-live-service',
    })
  }
  return { ...createStreamView(rows[0]), ...(notificationResult ? { notificationResult } : {}) }
}

export async function stopLiveStream(actor) {
  if (actor.mustChangePassword) {
    throw new HttpError(403, 'Set a new password before accessing your Daystar workspace.')
  }
  if (!isAdminRole(actor.role)) {
    if (!['member', 'worker'].includes(actor.role)) {
      throw new HttpError(403, 'You do not have permission to stop the live stream.')
    }
    const membershipResponse = await supabaseRestRequest('department_memberships', {
      query: {
        select: 'position,department:departments(name)',
        profile_id: `eq.${actor.id}`,
        position: 'eq.head',
      },
    })
    const memberships = await readRows(membershipResponse, 'Your stream controls could not be checked.')
    const canStop = memberships.some(({ department }) => /\b(media|technical)\b/i.test(department?.name || ''))
    if (!canStop) throw new HttpError(403, 'Only administrators and Media or Technical department Heads can stop the live stream.')
  }

  const settings = await getStreamSettings()
  if (!settings) return null
  return updateAdminLiveStream({
    title: settings.title,
    platform: settings.platform,
    streamUrl: settings.stream_url,
    isLive: false,
  }, actor.id)
}
