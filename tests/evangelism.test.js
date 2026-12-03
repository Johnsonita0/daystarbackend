import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getReportWeekRange,
  listAdminEvangelismReports,
} from '../src/services/evangelism-reports.js'
import {
  validateEvangelismReport,
  validateReportWeekStart,
} from '../src/validators/evangelism.js'

test('report week boundaries use the current Lagos date and Monday start', () => {
  assert.deepEqual(getReportWeekRange(new Date('2024-06-02T23:30:00.000Z')), {
    today: '2024-06-03',
    weekStart: '2024-06-03',
    weekEnd: '2024-06-09',
  })
})

test('no-activity reports save zero counts without requiring an outreach date', () => {
  assert.deepEqual(validateEvangelismReport({
    noActivity: true,
    notes: 'No outreach this week.',
  }, '2024-06-03', '2024-06-09', '2024-06-04'), {
    no_activity: true,
    outreach_date: null,
    location: '',
    people_contacted: 0,
    first_time_decisions: 0,
    follow_ups: 0,
    notes: 'No outreach this week.',
  })
})

test('reports reject future outreach dates and impossible decision counts', () => {
  const futureReport = {
    noActivity: false,
    outreachDate: '2024-06-05',
    location: 'Central district',
    peopleContacted: 4,
    firstTimeDecisions: 1,
    followUps: 2,
  }
  assert.throws(
    () => validateEvangelismReport(futureReport, '2024-06-03', '2024-06-09', '2024-06-04'),
    { statusCode: 400 },
  )

  assert.throws(
    () => validateEvangelismReport({
      ...futureReport,
      outreachDate: '2024-06-04',
      peopleContacted: 2,
      firstTimeDecisions: 3,
    }, '2024-06-03', '2024-06-09', '2024-06-04'),
    { statusCode: 400 },
  )
})

test('report week filter must be a Monday date', () => {
  assert.equal(validateReportWeekStart('2024-06-03'), '2024-06-03')
  assert.throws(() => validateReportWeekStart('2024-06-02'), { statusCode: 400 })
})

test('admin report query selects the worker relationship explicitly', async (t) => {
  const originalSupabaseUrl = process.env.SUPABASE_URL
  const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  const requestedUrls = []
  t.mock.method(globalThis, 'fetch', async (input) => {
    requestedUrls.push(new URL(String(input)))
    return Response.json([])
  })

  try {
    await listAdminEvangelismReports('2024-06-03', new Date('2024-06-04T12:00:00.000Z'))
    const reportRequest = requestedUrls.find((url) => url.pathname.endsWith('/evangelism_reports'))
    assert.ok(reportRequest)
    assert.match(
      reportRequest.searchParams.get('select'),
      /profile:user_profiles!evangelism_reports_profile_id_fkey\(/,
    )
  } finally {
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalSupabaseUrl
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey
  }
})
