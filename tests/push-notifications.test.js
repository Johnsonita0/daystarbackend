import assert from 'node:assert/strict'
import test from 'node:test'
import { HttpError } from '../src/utils/http.js'
import {
  sendPushNotificationToAll,
  validatePushSubscription,
} from '../src/services/push-notifications.js'

const validSubscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/device-token',
  keys: {
    p256dh: 'A'.repeat(87),
    auth: 'B'.repeat(22),
  },
}

test('accepts a secure supported Web Push subscription', () => {
  assert.deepEqual(validatePushSubscription(validSubscription), {
    endpoint: validSubscription.endpoint,
    p256dh: validSubscription.keys.p256dh,
    auth: validSubscription.keys.auth,
  })
})

test('rejects insecure, unsupported, or malformed subscription endpoints and keys', () => {
  for (const subscription of [
    { ...validSubscription, endpoint: 'http://fcm.googleapis.com/fcm/send/token' },
    { ...validSubscription, endpoint: 'https://127.0.0.1/push' },
    { ...validSubscription, endpoint: 'https://fcm.googleapis.com:8443/fcm/send/token' },
    { ...validSubscription, keys: { p256dh: 'short', auth: 'short' } },
  ]) {
    assert.throws(() => validatePushSubscription(subscription), HttpError)
  }
})

test('skips broadcast database lookup when Web Push is not configured', async (t) => {
  const originalConfiguration = {
    publicKey: process.env.WEB_PUSH_PUBLIC_KEY,
    privateKey: process.env.WEB_PUSH_PRIVATE_KEY,
    subject: process.env.WEB_PUSH_SUBJECT,
  }
  delete process.env.WEB_PUSH_PUBLIC_KEY
  delete process.env.WEB_PUSH_PRIVATE_KEY
  delete process.env.WEB_PUSH_SUBJECT
  t.after(() => {
    for (const [name, value] of Object.entries({
      WEB_PUSH_PUBLIC_KEY: originalConfiguration.publicKey,
      WEB_PUSH_PRIVATE_KEY: originalConfiguration.privateKey,
      WEB_PUSH_SUBJECT: originalConfiguration.subject,
    })) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })

  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('A database request should not be made.')
  })
  t.mock.method(console, 'warn', () => {})

  assert.deepEqual(await sendPushNotificationToAll({ title: 'Test' }), { sent: 0 })
})
