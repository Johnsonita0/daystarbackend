import assert from 'node:assert/strict'
import test from 'node:test'
import { getBirthdayEmailDate, isCronAuthorized } from '../src/services/birthday-email.js'

test('birthday email date follows Africa/Lagos midnight', () => {
  assert.equal(getBirthdayEmailDate(new Date('2026-03-30T22:59:59.000Z')), '2026-03-30')
  assert.equal(getBirthdayEmailDate(new Date('2026-03-30T23:00:00.000Z')), '2026-03-31')
})

test('cron authorization requires a matching bearer secret', () => {
  assert.equal(isCronAuthorized('Bearer test-secret', 'test-secret'), true)
  assert.equal(isCronAuthorized('Bearer wrong-secret', 'test-secret'), false)
  assert.equal(isCronAuthorized('test-secret', 'test-secret'), false)
  assert.equal(isCronAuthorized('Bearer test-secret', ''), false)
})
