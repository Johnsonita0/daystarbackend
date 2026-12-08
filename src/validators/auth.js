import { HttpError } from '../utils/http.js'

function normalizePhone(identifier) {
  let phone = identifier.replace(/[\s().-]/g, '')
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new HttpError(400, 'Enter a worker ID, email address, or phone number with its country code.')
  }
  return phone
}

function normalizeIdentifier(value) {
  const identifier = typeof value === 'string' ? value.trim() : ''
  if (!identifier) throw new HttpError(400, 'Enter your worker ID, email address, or phone number.')

  if (/^DSW-\d{6,}$/i.test(identifier)) {
    return { workerId: identifier.toUpperCase() }
  }

  if (identifier.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) {
      throw new HttpError(400, 'Enter a valid email address.')
    }
    return { email: identifier.toLowerCase() }
  }

  return { phone: normalizePhone(identifier) }
}

export function validateLoginCredentials(body) {
  const password = typeof body.password === 'string' ? body.password : ''
  if (!password || password.length > 256) throw new HttpError(400, 'Enter your password.')
  return { ...normalizeIdentifier(body.identifier), password }
}

export function validateSignInCodeRequest(body) {
  return normalizeIdentifier(body.identifier)
}

export function validateSignInCodeVerification(body) {
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Enter the six-digit sign-in code.')
  return { ...normalizeIdentifier(body.identifier), code }
}

export function validateLockPin(value) {
  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) {
    throw new HttpError(400, 'Enter a four-digit PIN.')
  }
  return value
}

export function validateNewPassword(value) {
  const password = typeof value === 'string' ? value : ''
  if (
    password.length < 6 ||
    password.length > 256 ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9\s]/.test(password)
  ) {
    throw new HttpError(400, 'Choose a new password with at least 6 characters and no more than 256 characters, including one uppercase letter, one number, and one special character.')
  }
  return password
}

export function validatePasswordChange(body) {
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : ''
  if (!currentPassword || currentPassword.length > 256) {
    throw new HttpError(400, 'Enter your current password.')
  }
  return { currentPassword, newPassword: validateNewPassword(newPassword) }
}

export function validatePasswordSetup(body) {
  const token = typeof body.token === 'string' ? body.token : ''
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : ''
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new HttpError(400, 'This password setup link is invalid, expired, or has already been used.')
  }
  return { token, newPassword: validateNewPassword(newPassword) }
}
