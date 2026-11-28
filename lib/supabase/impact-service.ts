import type { SupabaseClient } from '@supabase/supabase-js'

export interface ImpactEntry {
  id: string
  user_id: string
  action_type: string
  category: string
  estimated_exposure_reduction_pct: number | null
  estimated_co2_kg_avoided: number | null
  documented_assumptions: string
  action_date: string
  created_at: string
}

export interface RecommendationFeedbackRecord {
  id?: string
  user_id: string
  recommendation_id: string
  status: 'helpful' | 'not-helpful' | 'followed' | 'modified' | 'skipped'
  rejection_reason?: string | null
  alternative_selected?: string | null
  user_note?: string | null
  satisfaction_rating?: number | null
  created_at?: string
}

export interface FeedbackSubmissionOptions {
  recommendation_id: string
  status: 'helpful' | 'not-helpful' | 'followed' | 'modified' | 'skipped'
  rejection_reason?: string | null
  alternative_selected?: string | null
  user_note?: string | null
  satisfaction_rating?: number | null
  // Recommendation metadata (used to create parent record in public.recommendations if dynamic)
  title?: string
  description?: string
  category?: string
  priority?: string
  evidence_citation?: string
  caveats?: string
}

/**
 * Checks if a string is a standard UUID.
 */
export function isValidUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
}

/**
 * Reliable timezone-aware helper to derive the Indian calendar date (YYYY-MM-DD).
 * Evaluates strictly within 'Asia/Kolkata' (IST, UTC+05:30) across Browser, Node.js,
 * and Cloudflare Workers runtime, without manual millisecond addition or locale drift.
 */
export function getIndiaCalendarDate(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = formatter.formatToParts(date)
  const year = parts.find((p) => p.type === 'year')?.value
  const month = parts.find((p) => p.type === 'month')?.value
  const day = parts.find((p) => p.type === 'day')?.value
  return `${year}-${month}-${day}`
}

/**
 * Produces a deterministic UUIDv4-shaped string for non-UUID recommendation identifiers.
 * Guarantees cross-environment compatibility in Browser, Node.js, and Cloudflare Workers.
 */
export function toDeterministicUuid(seed: string): string {
  if (isValidUuid(seed)) return seed

  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x12345678, h4 = 0x87654321
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
    h3 = Math.imul(h3 ^ ch, 2246822507)
    h4 = Math.imul(h4 ^ ch, 3266489909)
  }
  const toHex = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
  const hex = toHex(h1) + toHex(h2) + toHex(h3) + toHex(h4)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/* ── Impact Ledger Queries & Operations (Atomic & Race-Condition Safe) ───────── */

export async function fetchUserImpactLedger(
  supabase: SupabaseClient,
  userId: string
): Promise<{ entries: ImpactEntry[]; error: Error | null }> {
  try {
    const { data, error } = await supabase
      .from('impact_ledger')
      .select('*')
      .eq('user_id', userId)
      .order('action_date', { ascending: false })

    if (error) return { entries: [], error: new Error(error.message) }
    return { entries: (data || []) as ImpactEntry[], error: null }
  } catch (err: any) {
    return { entries: [], error: err }
  }
}

/**
 * Records a verified clean-air action with database-level atomic duplicate prevention.
 * 
 * AUDIT CORRECTION (Stage 3C):
 * Replaces the previous check-then-insert pattern with atomic insertion against the
 * unique index constraint (uq_impact_user_action_date). If concurrent requests or retries
 * submit identical actions on the same day, PostgreSQL returns code 23505 (unique_violation),
 * which is cleanly caught and reported as isDuplicate: true without data corruption or duplicates.
 */
export async function recordImpactAction(
  supabase: SupabaseClient,
  userId: string,
  entry: {
    action_type: string
    category: string
    estimated_exposure_reduction_pct?: number | null
    estimated_co2_kg_avoided?: number | null
    documented_assumptions: string
    action_date?: string
  }
): Promise<{ entry: ImpactEntry | null; error: Error | null; isDuplicate?: boolean }> {
  try {
    const targetDate = entry.action_date || getIndiaCalendarDate()

    // Pre-check for immediate local feedback, backed by DB constraint
    const { data: existing } = await supabase
      .from('impact_ledger')
      .select('id')
      .eq('user_id', userId)
      .eq('action_type', entry.action_type)
      .eq('action_date', targetDate)
      .maybeSingle()

    if (existing) {
      return { entry: null, error: null, isDuplicate: true }
    }

    const { data, error } = await supabase
      .from('impact_ledger')
      .insert({
        user_id: userId,
        action_type: entry.action_type,
        category: entry.category,
        estimated_exposure_reduction_pct: entry.estimated_exposure_reduction_pct ?? null,
        estimated_co2_kg_avoided: entry.estimated_co2_kg_avoided ?? null,
        documented_assumptions: entry.documented_assumptions,
        action_date: targetDate,
        created_at: new Date().toISOString(),
      })
      .select('*')
      .single()

    if (error) {
      // PostgreSQL unique_violation code 23505 under concurrent race condition
      if (
        error.code === '23505' ||
        error.message?.includes('duplicate key') ||
        error.message?.includes('uq_impact_user_action_date')
      ) {
        return { entry: null, error: null, isDuplicate: true }
      }
      return { entry: null, error: new Error(error.message) }
    }

    return { entry: data as ImpactEntry, error: null, isDuplicate: false }
  } catch (err: any) {
    return { entry: null, error: err }
  }
}

/* ── Recommendation Feedback Operations (Idempotent & Updatable) ─────────────── */

/**
 * Ensures a parent record exists in public.recommendations to satisfy foreign key constraints
 * for dynamic client-generated recommendations before feedback insertion.
 */
async function ensureRecommendationRecord(
  supabase: SupabaseClient,
  userId: string,
  recId: string,
  meta?: {
    title?: string
    description?: string
    category?: string
    priority?: string
    evidence_citation?: string
    caveats?: string
  }
): Promise<string> {
  const uuid = toDeterministicUuid(recId)

  // Check if already in recommendations table
  const { data: existing } = await supabase
    .from('recommendations')
    .select('id')
    .eq('id', uuid)
    .maybeSingle()

  if (existing?.id) return existing.id

  // Insert parent recommendation row for referential integrity
  const category = (['exercise', 'commute', 'indoor', 'masking', 'routine', 'alert'].includes(meta?.category || '')
    ? meta?.category
    : 'indoor') as string

  const priority = (['critical-safety', 'high', 'general', 'medium', 'low'].includes(meta?.priority || '')
    ? meta?.priority
    : 'general') as string

  await supabase
    .from('recommendations')
    .insert({
      id: uuid,
      user_id: userId,
      title: meta?.title || 'Personalized Environmental Recommendation',
      description: meta?.description || 'Daily recommended action',
      category,
      priority,
      evidence_citation: meta?.evidence_citation || 'Official CPCB / WHO Norms',
      caveats: meta?.caveats || null,
      eligible_date: getIndiaCalendarDate(),
      created_at: new Date().toISOString(),
    })

  return uuid
}

/**
 * Persists or updates recommendation feedback for an authenticated user.
 * 
 * AUDIT REQUIREMENTS (Stage 3C):
 * 1. Associative ownership: tied strictly to auth.uid() and recommendation UUID.
 * 2. Idempotent & Updatable: checks for existing feedback and updates status (helpful <-> not-helpful).
 * 3. Prevents duplicate or conflicting rows for the same recommendation.
 * 4. Model Training Isolation: feedback is strictly logged for preference analysis and ranking,
 *    NEVER automatically retraining AI or overriding Phase 4 safety rules.
 */
export async function recordRecommendationFeedback(
  supabase: SupabaseClient,
  userId: string,
  feedback: FeedbackSubmissionOptions
): Promise<{ success: boolean; error: Error | null; isUpdate?: boolean }> {
  try {
    const recUuid = await ensureRecommendationRecord(supabase, userId, feedback.recommendation_id, {
      title: feedback.title,
      description: feedback.description,
      category: feedback.category,
      priority: feedback.priority,
      evidence_citation: feedback.evidence_citation,
      caveats: feedback.caveats,
    })

    // Check if user has already submitted feedback for this recommendation
    const { data: existing } = await supabase
      .from('recommendation_feedback')
      .select('id, status')
      .eq('user_id', userId)
      .eq('recommendation_id', recUuid)
      .maybeSingle()

    if (existing?.id) {
      // Update existing record to avoid duplicate/conflicting records
      const { error: updateErr } = await supabase
        .from('recommendation_feedback')
        .update({
          status: feedback.status,
          rejection_reason: feedback.rejection_reason || null,
          alternative_selected: feedback.alternative_selected || null,
          user_note: feedback.user_note || null,
          satisfaction_rating: feedback.satisfaction_rating || null,
        })
        .eq('id', existing.id)

      if (updateErr) return { success: false, error: new Error(updateErr.message) }
      return { success: true, error: null, isUpdate: true }
    }

    // Insert fresh feedback record
    const { error: insertErr } = await supabase
      .from('recommendation_feedback')
      .insert({
        user_id: userId,
        recommendation_id: recUuid,
        status: feedback.status,
        rejection_reason: feedback.rejection_reason || null,
        alternative_selected: feedback.alternative_selected || null,
        user_note: feedback.user_note || null,
        satisfaction_rating: feedback.satisfaction_rating || null,
        created_at: new Date().toISOString(),
      })

    if (insertErr) {
      // Handle race condition on uq_feedback_user_recommendation
      if (insertErr.code === '23505' || insertErr.message?.includes('duplicate key')) {
        const { error: retryUpdateErr } = await supabase
          .from('recommendation_feedback')
          .update({ status: feedback.status })
          .eq('user_id', userId)
          .eq('recommendation_id', recUuid)

        if (retryUpdateErr) return { success: false, error: new Error(retryUpdateErr.message) }
        return { success: true, error: null, isUpdate: true }
      }
      return { success: false, error: new Error(insertErr.message) }
    }

    return { success: true, error: null, isUpdate: false }
  } catch (err: any) {
    return { success: false, error: err }
  }
}

/**
 * Retrieves feedback records for the authenticated user respecting RLS.
 */
export async function fetchUserRecommendationFeedback(
  supabase: SupabaseClient,
  userId: string,
  recommendationId?: string
): Promise<{ feedback: RecommendationFeedbackRecord[]; error: Error | null }> {
  try {
    let query = supabase
      .from('recommendation_feedback')
      .select('*')
      .eq('user_id', userId)

    if (recommendationId) {
      const recUuid = toDeterministicUuid(recommendationId)
      query = query.eq('recommendation_id', recUuid)
    }

    const { data, error } = await query.order('created_at', { ascending: false })
    if (error) return { feedback: [], error: new Error(error.message) }
    return { feedback: (data || []) as RecommendationFeedbackRecord[], error: null }
  } catch (err: any) {
    return { feedback: [], error: err }
  }
}
