import { createBrowserClient } from '@supabase/ssr'

/**
 * Creates a browser-side Supabase client using public environment variables.
 * Safe for client components; uses cookie storage under the hood for session management.
 */
export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuqeskcvfyjqjxbdcsbu.supabase.co'
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_zCuJdgCnF0b10zM0i3Y3mg_vbcyGICj'

  return createBrowserClient(supabaseUrl, supabaseKey)
}
