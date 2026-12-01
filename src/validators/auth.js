import { HttpError } from '../utils/http.js'

function normalizePhone(identifier) {
  let phone = identifier.replace(/[\s().-]/g, '')
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new HttpError(400, 'Enter a phone number with its country code, or use your email address.')
  }
  return phone
}

export function validateLoginCredentials(body) {
  const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''

  if (!identifier) throw new HttpError(400, 'Enter your email address or phone number.')
  if (!password || password.length > 256) throw new HttpError(400, 'Enter your password.')

  if (identifier.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) {
      throw new HttpError(400, 'Enter a valid email address.')
    }
    return { email: identifier.toLowerCase(), password }
  }

  return { phone: normalizePhone(identifier), password }
}
