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

    const params = { secret: env.TURNSTILE_SECRET_KEY.trim(), response: token }
    const ip = request.headers.get('CF-Connecting-IP')
    if (ip) params.remoteip = ip

    let stage = 'timeout'
    try {
      const signal = AbortSignal.timeout(8000)
      stage = 'fetch'
      const response = await fetch(siteverify, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        // Older Workers runtimes reject redirect: 'error'. Never forward the secret.
        redirect: 'manual',
        signal,
      })
      stage = 'response'
      if (response.status >= 300 && response.status < 400) {
        console.warn('Unexpected Siteverify redirect', { status: response.status })
        return reply(502, 'verification_unavailable')
      }
      // Siteverify can return useful diagnostics on HTTP errors. Never log tokens or secrets.
      const result = await response.json().catch(() => null)
      if (!response.ok || result?.success !== true) {
        const codes = Array.isArray(result?.['error-codes']) ? result['error-codes'] : []
        console.warn('Siteverify rejected request', { status: response.status, codes })
        if (codes.includes('invalid-input-secret') || codes.includes('missing-input-secret')) {
          return reply(500, 'configuration_error')
        }
        if (response.status >= 500 || codes.includes('internal-error')) return reply(502, 'verification_unavailable')
        if (codes.includes('timeout-or-duplicate')) return reply(403, 'expired_or_used')
        if (codes.includes('invalid-input-response')) return reply(403, 'verification_failed')
        return reply(502, 'verification_unavailable')
      }
      if (result.hostname !== hostname) return reply(403, 'hostname_mismatch')
      return reply(200)
    } catch (error) {
      console.warn('Siteverify request failed', { stage, name: error.name })
      if (error.name === 'TimeoutError') return reply(504, 'verification_timeout')
      return reply(502, 'verification_unavailable')
    }
  },
}
