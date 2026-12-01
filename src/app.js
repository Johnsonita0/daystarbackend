import { config } from './config/environment.js'
import { applyCors } from './middleware/cors.js'
import { handleV1Route } from './routes/v1.js'
import { HttpError, sendJson } from './utils/http.js'

export async function handleRequest(request, response) {
  response.setHeader('x-content-type-options', 'nosniff')
  if (!applyCors(request, response)) return

  if (request.method === 'OPTIONS') {
    response.writeHead(204)
    response.end()
    return
  }

  try {
    const requestUrl = new URL(request.url, 'http://localhost')
    if (request.method === 'GET' && requestUrl.pathname === '/api/v1/health') {
      sendJson(response, 200, { status: 'ok', service: 'daystar-connect-api' })
      return
    }

    await handleV1Route(request, response, requestUrl)
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.statusCode, {
        error: error.message,
        ...(error.details ? { details: error.details } : {}),
      })
      return
    }

    console.error('Unhandled API error:', error)
    sendJson(response, 500, { error: 'An unexpected server error occurred.' })
  }
}

export { config }
