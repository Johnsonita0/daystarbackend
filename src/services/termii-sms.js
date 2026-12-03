import { HttpError } from '../utils/http.js'

function termiiConfig() {
  const missing = ['TERMII_API_KEY', 'TERMII_BASE_URL', 'TERMII_SENDER_ID']
    .filter((name) => !process.env[name])
  if (missing.length) {
    return { configured: false, missing }
  }

  let baseUrl
  try {
    baseUrl = new URL(process.env.TERMII_BASE_URL)
  } catch {
    throw new HttpError(503, 'Termii SMS configuration is invalid. Check TERMII_BASE_URL.')
  }
  if (baseUrl.protocol !== 'https:' || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
    throw new HttpError(503, 'Termii SMS configuration is invalid. TERMII_BASE_URL must be a secure base URL.')
  }
  if (process.env.TERMII_SENDER_ID.trim().length < 3 || process.env.TERMII_SENDER_ID.trim().length > 11) {
    throw new HttpError(503, 'Termii SMS configuration is invalid. TERMII_SENDER_ID must be 3 to 11 characters.')
  }

  return {
    configured: true,
    missing: [],
    apiKey: process.env.TERMII_API_KEY,
    baseUrl: baseUrl.toString().replace(/\/$/, ''),
    senderId: process.env.TERMII_SENDER_ID.trim(),
  }
}

export function getTermiiSmsStatus() {
  const config = termiiConfig()
  return { configured: config.configured, missing: config.missing }
}

export function normalizeTermiiPhone(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'A valid mobile number is required.')
  let digits = value.replace(/\D/g, '')
  if (digits.startsWith('0') && digits.length === 11) digits = `234${digits.slice(1)}`
  if (!/^[1-9]\d{7,14}$/.test(digits)) {
    throw new HttpError(400, 'The mobile number must include a valid international country code.')
  }
  return digits
}

export async function sendTermiiSms(phone, message) {
  const config = termiiConfig()
  if (!config.configured) {
    throw new HttpError(503, `SMS sending is unavailable. Configure ${config.missing.join(', ')} in the backend environment.`)
  }
  if (typeof message !== 'string' || !message.trim() || message.length > 480) {
    throw new HttpError(400, 'SMS text must be between 1 and 480 characters.')
  }
  const to = normalizeTermiiPhone(phone)
  let response
  try {
    response = await fetch(`${config.baseUrl}/api/sms/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        api_key: config.apiKey,
        to,
        from: config.senderId,
        sms: message.trim(),
        type: 'plain',
        channel: 'generic',
      }),
    })
  } catch (error) {
    console.error('Termii SMS request failed:', error)
    throw new HttpError(502, 'The SMS provider could not be reached. Please try again.')
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new HttpError(502, 'The SMS provider returned an invalid response.')
  }
  if (!response.ok || typeof result.message_id !== 'string') {
    console.error('Termii SMS request was not accepted with status:', response.status)
    throw new HttpError(502, 'The SMS provider did not accept the message. Check the sender ID and SMS account.')
  }
  return { messageId: result.message_id, status: 'accepted' }
}
