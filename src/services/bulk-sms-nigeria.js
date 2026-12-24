import { HttpError } from '../utils/http.js'

const productionEndpoint = 'https://www.bulksmsnigeria.com/api/v2/sms'
const sandboxEndpoint = 'https://www.bulksmsnigeria.com/api/sandbox/v2/sms'

function bulkSmsNigeriaConfig() {
  const missing = ['BULKSMSNIGERIA_API_TOKEN', 'BULKSMSNIGERIA_SENDER_ID']
    .filter((name) => !process.env[name]?.trim())
  if (missing.length) return { configured: false, missing }

  const configuredSenderId = process.env.BULKSMSNIGERIA_SENDER_ID.trim()
  const senderId = /^daystar$/i.test(configuredSenderId) ? 'rccgdaystar' : configuredSenderId
  if (senderId.length < 3 || senderId.length > 11) {
    throw new HttpError(503, 'BulkSMS Nigeria configuration is invalid. BULKSMSNIGERIA_SENDER_ID must be 3 to 11 characters.')
  }

  const sandboxSetting = process.env.BULKSMSNIGERIA_SANDBOX?.trim().toLowerCase()
  if (sandboxSetting && !['true', 'false'].includes(sandboxSetting)) {
    throw new HttpError(503, 'BulkSMS Nigeria configuration is invalid. Set BULKSMSNIGERIA_SANDBOX to true or false.')
  }

  return {
    configured: true,
    missing: [],
    apiToken: process.env.BULKSMSNIGERIA_API_TOKEN.trim(),
    senderId,
    endpoint: sandboxSetting === 'true' ? sandboxEndpoint : productionEndpoint,
  }
}

export function getBulkSmsNigeriaStatus() {
  const config = bulkSmsNigeriaConfig()
  return { configured: config.configured, missing: config.missing }
}

export function normalizeBulkSmsNigeriaPhone(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'A valid mobile number is required.')
  let digits = value.replace(/\D/g, '')
  if (digits.startsWith('0') && digits.length === 11) digits = `234${digits.slice(1)}`
  if (!/^[1-9]\d{7,14}$/.test(digits)) {
    throw new HttpError(400, 'The mobile number must include a valid international country code.')
  }
  return digits
}

function validateSmsMessage(message) {
  if (typeof message !== 'string' || !message.trim() || message.length > 480) {
    throw new HttpError(400, 'SMS text must be between 1 and 480 characters.')
  }
  return message.trim()
}

async function submitSms(config, recipients, message) {
  let response
  try {
    response = await fetch(config.endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.apiToken}`,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: config.senderId,
        to: recipients,
        body: message,
        gateway: 'corporate',
      }),
    })
  } catch (error) {
    console.error('BulkSMS Nigeria request failed:', error)
    throw new HttpError(502, 'The SMS provider could not be reached. Please try again.')
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new HttpError(502, 'The SMS provider returned an invalid response.')
  }
  if (!response.ok || result?.status !== 'success' || typeof result.data?.message_id !== 'string') {
    console.error('BulkSMS Nigeria request was not accepted with status/code:', response.status, result?.code || 'unknown')
    throw new HttpError(502, 'The SMS provider did not accept the message. Check the API token, sender ID, and wallet balance.')
  }
  const expectedRecipients = Array.isArray(recipients) ? recipients.length : 1
  const providerRecipientCount = result.data.recipients_count
  if (!Number.isInteger(providerRecipientCount) && expectedRecipients > 1) {
    throw new HttpError(502, 'The SMS provider did not confirm the recipient count. Check its delivery report before retrying.')
  }
  const recipientCount = Number.isInteger(providerRecipientCount)
    ? providerRecipientCount
    : expectedRecipients
  if (recipientCount < 0 || recipientCount > expectedRecipients) {
    throw new HttpError(502, 'The SMS provider returned an invalid recipient count.')
  }
  return { messageId: result.data.message_id, recipientCount, status: 'accepted' }
}

export async function sendBulkSmsNigeria(phone, message) {
  const config = bulkSmsNigeriaConfig()
  if (!config.configured) {
    throw new HttpError(503, `SMS sending is unavailable. Configure ${config.missing.join(', ')} in the backend environment.`)
  }
  const to = normalizeBulkSmsNigeriaPhone(phone)
  const result = await submitSms(config, to, validateSmsMessage(message))
  return { messageId: result.messageId, status: result.status }
}

export async function sendBulkSmsNigeriaBatch(phones, message) {
  const config = bulkSmsNigeriaConfig()
  if (!config.configured) {
    throw new HttpError(503, `SMS sending is unavailable. Configure ${config.missing.join(', ')} in the backend environment.`)
  }
  if (!Array.isArray(phones) || !phones.length) {
    throw new HttpError(400, 'Choose at least one valid SMS recipient.')
  }
  const recipients = [...new Set(phones.map(normalizeBulkSmsNigeriaPhone))]
  return submitSms(config, recipients, validateSmsMessage(message))
}
