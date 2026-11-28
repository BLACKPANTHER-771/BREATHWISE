import { createBrowserClient } from '@supabase/ssr'

/**
 * Creates a browser-side Supabase client using public environment variables.
 * Safe for client components; uses cookie storage under the hood for session management.
 */
export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!

  return createBrowserClient(supabaseUrl, supabaseKey)
}
