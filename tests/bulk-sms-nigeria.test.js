import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getBulkSmsNigeriaStatus,
  normalizeBulkSmsNigeriaPhone,
  sendBulkSmsNigeriaBatch,
  sendBulkSmsNigeria,
} from '../src/services/bulk-sms-nigeria.js'

async function withBulkSmsNigeriaEnvironment(environment, run) {
  const names = [
    'BULKSMSNIGERIA_API_TOKEN',
    'BULKSMSNIGERIA_SENDER_ID',
    'BULKSMSNIGERIA_SANDBOX',
  ]
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]))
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

test('BulkSMS Nigeria status reports missing configuration names without values', async () => {
  await withBulkSmsNigeriaEnvironment({
    BULKSMSNIGERIA_API_TOKEN: null,
    BULKSMSNIGERIA_SENDER_ID: null,
    BULKSMSNIGERIA_SANDBOX: null,
  }, async () => {
    assert.deepEqual(getBulkSmsNigeriaStatus(), {
      configured: false,
      missing: ['BULKSMSNIGERIA_API_TOKEN', 'BULKSMSNIGERIA_SENDER_ID'],
    })
  })
})

test('BulkSMS Nigeria phone numbers are normalized to international digits', () => {
  assert.equal(normalizeBulkSmsNigeriaPhone('+234 801 234 5678'), '2348012345678')
  assert.equal(normalizeBulkSmsNigeriaPhone('08012345678'), '2348012345678')
  assert.throws(() => normalizeBulkSmsNigeriaPhone('not a phone'), { statusCode: 400 })
})

test('BulkSMS Nigeria sends production messages with bearer auth and a corporate route', async (t) => {
  await withBulkSmsNigeriaEnvironment({
    BULKSMSNIGERIA_API_TOKEN: 'test-secret-do-not-log',
    BULKSMSNIGERIA_SENDER_ID: 'Daystar',
    BULKSMSNIGERIA_SANDBOX: 'false',
  }, async () => {
    let requestBody
    let requestOptions
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(String(url), 'https://www.bulksmsnigeria.com/api/v2/sms')
      requestOptions = options
      requestBody = JSON.parse(options.body)
      return Response.json({
        status: 'success',
        code: 'BSNG-0000',
        data: { message_id: 'provider-id' },
      })
    })

    const result = await sendBulkSmsNigeria('+2348012345678', '  Happy birthday Ada!  ')
    assert.deepEqual(result, { messageId: 'provider-id', status: 'accepted' })
    assert.equal(requestOptions.headers.authorization, 'Bearer test-secret-do-not-log')
    assert.equal(requestOptions.headers.accept, 'application/json')
    assert.deepEqual(requestBody, {
      from: 'rccgdaystar',
      to: '2348012345678',
      body: 'Happy birthday Ada!',
      gateway: 'corporate',
    })
    assert.equal(JSON.stringify(requestBody).includes('test-secret-do-not-log'), false)
  })
})

test('BulkSMS Nigeria sandbox uses its simulated endpoint', async (t) => {
  await withBulkSmsNigeriaEnvironment({
    BULKSMSNIGERIA_API_TOKEN: 'test-sandbox-token',
    BULKSMSNIGERIA_SENDER_ID: 'Daystar',
    BULKSMSNIGERIA_SANDBOX: 'true',
  }, async () => {
    let requestUrl
    t.mock.method(globalThis, 'fetch', async (url) => {
      requestUrl = String(url)
      return Response.json({
        status: 'success',
        code: 'BSNG-0000',
        data: { message_id: 'sandbox-message-id', sandbox_mode: true },
      })
    })

    const result = await sendBulkSmsNigeria('08012345678', 'Test message')
    assert.equal(requestUrl, 'https://www.bulksmsnigeria.com/api/sandbox/v2/sms')
    assert.deepEqual(result, { messageId: 'sandbox-message-id', status: 'accepted' })
  })
})

test('BulkSMS Nigeria sends a deduplicated batch in one request', async (t) => {
  await withBulkSmsNigeriaEnvironment({
    BULKSMSNIGERIA_API_TOKEN: 'test-batch-token',
    BULKSMSNIGERIA_SENDER_ID: 'rccgdaystar',
    BULKSMSNIGERIA_SANDBOX: 'false',
  }, async () => {
    let requestBody
    t.mock.method(globalThis, 'fetch', async (_url, options) => {
      requestBody = JSON.parse(options.body)
      return Response.json({
        status: 'success',
        data: { message_id: 'batch-id', recipients_count: 2 },
      })
    })

    const result = await sendBulkSmsNigeriaBatch(
      ['08012345678', '+234 801 234 5678', '08098765432'],
      ' Parish update ',
    )

    assert.deepEqual(result, {
      messageId: 'batch-id',
      recipientCount: 2,
      status: 'accepted',
    })
    assert.deepEqual(requestBody, {
      from: 'rccgdaystar',
      to: ['2348012345678', '2348098765432'],
      body: 'Parish update',
      gateway: 'corporate',
    })
  })
})

test('BulkSMS Nigeria does not claim a batch was accepted without a recipient count', async (t) => {
  await withBulkSmsNigeriaEnvironment({
    BULKSMSNIGERIA_API_TOKEN: 'test-batch-token',
    BULKSMSNIGERIA_SENDER_ID: 'rccgdaystar',
    BULKSMSNIGERIA_SANDBOX: 'false',
  }, async () => {
    t.mock.method(globalThis, 'fetch', async () => Response.json({
      status: 'success',
      data: { message_id: 'uncounted-batch-id' },
    }))

    await assert.rejects(
      sendBulkSmsNigeriaBatch(['08012345678', '08098765432'], 'Parish update'),
      /did not confirm the recipient count/,
    )
  })
})

test('BulkSMS Nigeria rejects invalid sender configuration and unsuccessful responses', async (t) => {
  await withBulkSmsNigeriaEnvironment({
    BULKSMSNIGERIA_API_TOKEN: 'test-token',
    BULKSMSNIGERIA_SENDER_ID: 'TooLongSender',
    BULKSMSNIGERIA_SANDBOX: null,
  }, async () => {
    assert.throws(() => getBulkSmsNigeriaStatus(), /3 to 11 characters/)
    await assert.rejects(sendBulkSmsNigeriaBatch([], 'Test message'), {
      statusCode: 503,
    })
  })

  await withBulkSmsNigeriaEnvironment({
    BULKSMSNIGERIA_API_TOKEN: 'test-token',
    BULKSMSNIGERIA_SENDER_ID: 'Daystar',
    BULKSMSNIGERIA_SANDBOX: null,
  }, async () => {
    t.mock.method(globalThis, 'fetch', async () => Response.json({
      status: 'error',
      code: 'BSNG-2001',
      error: { message: 'Sender ID missing' },
    }, { status: 422 }))
    await assert.rejects(sendBulkSmsNigeria('08012345678', 'Test message'), {
      statusCode: 502,
    })
  })
})
