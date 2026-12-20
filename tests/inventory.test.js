import assert from 'node:assert/strict'
import test from 'node:test'
import {
  validateFinanceEntry,
  validateFinanceRange,
  validateInventoryItem,
  validateInventoryReview,
  validateInventoryUpdate,
} from '../src/validators/inventory.js'

test('inventory validators accept supported request values', () => {
  assert.deepEqual(
    validateInventoryItem({
      name: 'Chairs',
      category: 'Furniture',
      unit: 'pieces',
      quantity: '25',
      reorderLevel: '5',
    }),
    {
      name: 'Chairs',
      category: 'Furniture',
      unit: 'pieces',
      quantity: 25,
      reorder_level: 5,
    },
  )
  assert.equal(
    validateInventoryUpdate({
      itemId: 'cce7f63b-b76b-4c72-8b10-aeb54aab402d',
      quantity: '30',
      reason: 'Physical count completed',
    }).quantity,
    30,
  )
})

test('inventory review and finance validators require safe values', () => {
  assert.deepEqual(
    validateInventoryReview({ status: 'approved', comment: 'Verified and approved.' }),
    { status: 'approved', comment: 'Verified and approved.' },
  )
  assert.throws(
    () => validateInventoryReview({ status: 'approved', comment: '' }),
    /Review comment is required/,
  )
  assert.equal(
    validateFinanceEntry({
      type: 'income',
      amount: '125000',
      category: 'Offering',
      description: 'Sunday offering',
      entryDate: '2026-12-20',
    }).amount,
    125000,
  )
  assert.deepEqual(
    validateFinanceRange({ startDate: '2026-12-01', endDate: '2026-12-20' }),
    { startDate: '2026-12-01', endDate: '2026-12-20' },
  )
})
