import { fetchWithTimeout, HttpError } from '../utils/http.js'

const translations = {
  kjv: {
    id: 'kjv',
    language: 'English',
    languageCode: 'eng',
    name: 'King James Version (1769) + Apocrypha',
    abbreviation: 'KJV',
    copyright: 'Public Domain outside the United Kingdom',
    license: 'Public Domain outside the United Kingdom',
    licenseUrl: 'https://ebible.org/eng-kjv/copyright.htm',
    sourceUrl: 'https://ebible.org/eng-kjv/',
  },
  asv: {
    id: 'asv',
    language: 'English',
    languageCode: 'eng',
    name: 'American Standard Version (1901)',
    abbreviation: 'ASV',
    copyright: 'Public Domain',
    license: 'Public Domain',
    licenseUrl: 'https://ebible.org/eng-asv/copyright.htm',
    sourceUrl: 'https://ebible.org/eng-asv/',
  },
  web: {
    id: 'web',
    language: 'English',
    languageCode: 'eng',
    name: 'World English Bible Classic',
    abbreviation: 'WEB',
    copyright: 'Public Domain',
    license: 'Public Domain',
    licenseUrl: 'https://ebible.org/eng-web/copyright.htm',
    sourceUrl: 'https://ebible.org/eng-web/',
  },
  bbe: {
    id: 'bbe',
    language: 'English',
    languageCode: 'eng',
    name: 'Bible in Basic English',
    abbreviation: 'BBE',
    copyright: 'Public Domain',
    license: 'Public Domain',
    licenseUrl: 'https://bible-api.com/data/bbe',
    sourceUrl: 'https://bible-api.com/data/bbe/',
    apiTranslationId: 'bbe',
  },
  darby: {
    id: 'darby',
    language: 'English',
    languageCode: 'eng',
    name: 'Darby Bible',
    abbreviation: 'DAR',
    copyright: 'Public Domain',
    license: 'Public Domain',
    licenseUrl: 'https://bible-api.com/data/darby',
    sourceUrl: 'https://bible-api.com/data/darby/',
    apiTranslationId: 'darby',
  },
  dra: {
    id: 'dra',
    language: 'English',
    languageCode: 'eng',
    name: 'Douay-Rheims 1899 American Edition',
    abbreviation: 'DRA',
    copyright: 'Public Domain',
    license: 'Public Domain',
    licenseUrl: 'https://bible-api.com/data/dra',
    sourceUrl: 'https://bible-api.com/data/dra/',
    apiTranslationId: 'dra',
  },
  yor: {
    id: 'yor',
    language: 'Yoruba',
    languageCode: 'yor',
    name: 'Biblica® Open Yoruba Contemporary Bible™',
    abbreviation: 'OYCB',
    copyright: '© 2009, 2017 Biblica, Inc.',
    license: 'Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://ebible.org/yor/',
  },
  ibo: {
    id: 'ibo',
    language: 'Igbo',
    languageCode: 'ibo',
    name: 'Biblica® Open Igbo Contemporary Bible™',
    abbreviation: 'OICB',
    copyright: '© 1980, 1988, 2019, 2020 Biblica, Inc.',
    license: 'Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://ebible.org/ibo/',
  },
}

function getTranslation(translationId) {
  const translation = translations[translationId]
  if (!translation) throw new HttpError(404, 'That Bible translation is not available.')
  return translation
}

export function isBibleTranslationAvailable(translationId) {
  return Object.hasOwn(translations, translationId)
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (entity, code) => {
      const radix = code[0].toLowerCase() === 'x' ? 16 : 10
      const numericCode = Number.parseInt(radix === 16 ? code.slice(1) : code, radix)
      return Number.isFinite(numericCode) ? String.fromCodePoint(numericCode) : entity
    })
}

function cleanText(value) {
  return decodeHtmlEntities(value.replace(/<[^>]*>/g, '').trim())
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

async function fetchBibleApiData(translation, path) {
  let response
  try {
    response = await fetchWithTimeout(new URL(path, translation.sourceUrl), {
      headers: { accept: 'application/json' },
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error('Bible API request failed:', error)
    throw new HttpError(502, 'The Bible source is temporarily unavailable.')
  }

  if (response.status === 404) throw new HttpError(404, 'That Bible book or chapter was not found.')
  if (!response.ok) {
    console.error('Bible API request failed with status:', response.status)
    throw new HttpError(502, 'The Bible source is temporarily unavailable.')
  }

  let data
  try {
    const body = await response.text()
    if (body.length > 500_000) throw new Error('Bible API response is too large.')
    data = JSON.parse(body)
  } catch {
    throw new HttpError(502, 'The Bible source returned an invalid response.')
  }
  if (!data || typeof data !== 'object') {
    throw new HttpError(502, 'The Bible source returned an invalid response.')
  }
  return data
}

async function fetchTranslationPage(translationId, filename) {
  const translation = getTranslation(translationId)
  if (filename !== 'index.htm' && !/^[A-Z0-9]+\.htm$/.test(filename)) {
    throw new HttpError(400, 'Choose a valid Bible book or chapter.')
  }

  let response
  try {
    response = await fetchWithTimeout(new URL(filename, translation.sourceUrl), {
      headers: { accept: 'text/html' },
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error('eBible content request failed:', error)
    throw new HttpError(502, 'The Bible source is temporarily unavailable.')
  }

  if (response.status === 404) throw new HttpError(404, 'That Bible book or chapter was not found.')
  if (!response.ok) {
    console.error('eBible content request failed with status:', response.status)
    throw new HttpError(502, 'The Bible source is temporarily unavailable.')
  }

  const html = await response.text()
  if (!html.includes('<html') || html.length > 500_000) {
    throw new HttpError(502, 'The Bible source returned an invalid response.')
  }
  return html
}

export function listBibleTranslations() {
  return Object.values(translations)
}

export async function listBibleBooks(translationId) {
  const translation = getTranslation(translationId)
  if (translation.apiTranslationId) {
    const data = await fetchBibleApiData(translation, '')
    if (!Array.isArray(data.books)) {
      throw new HttpError(502, 'The Bible source returned no books.')
    }
    const books = data.books
      .filter((book) => /^[A-Z0-9]{2,4}$/.test(book.id) && typeof book.name === 'string')
      .map(({ id, name }) => ({ id, name }))
    if (!books.length) throw new HttpError(502, 'The Bible source returned no books.')
    return books
  }

  const html = await fetchTranslationPage(translationId, 'index.htm')
  const books = []
  const links = html.matchAll(/<li>\s*<a\b[^>]*href=['"]([A-Z0-9]+)\.htm['"][^>]*>([\s\S]*?)<\/a>\s*<\/li>/gi)

  for (const [, fileStem, linkText] of links) {
    const match = fileStem.match(/^([A-Z0-9]+?)(\d{2,3})$/)
    if (!match || Number(match[2]) !== 1) continue
    books.push({ id: match[1], name: cleanText(linkText) })
  }

  if (!books.length) throw new HttpError(502, 'The Bible source returned no books.')
  return books
}

export async function listBibleChapters(translationId, bookId) {
  if (typeof bookId !== 'string' || !/^[A-Z0-9]{2,4}$/.test(bookId)) {
    throw new HttpError(400, 'Choose a valid Bible book.')
  }

  const translation = getTranslation(translationId)
  if (translation.apiTranslationId) {
    const data = await fetchBibleApiData(translation, bookId)
    if (!Array.isArray(data.chapters)) {
      throw new HttpError(502, 'The Bible source returned no chapters.')
    }
    const chapters = data.chapters
      .filter((chapter) => chapter.book_id === bookId && Number.isInteger(chapter.chapter) && chapter.chapter > 0)
      .map(({ chapter }) => ({
        id: `${bookId}${String(chapter).padStart(2, '0')}`,
        number: chapter,
        name: String(chapter),
      }))
    if (!chapters.length) throw new HttpError(404, 'No chapters were found for that Bible book.')
    return chapters
  }

  const html = await fetchTranslationPage(translationId, `${bookId}.htm`)
  const chapters = []
  const links = html.matchAll(/<a\b[^>]*href=['"]([A-Z0-9]+)\.htm['"][^>]*>([\s\S]*?)<\/a>/gi)

  for (const [, fileStem, linkText] of links) {
    const match = fileStem.match(/^([A-Z0-9]+?)(\d{2,3})$/)
    if (!match || match[1] !== bookId) continue
    const number = Number(match[2])
    if (number < 1) continue
    chapters.push({ id: fileStem, number, name: cleanText(linkText) })
  }

  if (!chapters.length) throw new HttpError(404, 'No chapters were found for that Bible book.')
  return chapters
}

export async function getBibleChapter(translationId, bookId, chapterId) {
  if (
    typeof bookId !== 'string' ||
    !/^[A-Z0-9]{2,4}$/.test(bookId) ||
    typeof chapterId !== 'string' ||
    !/^[A-Z0-9]{4,7}$/.test(chapterId)
  ) {
    throw new HttpError(400, 'Choose a valid Bible chapter.')
  }

  const match = chapterId.match(/^([A-Z0-9]+?)(\d{2,3})$/)
  if (!match || match[1] !== bookId || Number(match[2]) < 1) {
    throw new HttpError(400, 'Choose a valid Bible chapter.')
  }

  const translation = getTranslation(translationId)
  if (translation.apiTranslationId) {
    const chapterNumber = Number(match[2])
    const data = await fetchBibleApiData(translation, `${bookId}/${chapterNumber}`)
    if (!Array.isArray(data.verses) || !data.verses.length) {
      throw new HttpError(502, 'The Bible source returned no verses.')
    }
    const verses = data.verses
      .filter((verse) => Number.isInteger(verse.verse) && verse.verse > 0 && typeof verse.text === 'string')
      .map((verse) => `<p><span class="verse" id="V${verse.verse}"><sup>${verse.verse}</sup> ${escapeHtml(verse.text)}</span></p>`)
      .join('')
    if (!verses) throw new HttpError(502, 'The Bible source returned no verses.')
    return {
      id: chapterId,
      bookId,
      number: chapterNumber,
      html: `<html><body><div class="main">${verses}</div></body></html>`,
      copyright: translation.copyright,
      license: translation.license,
      licenseUrl: translation.licenseUrl,
      sourceUrl: `${translation.sourceUrl}${bookId}/${chapterNumber}`,
      translationName: translation.name,
    }
  }

  const html = await fetchTranslationPage(translationId, `${chapterId}.htm`)
  return {
    id: chapterId,
    bookId,
    number: Number(match[2]),
    html,
    copyright: translation.copyright,
    license: translation.license,
    licenseUrl: translation.licenseUrl,
    sourceUrl: `${translation.sourceUrl}${chapterId}.htm`,
    translationName: translation.name,
  }
}
