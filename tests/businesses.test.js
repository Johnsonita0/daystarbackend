import test from 'node:test'
import assert from 'node:assert/strict'
import { listBusinesses } from '../src/services/businesses.js'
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
