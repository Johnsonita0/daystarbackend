import { randomUUID } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { businessCategories, validateBusinessSubmission } from '../validators/businesses.js'
import { HttpError } from '../utils/http.js'

const businessesFile = new URL('../../data/businesses.json', import.meta.url)
const dashboardFile = new URL('../../data/dashboard.json', import.meta.url)
const submissionsPath = fileURLToPath(new URL('../../data/business-submissions.json', import.meta.url))
let submissionWrite = Promise.resolve()

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

async function saveSubmissions(submissions) {
  const temporaryPath = `${submissionsPath}.${process.pid}.tmp`
  const write = submissionWrite.then(async () => {
    await writeFile(temporaryPath, `${JSON.stringify(submissions, null, 2)}\n`, 'utf8')
    await rename(temporaryPath, submissionsPath)
  })
  submissionWrite = write.catch(() => {})
  await write
}

async function saveToSupabase(submission, url, key, memberId) {
  let response
  try {
    response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/business_submissions`, {
      method: 'POST',
      headers: {
        apikey: key,
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        'content-profile': 'main',
        'accept-profile': 'main',
        prefer: 'return=representation',
      },
      body: JSON.stringify({
        id: submission.id,
        business_name: submission.name,
        category: submission.category,
        description: submission.description,
        status: submission.status,
        submitted_at: submission.submittedAt,
        submitted_by: memberId,
      }),
    })
  } catch (error) {
    console.error('Supabase business submission request failed:', error)
    throw new HttpError(502, 'The business listing could not be saved. Please try again.')
  }

  if (!response.ok) {
    console.error('Supabase business submission failed with status:', response.status)
    throw new HttpError(502, 'The business listing could not be saved. Please try again.')
  }

  return submission
}

export async function listBusinesses({ search = '', category = '', limit = 50 } = {}) {
  if (search.length > 100) throw new HttpError(400, 'Search must be 100 characters or fewer.')
  if (category && !businessCategories.includes(category)) {
    throw new HttpError(400, 'Choose a supported business category.')
  }

  const businesses = await readJson(businessesFile)
  const normalizedSearch = search.trim().toLowerCase()

  return businesses
    .filter((business) => !category || business.category === category)
    .filter((business) =>
      !normalizedSearch ||
      `${business.name} ${business.categoryLabel} ${business.detail}`.toLowerCase().includes(normalizedSearch),
    )
    .slice(0, limit)
}

export async function getDashboard() {
  const [dashboard, businesses] = await Promise.all([
    readJson(dashboardFile),
    listBusinesses({ limit: 3 }),
  ])
  return { ...dashboard, businesses }
}

export async function submitBusinessListing(body, memberId) {
  const details = validateBusinessSubmission(body)
  const submission = {
    id: randomUUID(),
    ...details,
    submittedBy: memberId,
    status: 'pending_review',
    submittedAt: new Date().toISOString(),
  }

  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (supabaseUrl && supabaseKey) {
    return saveToSupabase(submission, supabaseUrl, supabaseKey, memberId)
  }
  if (supabaseUrl || supabaseKey || process.env.VERCEL) {
    throw new HttpError(503, 'Business listing storage is not configured. Contact the parish administrator.')
  }

  const submissions = await readJson(new URL('../../data/business-submissions.json', import.meta.url))
  await saveSubmissions([submission, ...submissions])
  return submission
}
