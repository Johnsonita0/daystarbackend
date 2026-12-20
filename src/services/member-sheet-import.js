import { randomBytes } from 'node:crypto'
import { HttpError } from '../utils/http.js'
import {
  supabaseAuthAdminRequest,
  supabaseRestRequest,
} from './supabase.js'
import { sendMemberWelcomeEmail } from './transactional-email.js'

const SHEET_ID = '1R4hnjUwPwkQBgdJ6_Kr5W9eShKLRVnu7Le-gQqn6M6M'
const SHEET_GID = '1090477333'

const departmentMap = new Map([
  ['Choir', 'Choir & Music'],
  ['Ushering', 'Ushering'],
  ['Children/Teens', 'Sunday School & Children'],
  ['Media/Tech', 'Media & Technical'],
  ['Welfare/Outreach/Counselling', 'Welfare'],
  ['Protocol/RV', 'Protocol'],
  ['Prayer', 'Prayer'],
  ['Evangelism', 'Evangelism'],
  ['Sunday School', 'Sunday School & Children'],
  ['Sanitation', 'Facilities & Sanctuary'],
])

function parseCsvRows(text) {
  const rows = []
  let fields = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (char === ',' && !quoted) {
      fields.push(field)
      field = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      fields.push(field)
      field = ''
      if (fields.some((value) => value.trim())) rows.push(fields)
      fields = []
    } else {
      field += char
    }
  }
  fields.push(field)
  if (fields.some((value) => value.trim())) rows.push(fields)
  return rows
}

function normalizedHeader(value) {
  return String(value || '').replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function findHeader(headers, matches) {
  return headers.findIndex((header) => matches.some((match) => header.includes(match)))
}

function normalizePhone(value) {
  const digits = String(value || '').replace(/[^0-9]/g, '')
  if (/^0\d{10}$/.test(digits)) return `+234${digits.slice(1)}`
  if (/^234\d{10}$/.test(digits)) return `+${digits}`
  if (/^\d{10}$/.test(digits)) return `+234${digits}`
  return ''
}

function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase()
  if (!email || ['none', 'n/a', 'na'].includes(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return ''
  return email
}

function normalizeBirthDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10)
  }
  const text = String(value || '').trim()
  const slashParts = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (slashParts) {
    const month = Number(slashParts[1])
    const day = Number(slashParts[2])
    const year = Number(slashParts[3])
    if (year >= 1940 && year <= 2008 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  return null
}

function fieldByHeader(headers, fields, matches) {
  const index = findHeader(headers, matches)
  return index >= 0 ? String(fields[index] || '').trim() : ''
}

function buildRawFormData(originalHeaders, fields) {
  return Object.fromEntries(originalHeaders.map((header, index) => [header, String(fields[index] || '').trim()]))
}

function normalizeSubmittedAt(value) {
  const text = String(value || '').trim()
  const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})$/)
  if (!match) return null
  const [, month, day, year, hour, minute, second] = match
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second))
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

async function readJson(response, message) {
  if (!response.ok) {
    console.error(message, response.status, await response.text())
    throw new HttpError(502, message)
  }
  return response.json()
}

async function responseJson(response, message) {
  try {
    return await response.json()
  } catch {
    throw new HttpError(502, message)
  }
}

function createTemporaryPassword() {
  return randomBytes(12).toString('base64url')
}

async function saveMemberFormSubmission(profileId, record) {
  return supabaseRestRequest('member_form_submissions', {
    method: 'POST',
    query: { on_conflict: 'profile_id' },
    body: {
      profile_id: profileId,
      source_row_number: record.sourceRowNumber,
      submitted_at: normalizeSubmittedAt(record.submittedAt),
      source_role: record.currentRole || null,
      passport_photo_url: record.passportPhotoUrl || null,
      title: record.title || null,
      full_name: record.name,
      gender: record.gender || null,
      birth_date: record.birthDate,
      place_of_birth: record.placeOfBirth || null,
      sms_phone: record.phone,
      whatsapp_phone: record.whatsappPhone || null,
      email: record.email || null,
      residential_address: record.residentialAddress || null,
      landmark: record.landmark || null,
      hometown: record.hometown || null,
      state_of_origin: record.stateOfOrigin || null,
      country: record.country || null,
      occupation: record.occupation || null,
      marital_status: record.maritalStatus || null,
      spouse_name: record.spouseName || null,
      wedding_anniversary: record.weddingAnniversary || null,
      children: record.children || null,
      emergency_contact: record.emergencyContact || null,
      spiritual_milestones: record.spiritualMilestones || null,
      joined_rccg_date: record.joinedRccgDate || null,
      departments: record.departments.join(', ') || null,
      employer: record.employer || null,
      qualifications: record.qualifications || null,
      former_religion: record.formerReligion || null,
      bible_college: record.bibleCollege || null,
      wit_completion: record.witCompletion || null,
      ordination_level: record.ordinationLevel || null,
      marriage_type: record.marriageType || null,
      previous_marriage: record.previousMarriage || null,
      previous_church: record.previousChurch || null,
      service_reason: record.serviceReason || null,
      consent: record.consent || null,
      next_of_kin: record.nextOfKin || null,
      raw_data: record.formData,
      updated_at: new Date().toISOString(),
    },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
}

export async function importGoogleSheetMembers({ dryRun = false } = {}) {
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${SHEET_GID}`
  const sheetResponse = await fetch(sheetUrl)
  if (!sheetResponse.ok) throw new HttpError(502, 'The Google member sheet could not be downloaded.')
  const csv = await sheetResponse.text()
  const rows = parseCsvRows(csv)
  if (rows.length < 2) throw new HttpError(400, 'The Google member sheet contains no member rows.')

  const headers = rows[0].map(normalizedHeader)
  const originalHeaders = rows[0].map((value) => String(value || '').trim())
  const nameIndex = findHeader(headers, ['fullname', 'name'])
  const roleIndex = findHeader(headers, ['role/status', 'rolestatus'])
  const phoneIndex = findHeader(headers, ['smsphonenumber'])
  const emailIndex = findHeader(headers, ['emailaddress'])
  const birthIndex = findHeader(headers, ['dateofbirth'])
  const departmentIndex = findHeader(headers, ['department/ministry', 'departmentministry'])

  if (nameIndex < 0 || phoneIndex < 0) {
    throw new HttpError(400, 'The Google member sheet does not contain the required name and phone columns.')
  }

  const records = []
  for (let recordIndex = 0; recordIndex < rows.slice(1).length; recordIndex += 1) {
    const fields = rows.slice(1)[recordIndex]
    const name = String(fields[nameIndex] || '').trim()
    const phone = normalizePhone(fields[phoneIndex])
    if (!name || !phone) continue
    const sourceRole = String(roleIndex >= 0 ? fields[roleIndex] || '' : '')
    const role = /minister|pastor|church worker|worker/i.test(sourceRole) ? 'worker' : 'member'
    const departments = departmentIndex >= 0
      ? [...new Set(String(fields[departmentIndex] || '').split(',').map((value) => value.trim()).filter(Boolean).map((value) => departmentMap.get(value)).filter(Boolean))]
      : []
    const formData = buildRawFormData(originalHeaders, fields)
    const passportPhotoUrl = fieldByHeader(headers, fields, ['uploadpassportphoto'])
    const birthDate = normalizeBirthDate(fieldByHeader(headers, fields, ['dateofbirth']))
    records.push({
      sourceRowNumber: recordIndex + 2,
      name,
      phone,
      email: normalizeEmail(emailIndex >= 0 ? fields[emailIndex] : ''),
      role,
      birthDate,
      passportPhotoUrl,
      departments,
      formData,
      currentRole: fieldByHeader(headers, fields, ['currentrole/status', 'currentrolestatus']),
      title: fieldByHeader(headers, fields, ['title']),
      gender: fieldByHeader(headers, fields, ['gender']),
      placeOfBirth: fieldByHeader(headers, fields, ['placeofbirth']),
      whatsappPhone: normalizePhone(fieldByHeader(headers, fields, ['whatsappnumber'])),
      residentialAddress: fieldByHeader(headers, fields, ['residentialaddress']),
      landmark: fieldByHeader(headers, fields, ['nearestbusstoplandmark']),
      hometown: fieldByHeader(headers, fields, ['hometown']),
      stateOfOrigin: fieldByHeader(headers, fields, ['stateoforiginlga']),
      country: fieldByHeader(headers, fields, ['country']),
      occupation: fieldByHeader(headers, fields, ['occupationprofession']),
      maritalStatus: fieldByHeader(headers, fields, ['maritalstatus']),
      spouseName: fieldByHeader(headers, fields, ['spousename']),
      weddingAnniversary: fieldByHeader(headers, fields, ['weddinganniversary']),
      children: fieldByHeader(headers, fields, ['children']),
      emergencyContact: fieldByHeader(headers, fields, ['emergencycontact']),
      spiritualMilestones: fieldByHeader(headers, fields, ['spiritualmilestones']),
      joinedRccgDate: fieldByHeader(headers, fields, ['when did you join rccg', 'joinrccg']),
      employer: fieldByHeader(headers, fields, ['employer']),
      qualifications: fieldByHeader(headers, fields, ['academicprofessional']),
      formerReligion: fieldByHeader(headers, fields, ['formerreligion']),
      bibleCollege: fieldByHeader(headers, fields, ['biblecollege']),
      witCompletion: fieldByHeader(headers, fields, ['workersintraining']),
      ordinationLevel: fieldByHeader(headers, fields, ['ordinationlevel']),
      marriageType: fieldByHeader(headers, fields, ['typeofmarriage']),
      previousMarriage: fieldByHeader(headers, fields, ['previousmarriage']),
      previousChurch: fieldByHeader(headers, fields, ['previouschurch']),
      serviceReason: fieldByHeader(headers, fields, ['why do you want to serve']),
      consent: fieldByHeader(headers, fields, ['declarationdataconsent']),
      nextOfKin: fieldByHeader(headers, fields, ['nextofkin']),
      submittedAt: fieldByHeader(headers, fields, ['timestamp']),
    })
  }

  if (!records.length) throw new HttpError(400, 'The Google member sheet has no valid name and phone records.')

  const adminResponse = await supabaseRestRequest('user_profiles', {
    query: { select: 'id', role: 'eq.admin', status: 'eq.active', limit: '1' },
  })
  const admins = await readJson(adminResponse, 'The active administrator could not be loaded.')
  if (!admins[0]) throw new HttpError(503, 'An active administrator is required to import members.')

  const departmentResponse = await supabaseRestRequest('departments', {
    query: { select: 'id,name', order: 'name.asc' },
  })
  const departmentRows = await readJson(departmentResponse, 'Departments could not be loaded.')
  const departmentByName = new Map(departmentRows.map((department) => [department.name.toLowerCase(), department]))

  const report = []
  for (const record of records) {
    if (!dryRun) {
      for (const departmentName of record.departments) {
        if (!departmentByName.has(departmentName.toLowerCase())) {
          const createResponse = await supabaseRestRequest('departments', {
            method: 'POST',
            body: {
              name: departmentName,
              description: `${departmentName} ministry coordination.`,
              created_by: admins[0].id,
              menu_items: [],
            },
            prefer: 'return=representation',
          })
          const created = await readJson(createResponse, `The ${departmentName} department could not be created.`)
          if (created[0]) departmentByName.set(departmentName.toLowerCase(), created[0])
        }
      }
    }

    let existing = []
    if (record.email) {
      const emailResponse = await supabaseRestRequest('user_profiles', {
        query: { select: 'id,display_name,email,phone,role,status', email: `eq.${record.email}`, limit: '1' },
      })
      existing = await readJson(emailResponse, 'Existing member profiles could not be checked.')
    }
    if (!existing[0]) {
      const phoneResponse = await supabaseRestRequest('user_profiles', {
        query: { select: 'id,display_name,email,phone,role,status', phone: `eq.${record.phone}`, limit: '1' },
      })
      existing = await readJson(phoneResponse, 'Existing member profiles could not be checked.')
    }

    if (existing[0]) {
      if (!dryRun) {
        await supabaseRestRequest('user_profiles', {
          method: 'PATCH',
          query: { id: `eq.${existing[0].id}` },
          body: {
            role: record.role,
            status: 'active',
            ...(record.birthDate ? { birth_date: record.birthDate } : {}),
            ...(record.passportPhotoUrl ? { avatar_url: record.passportPhotoUrl } : {}),
          },
        })
        for (const departmentName of record.departments) {
          const department = departmentByName.get(departmentName.toLowerCase())
          if (!department) continue
          await supabaseRestRequest('department_memberships', {
            method: 'POST',
            body: { department_id: department.id, profile_id: existing[0].id, position: 'member' },
            prefer: 'resolution=merge-duplicates,return=representation',
          })
        }
        await saveMemberFormSubmission(existing[0].id, record)
      }
      report.push({ name: record.name, status: 'existing', email: record.email, phone: record.phone, departments: record.departments })
      continue
    }

    if (dryRun) {
      report.push({ name: record.name, status: 'would_create', role: record.role, departments: record.departments })
      continue
    }

    const password = createTemporaryPassword()
    const createResponse = await supabaseAuthAdminRequest('users', {
      method: 'POST',
      body: {
        ...(record.email ? { email: record.email, email_confirm: true } : {}),
        phone: record.phone,
        phone_confirm: true,
        password,
        user_metadata: { display_name: record.name, full_name: record.name },
      },
    })
    const authData = await responseJson(createResponse, `The account for ${record.name} could not be created.`)
    const authUser = authData.user || authData
    if (!authUser.id) throw new HttpError(502, `Supabase returned no account ID for ${record.name}.`)

    await supabaseRestRequest('user_profiles', {
      method: 'PATCH',
      query: { id: `eq.${authUser.id}` },
      body: {
        display_name: record.name,
        email: record.email || null,
        phone: record.phone,
        role: record.role,
        status: 'active',
        must_change_password: true,
        sms_opt_in: true,
        ...(record.birthDate ? { birth_date: record.birthDate } : {}),
        ...(record.passportPhotoUrl ? { avatar_url: record.passportPhotoUrl } : {}),
      },
      prefer: 'return=representation',
    })

    for (const departmentName of record.departments) {
      const department = departmentByName.get(departmentName.toLowerCase())
      if (!department) continue
      await supabaseRestRequest('department_memberships', {
        method: 'POST',
        body: { department_id: department.id, profile_id: authUser.id, position: 'member' },
        prefer: 'resolution=merge-duplicates,return=representation',
      })
    }
    await saveMemberFormSubmission(authUser.id, record)

    let emailNotification = { sent: false, reason: 'email_not_available' }
    if (record.email) {
      try {
        emailNotification = await sendMemberWelcomeEmail({
          email: record.email,
          displayName: record.name,
          loginIdentifier: record.email || record.phone,
          temporaryPassword: password,
        })
      } catch (error) {
        console.error(`Welcome email failed for ${record.name}:`, error.message)
        emailNotification = { sent: false, reason: 'delivery_failed' }
      }
    }

    report.push({
      name: record.name,
      status: 'created',
      role: record.role,
      email: record.email,
      phone: record.phone,
      departments: record.departments,
      temporaryPassword: password,
      emailNotification,
    })
  }

  return {
    sourceUrl: sheetUrl,
    total: records.length,
    dryRun,
    createdCount: report.filter((item) => item.status === 'created').length,
    existingCount: report.filter((item) => item.status === 'existing').length,
    wouldCreateCount: report.filter((item) => item.status === 'would_create').length,
    report,
  }
}

function textProfileValue(value, maxLength = 1000) {
  if (value === undefined || value === null) return ''
  const text = String(value).trim()
  if (text.length > maxLength) throw new HttpError(400, `Profile fields must be ${maxLength} characters or fewer.`)
  return text
}

function normalizeDisplayName(value) {
  let name = textProfileValue(value, 200).replace(/\s{2,}/g, ' ')
  name = name.replace(/^E{2,}/i, 'E')
  name = name.replace(/worker$/i, '').trim()
  return name
}

export async function getOwnMemberFormSubmission(profileId) {
  const response = await supabaseRestRequest('member_form_submissions', {
    query: { select: '*', profile_id: `eq.${profileId}`, limit: '1' },
  })
  const rows = await readJson(response, 'Your registration details could not be loaded.')
  if (!rows[0]) return { submission: null }

  const row = rows[0]
  return {
    submission: {
      fullName: row.full_name || '',
      title: row.title || '',
      gender: row.gender || '',
      birthDate: row.birth_date || '',
      placeOfBirth: row.place_of_birth || '',
      smsPhone: row.sms_phone || '',
      whatsappPhone: row.whatsapp_phone || '',
      email: row.email || '',
      residentialAddress: row.residential_address || '',
      landmark: row.landmark || '',
      hometown: row.hometown || '',
      stateOfOrigin: row.state_of_origin || '',
      lgaOfOrigin: row.lga_of_origin || '',
      country: row.country || '',
      occupation: row.occupation || '',
      maritalStatus: row.marital_status || '',
      spouseName: row.spouse_name || '',
      weddingAnniversary: row.wedding_anniversary || '',
      numberOfChildren: row.number_of_children ?? '',
      children: row.children || '',
      emergencyContact: row.emergency_contact || '',
      spiritualMilestones: row.spiritual_milestones || '',
      joinedRccgDate: row.joined_rccg_date || '',
      departments: row.departments || '',
      employer: row.employer || '',
      qualifications: row.qualifications || '',
      formerReligion: row.former_religion || '',
      bibleCollege: row.bible_college || '',
      witCompletion: row.wit_completion || '',
      ordinationLevel: row.ordination_level || '',
      marriageType: row.marriage_type || '',
      previousMarriage: row.previous_marriage || '',
      previousChurch: row.previous_church || '',
      serviceReason: row.service_reason || '',
      consent: row.consent || '',
      nextOfKin: row.next_of_kin || '',
      passportPhotoUrl: row.passport_photo_url || '',
    },
  }
}

export async function getAdminMemberDetails(profileId, options = {}) {
  const submissionResult = await getOwnMemberFormSubmission(profileId)
  const page = Math.max(1, Number(options.page) || 1)
  const limit = Math.min(25, Math.max(5, Number(options.limit) || 10))
  const from = (page - 1) * limit
  const to = from + limit
  const [membershipResult, reportResult, prayerResult, sessionResult] = await Promise.allSettled([
    supabaseRestRequest('department_memberships', {
      query: {
        select: 'id,position,created_at,department:departments(id,name)',
        profile_id: `eq.${profileId}`,
        order: 'created_at.desc',
      },
    }),
    supabaseRestRequest('evangelism_reports', {
      query: {
        select: 'id,week_start,no_activity,outreach_date,location,people_contacted,first_time_decisions,follow_ups,notes,status,admin_note,submitted_at,updated_at',
        profile_id: `eq.${profileId}`,
        order: 'week_start.desc',
        limit: '20',
      },
    }),
    supabaseRestRequest('prayer_requests', {
      query: {
        select: 'id,request,is_anonymous,status,prayer_note,prayed_at,created_at,updated_at',
        profile_id: `eq.${profileId}`,
        order: 'created_at.desc',
        limit: '20',
      },
    }),
    supabaseRestRequest('member_activity_sessions', {
      query: {
        select: 'id,started_at,ended_at,last_seen_at,duration_seconds,current_page,visited_pages,location,ip_address,user_agent,device_type,browser,operating_system,end_reason',
        profile_id: `eq.${profileId}`,
        order: 'started_at.desc',
        limit: String(limit + 1),
        offset: String(from),
      },
    }),
  ])

  let memberships = []
  let reports = []
  let requests = []
  let sessions = []
  if (membershipResult.status === 'fulfilled') memberships = await readJson(membershipResult.value, 'Department history could not be loaded.')
  if (reportResult.status === 'fulfilled') reports = await readJson(reportResult.value, 'Evangelism reports could not be loaded.')
  if (prayerResult.status === 'fulfilled' && prayerResult.value.ok) {
    requests = await readJson(prayerResult.value, 'Prayer requests could not be loaded.')
  }
  if (sessionResult.status === 'fulfilled' && sessionResult.value.ok) {
    const sessionRows = await readJson(sessionResult.value, 'Member activity history could not be loaded.')
    sessions = sessionRows
  }
  const hasMoreSessions = sessions.length > limit
  if (hasMoreSessions) sessions = sessions.slice(0, limit)

  return {
    submission: submissionResult.submission,
    memberships: Array.isArray(memberships) ? memberships : [],
    reports: Array.isArray(reports) ? reports : [],
    prayerRequests: Array.isArray(requests) ? requests : [],
    activitySessions: Array.isArray(sessions) ? sessions : [],
    activityPage: page,
    activityHasMore: hasMoreSessions,
  }
}

export async function updateOwnMemberFormSubmission(profileId, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Profile details must be an object.')
  }
  const normalizedEmail = textProfileValue(body.email, 254).toLowerCase()
  if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new HttpError(400, 'Enter a valid email address.')
  }
  if (normalizedEmail) {
    const duplicateResponse = await supabaseRestRequest('user_profiles', {
      query: {
        select: 'id,email',
        email: `ilike.${normalizedEmail}`,
        limit: '2',
      },
    })
    const duplicates = await readJson(duplicateResponse, 'Your email address could not be verified.')
    if (duplicates.some((profile) => profile.id !== profileId)) {
      throw new HttpError(409, 'An account already uses this email address.')
    }
  }
  const numberOfChildren = body.numberOfChildren === '' || body.numberOfChildren === null || body.numberOfChildren === undefined
    ? null
    : Number(body.numberOfChildren)
  if (numberOfChildren !== null && (!Number.isSafeInteger(numberOfChildren) || numberOfChildren < 0 || numberOfChildren > 100)) {
    throw new HttpError(400, 'Number of children must be a whole number between 0 and 100.')
  }
  const normalizedSmsPhone = normalizePhone(body.smsPhone)
  const normalizedWhatsappPhone = normalizePhone(body.whatsappPhone)
  const submission = {
    full_name: normalizeDisplayName(body.fullName),
    title: textProfileValue(body.title, 30),
    gender: textProfileValue(body.gender, 30),
    birth_date: textProfileValue(body.birthDate, 10) || null,
    place_of_birth: textProfileValue(body.placeOfBirth, 300),
    sms_phone: normalizedSmsPhone,
    whatsapp_phone: normalizedWhatsappPhone,
    email: normalizedEmail,
    residential_address: textProfileValue(body.residentialAddress, 500),
    landmark: textProfileValue(body.landmark, 300),
    hometown: textProfileValue(body.hometown, 300),
    state_of_origin: textProfileValue(body.stateOfOrigin, 300),
    lga_of_origin: textProfileValue(body.lgaOfOrigin, 300),
    country: textProfileValue(body.country, 100),
    occupation: textProfileValue(body.occupation, 300),
    marital_status: textProfileValue(body.maritalStatus, 100),
    spouse_name: textProfileValue(body.spouseName, 300),
    wedding_anniversary: textProfileValue(body.weddingAnniversary, 100),
    number_of_children: numberOfChildren,
    children: textProfileValue(body.children, 1000),
    emergency_contact: textProfileValue(body.emergencyContact, 1000),
    spiritual_milestones: textProfileValue(body.spiritualMilestones, 1000),
    joined_rccg_date: textProfileValue(body.joinedRccgDate, 100),
    departments: textProfileValue(body.departments, 500),
    employer: textProfileValue(body.employer, 500),
    qualifications: textProfileValue(body.qualifications, 1000),
    former_religion: textProfileValue(body.formerReligion, 300),
    bible_college: textProfileValue(body.bibleCollege, 1000),
    wit_completion: textProfileValue(body.witCompletion, 1000),
    ordination_level: textProfileValue(body.ordinationLevel, 300),
    marriage_type: textProfileValue(body.marriageType, 300),
    previous_marriage: textProfileValue(body.previousMarriage, 1000),
    previous_church: textProfileValue(body.previousChurch, 500),
    service_reason: textProfileValue(body.serviceReason, 2000),
    next_of_kin: textProfileValue(body.nextOfKin, 1000),
    updated_at: new Date().toISOString(),
  }
  if (!submission.full_name) throw new HttpError(400, 'Full name is required.')

  const response = await supabaseRestRequest('member_form_submissions', {
    method: 'POST',
    query: { on_conflict: 'profile_id' },
    body: { profile_id: profileId, source_row_number: 0, raw_data: body, ...submission },
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  const rows = await readJson(response, 'Your registration details could not be saved.')

  await supabaseRestRequest('user_profiles', {
    method: 'PATCH',
    query: { id: `eq.${profileId}` },
    body: {
      display_name: submission.full_name,
      phone: submission.sms_phone || null,
      email: submission.email || null,
      ...(submission.birth_date ? { birth_date: submission.birth_date } : {}),
      updated_at: new Date().toISOString(),
    },
  })
  return { submission: (await getOwnMemberFormSubmission(profileId)).submission }
}

export async function sendImportedMemberWelcomeEmails(records) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new HttpError(400, 'Choose at least one imported member.')
  }
  if (records.length > 50) {
    throw new HttpError(400, 'No more than 50 welcome emails can be sent at a time.')
  }

  const report = []
  for (const record of records) {
    const name = String(record?.name || '').trim()
    const email = String(record?.email || '').trim().toLowerCase()
    const temporaryPassword = String(record?.temporaryPassword || '')
    if (!name || !email || !temporaryPassword) {
      report.push({ name: name || 'Unknown member', status: 'failed', reason: 'missing_credentials' })
      continue
    }
    try {
      const result = await sendMemberWelcomeEmail({
        email,
        displayName: name,
        loginIdentifier: email,
        temporaryPassword,
      })
      report.push({
        name,
        status: result.sent ? 'sent' : 'failed',
        reason: result.reason || '',
      })
    } catch (error) {
      report.push({ name, status: 'failed', reason: error.message })
    }
  }
  return { attempted: report.length, sent: report.filter((item) => item.status === 'sent').length, report }
}
