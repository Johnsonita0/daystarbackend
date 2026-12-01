import { HttpError } from '../utils/http.js'
import { supabaseRestRequest } from './supabase.js'

function paystackSecret() {
  const secret = process.env.PAYSTACK_SECRET_KEY
  if (!secret) throw new HttpError(503, 'Paystack account verification is not configured.')
  return secret
}

export function getOfferingSetupStatus() {
  return {
    verificationReady: Boolean(process.env.PAYSTACK_SECRET_KEY),
  }
}

async function paystackRequest(path) {
  let response
  try {
    response = await fetch(`https://api.paystack.co${path}`, {
      headers: {
        authorization: `Bearer ${paystackSecret()}`,
        'content-type': 'application/json',
      },
    })
  } catch {
    throw new HttpError(502, 'Paystack is temporarily unavailable.')
  }

  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload?.status) {
    throw new HttpError(502, payload?.message || 'Paystack could not verify the bank account.')
  }
  return payload
}

export async function listPaystackBanks() {
  const payload = await paystackRequest('/bank?country=nigeria')
  return (payload.data || [])
    .filter((bank) => bank.active)
    .map((bank) => ({ code: bank.code, name: bank.name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function resolvePaystackAccount({ bankCode, accountNumber }) {
  const code = String(bankCode || '').trim()
  const number = String(accountNumber || '').replace(/\D/g, '')
  if (!code || !/^\d{10}$/.test(number)) {
    throw new HttpError(400, 'Choose a bank and enter a valid 10-digit account number.')
  }
  const payload = await paystackRequest(
    `/bank/resolve?account_number=${encodeURIComponent(number)}&bank_code=${encodeURIComponent(code)}`,
  )
  return {
    accountNumber: payload.data.account_number,
    accountName: payload.data.account_name,
  }
}

function normalizedName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export async function listOfferingAccounts() {
  const response = await supabaseRestRequest('offering_accounts', {
    query: { select: 'id,label,bank_name,bank_code,account_number,account_name,sort_order', active: 'eq.true', order: 'sort_order.asc' },
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    if (payload?.code === 'PGRST205' || response.status === 404) {
      throw new HttpError(503, 'The Offering account database is not set up yet.')
    }
    throw new HttpError(502, 'Offering accounts could not be loaded.')
  }
  return response.json()
}

export async function listAdminOfferingAccounts() {
  const response = await supabaseRestRequest('offering_accounts', {
    query: { select: '*', order: 'sort_order.asc' },
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    if (payload?.code === 'PGRST205' || response.status === 404) {
      throw new HttpError(503, 'The Offering account database is not set up yet.')
    }
    throw new HttpError(502, 'Offering accounts could not be loaded.')
  }
  return response.json()
}

export async function saveOfferingAccount(body) {
  const label = String(body.label || '').trim()
  const bankCode = String(body.bankCode || '').trim()
  const accountNumber = String(body.accountNumber || '').replace(/\D/g, '')
  const accountName = String(body.accountName || '').trim()
  const active = body.active !== false

  if (label.length < 2 || label.length > 80) {
    throw new HttpError(400, 'Enter an offering label between 2 and 80 characters.')
  }
  if (!bankCode) throw new HttpError(400, 'Choose a bank.')
  if (String(body.bankName || '').trim().length < 2) {
    throw new HttpError(400, 'The selected bank name is missing.')
  }

  const resolved = await resolvePaystackAccount({ bankCode, accountNumber })
  if (!accountName || normalizedName(resolved.accountName) !== normalizedName(accountName)) {
    throw new HttpError(400, `The account name from Paystack is "${resolved.accountName}". The name must match exactly before it can be saved.`)
  }

  const record = {
    label,
    bank_name: body.bankName,
    bank_code: bankCode,
    account_number: resolved.accountNumber,
    account_name: resolved.accountName,
    active,
    verified: true,
  }

  const response = await supabaseRestRequest('offering_accounts', {
    method: 'POST',
    body: record,
    prefer: 'return=representation',
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    if (payload?.code === 'PGRST205' || response.status === 404) {
      throw new HttpError(503, 'The Offering account database is not set up yet.')
    }
    throw new HttpError(502, 'The offering account could not be saved.')
  }
  const [saved] = await response.json()
  return saved
}

export async function updateOfferingAccount(accountId, body) {
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) throw new HttpError(400, 'Invalid offering account.')
  if (Object.keys(body).length === 0) throw new HttpError(400, 'No changes were provided.')
  const updates = {}
  if ('label' in body) updates.label = String(body.label || '').trim()
  if ('active' in body) updates.active = Boolean(body.active)
  if ('sortOrder' in body) updates.sort_order = Number(body.sortOrder)
  if (updates.label && (updates.label.length < 2 || updates.label.length > 80)) {
    throw new HttpError(400, 'Enter an offering label between 2 and 80 characters.')
  }
  updates.updated_at = new Date().toISOString()
  const response = await supabaseRestRequest('offering_accounts', {
    method: 'PATCH',
    query: { id: `eq.${accountId}` },
    body: updates,
    prefer: 'return=representation',
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    if (payload?.code === 'PGRST205' || response.status === 404) {
      throw new HttpError(503, 'The Offering account database is not set up yet.')
    }
    throw new HttpError(502, 'The offering account could not be updated.')
  }
  const [saved] = await response.json()
  if (!saved) throw new HttpError(404, 'Offering account not found.')
  return saved
}
