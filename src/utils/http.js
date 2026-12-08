export class HttpError extends Error {
  constructor(statusCode, message, details) {
    super(message)
    this.name = 'HttpError'
    this.statusCode = statusCode
    this.details = details
  }
}

export function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(payload))
}

export function sendPublicJson(response, statusCode, payload, maxAgeSeconds) {
  const staleWhileRevalidateSeconds = maxAgeSeconds * 5
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'cache-control': `public, max-age=0, s-maxage=${maxAgeSeconds}, stale-while-revalidate=${staleWhileRevalidateSeconds}`,
  })
  response.end(JSON.stringify(payload))
}

export async function fetchWithTimeout(input, options = {}, timeoutMs = 8_000) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal

  try {
    return await fetch(input, { ...options, signal })
  } catch (error) {
    if (timeoutSignal.aborted && !options.signal?.aborted) {
      throw new HttpError(504, 'An upstream service timed out. Please try again.')
    }
    throw error
  }
}

export async function readJsonBody(request, maxBytes = 16_384) {
  const chunks = []
  let bytesRead = 0

  for await (const chunk of request) {
    bytesRead += chunk.length
    if (bytesRead > maxBytes) {
      throw new HttpError(413, 'Request body is too large.')
    }
    chunks.push(chunk)
  }

  let body
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.')
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object.')
  }

  return body
}
