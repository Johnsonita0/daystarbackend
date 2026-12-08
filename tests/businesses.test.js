import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { listBusinesses, saveLocalBusinessSubmission } from '../src/services/businesses.js'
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
