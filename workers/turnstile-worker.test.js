import assert from 'node:assert/strict'
import test from 'node:test'
import worker from './turnstile-worker.js'

const hostname = 'eaip.sinofsx.org'
for (const [status, result, expected, error] of [
  [200, { success: true, hostname }, 200],
  [307, { success: true, hostname }, 502, 'verification_unavailable'],
  [400, { 'error-codes': ['invalid-input-secret'] }, 500, 'configuration_error'],
  [400, { 'error-codes': ['invalid-input-response'] }, 403, 'verification_failed'],
  [200, { success: false, 'error-codes': ['timeout-or-duplicate'] }, 403, 'expired_or_used'],
  [200, { success: true, hostname: 'other.example' }, 403, 'hostname_mismatch'],
  [503, { success: true, hostname }, 502, 'verification_unavailable'],
  [502, null, 502, 'verification_unavailable'],
]) {
  test('Siteverify HTTP ' + status + ' → ' + (error || 'success'), async t => {
    const upstream = t.mock.method(globalThis, 'fetch', async () => result
      ? Response.json(result, { status })
      : new Response('Bad Gateway', { status }))
    const request = new Request('https://' + hostname + '/api/turnstile/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'sample' }),
    })
    const response = await worker.fetch(request, { TURNSTILE_SECRET_KEY: ' mock ' })
    const [, options] = upstream.mock.calls[0].arguments
    assert.equal(options.redirect, 'manual')
    assert.equal(upstream.mock.callCount(), 1)
    assert.equal(options.headers['Content-Type'], 'application/json')
    assert.deepEqual(JSON.parse(options.body), { secret: 'mock', response: 'sample' })
    assert.equal(response.status, expected)
    assert.deepEqual(await response.json(), error ? { success: false, error } : { success: true })
  })
}
