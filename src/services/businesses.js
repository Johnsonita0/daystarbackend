import { randomUUID } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { businessCategories, validateBusinessSubmission } from '../validators/businesses.js'
import { HttpError } from '../utils/http.js'
import { hasSupabaseDataConfig, supabaseRestRequest } from './supabase.js'

const businessesFile = new URL('../../data/businesses.json', import.meta.url)
const dashboardFile = new URL('../../data/dashboard.json', import.meta.url)
const submissionsPath = fileURLToPath(new URL('../../data/business-submissions.json', import.meta.url))
let submissionWrite = Promise.resolve()

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

export async function saveLocalBusinessSubmission(submission, filePath = submissionsPath) {
  const temporaryPath = `${filePath}.${process.pid}.tmp`
  const write = submissionWrite.then(async () => {
    const submissions = await readJson(filePath)
    await writeFile(temporaryPath, `${JSON.stringify([submission, ...submissions], null, 2)}\n`, 'utf8')
    await rename(temporaryPath, filePath)
  })
  submissionWrite = write.catch(() => {})
  await write
}

async function saveToSupabase(submission, memberId) {
  const response = await supabaseRestRequest('business_submissions', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      id: submission.id,
      business_name: submission.name,
      category: submission.category,
      description: submission.description,
      status: submission.status,
      submitted_at: submission.submittedAt,
      submitted_by: memberId,
    },
  })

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
  const [dashboard, businesses, pastoralContacts] = await Promise.all([
    readJson(dashboardFile),
    listBusinesses({ limit: 3 }),
    listPastoralContacts(),
  ])
  return { ...dashboard, businesses, pastoralContacts }
}

export async function listPastoralContacts() {
  if (!hasSupabaseDataConfig()) return []
  const membershipResponse = await supabaseRestRequest('department_memberships', {
    query: {
      select: 'position,department:departments(name),profile:user_profiles(display_name,phone,role,status)',
      position: 'in.(senior_pastor,assistant_pastor)',
    },
  })
  if (!membershipResponse.ok) {
    console.error('Pastoral contact lookup failed with status:', membershipResponse.status)
    throw new HttpError(502, 'Pastoral contacts could not be loaded.')
  }
  const memberships = await membershipResponse.json()
  const pastoralTeamMembers = memberships.filter(({ department, profile }) =>
    department?.name?.trim().toLowerCase() === 'pastoral team'
    && profile?.status === 'active',
  )
  const seniorPastor = pastoralTeamMembers.find(({ position, profile }) =>
    position === 'senior_pastor' && profile?.phone,
  ) || pastoralTeamMembers.find(({ position }) => position === 'senior_pastor')
  const assistantPastor = pastoralTeamMembers.find(({ position }) =>
    position === 'assistant_pastor',
  )

  const profileResponse = await supabaseRestRequest('user_profiles', {
    query: {
      select: 'display_name,phone,role',
      role: 'in.(admin,pastoral_team)',
      status: 'eq.active',
      order: 'role.asc',
    },
  })
  if (!profileResponse.ok) {
    console.error('Pastoral profile fallback lookup failed with status:', profileResponse.status)
    throw new HttpError(502, 'Pastoral contacts could not be loaded.')
  }
  const rows = await profileResponse.json()
  const contacts = [
    { role: 'admin', title: 'Senior pastor' },
    { role: 'pastoral_team', title: 'Assistant pastor' },
  ]
  return contacts.map((contact) => {
    const assignedProfile = contact.role === 'admin'
      ? seniorPastor?.profile
      : assistantPastor?.profile
    const profile = assignedProfile || rows.find((row) => row.role === contact.role)
    return {
      key: contact.role === 'admin' ? 'senior-pastor' : 'assistant-pastor',
      title: contact.title,
      name: profile?.display_name || contact.title,
      phone: profile?.phone || '',
    }
  })
}

export async function listAdvertisements() {
  if (process.env.SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VERCEL) {
    if (!hasSupabaseDataConfig()) {
      throw new HttpError(503, 'Advertisement storage is not configured.')
    }

    const [submissionResponse, adminAdResponse] = await Promise.all([
      supabaseRestRequest('business_submissions', {
        query: {
          select: 'id,business_name,category,description,submitted_at',
          status: 'eq.approved',
          order: 'submitted_at.desc',
          limit: '6',
        },
      }),
      supabaseRestRequest('parish_ads', {
        query: {
          select: 'id,title,category,description,target_url,created_at',
          status: 'eq.active',
          order: 'created_at.desc',
          limit: '6',
        },
      }),
    ])
    if (!submissionResponse.ok || !adminAdResponse.ok) {
      console.error(
        'Supabase advertisement lookup failed with status:',
        submissionResponse.status,
        adminAdResponse.status,
      )
      throw new HttpError(502, 'Advertisements could not be loaded.')
    }

    const [submissions, adminAds] = await Promise.all([
      submissionResponse.json(),
      adminAdResponse.json(),
    ])
    return [
      ...adminAds.map((ad) => ({
        id: ad.id,
        title: ad.title,
        category: ad.category,
        description: ad.description,
        publishedAt: ad.created_at,
        link: ad.target_url,
        source: 'admin',
      })),
      ...submissions.map((submission) => ({
        id: submission.id,
        title: submission.business_name,
        category: submission.category,
        description: submission.description,
        publishedAt: submission.submitted_at,
        source: 'member',
      })),
    ]
      .sort((left, right) => new Date(right.publishedAt) - new Date(left.publishedAt))
      .slice(0, 6)
  }

  const businesses = await listBusinesses({ limit: 6 })
  return businesses.map((business) => ({
    id: `sample-${business.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    title: business.name,
    category: business.categoryLabel,
    description: business.detail,
  }))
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

  if (hasSupabaseDataConfig()) {
    return saveToSupabase(submission, memberId)
  }
  if (process.env.SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VERCEL) {
    throw new HttpError(503, 'Business listing storage is not configured. Contact the parish administrator.')
  }

  await saveLocalBusinessSubmission(submission)
  return submission
}
