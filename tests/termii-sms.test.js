import assert from 'node:assert/strict'
import test from 'node:test'
import { getTermiiSmsStatus, normalizeTermiiPhone, sendTermiiSms } from '../src/services/termii-sms.js'

async function withTermiiEnvironment(environment, run) {
  const previous = {
    TERMII_API_KEY: process.env.TERMII_API_KEY,
    TERMII_BASE_URL: process.env.TERMII_BASE_URL,
    TERMII_SENDER_ID: process.env.TERMII_SENDER_ID,
  }
  for (const [key, value] of Object.entries(environment)) {
    if (value === null) delete process.env[key]
    else process.env[key] = value
  }
  try {
    await run()
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test('Termii status reports missing configuration names without exposing values', async () => {
  await withTermiiEnvironment({
    TERMII_API_KEY: null,
    TERMII_BASE_URL: null,
    TERMII_SENDER_ID: null,
  }, async () => {
    assert.deepEqual(getTermiiSmsStatus(), {
      configured: false,
      missing: ['TERMII_API_KEY', 'TERMII_BASE_URL', 'TERMII_SENDER_ID'],
    })
  })
})

test('Termii phone numbers are normalized to international digits', () => {
  assert.equal(normalizeTermiiPhone('+234 801 234 5678'), '2348012345678')
  assert.equal(normalizeTermiiPhone('08012345678'), '2348012345678')
  assert.throws(() => normalizeTermiiPhone('not a phone'), { statusCode: 400 })
})

test('Termii sends the recipient and text without leaking credentials', async (t) => {
  await withTermiiEnvironment({
    TERMII_API_KEY: 'test-secret-do-not-log',
    TERMII_BASE_URL: 'https://api.ng.termii.com',
    TERMII_SENDER_ID: 'Daystar',
  }, async () => {
    let requestBody
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(String(url), 'https://api.ng.termii.com/api/sms/send')
      requestBody = JSON.parse(options.body)
      return Response.json({ message_id: 'provider-id' })
    })

    const result = await sendTermiiSms('+2348012345678', 'Happy birthday Ada!')
    assert.deepEqual(result, { messageId: 'provider-id', status: 'accepted' })
    assert.deepEqual(requestBody, {
      api_key: 'test-secret-do-not-log',
      to: '2348012345678',
      from: 'Daystar',
      sms: 'Happy birthday Ada!',
      type: 'plain',
      channel: 'generic',
    })
  })
})
