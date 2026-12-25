import { HttpError } from '../utils/http.js'
import {
  getBulkSmsNigeriaStatus,
  normalizeBulkSmsNigeriaPhone,
  sendBulkSmsNigeriaBatch,
} from './bulk-sms-nigeria.js'
import { supabaseRestRequest } from './supabase.js'

const pageSize = 1000

async function readRows(response) {
  if (!response.ok) {
    if (response.status === 400) {
      let databaseError
      try {
        databaseError = await response.clone().json()
      } catch {
        databaseError = null
      }
      if (databaseError?.code === '42703' && String(databaseError.message).includes('sms_opt_in')) {
        throw new HttpError(503, 'User SMS preferences are unavailable. Apply the birthday SMS database migration first.')
      }
    }
    console.error('Bulk SMS recipient lookup failed with status:', response.status)
    throw new HttpError(502, 'The SMS audience could not be loaded.')
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid SMS audience')
    return rows
  } catch {
    throw new HttpError(502, 'The SMS audience returned an invalid response.')
  }
}

async function listSmsUsers() {
  const users = []
  for (let start = 0; ; start += pageSize) {
    const response = await supabaseRestRequest('user_profiles', {
      query: {
        select: 'id,display_name,phone,role,status,sms_opt_in',
        order: 'id.asc',
      },
      range: `${start}-${start + pageSize - 1}`,
    })
    const rows = await readRows(response)
    users.push(...rows)
    if (rows.length < pageSize) return users
  }
}

function getEligibleAudience(users) {
  const phones = new Set()
  const recipients = []
  let optedInCount = 0
  let missingPhoneCount = 0
  let invalidPhoneCount = 0
  let duplicatePhoneCount = 0

  for (const user of users) {
    if (user.sms_opt_in === false) continue
    optedInCount += 1
    if (typeof user.phone !== 'string' || !user.phone.trim()) {
      missingPhoneCount += 1
      continue
    }
    let phone
    try {
      phone = normalizeBulkSmsNigeriaPhone(user.phone)
    } catch (error) {
      if (!(error instanceof HttpError) || error.statusCode !== 400) throw error
      invalidPhoneCount += 1
      continue
    }
    if (phones.has(phone)) {
      duplicatePhoneCount += 1
      continue
    }
    phones.add(phone)
    recipients.push({
      id: user.id,
      displayName: typeof user.display_name === 'string' && user.display_name.trim()
        ? user.display_name.trim()
        : 'User',
      phone: user.phone.trim(),
      role: typeof user.role === 'string' ? user.role : 'unknown',
      status: typeof user.status === 'string' ? user.status : 'unknown',
      normalizedPhone: phone,
    })
  }

  return {
    phones: recipients.map(({ normalizedPhone }) => normalizedPhone),
    recipients,
    optedInCount,
    missingPhoneCount,
    invalidPhoneCount,
    duplicatePhoneCount,
  }
}

export async function getBulkSmsPreview() {
  const users = await listSmsUsers()
  const provider = getBulkSmsNigeriaStatus()
  const audience = getEligibleAudience(users)
  return {
    smsConfigured: provider.configured,
    missingConfig: provider.missing,
    profileCount: users.length,
    optedInCount: audience.optedInCount,
    recipientCount: audience.phones.length,
    recipients: audience.recipients.map(({ id, displayName, phone, role, status }) => ({
      id,
      displayName,
      phone,
      role,
      status,
    })),
    missingPhoneCount: audience.missingPhoneCount,
    invalidPhoneCount: audience.invalidPhoneCount,
    duplicatePhoneCount: audience.duplicatePhoneCount,
  }
}

export async function sendBulkSmsToMembers({
  message,
  audienceMode = 'all',
  selectedRecipientIds = [],
  expectedRecipientCount,
}) {
  if (typeof message !== 'string' || !message.trim() || message.length > 480) {
    throw new HttpError(400, 'SMS text must be between 1 and 480 characters.')
  }
  if (!Number.isInteger(expectedRecipientCount) || expectedRecipientCount < 1) {
    throw new HttpError(400, 'Refresh the recipient count before sending a bulk SMS.')
  }
  if (!['all', 'selected'].includes(audienceMode)) {
    throw new HttpError(400, 'Choose all eligible users or a specific user audience.')
  }
  if (
    audienceMode === 'selected'
    && (!Array.isArray(selectedRecipientIds)
      || selectedRecipientIds.length === 0
      || selectedRecipientIds.some((id) => typeof id !== 'string' || !id.trim())
      || new Set(selectedRecipientIds).size !== selectedRecipientIds.length)
  ) {
    throw new HttpError(400, 'Select at least one eligible user before sending.')
  }

  const provider = getBulkSmsNigeriaStatus()
  if (!provider.configured) {
    throw new HttpError(503, `SMS sending is unavailable. Configure ${provider.missing.join(', ')} in the backend environment.`)
  }

  const audience = getEligibleAudience(await listSmsUsers())
  const selectedAudience = audienceMode === 'all'
    ? audience.recipients
    : audience.recipients.filter(({ id }) => selectedRecipientIds.includes(id))
  if (audienceMode === 'selected' && selectedAudience.length !== selectedRecipientIds.length) {
    throw new HttpError(409, 'One or more selected users are no longer eligible. Refresh the recipient list and try again.')
  }
  if (selectedAudience.length !== expectedRecipientCount) {
    throw new HttpError(409, 'The opted-in SMS recipient count changed. Refresh the recipient count and confirm again.')
  }

  const result = await sendBulkSmsNigeriaBatch(
    selectedAudience.map(({ normalizedPhone }) => normalizedPhone),
    message.trim(),
  )
  return {
    status: result.status,
    attemptedRecipientCount: selectedAudience.length,
    acceptedRecipientCount: result.recipientCount,
  }
}
