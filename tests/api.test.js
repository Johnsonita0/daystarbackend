import assert from 'node:assert/strict'
import test from 'node:test'
import apiHandler from '../api/v1/[...route].js'

test('Vercel API route serves the health endpoint', async () => {
  const response = {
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

  await apiHandler(
    { method: 'GET', url: '/api/v1/health', headers: {} },
    response,
  )

  assert.equal(response.statusCode, 200)
  assert.deepEqual(JSON.parse(response.body), {
    status: 'ok',
    service: 'daystar-connect-api',
  })
})

test('Vercel API route allows authenticated frontend preflight requests', async () => {
  const response = {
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

  await apiHandler(
    {
      method: 'OPTIONS',
      url: '/api/v1/admin/business-submissions/ad-1/status',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-headers': 'authorization,content-type',
      },
    },
    response,
  )

  assert.equal(response.statusCode, 204)
  assert.match(response.headers['access-control-allow-methods'], /PATCH/)
  assert.match(response.headers['access-control-allow-headers'], /Authorization/)
})
