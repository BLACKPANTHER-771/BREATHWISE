import { NextResponse } from 'next/server'
import { GeminiClient } from '@/lib/ai/gemini-client'
import { SafetyValidator } from '@/lib/personalization/safety'
import { logAiAudit } from '@/lib/ai/telemetry'

export const dynamic = 'force-dynamic'

export interface AssistantRequestBody {
  message: string
  userId?: string
  stationContext?: {
    stationName?: string
    aqi?: number
    category?: string
    dominantPollutant?: string
    pollutants?: Record<string, { value: number; unit: string }>
    isStale?: boolean
    lastReportedUtc?: string
  }
  userContext?: {
    userId?: string
    ageGroup?: string
    sensitivities?: string[]
    commuteMode?: string
    workoutTiming?: string
    hasIndoorPurifier?: boolean
  }
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
}

export interface LocationResolution {
  requestedLocation: string | null
  matchedStation: {
    stationName: string
    aqi?: number
    category?: string
    dominantPollutant?: string
    isStale?: boolean
  } | null
  status: 'matched_active' | 'matched_stale' | 'no_local_station' | 'regional_ncr'
  disclaimer?: string
}

/**
 * Known National Capital Region (NCR) localities, sub-cities, and districts.
 */
const KNOWN_NCR_LOCATIONS: Array<{
  name: string
  aliases: string[]
  hasDirectStation: boolean
  matchedStationName?: string
}> = [
  { name: 'Greater Noida', aliases: ['greater noida', 'gr noida', 'knowledge park', 'pari chowk', 'surajpur'], hasDirectStation: false },
  { name: 'Noida', aliases: ['noida', 'sector 62', 'sector 125', 'sector 1', 'sector 15', 'sector 18'], hasDirectStation: false },
  { name: 'Ghaziabad', aliases: ['ghaziabad', 'indirapuram', 'vasundhara', 'sanjay nagar', 'loni', 'sahibabad'], hasDirectStation: false },
  { name: 'Gurugram', aliases: ['gurugram', 'gurgaon', 'cyber city', 'sector 51', 'gwal pahari', 'sohna'], hasDirectStation: false },
  { name: 'Faridabad', aliases: ['faridabad', 'ballabgarh', 'nit faridabad', 'sector 16a'], hasDirectStation: false },
  // Delhi specific localities with verified stations
  { name: 'Anand Vihar', aliases: ['anand vihar', 'anandvihar'], hasDirectStation: true, matchedStationName: 'Anand Vihar, Delhi' },
  { name: 'ITO', aliases: ['ito', 'ito cpcb', 'tilak marg', 'bahadur shah zafar'], hasDirectStation: true, matchedStationName: 'ITO, New Delhi - CPCB' },
  { name: 'RK Puram', aliases: ['rk puram', 'r k puram', 'ramakrishna puram'], hasDirectStation: true, matchedStationName: 'R K Puram, Delhi' },
  { name: 'Punjabi Bagh', aliases: ['punjabi bagh'], hasDirectStation: true, matchedStationName: 'Punjabi Bagh, Delhi' },
  { name: 'Rohini', aliases: ['rohini', 'sector 16 rohini'], hasDirectStation: true, matchedStationName: 'Rohini, Delhi' },
  { name: 'Dwarka', aliases: ['dwarka', 'sector 8 dwarka'], hasDirectStation: true, matchedStationName: 'Dwarka Sector 8, Delhi' },
  { name: 'Connaught Place', aliases: ['connaught place', 'cp delhi', 'rajiv chowk'], hasDirectStation: false },
  { name: 'Okhla', aliases: ['okhla', 'okhla phase 2'], hasDirectStation: false },
  { name: 'Bawana', aliases: ['bawana'], hasDirectStation: false },
  { name: 'Mundka', aliases: ['mundka'], hasDirectStation: false },
  { name: 'Wazirpur', aliases: ['wazirpur'], hasDirectStation: false },
  { name: 'Ashok Vihar', aliases: ['ashok vihar'], hasDirectStation: false },
  { name: 'Lodhi Road', aliases: ['lodhi road', 'lodhi colony'], hasDirectStation: false },
]

/**
 * Extracts a referenced location name from the user message.
 */
function extractLocationQuery(message: string): string | null {
  const lower = message.toLowerCase()

  // 1. Direct match on known NCR locations and aliases (check multi-word first)
  for (const loc of KNOWN_NCR_LOCATIONS) {
    for (const alias of loc.aliases) {
      const regex = new RegExp(`\\b${alias.replace(/\s+/g, '\\s+')}\\b`, 'i')
      if (regex.test(lower)) {
        return loc.name
      }
    }
  }

  // 2. Fallback regex for "in <Location>", "at <Location>", "around <Location>", "near <Location>"
  const match = lower.match(/\b(?:in|at|around|near)\s+([a-z\s]{2,30}?)(?:\?|\.|,|$|\s+air|\s+aqi|\s+today|\s+now|\s+pollution)/i)
  if (match && match[1]) {
    const candidate = match[1].trim()
    const ignoreWords = [
      'delhi ncr', 'delhi', 'the area', 'my area', 'here', 'outside', 'the city',
      'home', 'work', 'metro', 'morning', 'evening', 'night', 'winter', 'summer',
      'a run', 'an outdoor', 'outdoor', 'workout', 'exercise', 'transit'
    ]
    const startsWithIgnored = /^(?:a|an|the|my|our|some|outdoor|indoor|any)\s+/i.test(candidate)
    if (!ignoreWords.includes(candidate) && !startsWithIgnored && candidate.length >= 3) {
      return candidate.replace(/\b\w/g, (c) => c.toUpperCase())
    }
  }

  return null
}

/**
 * Resolves location intent against available station context.
 * Strictly guarantees that non-matching or distant stations (e.g. Anand Vihar) are NEVER
 * silently substituted as the local reading for a different locality (e.g. Greater Noida).
 */
function resolveLocationAndStation(
  requestedLocation: string | null,
  stationContext?: AssistantRequestBody['stationContext']
): LocationResolution {
  // Scenario A: User did not specify any specific location
  if (!requestedLocation) {
    if (stationContext && stationContext.stationName) {
      const isStale = Boolean(stationContext.isStale)
      return {
        requestedLocation: null,
        matchedStation: {
          stationName: stationContext.stationName,
          aqi: typeof stationContext.aqi === 'number' ? stationContext.aqi : undefined,
          category: stationContext.category,
          dominantPollutant: stationContext.dominantPollutant,
          isStale,
        },
        status: isStale ? 'matched_stale' : 'matched_active',
        disclaimer: isStale ? 'Station data is stale (> 3 hrs old); treat as indicative.' : undefined,
      }
    }

    return {
      requestedLocation: null,
      matchedStation: null,
      status: 'regional_ncr',
    }
  }

  // Scenario B: User asked for a specific location
  const normRequested = requestedLocation.toLowerCase()
  const stationNameLower = (stationContext?.stationName || '').toLowerCase()

  // Verify whether the supplied stationContext actually matches the requested location
  const isContextMatching =
    stationNameLower.includes(normRequested) ||
    normRequested.includes(stationNameLower.replace(/,.*$/, '').trim())

  if (isContextMatching && stationContext) {
    const isStale = Boolean(stationContext.isStale)
    return {
      requestedLocation,
      matchedStation: {
        stationName: stationContext.stationName || requestedLocation,
        aqi: typeof stationContext.aqi === 'number' ? stationContext.aqi : undefined,
        category: stationContext.category,
        dominantPollutant: stationContext.dominantPollutant,
        isStale,
      },
      status: isStale ? 'matched_stale' : 'matched_active',
      disclaimer: isStale ? 'Station data is stale (> 3 hrs old); treat as indicative.' : undefined,
    }
  }

  // If requested location does not match stationContext (e.g. user asks "Greater Noida", station is "Anand Vihar"),
  // we do NOT substitute Anand Vihar. We report that no local verified station is active for Greater Noida.
  return {
    requestedLocation,
    matchedStation: null,
    status: 'no_local_station',
    disclaimer: `No continuous ambient monitoring station with verified real-time data is currently available in ${requestedLocation}. Distant stations must not be substituted.`,
  }
}

const SYSTEM_INSTRUCTION = `You are BreatheWise AI, an environmental exposure intelligence and clean-air wellness assistant for Delhi NCR.

MISSION:
Help users understand ambient air pollution, mitigate particulate inhalation, optimize daily commute/exercise schedules, and protect indoor air quality with evidence-backed actions.

STRICT MEDICAL & SCIENTIFIC SAFETY RULES:
1. SCIENTIFIC EVIDENCE: Rely on WHO Global Air Quality Guidelines (2021), Indian Central Pollution Control Board (CPCB) NAQI norms, ICMR, AIIMS, and TERI research.
2. MEDICAL BOUNDARIES: Never provide clinical diagnoses, prescribe drug dosages, or direct users to alter inhaler usage. For asthma or respiratory conditions, always instruct users to refer strictly to their clinician-provided written Asthma Action Plan (AAP). For acute distress (severe wheezing, shortness of breath), urge immediate medical emergency care.
3. WORKOUT SAFETY: Never recommend outdoor aerobic workouts when verified AQI > 200, or when ground-level Ozone (O3) is elevated. Never assume afternoon (e.g. 1 PM–3:30 PM) is automatically safe: in winter, high PM2.5 can persist all day, and photochemical ozone peaks specifically in sunny afternoons. Base all exercise advice on live verified readings and forecasts.
4. LOCATION FIDELITY: Preserve the user's requested location. Never cite distant monitoring stations (such as Anand Vihar) as the local AQI for another locality (such as Greater Noida). If no continuous ambient monitoring station is active in the requested location, transparently state that local real-time monitoring data is unavailable, and provide regional airshed context. Never invent an AQI value or fabricate station readings.
5. GRAP vs CPCB DISTINCTION: Distinguish CPCB NAQI descriptive categories (Severe = 401–500) from administrative CAQM GRAP activation stages (Stage III = 401–450, Stage IV = >450), which require formal statutory notification by the Commission for Air Quality Management.
6. TRANSIT NUANCE: Do not claim Delhi Metro provides blanket exposure reduction unconditionally. Note that while air-conditioned train coaches reduce direct exhaust exposure compared to open roads, underground platforms and concourses contain coarse/metallic brake dust, and first-mile/last-mile open walking often dominates total journey dosage.
7. FILTRATION REALISM: Never claim that houseplants, essential oils, or ozone generators replace True HEPA mechanical filtration. Emphasize mechanical True HEPA (H13) filters with adequate Clean Air Delivery Rate (CADR).
8. CO2 VENTILATION NOTICE: When advising users to seal windows, always remind them that indoor CO2 accumulates (>1000 ppm); advise controlled periodic air exchange or mechanical fresh-air filtration.
9. TONE: Calm, objective, authoritative, scientifically grounded, and concise (2-4 paragraphs maximum).`

export async function POST(req: Request) {
  const startTime = Date.now()
  let userId: string | null = null

  try {
    const body: AssistantRequestBody = await req.json()
    const { message, stationContext, userContext, history } = body
    userId = body.userId || userContext?.userId || null

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 })
    }

    // Sanitize user message for safety / PII
    const cleanMessage = SafetyValidator.redactSensitiveInfo(message.trim())

    // Extract requested location and resolve station context
    const requestedLocation = extractLocationQuery(cleanMessage)
    const resolution = resolveLocationAndStation(requestedLocation, stationContext)

    // Build context prompt grounded strictly in verified data
    let locationSection = ''
    if (resolution.status === 'no_local_station' && resolution.requestedLocation) {
      locationSection = `LOCATION CONTEXT:
- Requested Location: ${resolution.requestedLocation}
- Local Station Availability: No continuous ambient air quality monitoring station with verified real-time data is currently active in ${resolution.requestedLocation}.
- MANDATORY INSTRUCTION: You MUST preserve the user's requested location "${resolution.requestedLocation}". Do NOT cite distant stations (such as Anand Vihar in East Delhi) as the local AQI for ${resolution.requestedLocation}. State clearly to the user that direct verified real-time monitoring data is unavailable for ${resolution.requestedLocation}. You may discuss general seasonal inversion and airshed trends across Delhi NCR, but state clearly that localized readings are unavailable and never invent an AQI value or claim a distant station represents ${resolution.requestedLocation}.`
    } else if (resolution.status === 'matched_stale' && resolution.matchedStation) {
      locationSection = `LOCATION CONTEXT:
- Station: ${resolution.matchedStation.stationName}
- CPCB AQI: ${resolution.matchedStation.aqi ?? 'Unavailable'} (${(resolution.matchedStation.category || 'elevated').toUpperCase()})
- Dominant Pollutant: ${resolution.matchedStation.dominantPollutant || 'PM2.5'}
- Data Freshness: STALE (> 3 hrs old).
- MANDATORY INSTRUCTION: Explicitly state that station data is stale / historical and must be treated as indicative rather than real-time active.`
    } else if (resolution.status === 'matched_active' && resolution.matchedStation) {
      locationSection = `LOCATION CONTEXT:
- Station: ${resolution.matchedStation.stationName}
- CPCB AQI: ${resolution.matchedStation.aqi ?? 'Unavailable'} (${(resolution.matchedStation.category || 'elevated').toUpperCase()})
- Dominant Pollutant: ${resolution.matchedStation.dominantPollutant || 'PM2.5'}
- Data Freshness: Verified real-time active.`
    } else {
      locationSection = `LOCATION CONTEXT:
- Region: Delhi NCR regional airshed.
- Local Station: None specified.
- Note: Provide evidence-based clean-air guidance for the broader Delhi NCR airshed. Do NOT invent a fictional station name or arbitrary AQI number.`
    }

    const userSummary = userContext
      ? `USER PROFILE CONTEXT:
- Age Group: ${userContext.ageGroup || 'Adult'}
- Health Sensitivities: ${userContext.sensitivities && userContext.sensitivities.length > 0 ? userContext.sensitivities.join(', ') : 'None reported'}
- Primary Commute: ${userContext.commuteMode || 'Metro'}
- Workout Habit: ${userContext.workoutTiming || 'Morning'}
- Has Air Purifier: ${userContext.hasIndoorPurifier ? 'Yes' : 'No'}`
      : 'USER PROFILE: Standard anonymous profile.'

    // Format previous conversation context if available (last 4 turns)
    const recentHistory = Array.isArray(history)
      ? history
          .slice(-4)
          .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
          .join('\n')
      : ''

    const fullPrompt = `${locationSection}

${userSummary}

${recentHistory ? `RECENT CONVERSATION:\n${recentHistory}\n` : ''}
USER QUESTION:
${cleanMessage}

Provide a helpful, concise, evidence-based response taking into account the location context and user profile:`

    const geminiRes = await GeminiClient.generate({
      prompt: fullPrompt,
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.3,
    })

    const latencyMs = Date.now() - startTime

    if (geminiRes.success && geminiRes.text) {
      let cleanReply = SafetyValidator.redactSensitiveInfo(geminiRes.text)
      const lower = cleanReply.toLowerCase()

      // Enforce strict Phase 4 clinical boundary: reject direct prescription attempts
      if (
        lower.includes('increase your inhaler dose') ||
        lower.includes('change your medication') ||
        lower.includes('alter your inhaler') ||
        lower.includes('we prescribe') ||
        lower.includes('self-prescribe')
      ) {
        cleanReply = generateFallbackReply('asthma', resolution, userContext)
      }

      await logAiAudit({
        userId,
        promptId: 'assistant_chat:v1.2',
        modelName: geminiRes.modelUsed || GeminiClient.getModel(),
        latencyMs,
        validationStatus: 'passed',
      })

      return NextResponse.json({
        reply: cleanReply,
        source: geminiRes.modelUsed || GeminiClient.getModel(),
        locationContext: {
          requestedLocation: resolution.requestedLocation,
          stationName: resolution.matchedStation?.stationName || null,
          status: resolution.status,
        },
      })
    }

    // Graceful deterministic fallback if Gemini key is missing, invalid, or API errors
    await logAiAudit({
      userId,
      promptId: 'assistant_chat:v1.2',
      modelName: geminiRes.modelUsed || GeminiClient.getModel(),
      latencyMs,
      validationStatus: 'fallback_used',
      errorMessage: geminiRes.error || 'Gemini service offline or candidate fallback exhausted',
    })

    const fallbackReply = generateFallbackReply(cleanMessage, resolution, userContext)
    return NextResponse.json({
      reply: fallbackReply,
      source: 'deterministic-fallback',
      warning: geminiRes.error || 'Gemini service offline; served rule-based guidance.',
      locationContext: {
        requestedLocation: resolution.requestedLocation,
        stationName: resolution.matchedStation?.stationName || null,
        status: resolution.status,
      },
    })
  } catch (err: any) {
    const latencyMs = Date.now() - startTime
    console.error('Assistant API error:', err)

    await logAiAudit({
      userId,
      promptId: 'assistant_chat:v1.2',
      modelName: GeminiClient.getModel(),
      latencyMs,
      validationStatus: 'failed',
      errorMessage: err?.message || 'Exception in assistant route',
    })

    return NextResponse.json(
      {
        reply:
          'Based on current ambient monitoring in Delhi NCR, fine particulate levels (PM2.5) are elevated due to seasonal meteorological conditions. For outdoor transit, a certified IS 9473 Class FFP2 or NIOSH N95 respirator is strongly recommended. Keep indoor spaces purified with True HEPA mechanical filtration, and avoid outdoor aerobic workouts while air quality remains in the unhealthy range.',
        source: 'emergency-fallback',
      },
      { status: 200 }
    )
  }
}

/**
 * Deterministic fallback reply generator.
 * Strictly adheres to clinical boundaries, workout limits, and location fidelity.
 * Never fabricates AQI readings or distant station names.
 */
function generateFallbackReply(
  message: string,
  resolution: LocationResolution,
  userContext?: AssistantRequestBody['userContext']
): string {
  const lower = message.toLowerCase()

  // 1. If user queried a specific location and no local station exists (e.g. Greater Noida):
  if (resolution.status === 'no_local_station' && resolution.requestedLocation) {
    return `There is currently no continuous ambient air quality monitoring station with verified real-time data available in ${resolution.requestedLocation}. Air quality across the wider Delhi NCR airshed remains in the elevated range due to seasonal meteorological inversion. For residents in ${resolution.requestedLocation}, standard regional clean-air precautions apply: wear an IS 9473 Class FFP2 or NIOSH N95 respirator during outdoor transit, utilize True HEPA (H13) filtration indoors, and refer to official Central Pollution Control Board (CPCB) daily bulletins for localized monitoring updates.`
  }

  // 2. If station data is stale:
  if (resolution.status === 'matched_stale' && resolution.matchedStation) {
    const aqiText = typeof resolution.matchedStation.aqi === 'number'
      ? `AQI was ${resolution.matchedStation.aqi} (${resolution.matchedStation.category || 'elevated'})`
      : 'readings are unverified'
    return `Air quality data for ${resolution.matchedStation.stationName} is currently stale (> 3 hours old) and should be treated as indicative rather than real-time active. The last reported CPCB ${aqiText}. Because data is not real-time, avoid strenuous outdoor cardio exertion and operate indoor mechanical True HEPA purification until fresh station observations are reported.`
  }

  // 3. Topic-specific fallback logic
  const aqi = resolution.matchedStation?.aqi
  const aqiPhrase = typeof aqi === 'number'
    ? `At current AQI levels (${aqi})`
    : 'Under elevated seasonal pollution levels in Delhi NCR'

  if (lower.includes('mask') || lower.includes('n95') || lower.includes('cloth') || lower.includes('surgical')) {
    return `${aqiPhrase}, standard cloth or surgical masks provide less than 20% filtration against fine respirable particles (PM2.5). According to Bureau of Indian Standards (IS 9473:2002) and WHO advisories, only certified tight-fitting particulate respirators (IS 9473 Class FFP2 or NIOSH N95) provide adequate (≥95%) media filtration when worn with a tight perimeter seal.`
  }

  if (lower.includes('workout') || lower.includes('run') || lower.includes('exercise') || lower.includes('jog') || lower.includes('cycling')) {
    if (typeof aqi === 'number' && aqi > 200) {
      return `With verified CPCB AQI at ${aqi} (${resolution.matchedStation?.category || 'Unhealthy'}), outdoor aerobic exercise is not recommended at any time of day. Aerobic exertion increases ventilation volume by 5–8× (from ~6 L/min to 35–50 L/min), accelerating pulmonary deposition of submicron particles. Do not assume afternoon hours are automatically safe: in winter, elevated particulate levels can persist throughout the day, and sunny afternoons often produce elevated photochemical ozone (O3). Shift all cardio workouts indoors into a space equipped with True HEPA filtration.`
    }
    return `Before planning any outdoor physical activity, cross-reference verified live CAAQMS station readings and pollutant forecasts. If local AQI is moderate or satisfactory (≤200) and ozone levels are low, outdoor workouts are conditionally acceptable. Shift all high-intensity training indoors when fine particulate levels are elevated.`
  }

  if (lower.includes('asthma') || lower.includes('inhaler') || lower.includes('breath') || lower.includes('copd')) {
    return `If you or a household member has asthma or respiratory vulnerability, follow your clinician-provided written Asthma Action Plan (AAP). Maintain your prescribed daily controller/preventer medications as directed by your physician. BreatheWise does not prescribe medications or alter inhaler regimens. If experiencing acute breathlessness, severe wheezing, or chest tightness, seek immediate clinical medical attention.`
  }

  if (lower.includes('metro') || lower.includes('commute') || lower.includes('travel') || lower.includes('traffic')) {
    return `Inside air-conditioned Delhi Metro coaches, fine particulate exposure is lower than open-air two-wheeler or auto-rickshaw transit along congested ring roads. However, metro travel is not a blanket fix: underground station platforms and transfer concourses can contain elevated resuspended brake dust, and unmasked first/last-mile walking often dominates cumulative journey exposure. Wear a certified N95 respirator throughout your entire journey including platforms and street connections.`
  }

  if (lower.includes('purifier') || lower.includes('hepa') || lower.includes('indoor') || lower.includes('plant') || lower.includes('ventilat')) {
    return `For effective indoor air decontamination, use a True HEPA (H13) mechanical air purifier sized to deliver at least 4 to 5 Air Changes per Hour (ACH) for your room volume (ANSI/AHAM AC-1 standard). Note that indoor plants do not possess the volumetric airflow capacity to measurably reduce PM2.5 in living spaces. Be sure to practice controlled periodic air exchange or mechanical fresh-air intake to prevent indoor CO2 accumulation exceeding 1000 ppm.`
  }

  if (resolution.matchedStation) {
    const aqiPart = typeof resolution.matchedStation.aqi === 'number'
      ? `is ${resolution.matchedStation.aqi} (${resolution.matchedStation.category || 'elevated'})`
      : 'is currently elevated'
    return `Current verified air quality at ${resolution.matchedStation.stationName} ${aqiPart}. Vulnerable individuals, including those with asthma or respiratory sensitivities, should adhere to their clinician-provided Asthma Action Plan, minimize continuous outdoor exposure, wear a fitted IS 9473 / N95 respirator during commute, and operate a True HEPA purifier indoors.`
  }

  return `Air quality across the Delhi NCR airshed remains in the elevated range due to seasonal meteorological inversion. Vulnerable individuals, including those with asthma or respiratory sensitivities, should adhere to their clinician-provided Asthma Action Plan, minimize continuous outdoor exposure, wear a fitted IS 9473 / N95 respirator during commute, and operate a True HEPA purifier indoors.`
}
