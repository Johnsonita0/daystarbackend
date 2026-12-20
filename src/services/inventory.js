import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'
import { sendChurchEmail } from './transactional-email.js'
import {
  validateFinanceEntry,
  validateFinanceRange,
  validateInventoryItem,
  validateInventoryRequisition,
  validateInventoryReview,
  validateInventoryUpdate,
} from '../validators/inventory.js'
import { validateUuid } from '../validators/admin.js'

async function readRows(response, message) {
  if (!response.ok) {
    console.error('Inventory or finance request failed with status:', response.status)
    throw new HttpError(response.status >= 400 && response.status < 500 ? response.status : 502, message)
  }
  try {
    return await response.json()
  } catch {
    throw new HttpError(502, message)
  }
}

function mapInventoryRequest(row) {
  return {
    id: row.id,
    itemId: row.item_id,
    itemName: row.item?.name || '',
    unit: row.item?.unit || '',
    quantity: Number(row.quantity),
    reason: row.reason,
    status: row.status,
    comment: row.comment,
    requestedBy: row.requested_by,
    reviewedBy: row.reviewed_by,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  }
}

export async function listInventory(user) {
  const userFilter = user.role === 'worker' ? { requested_by: `eq.${user.id}` } : {}
  const [itemsResponse, updatesResponse, requisitionsResponse] = await Promise.all([
    supabaseRestRequest('inventory_items', {
      query: { select: 'id,name,category,unit,quantity,reorder_level,updated_at', order: 'name.asc' },
    }),
    supabaseRestRequest('inventory_updates', {
      query: {
        select: 'id,item_id,quantity,reason,status,comment,requested_by,reviewed_by,created_at,reviewed_at,item:inventory_items(name,unit)',
        order: 'created_at.desc',
        ...userFilter,
      },
    }),
    supabaseRestRequest('inventory_requisitions', {
      query: {
        select: 'id,item_id,quantity,reason,status,comment,requested_by,reviewed_by,created_at,reviewed_at,item:inventory_items(name,unit)',
        order: 'created_at.desc',
        ...userFilter,
      },
    }),
  ])
  const [items, updates, requisitions] = await Promise.all([
    readRows(itemsResponse, 'Inventory items could not be loaded.'),
    readRows(updatesResponse, 'Inventory updates could not be loaded.'),
    readRows(requisitionsResponse, 'Requisition requests could not be loaded.'),
  ])
  return {
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit,
      quantity: Number(item.quantity),
      reorderLevel: Number(item.reorder_level),
      updatedAt: item.updated_at,
    })),
    updates: updates.map(mapInventoryRequest),
    requisitions: requisitions.map(mapInventoryRequest),
  }
}

export async function createInventoryItem(body, actorId) {
  const item = validateInventoryItem(body)
  const response = await supabaseRestRequest('inventory_items', {
    method: 'POST',
    body: { ...item, created_by: actorId, updated_by: actorId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The inventory item could not be created.')
  return rows[0]
}

export async function createInventoryUpdate(body, actorId) {
  const update = validateInventoryUpdate(body)
  const response = await supabaseRestRequest('inventory_updates', {
    method: 'POST',
    body: { ...update, requested_by: actorId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The inventory update could not be submitted.')
  return mapInventoryRequest(rows[0])
}

export async function createInventoryRequisition(body, actorId) {
  const requisition = validateInventoryRequisition(body)
  const response = await supabaseRestRequest('inventory_requisitions', {
    method: 'POST',
    body: { ...requisition, requested_by: actorId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The requisition request could not be submitted.')
  return mapInventoryRequest(rows[0])
}

async function reviewRequest(resource, requestId, body, actorId) {
  const id = validateUuid(requestId, 'Request ID')
  const review = validateInventoryReview(body)
  const existingResponse = await supabaseRestRequest(resource, {
    query: {
      select: 'id,item_id,quantity,status,requested_by',
      id: `eq.${id}`,
      limit: '1',
    },
  })
  const existingRows = await readRows(existingResponse, 'The request could not be loaded.')
  const existing = existingRows[0]
  if (!existing) throw new HttpError(404, 'The request could not be found.')
  if (existing.requested_by === actorId) {
    throw new HttpError(403, 'You cannot approve your own inventory request.')
  }
  if (existing.status !== 'pending') throw new HttpError(409, 'This request has already been reviewed.')

  const reviewResponse = await supabaseRestRequest(resource, {
    method: 'PATCH',
    query: { id: `eq.${id}`, status: 'eq.pending' },
    body: {
      status: review.status,
      comment: review.comment,
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString(),
    },
    prefer: 'return=representation',
  })
  const reviewedRows = await readRows(reviewResponse, 'The request could not be reviewed.')
  if (!reviewedRows[0]) throw new HttpError(409, 'This request has already been reviewed.')

  if (review.status === 'approved') {
    const itemResponse = await supabaseRestRequest('inventory_items', {
      query: { select: 'id,quantity', id: `eq.${existing.item_id}`, limit: '1' },
    })
    const itemRows = await readRows(itemResponse, 'The inventory item could not be loaded.')
    const item = itemRows[0]
    if (!item) throw new HttpError(404, 'The inventory item could not be found.')
    const nextQuantity = resource === 'inventory_updates'
      ? Number(existing.quantity)
      : Number(item.quantity) - Number(existing.quantity)
    if (nextQuantity < 0) throw new HttpError(409, 'The requested quantity exceeds available stock.')
    const itemUpdateResponse = await supabaseRestRequest('inventory_items', {
      method: 'PATCH',
      query: { id: `eq.${existing.item_id}` },
      body: { quantity: nextQuantity, updated_by: actorId, updated_at: new Date().toISOString() },
      prefer: 'return=minimal',
    })
    await readRows(itemUpdateResponse, 'The inventory quantity could not be updated.')
  }
  return reviewedRows[0]
}

export async function reviewInventoryUpdate(requestId, body, actorId) {
  return reviewRequest('inventory_updates', requestId, body, actorId)
}

export async function reviewInventoryRequisition(requestId, body, actorId) {
  return reviewRequest('inventory_requisitions', requestId, body, actorId)
}

export async function listFinanceEntries() {
  const response = await supabaseRestRequest('finance_entries', {
    query: { select: 'id,type,amount,category,description,entry_date,created_at', order: 'entry_date.desc' },
  })
  const rows = await readRows(response, 'Finance entries could not be loaded.')
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    amount: Number(row.amount),
    category: row.category,
    description: row.description,
    entryDate: row.entry_date,
    createdAt: row.created_at,
  }))
}

export async function createFinanceEntry(body, actorId) {
  const entry = validateFinanceEntry(body)
  const response = await supabaseRestRequest('finance_entries', {
    method: 'POST',
    body: { ...entry, created_by: actorId },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The finance entry could not be saved.')
  return rows[0]
}

export async function sendFinanceReport(body) {
  const range = validateFinanceRange(body)
  const entriesResponse = await supabaseRestRequest('finance_entries', {
    query: {
      select: 'type,amount,category,description,entry_date',
      entry_date: `gte.${range.startDate}`,
      order: 'entry_date.asc',
    },
  })
  const entries = await readRows(entriesResponse, 'The finance report could not be loaded.')
  const filtered = entries.filter((entry) => entry.entry_date <= range.endDate)
  const income = filtered.filter((entry) => entry.type === 'income').reduce((sum, entry) => sum + Number(entry.amount), 0)
  const expense = filtered.filter((entry) => entry.type === 'expense').reduce((sum, entry) => sum + Number(entry.amount), 0)
  const seniorResponse = await supabaseRestRequest('user_profiles', {
    query: { select: 'display_name,email', role: 'eq.admin', status: 'eq.active', order: 'created_at.asc', limit: '1' },
  })
  const seniorRows = await readRows(seniorResponse, 'The Senior Pastor contact could not be loaded.')
  const senior = seniorRows[0]
  if (!senior?.email) throw new HttpError(409, 'The Senior Pastor email address is not available.')
  return sendChurchEmail({
    to: senior.email,
    subject: `Daystar income and expense report — ${range.startDate} to ${range.endDate}`,
    preheader: 'The latest Daystar income and expense report is ready.',
    title: 'Income & expense report',
    paragraphs: [
      `Hello ${senior.display_name || 'Senior Pastor'},`,
      `Report period: ${range.startDate} to ${range.endDate}.`,
      `Total income: ₦${income.toLocaleString('en-NG', { minimumFractionDigits: 2 })}.`,
      `Total expenses: ₦${expense.toLocaleString('en-NG', { minimumFractionDigits: 2 })}.`,
      `Net balance: ₦${(income - expense).toLocaleString('en-NG', { minimumFractionDigits: 2 })}.`,
      'Open Daystar Connect to view the full report and export the branded Excel file.',
    ],
  })
}
