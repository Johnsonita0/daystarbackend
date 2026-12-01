import assert from 'node:assert/strict'
import test from 'node:test'
import apiHandler from '../api/v1/[...route].js'
import {
  getBibleChapter,
  listBibleChapters,
  listBibleTranslations,
} from '../src/services/bible.js'
import { HttpError } from '../src/utils/http.js'

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value
    },
    writeHead(statusCode, headers = {}) {
      this.statusCode = statusCode
      Object.assign(this.headers, headers)
    },
    end(body = '') {
      this.body = body
    },
  }
}

test('Bible catalog includes verified open Yoruba, Igbo and English editions', () => {
  const translations = listBibleTranslations()
  assert.deepEqual(
    translations.map(({ id, languageCode, licenseUrl }) => ({ id, languageCode, licenseUrl })),
    [
      { id: 'kjv', languageCode: 'eng', licenseUrl: 'https://ebible.org/eng-kjv/copyright.htm' },
      { id: 'asv', languageCode: 'eng', licenseUrl: 'https://ebible.org/eng-asv/copyright.htm' },
      { id: 'web', languageCode: 'eng', licenseUrl: 'https://ebible.org/eng-web/copyright.htm' },
      { id: 'yor', languageCode: 'yor', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
      { id: 'ibo', languageCode: 'ibo', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    ],
  )
})

test('Bible routes expose eBible books without requiring an account', async (t) => {
  const originalFetch = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (input) => {
    assert.equal(String(input), 'https://ebible.org/yor/index.htm')
    return new Response(
      "<html><ul><li><a href='GEN01.htm'>Gẹnẹsisi</a></li><li><a href='1SA01.htm'>1 Samuẹli</a></li><li><a href='EXO02.htm'>not a first chapter</a></li></ul></html>",
      { status: 200, headers: { 'content-type': 'text/html' } },
    )
  })

  try {
    const response = createResponse()
    await apiHandler(
      { method: 'GET', url: '/api/v1/bible/translations/yor/books', headers: {} },
      response,
    )
    assert.equal(response.statusCode, 200)
    assert.deepEqual(JSON.parse(response.body).data, [
      { id: 'GEN', name: 'Gẹnẹsisi' },
      { id: '1SA', name: '1 Samuẹli' },
    ])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('English public-domain Bible editions load through translation-scoped routes', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input) => {
    assert.equal(String(input), 'https://ebible.org/eng-kjv/index.htm')
    return new Response(
      "<html><ul><li><a href='GEN01.htm'>Genesis</a></li><li><a href='MAT01.htm'>Matthew</a></li></ul></html>",
      { status: 200, headers: { 'content-type': 'text/html' } },
    )
  })

  const response = createResponse()
  await apiHandler(
    { method: 'GET', url: '/api/v1/bible/translations/kjv/books', headers: {} },
    response,
  )

  assert.equal(response.statusCode, 200)
  assert.deepEqual(JSON.parse(response.body).data, [
    { id: 'GEN', name: 'Genesis' },
    { id: 'MAT', name: 'Matthew' },
  ])
})

test('Bible chapter index excludes intro pages and validates translation-scoped chapter IDs', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(
    "<html><ul><li><a href='JHN00.htm'>0</a></li><li><a href='JHN01.htm'>1</a></li><li><a href='JHN02.htm'>2</a></li></ul></html>",
    { status: 200 },
  ))
  assert.deepEqual(await listBibleChapters('yor', 'JHN'), [
    { id: 'JHN01', number: 1, name: '1' },
    { id: 'JHN02', number: 2, name: '2' },
  ])

  await assert.rejects(
    getBibleChapter('yor', 'JHN', '../JHN03'),
    (error) => error instanceof HttpError && error.statusCode === 400,
  )
})
