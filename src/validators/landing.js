import { HttpError } from '../utils/http.js'

const requiredText = (value, label, maxLength) => {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text || text.length > maxLength) {
    throw new HttpError(400, `${label} is required and must be ${maxLength} characters or fewer.`)
  }
  return text
}

const optionalText = (value, label, maxLength) => {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new HttpError(400, `${label} must be ${maxLength} characters or fewer.`)
  }
  return value.trim()
}

function validateImage(value, label) {
  const image = requiredText(value, label, 1000)
  if (
    !/^(?:https:\/\/[^\s]+|\/[A-Za-z0-9_./%?&=+-]+|[A-Za-z0-9_-]+)$/.test(image) ||
    image.startsWith('//')
  ) {
    throw new HttpError(400, `${label} must be an HTTPS image URL or a valid image path.`)
  }
  return image
}

function validatePhoto(photo, index, label) {
  if (!photo || typeof photo !== 'object' || Array.isArray(photo)) {
    throw new HttpError(400, `${label} ${index + 1} must be an object.`)
  }
  return {
    title: requiredText(photo.title, `${label} title`, 100),
    text: requiredText(photo.text, `${label} reflection`, 600),
    description: requiredText(photo.description, `${label} description`, 1200),
    reference: requiredText(photo.reference, `${label} reference`, 120),
    image: validateImage(photo.image, `${label} image`),
    imageAlt: requiredText(photo.imageAlt, `${label} image description`, 250),
    position: optionalText(photo.position, `${label} image position`, 80) || 'center',
    category: requiredText(photo.category, `${label} category`, 60),
  }
}

function validatePhotoList(value, label) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) {
    throw new HttpError(400, `${label} must contain between one and 20 items.`)
  }
  return value.map((photo, index) => validatePhoto(photo, index, label))
}

export function validateLandingContent(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Landing page content must be an object.')
  }
  const { about, ministries, gallery, visit, finalCta, footer } = body
  if (!about || !ministries || !gallery || !visit || !finalCta || !footer) {
    throw new HttpError(400, 'Complete all landing page sections before saving.')
  }
  if (
    !Array.isArray(ministries.items) ||
    ministries.items.length !== 3 ||
    ministries.items.some((item) => !item || typeof item !== 'object' || Array.isArray(item))
  ) {
    throw new HttpError(400, 'The ministries section must contain three items.')
  }
  if (typeof visit.serviceTime !== 'string' || !visit.serviceTime.trim() || visit.serviceTime.length > 100) {
    throw new HttpError(400, 'Enter a service time of 100 characters or fewer.')
  }

  return {
    heroSlides: validatePhotoList(body.heroSlides, 'Hero slide'),
    about: {
      label: requiredText(about.label, 'About label', 80),
      heading: requiredText(about.heading, 'About heading', 180),
      body: requiredText(about.body, 'About message', 1200),
      cta: requiredText(about.cta, 'About button label', 80),
    },
    ministries: {
      label: requiredText(ministries.label, 'Ministries label', 80),
      heading: requiredText(ministries.heading, 'Ministries heading', 180),
      description: requiredText(ministries.description, 'Ministries description', 600),
      items: ministries.items.map((item, index) => ({
        label: requiredText(item.label, `Ministry ${index + 1} label`, 60),
        title: requiredText(item.title, `Ministry ${index + 1} title`, 100),
        description: requiredText(item.description, `Ministry ${index + 1} description`, 600),
        linkLabel: requiredText(item.linkLabel, `Ministry ${index + 1} link label`, 80),
      })),
    },
    gallery: {
      label: requiredText(gallery.label, 'Gallery label', 80),
      heading: requiredText(gallery.heading, 'Gallery heading', 180),
      note: requiredText(gallery.note, 'Gallery note', 300),
      photos: validatePhotoList(gallery.photos, 'Gallery photo'),
    },
    visit: {
      image: validateImage(visit.image, 'Visit image'),
      imageAlt: requiredText(visit.imageAlt, 'Visit image description', 250),
      imageLabel: requiredText(visit.imageLabel, 'Visit image label', 80),
      label: requiredText(visit.label, 'Visit section label', 80),
      heading: requiredText(visit.heading, 'Visit heading', 180),
      body: requiredText(visit.body, 'Visit message', 1200),
      serviceLabel: requiredText(visit.serviceLabel, 'Service label', 100),
      serviceTime: requiredText(visit.serviceTime, 'Service time', 100),
      cta: requiredText(visit.cta, 'Visit button label', 80),
      note: requiredText(visit.note, 'Visit note', 300),
    },
    finalCta: {
      eyebrow: requiredText(finalCta.eyebrow, 'Closing section label', 80),
      heading: requiredText(finalCta.heading, 'Closing section heading', 140),
      body: requiredText(finalCta.body, 'Closing section message', 300),
      buttonLabel: requiredText(finalCta.buttonLabel, 'Closing button label', 80),
    },
    footer: {
      brandLabel: requiredText(footer.brandLabel, 'Footer brand label', 80),
      tagline: requiredText(footer.tagline, 'Footer tagline', 120),
    },
  }
}

export function validateVisitorPlan(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Complete the visit planner form.')
  }
  const displayName = requiredText(body.displayName, 'Your name', 80)
  if (displayName.length < 2) throw new HttpError(400, 'Enter your full name.')

  const email = requiredText(body.email, 'Email address', 254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.')
  }

  const phoneInput = requiredText(body.phone, 'Phone number', 24)
  const phone = phoneInput.replace(/[\s().-]/g, '')
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new HttpError(400, 'Enter a valid phone number with its country code for WhatsApp contact.')
  }

  const preferredVisitDate = requiredText(body.preferredVisitDate, 'Preferred visit date', 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredVisitDate)) {
    throw new HttpError(400, 'Choose a valid visit date.')
  }
  const parsedDate = new Date(`${preferredVisitDate}T00:00:00.000Z`)
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== preferredVisitDate) {
    throw new HttpError(400, 'Choose a valid visit date.')
  }
  if (preferredVisitDate < new Date().toISOString().slice(0, 10)) {
    throw new HttpError(400, 'Choose today or a future visit date.')
  }

  return {
    display_name: displayName,
    email,
    phone,
    preferred_visit_date: preferredVisitDate,
    message: optionalText(body.message, 'Message', 1000),
  }
}

export function validateVisitorPlanReply(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Enter a reply message.')
  }
  return {
    subject: requiredText(body.subject, 'Email subject', 150),
    message: requiredText(body.message, 'Email message', 4000),
  }
}
