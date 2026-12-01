import { config } from '../config/environment.js'
import { sendJson } from '../utils/http.js'

export function applyCors(request, response) {
  const origin = request.headers.origin
  if (!origin) return true

  if (!config.allowedOrigins.has(origin)) {
    sendJson(response, 403, { error: 'Origin is not allowed.' })
    return false
  }

  response.setHeader('access-control-allow-origin', origin)
  response.setHeader('access-control-allow-methods', 'GET, POST, PATCH, DELETE, OPTIONS')
  response.setHeader('access-control-allow-headers', 'Content-Type, Authorization')
  response.setHeader('access-control-max-age', '600')
  response.setHeader('vary', 'Origin')
  return true
}
