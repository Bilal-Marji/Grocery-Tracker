// The Cloudflare Worker in front of the static site. wrangler.toml runs it only for the root page
// (`run_worker_first = ["/"]`); every other request goes straight to the static assets.
//
// public/_headers sends `X-Robots-Tag: noindex` everywhere and detaches it for the pages search
// engines may list. That works for /privacy and /terms, but in production Cloudflare kept the header
// on the root page whatever rule we wrote for it, so the welcome page drops it here instead.
// Everything else on the response, including the security headers, stays as the assets sent it.

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

/** Paths whose page search engines may list. Must match the detach rules in public/_headers. */
const INDEXABLE = new Set(['/'])

export async function handle(request: Request, env: Env): Promise<Response> {
  const response = await env.ASSETS.fetch(request)
  if (!INDEXABLE.has(new URL(request.url).pathname) || !response.headers.has('X-Robots-Tag')) return response
  const indexable = new Response(response.body, response)
  indexable.headers.delete('X-Robots-Tag')
  return indexable
}

export default { fetch: handle }
