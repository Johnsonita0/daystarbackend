import assert from 'node:assert/strict'
import test from 'node:test'
import { replyToVisitorPlan } from '../src/services/landing-management.js'
import { HttpError } from '../src/utils/http.js'

test('visit planner reply surfaces missing email configuration and restores request status', async (t) => {
  const savedEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
  }
  process.env.SUPABASE_URL = 'https://daystar.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  delete process.env.RESEND_API_KEY
  delete process.env.RESEND_FROM_EMAIL
  const statuses = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    if (options?.method === 'GET') {
      return Response.json([{
        id: '123e4567-e89b-12d3-a456-426614174000',
        display_name: 'Ada Visitor',
        email: 'ada@example.com',
        status: 'new',
        reply_message: null,
        replied_by: null,
      }])
    }

    const body = JSON.parse(options.body)
    statuses.push(body.status)
    return Response.json([{
      id: '123e4567-e89b-12d3-a456-426614174000',
      status: body.status,
      reply_message: body.reply_message || null,
      replied_by: body.replied_by || null,
    }])
  })

  try {
    await assert.rejects(
      replyToVisitorPlan(
        '123e4567-e89b-12d3-a456-426614174000',
        { subject: 'Your visit', message: 'We look forward to welcoming you.' },
        '123e4567-e89b-12d3-a456-426614174001',
      ),
      (error) => error instanceof HttpError && error.statusCode === 503,
    )
    assert.deepEqual(statuses, ['replying', 'new'])
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
