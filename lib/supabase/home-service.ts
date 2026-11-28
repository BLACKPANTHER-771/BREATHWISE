import type { SupabaseClient } from '@supabase/supabase-js'
import type { RoomAudit, HouseholdMember } from './types'

export interface IndoorAssessmentRecord {
  id?: string
  user_id?: string
  room_id?: string | null
  indoor_pm25: number
  estimated_cadr_needed: number
  status_label: 'good' | 'satisfactory' | 'moderate' | 'poor' | 'very-poor' | 'severe'
  recommendation_action?: string | null
  created_at?: string
}

/* ── Room Audit CRUD ────────────────────────────────────────────────────────── */

export async function fetchUserRooms(
  supabase: SupabaseClient,
  userId: string
): Promise<{ rooms: RoomAudit[]; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('rooms')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })

    if (error) return { rooms: [], error: new Error(error.message) }
    return { rooms: (data || []) as RoomAudit[], error: null }
  } catch (err: any) {
    return { rooms: [], error: err }
  }
}

export async function createRoom(
  supabase: SupabaseClient,
  userId: string,
  room: Omit<RoomAudit, 'id' | 'user_id' | 'created_at' | 'updated_at'>
): Promise<{ room: RoomAudit | null; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('rooms')
      .insert({
        user_id: userId,
        ...room,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single()

    if (error) return { room: null, error: new Error(error.message) }
    return { room: data as RoomAudit, error: null }
  } catch (err: any) {
    return { room: null, error: err }
  }
}

export async function updateRoom(
  supabase: SupabaseClient,
  userId: string,
  roomId: string,
  updates: Partial<Omit<RoomAudit, 'id' | 'user_id' | 'created_at'>>
): Promise<{ room: RoomAudit | null; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('rooms')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', roomId)
      .eq('user_id', userId)
      .select('*')
      .single()

    if (error) return { room: null, error: new Error(error.message) }
    return { room: data as RoomAudit, error: null }
  } catch (err: any) {
    return { room: null, error: err }
  }
}

export async function deleteRoom(
  supabase: SupabaseClient,
  userId: string,
  roomId: string
): Promise<{ success: boolean; error: Error | null }> {
  try {
    const { error } = await supabase
      .from('rooms')
      .delete()
      .eq('id', roomId)
      .eq('user_id', userId)

    if (error) return { success: false, error: new Error(error.message) }
    return { success: true, error: null }
  } catch (err: any) {
    return { success: false, error: err }
  }
}

/* ── Household Members CRUD ─────────────────────────────────────────────────── */

export async function fetchHouseholdMembers(
  supabase: SupabaseClient,
  userId: string
): Promise<{ members: HouseholdMember[]; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('household_members')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })

    if (error) return { members: [], error: new Error(error.message) }
    return { members: (data || []) as HouseholdMember[], error: null }
  } catch (err: any) {
    return { members: [], error: err }
  }
}

export async function createHouseholdMember(
  supabase: SupabaseClient,
  userId: string,
  member: Omit<HouseholdMember, 'id' | 'user_id' | 'created_at' | 'updated_at'>
): Promise<{ member: HouseholdMember | null; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('household_members')
      .insert({
        user_id: userId,
        ...member,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single()

    if (error) return { member: null, error: new Error(error.message) }
    return { member: data as HouseholdMember, error: null }
  } catch (err: any) {
    return { member: null, error: err }
  }
}

export async function updateHouseholdMember(
  supabase: SupabaseClient,
  userId: string,
  memberId: string,
  updates: Partial<Omit<HouseholdMember, 'id' | 'user_id' | 'created_at'>>
): Promise<{ member: HouseholdMember | null; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('household_members')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', memberId)
      .eq('user_id', userId)
      .select('*')
      .single()

    if (error) return { member: null, error: new Error(error.message) }
    return { member: data as HouseholdMember, error: null }
  } catch (err: any) {
    return { member: null, error: err }
  }
}

export async function deleteHouseholdMember(
  supabase: SupabaseClient,
  userId: string,
  memberId: string
): Promise<{ success: boolean; error: Error | null }> {
  try {
    const { error } = await supabase
      .from('household_members')
      .delete()
      .eq('id', memberId)
      .eq('user_id', userId)

    if (error) return { success: false, error: new Error(error.message) }
    return { success: true, error: null }
  } catch (err: any) {
    return { success: false, error: err }
  }
}

/* ── Indoor Assessments ─────────────────────────────────────────────────────── */

export async function saveIndoorAssessment(
  supabase: SupabaseClient,
  userId: string,
  assessment: Omit<IndoorAssessmentRecord, 'id' | 'user_id' | 'created_at'>
): Promise<{ assessment: IndoorAssessmentRecord | null; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('indoor_assessments')
      .insert({
        user_id: userId,
        ...assessment,
        created_at: new Date().toISOString(),
      })
      .select('*')
      .single()

    if (error) return { assessment: null, error: new Error(error.message) }
    return { assessment: data as IndoorAssessmentRecord, error: null }
  } catch (err: any) {
    return { assessment: null, error: err }
  }
}

export async function fetchIndoorAssessments(
  supabase: SupabaseClient,
  userId: string
): Promise<{ assessments: IndoorAssessmentRecord[]; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('indoor_assessments')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (error) return { assessments: [], error: new Error(error.message) }
    return { assessments: (data || []) as IndoorAssessmentRecord[], error: null }
  } catch (err: any) {
    return { assessments: [], error: err }
  }
}
