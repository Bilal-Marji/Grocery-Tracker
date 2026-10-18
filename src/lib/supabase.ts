import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type Client = SupabaseClient

/**
 * Returns null when the build has no Supabase settings, so the app can show setup help
 * instead of crashing. The publishable key is designed to be public; Row Level Security
 * is what protects the data.
 */
function createSupabaseClient(): Client | null {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return null
  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Password login only; there are no magic-link redirects to parse.
      detectSessionInUrl: false,
      storageKey: 'grocery-tracker-auth',
    },
  })
}

export const supabase = createSupabaseClient()
