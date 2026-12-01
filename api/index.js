import { handleRequest } from '../src/app.js'

export default function handleApiRequest(request, response) {
  const requestUrl = new URL(request.url, 'http://localhost')
  const routePath = requestUrl.searchParams.get('__path')

  if (routePath) {
    requestUrl.searchParams.delete('__path')
    requestUrl.searchParams.delete('daystarInternalRoute')
    request.url = `${routePath}${requestUrl.search}`
  }

  return handleRequest(request, response)
}
