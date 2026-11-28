import type { SupabaseClient } from '@supabase/supabase-js'
import type { Profile, UserPreferences } from './types'

/**
 * Fetches the user profile from public.profiles.
 */
export async function fetchUserProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<{ profile: Profile | null; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()

    if (error) {
      return { profile: null, error: new Error(error.message) }
    }
    return { profile: data as Profile | null, error: null }
  } catch (err: any) {
    return { profile: null, error: err }
  }
}

/**
 * Updates or upserts user profile data in public.profiles.
 */
export async function updateUserProfile(
  supabase: SupabaseClient,
  userId: string,
  updates: Partial<Omit<Profile, 'id' | 'created_at'>>
): Promise<{ profile: Profile | null; error: Error | null }> {
  try {
    const payload = {
      ...updates,
      updated_at: new Date().toISOString(),
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', userId)
      .select('*')
      .maybeSingle()

    if (error) {
      return { profile: null, error: new Error(error.message) }
    }
    return { profile: data as Profile | null, error: null }
  } catch (err: any) {
    return { profile: null, error: err }
  }
}

/**
 * Fetches user preferences from public.user_preferences.
 */
export async function fetchUserPreferences(
  supabase: SupabaseClient,
  userId: string
): Promise<{ preferences: UserPreferences | null; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()

    if (error) {
      return { preferences: null, error: new Error(error.message) }
    }
    return { preferences: data as UserPreferences | null, error: null }
  } catch (err: any) {
    return { preferences: null, error: err }
  }
}

/**
 * Updates user preferences in public.user_preferences.
 */
export async function updateUserPreferences(
  supabase: SupabaseClient,
  userId: string,
  updates: Partial<Omit<UserPreferences, 'id' | 'user_id' | 'created_at'>>
): Promise<{ preferences: UserPreferences | null; error: Error | null }> {
  try {
    const payload = {
      ...updates,
      updated_at: new Date().toISOString(),
    }

    const { data, error } = await supabase
      .from('user_preferences')
      .update(payload)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle()

    if (error) {
      return { preferences: null, error: new Error(error.message) }
    }
    return { preferences: data as UserPreferences | null, error: null }
  } catch (err: any) {
    return { preferences: null, error: err }
  }
}

/**
 * Convenience method: Fetches authenticated user, profile, and preferences together.
 */
export async function fetchAuthenticatedUserData(supabase: SupabaseClient) {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { user: null, profile: null, preferences: null, error: authError }
  }

  const [profileRes, prefsRes] = await Promise.all([
    fetchUserProfile(supabase, user.id),
    fetchUserPreferences(supabase, user.id),
  ])

  return {
    user,
    profile: profileRes.profile,
    preferences: prefsRes.preferences,
    error: profileRes.error || prefsRes.error || null,
  }
}
