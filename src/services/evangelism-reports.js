import { HttpError } from '../utils/http.js'
import { getBirthdayEmailDate } from './birthday-email.js'
import { sendBulkSmsNigeria } from './bulk-sms-nigeria.js'
import {
  validateEvangelismReport,
  validateEvangelismReportReview,
  validateReportWeekStart,
} from '../validators/evangelism.js'
import { validateUuid } from '../validators/admin.js'
import { supabaseRestRequest } from './supabase.js'

const pageSize = 1000

async function readRows(response, message) {
  if (!response.ok) {
    let responseError
    try {
      responseError = await response.clone().json()
    } catch {
      responseError = null
    }
    if (responseError?.code === '42P01') {
      throw new HttpError(503, 'Evangelism reporting is not set up yet. Apply the department operations database migration.')
    }
    if (responseError?.code === '42703' && String(responseError.message).includes('sms_opt_in')) {
      throw new HttpError(503, 'SMS preferences are not available yet. Apply the birthday SMS database migration.')
    }
    console.error('Evangelism report database request failed with status:', response.status)
    throw new HttpError(502, message)
  }
  try {
    const rows = await response.json()
    if (!Array.isArray(rows)) throw new Error('Invalid report response')
    return rows
  } catch {
    throw new HttpError(502, message)
  }
}

async function readAllRows(table, query, message) {
  const allRows = []
  for (let start = 0; ; start += pageSize) {
    const response = await supabaseRestRequest(table, {
      query,
      range: `${start}-${start + pageSize - 1}`,
    })
    const rows = await readRows(response, message)
    allRows.push(...rows)
    if (rows.length < pageSize) return allRows
  }
}

function dateFromParts(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day))
}

function dateKey(date) {
  return date.toISOString().slice(0, 10)
}

export function getReportWeekRange(date = new Date()) {
  const today = getBirthdayEmailDate(date)
  const [year, month, day] = today.split('-').map(Number)
  const dateValue = dateFromParts(year, month, day)
  const daysSinceMonday = (dateValue.getUTCDay() + 6) % 7
  const start = new Date(dateValue)
  start.setUTCDate(start.getUTCDate() - daysSinceMonday)
  const end = new Date(start)
  end.setUTCDate(end.getUTCDate() + 6)
  return { today, weekStart: dateKey(start), weekEnd: dateKey(end) }
}

export async function getWorkerEvangelismReport(profileId, date = new Date()) {
  const { today, weekStart, weekEnd } = getReportWeekRange(date)
  const response = await supabaseRestRequest('evangelism_reports', {
    query: {
      select: 'id,week_start,no_activity,outreach_date,location,people_contacted,first_time_decisions,follow_ups,notes,status,admin_note,submitted_at,updated_at',
      profile_id: `eq.${profileId}`,
      week_start: `eq.${weekStart}`,
      limit: '1',
    },
  })
  const report = (await readRows(response, 'Your weekly Evangelism report could not be loaded.'))[0] || null
  return { today, weekStart, weekEnd, report }
}

export async function saveWorkerEvangelismReport(body, profileId, date = new Date()) {
  const { today, weekStart, weekEnd } = getReportWeekRange(date)
  const report = validateEvangelismReport(body, weekStart, weekEnd, today)
  const response = await supabaseRestRequest('evangelism_reports', {
    method: 'POST',
    query: { on_conflict: 'profile_id,week_start' },
    body: {
      profile_id: profileId,
      week_start: weekStart,
      ...report,
      status: 'submitted',
      admin_note: '',
      reviewed_by: null,
      reviewed_at: null,
      submitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readRows(response, 'Your weekly Evangelism report could not be saved.')
  return rows[0]
}

export async function listAdminEvangelismReports(weekInput, date = new Date()) {
  const current = getReportWeekRange(date)
  const weekStart = weekInput ? validateReportWeekStart(weekInput) : current.weekStart
  if (weekStart > current.weekStart) throw new HttpError(400, 'You cannot review a future report week.')
  const workerQuery = {
      select: 'id,display_name,phone,email,worker_id',
      role: 'eq.worker',
      status: 'eq.active',
      order: 'display_name.asc',
    }
  const reportQuery = {
      select: 'id,profile_id,week_start,no_activity,outreach_date,location,people_contacted,first_time_decisions,follow_ups,notes,status,admin_note,submitted_at,updated_at,profile:user_profiles!evangelism_reports_profile_id_fkey(id,display_name,phone,email,worker_id)',
      week_start: `eq.${weekStart}`,
      order: 'submitted_at.desc',
    }
  const [workers, reports] = await Promise.all([
    readAllRows('user_profiles', workerQuery, 'Active workers could not be loaded for report review.'),
    readAllRows('evangelism_reports', reportQuery, 'Evangelism reports could not be loaded.'),
  ])
  const reportsByWorker = new Map(reports.map((report) => [report.profile_id, report]))
  const reportWorkers = new Set(workers.map((worker) => worker.id))
  const existingWorkerIds = new Set(reports.map((report) => report.profile_id))
  const orphanedReports = reports.filter((report) => !reportWorkers.has(report.profile_id))
  return {
    weekStart,
    weekEnd: dateKey(new Date(dateFromParts(
      Number(weekStart.slice(0, 4)),
      Number(weekStart.slice(5, 7)),
      Number(weekStart.slice(8, 10)),
    ).getTime() + 6 * 24 * 60 * 60 * 1000)),
    reports: [
      ...workers.map((worker) => ({
        worker,
        report: reportsByWorker.get(worker.id) || null,
      })),
      ...orphanedReports.map((report) => ({
        worker: report.profile || {
          id: report.profile_id,
          display_name: 'Former worker',
          phone: null,
          email: null,
          worker_id: null,
        },
        report,
      })),
    ],
    orphanedReports,
    missingCount: workers.filter((worker) => !existingWorkerIds.has(worker.id)).length,
  }
}

export async function reviewAdminEvangelismReport(reportId, body, adminId) {
  const validReportId = validateUuid(reportId, 'Report ID')
  const review = validateEvangelismReportReview(body)
  const response = await supabaseRestRequest('evangelism_reports', {
    method: 'PATCH',
    query: { id: `eq.${validReportId}` },
    body: {
      ...review,
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    prefer: 'return=representation',
  })
  const rows = await readRows(response, 'The Evangelism report could not be updated.')
  if (!rows[0]) throw new HttpError(404, 'The Evangelism report could not be found.')
  return rows[0]
}

export async function sendWorkerReportSms(profileId, body) {
  const validProfileId = validateUuid(profileId, 'Worker ID')
  const message = typeof body?.message === 'string' ? body.message.trim() : ''
  if (!message || message.length > 480) {
    throw new HttpError(400, 'SMS text must be between 1 and 480 characters.')
  }
  const response = await supabaseRestRequest('user_profiles', {
    query: {
      select: 'phone,role,status,sms_opt_in',
      id: `eq.${validProfileId}`,
      limit: '1',
    },
  })
  const profile = (await readRows(response, 'The worker contact could not be loaded.'))[0]
  if (!profile || profile.role !== 'worker' || profile.status !== 'active') {
    throw new HttpError(404, 'This active worker could not be found.')
  }
  if (!profile.phone) throw new HttpError(409, 'This worker has no mobile number on file.')
  if (profile.sms_opt_in !== true) throw new HttpError(409, 'This worker has not opted in to parish SMS messages.')
  const result = await sendBulkSmsNigeria(profile.phone, message)
  return { status: result.status }
}
