// Refuses to deploy a build that contains a Supabase secret or service_role key, or that is
// missing the Supabase settings. Run automatically by `npm run deploy`.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const DIST = 'dist'
// supabase-js itself contains the bare prefixes as string literals, so match real key bodies only.
const PUBLISHABLE_KEY = /sb_publishable_[A-Za-z0-9_-]{20,}/
const FORBIDDEN = [
  { pattern: /sb_secret_[A-Za-z0-9_-]{20,}/, why: 'Supabase secret key' },
  // Impeccable live mode injects a localhost design helper into index.html while it runs.
  { pattern: /impeccable-live-start|localhost:8400/, why: 'leftover Impeccable live-mode script (run `impeccable live-server stop`)' },
  { pattern: /c2VydmljZV9yb2xl/, why: 'service_role JWT (legacy secret key)' },
  // Turnstile site keys are 24 characters (0x4 + 21); secret keys are longer and live only in Supabase.
  { pattern: /0x4[A-Za-z0-9_-]{25,}/, why: 'Turnstile secret key' },
]

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

const problems = []
let hasPublishableKey = false
for (const file of files(DIST).filter((f) => /\.(js|html|css|json|webmanifest)$/.test(f))) {
  const text = readFileSync(file, 'utf8')
  if (PUBLISHABLE_KEY.test(text)) hasPublishableKey = true
  for (const { pattern, why } of FORBIDDEN) {
    if (pattern.test(text)) problems.push(`${file}: contains a ${why}`)
  }
}
if (!hasPublishableKey) problems.push('build has no Supabase publishable key (is .env.local set?)')

if (problems.length) {
  console.error('Deploy blocked:\n- ' + problems.join('\n- '))
  process.exit(1)
}
console.log('dist check passed: publishable key only, no secrets.')
