import assert from 'node:assert/strict'
import test from 'node:test'
import {
  validateContentPost,
  validateContentStatus,
  validateDepartmentPosition,
  validateLiveStream,
  validateMemberUpdate,
  validateParishAd,
} from '../src/validators/admin.js'

test('member updates permit only member or worker account roles', () => {
  const changes = validateMemberUpdate({
    displayName: '  Alex Daystar ',
    role: 'worker',
    status: 'active',
  })
  assert.equal(changes.display_name, 'Alex Daystar')
  assert.equal(changes.role, 'worker')
  assert.equal(changes.status, 'active')
  assert.doesNotThrow(() => new Date(changes.updated_at).toISOString())
  assert.throws(
    () => validateMemberUpdate({ displayName: 'Alex', role: 'admin', status: 'active' }),
    /Choose member or worker/,
  )
})

test('department positions are limited to head, executive, and member', () => {
  assert.equal(validateDepartmentPosition('head'), 'head')
  assert.equal(validateDepartmentPosition('executive'), 'executive')
  assert.throws(() => validateDepartmentPosition('admin'), /Choose Head, Executive, or Member/)
})

test('admin ads reject unsafe protocols and preserve secure target URLs', () => {
  assert.equal(
    validateParishAd({
      title: 'Daystar shop',
      category: 'Business',
      description: 'A parish business advert.',
      targetUrl: 'https://example.com/shop',
    }).target_url,
    'https://example.com/shop',
  )
  assert.throws(
    () => validateParishAd({
      title: 'Unsafe ad',
      category: 'Business',
      description: 'An unsafe link.',
      targetUrl: 'javascript:alert(1)',
    }),
    /HTTP or HTTPS/,
  )
})

test('parish content and live stream inputs are validated', () => {
  assert.equal(
    validateContentPost({
      contentType: 'sunday_school',
      title: 'Faith lesson',
      body: 'A weekly lesson.',
      status: 'published',
    }).content_type,
    'sunday_school',
  )
  assert.equal(validateContentStatus('archived'), 'archived')
  assert.equal(
    validateLiveStream({
      title: 'Sunday worship',
      platform: 'youtube',
      streamUrl: 'https://youtu.be/AbCdEfGh123',
      isLive: true,
    }).stream_url,
    'https://youtu.be/AbCdEfGh123',
  )
  assert.throws(
    () => validateLiveStream({
      title: 'Sunday worship',
      platform: 'instagram',
      streamUrl: 'https://example.com/live',
      isLive: true,
    }),
    /Instagram profile or live stream/,
  )
})
