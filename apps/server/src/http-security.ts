import type { IncomingHttpHeaders } from 'node:http'
import type { RequestHandler } from 'express'

const configured = process.env.MAZE_PUBLIC_ORIGIN
const publicSite = configured ? new URL(configured) : null
if (publicSite && (publicSite.protocol !== 'https:' || publicSite.origin !== configured)) {
  throw new Error('MAZE_PUBLIC_ORIGIN cần là origin HTTPS, không có đường dẫn hoặc dấu / cuối.')
}

export const secureSession = publicSite !== null || process.env.MAZE_SECURE_COOKIE === '1'

export function firstParty(headers: IncomingHttpHeaders) {
  if (headers['sec-fetch-site'] === 'cross-site') return false
  const { origin, host } = headers
  if (!origin) return true
  if (publicSite) return origin === publicSite.origin && host === publicSite.host
  if (!URL.canParse(origin)) return false
  const site = new URL(origin)
  return (site.protocol === 'http:' || site.protocol === 'https:') && site.origin === origin && site.host === host
}

export const responseSecurity: RequestHandler = (_request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Referrer-Policy', 'same-origin')
  if (publicSite) {
    response.setHeader('Strict-Transport-Security', 'max-age=31536000')
    response.setHeader('Content-Security-Policy', [
      "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'",
      "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", "media-src 'self' blob:",
      `connect-src 'self' wss://${publicSite.host}`,
    ].join('; '))
  }
  next()
}

export const trustLocalProxy = process.env.MAZE_TRUST_LOCAL_PROXY === '1'

/**
 * The client address of a request. Behind the single trusted proxy (Caddy) it is the last
 * X-Forwarded-For entry, the one that proxy appended; any earlier entry came from the client.
 * This matches Express with `trust proxy` set to 1.
 */
export function clientAddress(headers: IncomingHttpHeaders, remote: string | undefined) {
  const forwarded = headers['x-forwarded-for']
  const chain = (Array.isArray(forwarded) ? forwarded.join(',') : forwarded ?? '').split(',').map((part) => part.trim()).filter(Boolean)
  const address = trustLocalProxy && chain.length ? chain.at(-1)! : remote ?? 'unknown'
  return address.startsWith('::ffff:') ? address.slice(7) : address
}
