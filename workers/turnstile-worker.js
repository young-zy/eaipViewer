// Deploy as a Cloudflare module Worker on eaip.sinofsx.org/api/turnstile/verify.
// Store TURNSTILE_SECRET_KEY as a Worker secret. Enable pre-clearance on the widget.
// The browser receives cf_clearance from Cloudflare, not from this endpoint.
const hostname = 'eaip.sinofsx.org'
const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

function reply(status, error, headers = {}) {
  return Response.json(error ? { success: false, error } : { success: true }, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.hostname !== hostname || url.pathname !== '/api/turnstile/verify') {
      return reply(404, 'not_found')
    }
    if (request.method !== 'POST') return reply(405, 'method_not_allowed', { Allow: 'POST' })
    const origin = request.headers.get('Origin')
    if (origin && origin !== url.origin) return reply(403, 'invalid_origin')
    const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
    if (type !== 'application/json') return reply(415, 'expected_json')
    if (!env.TURNSTILE_SECRET_KEY) return reply(500, 'configuration_error')

    const body = await request.json().catch(() => null)
    const token = body?.token
    if (typeof token !== 'string' || token.length > 2048 || !token.trim()) {
      return reply(400, 'invalid_token')
    }

    const params = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token })
    const ip = request.headers.get('CF-Connecting-IP')
    if (ip) params.set('remoteip', ip)

    try {
      const response = await fetch(siteverify, {
        method: 'POST',
        body: params,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) return reply(502, 'verification_unavailable')
      const result = await response.json()
      if (typeof result?.success !== 'boolean') return reply(502, 'verification_unavailable')
      if (!result.success) {
        const codes = result['error-codes'] || []
        if (codes.includes('invalid-input-secret') || codes.includes('missing-input-secret')) {
          return reply(500, 'configuration_error')
        }
        if (codes.includes('internal-error')) return reply(502, 'verification_unavailable')
        return reply(403, codes.includes('timeout-or-duplicate') ? 'expired_or_used' : 'verification_failed')
      }
      if (result.hostname !== hostname) return reply(403, 'verification_failed')
      return reply(200)
    } catch (error) {
      if (error.name === 'TimeoutError') return reply(504, 'verification_timeout')
      return reply(502, 'verification_unavailable')
    }
  },
}
