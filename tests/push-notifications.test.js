import assert from 'node:assert/strict'
import test from 'node:test'
import { HttpError } from '../src/utils/http.js'
import { validatePushSubscription } from '../src/services/push-notifications.js'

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
