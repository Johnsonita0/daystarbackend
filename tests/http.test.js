import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchWithTimeout, HttpError } from '../src/utils/http.js'

test('upstream requests are aborted at their deadline', async (t) => {
  t.mock.method(globalThis, 'fetch', (_url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  }))

  const keepAlive = setTimeout(() => {}, 50)
  try {
    await assert.rejects(
      fetchWithTimeout('https://upstream.example/resource', {}, 5),
      (error) => error instanceof HttpError && error.statusCode === 504,
    )
  } finally {
    clearTimeout(keepAlive)
  }
})
