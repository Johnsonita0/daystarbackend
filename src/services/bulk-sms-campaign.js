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
        throw new HttpError(503, 'Member SMS preferences are unavailable. Apply the birthday SMS database migration first.')
      }
    }
    console.error('Bulk SMS recipient lookup failed with status:', response.status)
    throw new HttpError(502, 'The active member SMS audience could not be loaded.')
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid member SMS audience')
    return rows
  } catch {
    throw new HttpError(502, 'The active member SMS audience returned an invalid response.')
  }
}

async function listActiveMembers() {
  const members = []
  for (let start = 0; ; start += pageSize) {
    const response = await supabaseRestRequest('user_profiles', {
      query: {
        select: 'id,display_name,phone,sms_opt_in',
        role: 'eq.member',
        status: 'eq.active',
        order: 'id.asc',
      },
      range: `${start}-${start + pageSize - 1}`,
    })
    const rows = await readRows(response)
    members.push(...rows)
    if (rows.length < pageSize) return members
  }
}

function getEligibleAudience(members) {
  const phones = new Set()
  const recipients = []
  let optedInCount = 0
  let missingPhoneCount = 0
  let invalidPhoneCount = 0
  let duplicatePhoneCount = 0

  for (const member of members) {
    if (member.sms_opt_in !== true) continue
    optedInCount += 1
    if (typeof member.phone !== 'string' || !member.phone.trim()) {
      missingPhoneCount += 1
      continue
    }
    let phone
    try {
      phone = normalizeBulkSmsNigeriaPhone(member.phone)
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
      id: member.id,
      displayName: typeof member.display_name === 'string' && member.display_name.trim()
        ? member.display_name.trim()
        : 'Member',
      phone: member.phone.trim(),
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
  const members = await listActiveMembers()
  const provider = getBulkSmsNigeriaStatus()
  const audience = getEligibleAudience(members)
  return {
    smsConfigured: provider.configured,
    missingConfig: provider.missing,
    activeMemberCount: members.length,
    optedInCount: audience.optedInCount,
    recipientCount: audience.phones.length,
    recipients: audience.recipients.map(({ id, displayName, phone }) => ({ id, displayName, phone })),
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
    throw new HttpError(400, 'Choose all eligible members or a specific member audience.')
  }
  if (
    audienceMode === 'selected'
    && (!Array.isArray(selectedRecipientIds)
      || selectedRecipientIds.length === 0
      || selectedRecipientIds.some((id) => typeof id !== 'string' || !id.trim())
      || new Set(selectedRecipientIds).size !== selectedRecipientIds.length)
  ) {
    throw new HttpError(400, 'Select at least one eligible member before sending.')
  }

  const provider = getBulkSmsNigeriaStatus()
  if (!provider.configured) {
    throw new HttpError(503, `SMS sending is unavailable. Configure ${provider.missing.join(', ')} in the backend environment.`)
  }

  const audience = getEligibleAudience(await listActiveMembers())
  const selectedAudience = audienceMode === 'all'
    ? audience.recipients
    : audience.recipients.filter(({ id }) => selectedRecipientIds.includes(id))
  if (audienceMode === 'selected' && selectedAudience.length !== selectedRecipientIds.length) {
    throw new HttpError(409, 'One or more selected members are no longer eligible. Refresh the recipient list and try again.')
  }
  if (selectedAudience.length !== expectedRecipientCount) {
    throw new HttpError(409, 'The active opted-in member count changed. Refresh the recipient count and confirm again.')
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
