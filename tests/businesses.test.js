import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  listBusinesses,
  listPastoralContacts,
  saveLocalBusinessSubmission,
} from '../src/services/businesses.js'
import { validateBusinessSubmission } from '../src/validators/businesses.js'
import { HttpError } from '../src/utils/http.js'

test('valid business submissions are trimmed before saving', () => {
  assert.deepEqual(
    validateBusinessSubmission({
      name: '  Ada Styles  ',
      category: 'Fashion',
      description: '  Tailoring  ',
    }),
    {
      name: 'Ada Styles',
      category: 'Fashion',
      description: 'Tailoring',
    },
  )
})

test('unsupported categories and overlong descriptions are rejected', () => {
  assert.throws(
    () => validateBusinessSubmission({
      name: 'Ada Styles',
      category: 'Other',
      description: 'A'.repeat(301),
    }),
    (error) => error instanceof HttpError && error.statusCode === 400 && Boolean(error.details.fields.category),
  )
})

test('business directory filtering is applied by the backend service', async () => {
  const businesses = await listBusinesses({ search: 'cakes', category: 'Food' })
  assert.deepEqual(businesses.map((business) => business.name), ['Daily Bread'])
})

test('pastoral contacts use the assigned Senior Pastor phone', async () => {
  const originalFetch = globalThis.fetch
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  const responses = [
    [
      {
        position: 'senior_pastor',
        department: { name: 'Pastoral Team' },
        profile: {
          display_name: 'Sasona Olusola',
          phone: '08056148515',
          role: 'worker',
          status: 'active',
        },
      },
      {
        position: 'assistant_pastor',
        department: { name: 'Pastoral Team' },
        profile: {
          display_name: 'Assistant Pastor',
          phone: '08000000000',
          role: 'pastoral_team',
          status: 'active',
        },
      },
    ],
    [
      { display_name: 'admin', phone: null, role: 'admin' },
      { display_name: 'Assistant Pastor', phone: '08000000000', role: 'pastoral_team' },
    ],
  ]
  let requestIndex = 0
  globalThis.fetch = async () => {
    const body = responses[requestIndex]
    requestIndex += 1
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    const contacts = await listPastoralContacts()
    assert.deepEqual(contacts[0], {
      key: 'senior-pastor',
      title: 'Senior pastor',
      name: 'Sasona Olusola',
      phone: '08056148515',
    })
  } finally {
    globalThis.fetch = originalFetch
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})

test('concurrent local submissions are serialized without losing writes', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'daystar-business-submissions-'))
  const filePath = join(directory, 'submissions.json')
  t.after(() => rm(directory, { recursive: true, force: true }))
  await writeFile(filePath, '[]\n', 'utf8')

  await Promise.all(
    Array.from({ length: 25 }, (_, index) =>
      saveLocalBusinessSubmission({ id: `submission-${index}` }, filePath),
    ),
  )

  const submissions = JSON.parse(await readFile(filePath, 'utf8'))
  assert.equal(submissions.length, 25)
  assert.equal(new Set(submissions.map((submission) => submission.id)).size, 25)
})
