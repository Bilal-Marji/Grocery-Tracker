import { describe, expect, it } from 'vitest'
import { handle } from './edge'

const SECURITY = {
  'Content-Security-Policy': "default-src 'self'",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Frame-Options': 'DENY',
}

function assets(headers: Record<string, string>, status = 200) {
  return { fetch: async () => new Response('<!doctype html>', { status, headers }) }
}

describe('edge worker', () => {
  it('lets the root page be indexed and keeps every other header', async () => {
    const res = await handle(new Request('https://example.test/'), {
      ASSETS: assets({ ...SECURITY, 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Content-Type': 'text/html' }),
    })
    expect(res.status).toBe(200)
    expect(res.headers.has('X-Robots-Tag')).toBe(false)
    for (const [name, value] of Object.entries(SECURITY)) expect(res.headers.get(name)).toBe(value)
    expect(res.headers.get('Content-Type')).toBe('text/html')
    expect(await res.text()).toBe('<!doctype html>')
  })

  it('treats the root with a query string as the root', async () => {
    const res = await handle(new Request('https://example.test/?ref=x'), {
      ASSETS: assets({ 'X-Robots-Tag': 'noindex' }),
    })
    expect(res.headers.has('X-Robots-Tag')).toBe(false)
  })

  it('leaves any other path alone', async () => {
    for (const path of ['/index.html', '/pantry', '/join/ABCDEFGH', '/privacy/']) {
      const res = await handle(new Request(`https://example.test${path}`), { ASSETS: assets({ 'X-Robots-Tag': 'noindex' }) })
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex')
    }
  })

  it('passes redirects and errors through unchanged', async () => {
    const res = await handle(new Request('https://example.test/'), { ASSETS: assets({ Location: '/x' }, 307) })
    expect(res.status).toBe(307)
    expect(res.headers.get('Location')).toBe('/x')
  })
})
