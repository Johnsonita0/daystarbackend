const defaultOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]
const deployedFrontendOrigins = [
  'https://daystar-hazel.vercel.app',
  'https://rccgdaystar.com.ng',
  'https://www.rccgdaystar.com.ng',
]
const configuredOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.')
}

export const config = {
  port,
  allowedOrigins: new Set([...defaultOrigins, ...configuredOrigins, ...deployedFrontendOrigins]),
}
