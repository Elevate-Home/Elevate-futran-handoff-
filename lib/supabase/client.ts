import { createBrowserClient, type CookieOptions } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Module-scoped singleton. We reuse one browser client across the whole
 * app so that multiple components don't each instantiate their own
 * auth-state machine (which causes duplicate listeners and inconsistent
 * session reads). Exporting a plain `createClient()` factory keeps the
 * callsite API compatible with every existing import in the codebase.
 */
let cachedClient: SupabaseClient | null = null

export function createClient(): SupabaseClient {
  if (cachedClient) return cachedClient

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      'Supabase URL or anon key is missing. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in the Vercel project settings.'
    )
  }

  cachedClient = createBrowserClient(supabaseUrl, supabaseKey)
  return cachedClient
}

// Re-export commonly-used types for callers that want them without
// pulling a second import from @supabase/ssr.
export type { CookieOptions }
