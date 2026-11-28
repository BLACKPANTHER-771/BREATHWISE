import type { UserContext, EnvironmentalContext, HealthSensitivity, CommuteMode } from './types'
import type { Profile, UserPreferences } from '../supabase/types'

export const DEFAULT_USER_CONTEXT: UserContext = {
  ageGroup: 'adult',
  sensitivities: [],
  commuteMode: 'metro',
  workoutTiming: 'morning',
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 220,
  budgetTier: 'medium',
  isAnonymous: true,
}

/**
 * Maps a persisted Supabase user profile into the deterministic PersonalizationEngine UserContext.
 */
export function profileToUserContext(
  profile: Profile | null,
  preferences?: UserPreferences | null
): Partial<UserContext> {
  if (!profile) return {}

  const sensitivities: HealthSensitivity[] = []
  if (Array.isArray(profile.health_vulnerabilities)) {
    for (const v of profile.health_vulnerabilities) {
      const lower = v.toLowerCase()
      if (lower.includes('asthma') && !sensitivities.includes('asthma')) sensitivities.push('asthma')
      if ((lower.includes('copd') || lower.includes('bronchitis')) && !sensitivities.includes('copd')) sensitivities.push('copd')
      if ((lower.includes('allergy') || lower.includes('rhinitis') || lower.includes('dust')) && !sensitivities.includes('allergic-rhinitis')) sensitivities.push('allergic-rhinitis')
      if (lower.includes('cardio') && !sensitivities.includes('cardiovascular')) sensitivities.push('cardiovascular')
    }
  }

  let commuteMode: CommuteMode = 'metro'
  if (profile.commute_mode) {
    const cm = profile.commute_mode.toLowerCase()
    if (cm.includes('metro') || cm.includes('rail')) commuteMode = 'metro'
    else if (cm.includes('car')) commuteMode = 'car-ac'
    else if (cm.includes('bus')) commuteMode = 'bus'
    else if (cm.includes('two') || cm.includes('bike') || cm.includes('scooter')) commuteMode = 'twowheeler'
    else if (cm.includes('walk')) commuteMode = 'walk'
    else if (cm.includes('wfh') || cm.includes('home')) commuteMode = 'wfh'
  }

  return {
    ageGroup: profile.age_group || 'adult',
    sensitivities,
    commuteMode,
    budgetTier: profile.budget_tier || 'medium',
    isAnonymous: false,
  }
}

export function buildEnvironmentalContext(rawStationData: any): EnvironmentalContext {
  const aqi = rawStationData?.cpcbAqi?.status === 'valid'
    ? rawStationData.cpcbAqi.aqi
    : rawStationData?.aqi || 286

  const category = (rawStationData?.cpcbAqi?.category || rawStationData?.category || 'poor') as any
  const dominantPollutant = rawStationData?.cpcbAqi?.dominantPollutant || rawStationData?.dominantPollutant || 'pm2.5'

  const pollutants: Record<string, { value: number; unit: string }> = {}
  if (Array.isArray(rawStationData?.pollutants)) {
    for (const p of rawStationData.pollutants) {
      if (p.name) {
        pollutants[p.name.toLowerCase()] = {
          value: Number(p.value) || 0,
          unit: p.unit || 'µg/m³',
        }
      }
    }
  }

  // Check freshness (stale if > 3 hours old)
  const observedAtUtc = rawStationData?.observedAtUtc || rawStationData?.observedAt || new Date().toISOString()
  const observedTime = new Date(observedAtUtc).getTime()
  const now = Date.now()
  const isStale = !isNaN(observedTime) && now - observedTime > 3 * 3600 * 1000

  return {
    aqi,
    category,
    dominantPollutant,
    pollutants,
    stationName: rawStationData?.station?.name || rawStationData?.stationName || 'Anand Vihar, New Delhi - DPCC',
    stationId: rawStationData?.station?.id || rawStationData?.stationId || 235,
    observedAtUtc,
    isStale,
  }
}
