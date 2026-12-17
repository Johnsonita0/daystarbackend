import assert from 'node:assert/strict'
import test from 'node:test'
import { validateLandingContent, validateVisitorPlan, validateVisitorPlanReply } from '../src/validators/landing.js'

function createPhoto(index) {
  return {
    title: `Photo ${index}`,
    text: 'A short reflection for the parish.',
    description: 'A longer description of this image and reflection.',
    reference: 'Psalm 46:1',
    image: `photo-${index}`,
    imageAlt: 'A parish gathering',
    position: 'center',
    category: 'Faith',
  }
}

function createLandingContent() {
  return {
    heroSlides: Array.from({ length: 5 }, (_, index) => createPhoto(index + 1)),
    about: { label: 'About', heading: 'Faith together', body: 'Welcome to Daystar Parish.', cta: 'Plan a visit' },
    ministries: {
      label: 'Ministries',
      heading: 'Find your place',
      description: 'Connect and serve.',
      items: Array.from({ length: 3 }, (_, index) => ({
        label: `MINISTRY ${index + 1}`,
        title: `Ministry ${index + 1}`,
        description: 'A way to connect.',
        linkLabel: 'Learn more',
      })),
    },
    gallery: {
      label: 'Gallery',
      heading: 'Life at Daystar',
      note: 'Select a photo to read more.',
      photos: Array.from({ length: 5 }, (_, index) => createPhoto(index + 1)),
    },
    visit: {
      image: 'photo-visit',
      imageAlt: 'A church sanctuary',
      imageLabel: 'Welcome',
      label: 'Visit',
      heading: 'We saved a seat',
      body: 'We look forward to meeting you.',
      serviceLabel: 'Sunday service',
      serviceTime: 'Sunday at 8 AM',
      cta: 'Send request',
      note: 'Questions? Contact the parish.',
    },
    finalCta: { eyebrow: 'Welcome', heading: 'Come grow with us', body: 'Join the parish family.', buttonLabel: 'Plan a visit' },
    footer: { brandLabel: 'Daystar', tagline: 'Faith · Family · Fellowship' },
  }
}

test('landing page content requires complete, safe image data for configured slides', () => {
  const content = validateLandingContent(createLandingContent())
  assert.equal(content.heroSlides.length, 5)
  assert.equal(content.gallery.photos.length, 5)
  assert.throws(
    () => validateLandingContent({
      ...createLandingContent(),
      heroSlides: Array.from({ length: 5 }, (_, index) => ({
        ...createPhoto(index + 1),
        image: index === 0 ? 'javascript:alert(1)' : `photo-${index + 1}`,
      })),
    }),
    /HTTPS image URL or a valid image path/,
  )
})

test('visitor planner requires valid contact details and a future date', () => {
  const preferredVisitDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  assert.deepEqual(
    validateVisitorPlan({
      displayName: '  Ada Visitor ',
      email: ' ADA@EXAMPLE.COM ',
      phone: '+234 801-234-5678',
      preferredVisitDate,
      message: '  Please contact me. ',
    }),
    {
      display_name: 'Ada Visitor',
      email: 'ada@example.com',
      phone: '+2348012345678',
      preferred_visit_date: preferredVisitDate,
      message: 'Please contact me.',
    },
  )
  assert.throws(
    () => validateVisitorPlan({
      displayName: 'Ada Visitor',
      email: 'ada@example.com',
      phone: '+2348012345678',
      preferredVisitDate: '2000-01-01',
    }),
    /today or a future visit date/,
  )
})

test('visitor replies require a bounded subject and message', () => {
  assert.deepEqual(
    validateVisitorPlanReply({ subject: 'Re: Your Daystar visit', message: 'We look forward to welcoming you.' }),
    { subject: 'Re: Your Daystar visit', message: 'We look forward to welcoming you.' },
  )
  assert.throws(
    () => validateVisitorPlanReply({ subject: 'Hello', message: '' }),
    /Email message is required/,
  )
})
