/**
 * BreatheWise Supabase Database TypeScript Definitions
 * Aligned with the 18 hosted PostgreSQL tables established in Stage 2.
 */

export type AgeGroup = 'child' | 'teen' | 'adult' | 'senior'
export type BudgetTier = 'low' | 'medium' | 'high'
export type CommuteMode = 'metro' | 'car-ac' | 'twowheeler' | 'bus' | 'walk' | 'wfh' | 'public_transit' | string
export type ThemePreference = 'light' | 'dark' | 'system'
export type VentilationRating = 'poor' | 'moderate' | 'good'
export type AqiTier = 'good' | 'satisfactory' | 'moderate' | 'poor' | 'very-poor' | 'severe'

export interface Profile {
  id: string // UUID matching auth.users(id)
  display_name: string | null
  avatar_url: string | null
  age_group: AgeGroup | null
  primary_city: string
  health_vulnerabilities: string[]
  allergies: string[]
  commute_mode: CommuteMode
  typical_schedule: string | null
  budget_tier: BudgetTier
  onboarding_completed: boolean
  created_at: string
  updated_at: string
}

export interface UserPreferences {
  id: string
  user_id: string
  theme: ThemePreference
  aqi_alert_threshold: number
  notify_email: boolean
  notify_push: boolean
  notify_morning_briefing: boolean
  morning_briefing_time: string
  learned_weights: {
    cost_sensitivity: number
    outdoor_preference: number
    [key: string]: any
  }
  created_at: string
  updated_at: string
}

export interface SavedLocation {
  id: string
  user_id: string
  label: string
  address: string | null
  latitude: number
  longitude: number
  is_primary: boolean
  created_at: string
  updated_at: string
}

export interface RoomAudit {
  id: string
  user_id: string
  name: string
  area_sqm: number
  floor_number: number
  ventilation_rating: VentilationRating
  air_purifier_model: string | null
  has_hepa: boolean
  has_ac: boolean
  has_plants: boolean
  filter_last_replaced: string | null
  created_at: string
  updated_at: string
}

export interface HouseholdMember {
  id: string
  user_id: string
  name: string
  relationship: string | null
  age_group: AgeGroup | null
  health_vulnerabilities: string[]
  created_at: string
  updated_at: string
}

export type ForecastCategory =
  | 'good'
  | 'satisfactory'
  | 'moderate'
  | 'poor'
  | 'very-poor'
  | 'severe'
  | 'insufficient-data'

export interface AqiForecastRun {
  id: string
  station_id: string
  model_name: string
  cycle_anchor_at: string
  model_run_at: string | null
  forecast_for: string
  lead_hour: number
  pm25: number | null
  pm10: number | null
  no2: number | null
  so2: number | null
  co_ug: number | null
  co_mg: number | null
  o3: number | null
  raw_payload: Record<string, unknown> | null
  created_at: string
}

export interface AqiForecastActive {
  station_id: string
  forecast_for: string
  lead_hour: number
  aqi: number
  aqi_category: ForecastCategory
  dominant_pollutant: string | null
  pm25: number | null
  pm10: number | null
  no2: number | null
  so2: number | null
  co_mg: number | null
  o3: number | null
  model_name: string
  cycle_anchor_at: string
  model_run_at: string | null
  published_at: string
  disclaimer: string
}

