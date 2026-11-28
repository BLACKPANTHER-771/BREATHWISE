/**
 * BreatheWise Phase 7C.18 — Deterministic Indoor Air Quality Model
 * 
 * Implements mass-balance indoor particulate dynamics:
 *   C_in = (P × a × C_out) / (a + k + CADR_eff / V)
 * 
 * Where:
 *   C_out: Ambient outdoor PM2.5 concentration (µg/m³) from user's selected station
 *   P: Aerosol penetration coefficient of building envelope (0.80 for fine particulate)
 *   a: Air infiltration / exchange rate (h⁻¹) based on ventilation rating
 *   k: Deposition rate of PM2.5 onto indoor surfaces (0.20 h⁻¹)
 *   CADR_eff: Effective Clean Air Delivery Rate (m³/h) adjusted for illustrative filter age heuristic
 *   V: Room air volume (m³) = area_sqm × ceiling_height (default 2.7m statutory height)
 * 
 * Strict Data Integrity & Honesty Rules:
 * 1. Modeled Estimate Only: Displayed strictly as "Estimated Indoor PM2.5 (µg/m³)".
 *    Never converted into an official CPCB AQI or presented as a real indoor sensor reading.
 * 2. Transparent Qualification: Envelope penetration, infiltration, deposition, and ceiling
 *    height are explicit assumptions; purifier specs are registry nominal values.
 * 3. Filter Degradation Heuristic: Derating is explicitly qualified as an illustrative
 *    conservative heuristic based on Delhi NCR particulate loading, not a universal physical law.
 * 4. User-Scoped Isolation: Local storage is strictly scoped per authenticated user ID.
 * 5. Hardware Sensor Gate: Sensor state requires verified device authentication; unverified claims rejected.
 * 6. Explicit Demo Marking: Demo templates are flagged with isDemo: true and never confused with real user data.
 * 7. Selected Station Baseline: Estimate dynamically uses the user's selected station and observation timestamp.
 */

import type { AqiCategory } from '@/lib/types'
import type { VentilationRating, RoomAudit } from '@/lib/supabase/types'

export interface ModelSourceCitation {
  parameter: string
  assumedValue: string | number
  sourceReference: string
  qualification: string
}

export const INDOOR_MODEL_CITATIONS: ModelSourceCitation[] = [
  {
    parameter: 'Envelope Penetration Coefficient (P)',
    assumedValue: 0.80,
    sourceReference: 'US-EPA Indoor Air Quality Scientific Literature / Liu & Nazaroff (2001)',
    qualification: 'Theoretical assumption: Typical residential building envelope penetration for fine particulate (0.1–2.5 µm) ranges between 0.70 and 0.90 depending on crack geometry and window sealing.',
  },
  {
    parameter: 'Air Infiltration Rate (a)',
    assumedValue: '0.50 (poor/sealed) | 0.85 (moderate/closed) | 2.00 (good/open) h⁻¹',
    sourceReference: 'ASHRAE Handbook of Fundamentals (Residential Infiltration & Ventilation)',
    qualification: 'Heuristic operational assumption: Reflects air exchange across building envelopes in urban Delhi residential construction.',
  },
  {
    parameter: 'Indoor Deposition Rate (k)',
    assumedValue: '0.20 h⁻¹',
    sourceReference: 'Thatcher & Layton (1995) Deposition of airborne particles onto surfaces',
    qualification: 'Empirical reference value for aerosol gravitational settling and surface deposition in indoor environments.',
  },
  {
    parameter: 'Ceiling Height & Room Volume (V)',
    assumedValue: '2.7 m standard ceiling height (V = Area × 2.7)',
    sourceReference: 'Bureau of Indian Standards (National Building Code of India, SP 7: 2016)',
    qualification: 'Standard statutory residential ceiling height in India; actual room volume varies if lofts, false ceilings, or high ceilings exist.',
  },
  {
    parameter: 'Purifier CADR Registry',
    assumedValue: 'Model-specific lookup (250–590 m³/h)',
    sourceReference: 'ANSI/AHAM AC-1 (2020) Clean Air Delivery Rate Standard / Manufacturer Specifications',
    qualification: 'Nominal clean air delivery under high fan speed and pristine filter conditions. Real operating performance is derated when operating on quiet/low speeds.',
  },
  {
    parameter: 'Filter Age Derating (Illustrative Heuristic)',
    assumedValue: '15% reduction > 180 days; 30% reduction > 365 days',
    sourceReference: 'Illustrative heuristic based on heavy seasonal particulate loading (150–350 µg/m³ PM2.5 in Delhi NCR)',
    qualification: 'Conservative operational heuristic. Actual filter loading depends on daily operating hours, pre-filter vacuuming frequency, room dust sources, and fan speed.',
  },
]

export interface IndoorModelInput {
  outdoorPm25: number | null | undefined
  outdoorTimestamp?: string | null
  outdoorStationName?: string | null
  outdoorSource?: string | null
  room?: (Partial<RoomAudit> & { isDemo?: boolean }) | null
  hardwareSensor?: {
    paired: boolean
    isVerifiedDevice?: boolean
    pm25: number
    sensorName?: string
    timestamp?: string
  } | null
}

export type IndoorModelStatus =
  | 'unconfigured'
  | 'incomplete_outdoor_data'
  | 'modeled'
  | 'sensor_measured'

export interface IndoorEstimateResult {
  status: IndoorModelStatus
  indoorPm25: number | null
  category: AqiCategory | null
  categoryLabel: string
  purifierActive: boolean
  hasHardwareSensor: boolean
  sensorName?: string
  confidence: 'high' | 'medium' | 'low' | 'none'
  isDemo?: boolean
  outdoorStationName?: string
  outdoorTimestamp?: string
  outdoorSource?: string
  parameters?: {
    penetrationFactor: number
    airExchangeRate: number
    depositionRate: number
    roomVolumeM3: number
    effectiveCadrM3h: number
    totalAch: number
    reductionPct: number
    filterDegradationFactor: number
  }
  citations: ModelSourceCitation[]
  assumption: string
  tip: string
  isEstimated: boolean
}

/**
 * Standard CADR specifications (m³/h) for verified commercial models
 * Source: ANSI/AHAM AC-1 testing & manufacturer technical data sheets
 */
export const KNOWN_PURIFIER_CADR_M3H: Record<string, number> = {
  'coway airmega 150': 250,
  'coway airmega 200': 300,
  'philips 2000i': 330,
  'philips 1000i': 270,
  'mi smart air 4': 400,
  'mi smart air purifier 4': 400,
  'mi air purifier 3h': 380,
  'dyson purifier hot+cool': 290,
  'blueair blue 211+': 590,
  'levoit core 300': 240,
}

const DEFAULT_CEILING_HEIGHT_M = 2.7
const DEFAULT_HEPA_CADR_M3H = 250 // Standard AHAM reference CADR for medium residential room
const MAX_OUTDOOR_AGE_MS = 24 * 60 * 60 * 1000 // 24 hours

/**
 * User-Scoped Storage Utility Helpers
 */
export function getRoomStorageKey(userId?: string | null): string {
  if (userId && typeof userId === 'string' && userId.trim().length > 0) {
    return `breathewise_rooms_${userId.trim()}`
  }
  return 'breathewise_rooms_guest'
}

export function loadScopedRooms(userId?: string | null): (Partial<RoomAudit> & { isDemo?: boolean })[] {
  if (typeof window === 'undefined') return []
  try {
    const key = getRoomStorageKey(userId)
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveScopedRooms(userId: string | null | undefined, rooms: (Partial<RoomAudit> & { isDemo?: boolean })[]): void {
  if (typeof window === 'undefined') return
  try {
    const key = getRoomStorageKey(userId)
    localStorage.setItem(key, JSON.stringify(rooms))
  } catch {}
}

export function clearScopedRooms(userId?: string | null): void {
  if (typeof window === 'undefined') return
  try {
    const key = getRoomStorageKey(userId)
    localStorage.removeItem(key)
  } catch {}
}

/**
 * Resolves air exchange rate 'a' (h⁻¹) from room ventilation rating
 */
export function resolveAirExchangeRate(ventilation?: VentilationRating | null): number {
  switch (ventilation) {
    case 'poor':
      // Sealed room, weather-stripped doors/windows
      return 0.50
    case 'good':
      // Open windows, active natural draft/cross-ventilation
      return 2.00
    case 'moderate':
    default:
      // Standard residential room with closed windows & typical door gaps
      return 0.85
  }
}

/**
 * Resolves CADR (m³/h) from purifier model and filter condition.
 * Derating is explicitly an illustrative conservative heuristic, not a universal law.
 */
export function resolveEffectiveCadr(
  hasHepa: boolean,
  model?: string | null,
  filterLastReplaced?: string | null
): { cadr: number; degradationFactor: number; isHeuristic: boolean } {
  if (!hasHepa) {
    return { cadr: 0, degradationFactor: 1.0, isHeuristic: false }
  }

  let baseCadr = DEFAULT_HEPA_CADR_M3H
  if (model) {
    const normalized = model.toLowerCase().trim()
    for (const [knownName, cadr] of Object.entries(KNOWN_PURIFIER_CADR_M3H)) {
      if (normalized.includes(knownName) || knownName.includes(normalized)) {
        baseCadr = cadr
        break
      }
    }
  }

  // Filter degradation heuristic:
  // Assumed 15% reduction after 180 days and 30% after 365 days under severe particulate loading.
  let degradationFactor = 1.0
  let isHeuristic = false
  if (filterLastReplaced) {
    const replacedMs = new Date(filterLastReplaced).getTime()
    if (!isNaN(replacedMs)) {
      const ageDays = (Date.now() - replacedMs) / (1000 * 60 * 60 * 24)
      if (ageDays > 365) {
        degradationFactor = 0.70
        isHeuristic = true
      } else if (ageDays > 180) {
        degradationFactor = 0.85
        isHeuristic = true
      }
    }
  }

  return {
    cadr: Math.round(baseCadr * degradationFactor),
    degradationFactor,
    isHeuristic,
  }
}

/**
 * Maps PM2.5 concentration (µg/m³) to CPCB/NAQI category label
 * (Used strictly as an indicative concentration tier, NEVER called "official CPCB AQI")
 */
export function mapPm25ToCategory(pm25: number): AqiCategory {
  if (pm25 <= 30) return 'good'
  if (pm25 <= 60) return 'satisfactory'
  if (pm25 <= 90) return 'moderate'
  if (pm25 <= 120) return 'poor'
  if (pm25 <= 250) return 'very-poor'
  return 'severe'
}

export function formatCategoryLabel(category: AqiCategory | null): string {
  switch (category) {
    case 'good': return 'Good Tier'
    case 'satisfactory': return 'Satisfactory Tier'
    case 'moderate': return 'Moderate Tier'
    case 'poor': return 'Poor Tier'
    case 'very-poor': return 'Very Poor Tier'
    case 'severe': return 'Severe Tier'
    default: return 'Unconfigured'
  }
}

/**
 * Deterministic mass-balance calculation of indoor PM2.5
 */
export function calculateIndoorPm25Estimate(input: IndoorModelInput): IndoorEstimateResult {
  const {
    outdoorPm25,
    outdoorTimestamp,
    outdoorStationName,
    outdoorSource,
    room,
    hardwareSensor,
  } = input

  const isDemo = Boolean(room?.isDemo)

  // 1. Hardware sensor reading gating:
  // Strict Security Contract: BreatheWise does NOT accept unverified or simulated sensor claims.
  // Physical hardware sensor reading is displayed IF AND ONLY IF isVerifiedDevice is strictly true.
  if (hardwareSensor?.paired && hardwareSensor.isVerifiedDevice === true) {
    if (typeof hardwareSensor.pm25 === 'number' && !isNaN(hardwareSensor.pm25)) {
      const pm25 = Math.max(0, Math.round(hardwareSensor.pm25))
      const cat = mapPm25ToCategory(pm25)
      return {
        status: 'sensor_measured',
        indoorPm25: pm25,
        category: cat,
        categoryLabel: formatCategoryLabel(cat),
        purifierActive: Boolean(room?.has_hepa),
        hasHardwareSensor: true,
        sensorName: hardwareSensor.sensorName || 'Verified Hardware Sensor',
        confidence: 'high',
        isDemo: false,
        outdoorStationName: outdoorStationName || undefined,
        outdoorTimestamp: outdoorTimestamp || undefined,
        outdoorSource: outdoorSource || undefined,
        citations: INDOOR_MODEL_CITATIONS,
        assumption: 'Direct physical measurement from verified IoT hardware sensor paired to this account.',
        tip: pm25 > 60
          ? 'Indoor sensor indicates elevated particulate level. Verify purifier filter and seal perimeter gaps.'
          : 'Indoor air is currently clean according to your connected sensor.',
        isEstimated: false,
      }
    }
  }

  // 2. Unconfigured state: new user or zero rooms configured
  if (!room || !room.area_sqm || room.area_sqm <= 0) {
    return {
      status: 'unconfigured',
      indoorPm25: null,
      category: null,
      categoryLabel: 'Not Configured',
      purifierActive: false,
      hasHardwareSensor: false,
      confidence: 'none',
      isDemo: false,
      outdoorStationName: outdoorStationName || undefined,
      outdoorTimestamp: outdoorTimestamp || undefined,
      outdoorSource: outdoorSource || undefined,
      citations: INDOOR_MODEL_CITATIONS,
      assumption: 'Indoor estimate not configured. Add room dimensions and purifier details in MyHome. Not an official sensor reading.',
      tip: 'Configure your room volume and air purifier in MyHome to enable deterministic indoor PM2.5 modeling.',
      isEstimated: true,
    }
  }

  // 3. Stale or missing outdoor observation handling
  if (outdoorPm25 === null || outdoorPm25 === undefined || isNaN(outdoorPm25) || outdoorPm25 < 0) {
    return {
      status: 'incomplete_outdoor_data',
      indoorPm25: null,
      category: null,
      categoryLabel: 'Pending Baseline',
      purifierActive: Boolean(room.has_hepa),
      hasHardwareSensor: false,
      confidence: 'none',
      isDemo,
      outdoorStationName: outdoorStationName || undefined,
      outdoorTimestamp: outdoorTimestamp || undefined,
      outdoorSource: outdoorSource || undefined,
      citations: INDOOR_MODEL_CITATIONS,
      assumption: `Awaiting current outdoor ambient PM2.5 observation from ${outdoorStationName || 'local station'} to model infiltration.`,
      tip: 'Outdoor station data is temporarily unavailable. Indoor infiltration cannot be modeled without ambient baseline.',
      isEstimated: true,
    }
  }

  if (outdoorTimestamp) {
    const obsTime = new Date(outdoorTimestamp).getTime()
    if (!isNaN(obsTime) && Date.now() - obsTime > MAX_OUTDOOR_AGE_MS) {
      return {
        status: 'incomplete_outdoor_data',
        indoorPm25: null,
        category: null,
        categoryLabel: 'Stale Baseline',
        purifierActive: Boolean(room.has_hepa),
        hasHardwareSensor: false,
        confidence: 'low',
        isDemo,
        outdoorStationName: outdoorStationName || undefined,
        outdoorTimestamp: outdoorTimestamp || undefined,
        outdoorSource: outdoorSource || undefined,
        citations: INDOOR_MODEL_CITATIONS,
        assumption: `Outdoor observation from ${outdoorStationName || 'station'} is over 24 hours old. Estimate suspended until fresh station data arrives.`,
        tip: 'Stale outdoor data detected. Wait for live station updates for an accurate indoor estimate.',
        isEstimated: true,
      }
    }
  }

  // 4. Deterministic Mass-Balance Calculation
  const P = 0.80 // Penetration coefficient
  const a = resolveAirExchangeRate(room.ventilation_rating)
  const k = 0.20 // Deposition rate
  const areaSqm = room.area_sqm
  const roomVolumeM3 = Math.max(10, areaSqm * DEFAULT_CEILING_HEIGHT_M)
  const hasHepa = Boolean(room.has_hepa)

  const { cadr: effectiveCadr, degradationFactor, isHeuristic } = resolveEffectiveCadr(
    hasHepa,
    room.air_purifier_model,
    room.filter_last_replaced
  )

  const filtrationAch = effectiveCadr / roomVolumeM3
  const totalAch = a + k + filtrationAch

  // C_in = (P × a × C_out) / (a + k + CADR / V)
  const steadyStateRatio = (P * a) / totalAch
  const unpurifiedAch = a + k
  const unpurifiedRatio = (P * a) / unpurifiedAch
  const reductionPct = Math.max(0, Math.min(99, Math.round((1 - steadyStateRatio / unpurifiedRatio) * 100)))

  // Physically bounded: indoor concentration cannot exceed outdoor baseline without indoor emissions
  const rawCin = steadyStateRatio * outdoorPm25
  const indoorPm25 = Math.max(0, Math.min(Math.round(outdoorPm25), Math.round(rawCin)))
  const category = mapPm25ToCategory(indoorPm25)

  // Construct honest assumption disclosure with qualifications
  const degradationNote = degradationFactor < 1.0
    ? ` [Filter derated ${Math.round((1 - degradationFactor) * 100)}% via conservative age heuristic]`
    : ''
  const demoPrefix = isDemo ? '[DEMO TEMPLATE] ' : ''
  const stationInfo = outdoorStationName ? ` Outdoor Baseline: ${outdoorStationName} (${Math.round(outdoorPm25)} µg/m³).` : ''

  const assumption = `${demoPrefix}Estimated Indoor PM2.5: C_in = (P × a × C_out) / (a + k + CADR/V). Assumed P=0.80, a=${a.toFixed(2)} h⁻¹, k=0.20 h⁻¹, CADR=${effectiveCadr} m³/h${degradationNote}, V=${Math.round(roomVolumeM3)} m³.${stationInfo} Purely a mathematical mass-balance estimate, NOT an official CPCB AQI or hardware sensor measurement.`

  let tip = ''
  if (hasHepa) {
    if (indoorPm25 <= 30) {
      tip = 'Purifier is maintaining clean indoor air. Practice brief controlled air exchanges when outdoor pollution eases to prevent CO2 buildup.'
    } else {
      tip = 'Indoor PM2.5 is elevated despite purifier. Check door/window perimeter seals and ensure purifier is running at higher speed.'
    }
  } else {
    tip = 'No active purifier configured. Indoor air tracks outdoor infiltration (~' + Math.round(unpurifiedRatio * 100) + '% of ambient). Consider adding a HEPA purifier.'
  }

  return {
    status: 'modeled',
    indoorPm25,
    category,
    categoryLabel: formatCategoryLabel(category),
    purifierActive: hasHepa,
    hasHardwareSensor: false,
    confidence: hasHepa ? 'high' : 'medium',
    isDemo,
    outdoorStationName: outdoorStationName || undefined,
    outdoorTimestamp: outdoorTimestamp || undefined,
    outdoorSource: outdoorSource || undefined,
    parameters: {
      penetrationFactor: P,
      airExchangeRate: a,
      depositionRate: k,
      roomVolumeM3,
      effectiveCadrM3h: effectiveCadr,
      totalAch,
      reductionPct,
      filterDegradationFactor: degradationFactor,
    },
    citations: INDOOR_MODEL_CITATIONS,
    assumption,
    tip,
    isEstimated: true,
  }
}

/**
 * Convenience helper returning the unconfigured initial state for new users.
 */
export function getNewUserDefaultState(
  outdoorPm25: number | null = null,
  outdoorStationName: string | null = null
): IndoorEstimateResult {
  return calculateIndoorPm25Estimate({
    outdoorPm25,
    outdoorStationName,
    room: null,
  })
}
