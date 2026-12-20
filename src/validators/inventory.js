import { HttpError } from '../utils/http.js'
import { validateUuid } from './admin.js'

function requiredText(value, field, maxLength) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, `${field} is required.`)
  }
  const text = value.trim()
  if (text.length > maxLength) {
    throw new HttpError(400, `${field} must be ${maxLength} characters or fewer.`)
  }
  return text
}

function nonNegativeNumber(value, field) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) {
    throw new HttpError(400, `${field} must be zero or greater.`)
  }
  return number
}

export function validateInventoryItem(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Inventory item details are required.')
  }
  return {
    name: requiredText(body.name, 'Item name', 120),
    category: requiredText(body.category, 'Category', 80),
    unit: requiredText(body.unit, 'Unit', 40),
    quantity: nonNegativeNumber(body.quantity, 'Quantity'),
    reorder_level: nonNegativeNumber(body.reorderLevel, 'Reorder level'),
  }
}

export function validateInventoryUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Inventory update details are required.')
  }
  return {
    item_id: validateUuid(body.itemId, 'Inventory item ID'),
    quantity: nonNegativeNumber(body.quantity, 'Quantity'),
    reason: requiredText(body.reason, 'Reason', 500),
  }
}

export function validateInventoryRequisition(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Requisition details are required.')
  }
  return {
    item_id: validateUuid(body.itemId, 'Inventory item ID'),
    quantity: nonNegativeNumber(body.quantity, 'Quantity'),
    reason: requiredText(body.reason, 'Reason', 500),
  }
}

export function validateInventoryReview(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Review details are required.')
  }
  if (!['approved', 'rejected'].includes(body.status)) {
    throw new HttpError(400, 'Choose approved or rejected.')
  }
  return {
    status: body.status,
    comment: requiredText(body.comment, 'Review comment', 500),
  }
}

export function validateFinanceEntry(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Finance entry details are required.')
  }
  if (!['income', 'expense'].includes(body.type)) {
    throw new HttpError(400, 'Choose income or expense.')
  }
  const entryDate = typeof body.entryDate === 'string' ? body.entryDate : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
    throw new HttpError(400, 'Enter a valid entry date.')
  }
  return {
    type: body.type,
    amount: nonNegativeNumber(body.amount, 'Amount'),
    category: requiredText(body.category, 'Category', 80),
    description: requiredText(body.description, 'Description', 500),
    entry_date: entryDate,
  }
}

export function validateFinanceRange(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Report period details are required.')
  }
  const start = typeof body.startDate === 'string' ? body.startDate : ''
  const end = typeof body.endDate === 'string' ? body.endDate : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    throw new HttpError(400, 'Enter valid report start and end dates.')
  }
  if (start > end) {
    throw new HttpError(400, 'The report start date must be before the end date.')
  }
  return { startDate: start, endDate: end }
}
