import type { PersonalizedRecommendation, UserContext, EnvironmentalContext } from './types'
import { evaluateGrapStatus } from './grap-config'

export interface RuleDefinition {
  id: string
  name: string
  evaluate: (env: EnvironmentalContext, user: UserContext) => PersonalizedRecommendation | null
}

export const RECOMMENDATION_RULES: RuleDefinition[] = [
  /* ── 1. CPCB Severe AQI Emergency & Versioned CAQM GRAP Context ─────────── */
  {
    id: 'severe-smog-emergency',
    name: 'CPCB Severe AQI Emergency Protocol',
    evaluate: (env, user) => {
      if (env.category === 'insufficient-data' || env.aqi < 401) return null

      // Evaluates versioned CAQM GRAP schedule (September 2026 revision)
      const grapEval = evaluateGrapStatus(env.aqi, env.category)
      const stageName = grapEval.applicableStage?.name || 'Stage III/IV'

      return {
        id: 'rec-severe-emergency',
        title: 'Emergency Exposure Avoidance (CPCB Severe Category)',
        action: 'Remain indoors, operate True HEPA mechanical filtration continuously, and cease all outdoor aerobic activity.',
        priority: 'critical-safety',
        category: 'routine',
        reason: `Current CPCB NAQI is ${env.aqi} (Severe Category). Respirable fine particulates (${env.dominantPollutant.toUpperCase()}) penetrate alveolar capillaries, precipitating acute bronchospasm and cardiovascular stress across both sensitive and healthy individuals. ${grapEval.distinctionFromCpcb} ${grapEval.statutorySourceNotice}`,
        pollutantContext: `Dominant: ${env.dominantPollutant.toUpperCase()} • PM2.5: ${Math.round(env.pollutants['pm2.5']?.value ?? 250)} µg/m³ • CPCB Scale: 401–500 (Severe)`,
        evidence: {
          organization: 'CPCB',
          reference: 'Central Pollution Control Board (CPCB), National Air Quality Index (NAQI) Report, Ministry of Environment, Forest and Climate Change, Govt of India (2014); and CAQM GRAP Schedule (September 2026 Revision)',
          guideline: 'AQI 401–500 (Severe): Causes respiratory illness to people on prolonged exposure and seriously impacts those with pre-existing diseases. Avoid prolonged outdoor exposure.',
          year: 2026,
          applicability: 'All residents in Delhi NCR when CAAQMS station reports CPCB Severe category.',
          limitations: 'Station monitors ambient background; street intersections and arterial corridors typically exhibit higher localized particulate loadings.',
          confidence: 'high',
        },
        timestamp: env.observedAtUtc,
        limitations: `Indoor protection depends on room airtightness and adequate Clean Air Delivery Rate (CADR). Note: Statutory enforcement of ${stageName} requires formal notification by the Commission for Air Quality Management (CAQM).`,
        confidence: 'high',
        alternatives: [
          'Work remotely where permissible under CAQM advisories',
          'Confine activity to a single HEPA-purified clean-room sanctuary',
          'Wear a certified IS 9473 Class FFP2 or NIOSH N95 respirator if stepping outdoors is unavoidable',
        ],
      }
    },
  },

  /* ── 2. Authoritative Workout Guidance (Sensitive vs General Population) ── */
  {
    id: 'workout-diurnal-timing',
    name: 'Verified Air-Quality Based Workout Advisory',
    evaluate: (env, user) => {
      if (user.workoutTiming === 'none') return null

      const isSensitive =
        user.sensitivities.includes('asthma') ||
        user.sensitivities.includes('copd') ||
        user.sensitivities.includes('cardiovascular') ||
        user.ageGroup === 'child' ||
        user.ageGroup === 'senior' ||
        Boolean(user.isPregnant)

      // Ozone assessment according to CPCB National Ambient Air Quality Standards (NAAQS, 2009):
      // - 8-hour standard: 100 µg/m³ (50 ppb)
      // - 1-hour short-term standard: 180 µg/m³ (90 ppb)
      // Do not treat instantaneous / hourly reading above 100 µg/m³ as an 8-hour violation.
      // Trigger warning when 1-hour reading exceeds 180 µg/m³ or when O3 is CPCB dominant pollutant.
      const o3Concentration = env.pollutants['o3']?.value ?? 0
      const isOzoneElevated = o3Concentration > 180 || env.dominantPollutant.toLowerCase() === 'o3'

      // Safeguard: Never evaluate outdoor workout safety when monitoring data is insufficient
      if (env.category === 'insufficient-data' || env.aqi === null || env.aqi === undefined) {
        return null
      }

      // AQI <= 100: Normal outdoor exercise acceptable
      if (env.aqi <= 100 && !isOzoneElevated) {
        return null
      }

      // CASE A: Severe AQI (>400) — ALL individuals avoid outdoor exercise
      if (env.aqi > 400) {
        return {
          id: 'rec-workout-shift',
          title: 'Cease All Outdoor Physical Activity (CPCB Severe Emergency)',
          action: 'Cease all outdoor running, cycling, and workouts. Exercise indoors only in an air-purified room with active True HEPA filtration.',
          priority: 'critical-safety',
          category: 'exercise',
          reason: `Current CPCB AQI is ${env.aqi} (Severe). High-ventilation aerobic exertion increases minute ventilation by 5–8× (from ~6 L/min to 35–50 L/min), overwhelming upper airway defenses and causing deep pulmonary particulate deposition in all individuals.`,
          pollutantContext: `AQI: ${env.aqi} (Severe) • PM2.5: ${Math.round(env.pollutants['pm2.5']?.value ?? 0)} µg/m³`,
          evidence: {
            organization: 'CPCB',
            reference: 'Central Pollution Control Board (CPCB), NAQI Health Advisory Matrix (2014); and WHO Global Air Quality Guidelines (2021)',
            guideline: 'AQI > 400: Avoid all physical activity outdoors. High-ventilation exertion significantly amplifies cardiovascular and pulmonary particulate loading.',
            year: 2021,
            applicability: 'All runners, cyclists, and athletes across Delhi NCR.',
            limitations: 'Indoor gym spaces must maintain operating HEPA filtration (CADR matched to room volume).',
            confidence: 'high',
          },
          timestamp: env.observedAtUtc,
          limitations: 'Do not assume afternoon solar lift creates safe conditions during severe inversion episodes.',
          confidence: 'high',
          alternatives: [
            'Low-intensity indoor mobility and yoga in an air-purified room',
            'Indoor stationary trainer with HEPA filter placed within 2 meters',
          ],
        }
      }

      // CASE B: Very Poor AQI (301-400) — General avoid vigorous exertion; Sensitive avoid all outdoor
      if (env.aqi >= 301) {
        return {
          id: 'rec-workout-shift',
          title: isSensitive
            ? 'Avoid Outdoor Workouts (Sensitive Respiratory Group)'
            : 'Avoid Prolonged or Vigorous Outdoor Cardio (CPCB Very Poor)',
          action: isSensitive
            ? 'Avoid all outdoor workouts. Shift exercise indoors into a room with operating True HEPA filtration.'
            : 'Avoid vigorous outdoor running and cycling. Replace with indoor aerobic exercise or reduce outdoor intensity to a short, easy walk.',
          priority: isSensitive ? 'critical-safety' : 'high',
          category: 'exercise',
          reason: `At AQI ${env.aqi} (Very Poor), prolonged high-ventilation exertion accelerates respiratory illness. ${isSensitive ? 'Individuals with respiratory or cardiac sensitivities experience heightened bronchospasm risk and should strictly avoid outdoor exercise.' : 'General healthy adults should avoid heavy or prolonged outdoor cardio to limit cumulative inhaled particulate dose.'}`,
          pollutantContext: `AQI: ${env.aqi} (Very Poor) • Dominant: ${env.dominantPollutant.toUpperCase()}`,
          evidence: {
            organization: 'WHO',
            reference: 'World Health Organization (WHO), Global Air Quality Guidelines (2021); and US-EPA Air Quality Index Activity Guidance',
            guideline: 'AQI 301–400: Sensitive groups must avoid all outdoor physical exertion; healthy adults should avoid prolonged or heavy exertion.',
            year: 2021,
            applicability: 'Delhi NCR residents planning outdoor physical activities.',
            limitations: 'Indoor spaces without mechanical filtration can retain up to 70% of outdoor ambient fine particulates.',
            confidence: 'high',
          },
          timestamp: env.observedAtUtc,
          limitations: 'Afternoon solar heating reduces morning inversion depth, but ambient particulate levels frequently remain in the unhealthy tier.',
          confidence: 'high',
          alternatives: [
            'Indoor treadmill or stationary bike with air purifier active',
            'Indoor core and bodyweight routine',
          ],
        }
      }

      // CASE C: Poor AQI (201-300) — Sensitive avoid heavy exertion; General REDUCE intensity/duration (no blanket ban)
      if (env.aqi >= 201) {
        return {
          id: 'rec-workout-shift',
          title: isSensitive
            ? 'Shift Cardio Indoors (Sensitive Respiratory Profile)'
            : 'Reduce Outdoor Workout Intensity & Duration (CPCB Poor Category)',
          action: isSensitive
            ? 'Avoid heavy outdoor aerobic exertion. Move workouts indoors into a space equipped with True HEPA air filtration.'
            : 'Reduce intensity and duration of outdoor workouts (e.g. replace intense tempo runs with shorter sessions or brisk walking), take frequent rest intervals, and avoid exercising near major arterial road corridors.',
          priority: isSensitive ? 'high' : 'general',
          category: 'exercise',
          reason: `Current CPCB AQI is ${env.aqi} (Poor Category). ${isSensitive ? 'Authoritative guidance recommends that individuals with asthma, respiratory sensitivities, or cardiovascular conditions avoid heavy outdoor exertion.' : 'For healthy adults, authoritative guidelines from CPCB and US-EPA recommend reducing prolonged or heavy outdoor exertion rather than imposing an unsupported blanket ban. Taking more breaks and shortening duration helps keep cumulative inhalation dose within safer bounds.'}`,
          pollutantContext: `AQI: ${env.aqi} (Poor) • PM2.5: ${Math.round(env.pollutants['pm2.5']?.value ?? 0)} µg/m³`,
          evidence: {
            organization: 'CPCB',
            reference: 'Central Pollution Control Board (CPCB), NAQI Health Advisory Matrix (2014); and Giles & Koehle (2014), Sports Medicine, 44(2), 223–249',
            guideline: 'AQI 201–300 (Poor): Causes breathing discomfort to most people on prolonged exposure; sensitive groups should avoid prolonged outdoor exertion, while healthy adults should reduce intensity and duration.',
            year: 2014,
            applicability: 'Active commuters, runners, and sports participants in Delhi NCR.',
            limitations: 'Exercising near high-density traffic corridors significantly multiplies localized ultrafine particle exposure.',
            confidence: 'high',
          },
          timestamp: env.observedAtUtc,
          limitations: 'Cross-reference live CAAQMS readings before outdoor workouts; if personal airway irritation or coughing occurs, move indoors.',
          confidence: 'high',
          alternatives: [
            'Shorten outdoor workout from 60 to 30 minutes and lower heart-rate zone',
            'Select indoor gym with operational air purifiers',
          ],
        }
      }

      // CASE D: Ozone Alert (1-Hour NAAQS Exceedance >180 µg/m³ or Dominant Pollutant)
      if (isOzoneElevated) {
        const o3Observed = Math.round(env.pollutants['o3']?.value ?? 0)
        return {
          id: 'rec-workout-shift',
          title: 'Caution: Elevated Ground-Level Ozone (O3)',
          action: 'Schedule outdoor workouts for early morning or post-sunset when solar radiation is absent, or exercise indoors. Avoid vigorous exertion during peak sunlight (12:00 PM – 4:00 PM).',
          priority: 'high',
          category: 'exercise',
          reason: `Ground-level Ozone (O3) is elevated (${o3Observed} µg/m³), exceeding the CPCB NAAQS 1-hour standard (180 µg/m³ / 90 ppb) or acting as dominant pollutant. Unlike particulates, ozone is a photochemical oxidant that forms in bright afternoon sunlight and directly triggers airway hyperreactivity, coughing, and reduced lung capacity during aerobic exertion.`,
          pollutantContext: `Ozone (O3): ${o3Observed} µg/m³ • CPCB NAAQS 1-Hr: 180 µg/m³ (8-Hr: 100 µg/m³)`,
          evidence: {
            organization: 'CPCB',
            reference: 'Central Pollution Control Board (CPCB), National Ambient Air Quality Standards (NAAQS, 2009); and WHO Global Air Quality Guidelines (2021)',
            guideline: 'Ozone NAAQS standards: 1-hour short-term limit is 180 µg/m³ (90 ppb); 8-hour limit is 100 µg/m³ (50 ppb). Heavy exercise during photochemical ozone peaks impairs FEV1 lung function and increases airway inflammation.',
            year: 2021,
            applicability: 'All outdoor exercisers during sunny daytime conditions in Delhi NCR.',
            limitations: 'Ozone does not penetrate indoors efficiently due to rapid wall/surface degradation; indoor exercise spaces exhibit significantly lower O3 concentrations.',
            confidence: 'high',
          },
          timestamp: env.observedAtUtc,
          limitations: 'Standard particulate respirators (BIS IS 9473 / NIOSH N95) do NOT filter gaseous ozone; schedule shifts and indoor sanctuary are the primary mitigation.',
          confidence: 'high',
          alternatives: [
            'Shift cardio workout to early morning or evening when solar UV is low',
            'Indoor gym workout away from direct sunlight',
          ],
        }
      }

      return null
    },
  },

  /* ── 3. Certified Particulate Respirator Guidance (BIS IS 9473 / N95) ───── */
  {
    id: 'mask-n95-guidance',
    name: 'Certified Respiratory Protection (IS 9473 / NIOSH N95)',
    evaluate: (env, user) => {
      if (env.aqi < 201) return null
      if (user.commuteMode === 'wfh') return null

      const isOpenCommuter = user.commuteMode === 'twowheeler' || user.commuteMode === 'walk' || user.commuteMode === 'bus'

      return {
        id: 'rec-mask-n95',
        title: isOpenCommuter ? 'Wear Certified IS 9473 / N95 Respirator for Transit' : 'Wear Fitted Particulate Respirator Outdoors',
        action: 'Wear a certified Bureau of Indian Standards (BIS) IS 9473:2002 Class FFP2 or NIOSH N95 respirator with a pinched metal nose clip and dual headbands.',
        priority: isOpenCommuter || env.aqi >= 301 ? 'high' : 'general',
        category: 'masking',
        reason: 'Cloth bandanas and standard surgical masks provide less than 20% filtration efficiency against respirable fine particles (<2.5 µm). Certified particulate respirators achieve ≥95% filter media efficiency only when fitted with an airtight perimeter seal without nasal or jawline gaps.',
        pollutantContext: `Ambient PM2.5: ${Math.round(env.pollutants['pm2.5']?.value ?? 200)} µg/m³ (CPCB ${env.category.toUpperCase()})`,
        evidence: {
          organization: 'BIS',
          reference: 'Bureau of Indian Standards, IS 9473:2002 (Reaffirmed 2018): Respiratory Protective Devices — Filtering Half Masks to Protect Against Particles — Specification, New Delhi',
          guideline: 'Class FFP2 filtering half masks must demonstrate total inward leakage (TIL) ≤ 8% and filter penetration ≤ 6% at standard sodium chloride / paraffin oil test aerosol flow rates.',
          year: 2018,
          applicability: 'Commuters and pedestrians exposed to ambient particulate matter in Delhi NCR.',
          limitations: 'Facial hair, loose ear loops, or unpinched nose clips cause significant face-seal leakage, severely reducing effective real-world protection.',
          confidence: 'high',
        },
        timestamp: env.observedAtUtc,
        limitations: 'Replace respirators when breathing resistance increases or filter media becomes visibly soiled or wet. Respirators do not remove gaseous pollutants (CO, NO2, O3).',
        confidence: 'high',
        alternatives: [
          'Choose headband-style respirators rather than ear-loop styles for a tighter perimeter seal',
          'Minimize duration of active outdoor transit segments',
        ],
      }
    },
  },

  /* ── 4. Commute Route & In-Transit Microenvironment Evaluation ─────────── */
  {
    id: 'commute-metro-shift',
    name: 'Transit Route Microenvironment Exposure Evaluation',
    evaluate: (env, user) => {
      if (user.commuteMode !== 'twowheeler' && user.commuteMode !== 'car-ac') return null
      if (env.aqi < 201) return null

      return {
        id: 'rec-commute-metro',
        title: 'Evaluate Commute Route Microenvironments & Metro Feasibility',
        action: 'Consider shifting primary arterial road segments to air-conditioned Delhi Metro coaches while wearing an N95 respirator during platform and transfer intervals.',
        priority: user.commuteMode === 'twowheeler' ? 'high' : 'general',
        category: 'commute',
        reason: 'In-vehicle air inside air-conditioned Delhi Metro coaches exhibits lower particulate concentrations than open arterial roadways where commuters on two-wheelers and autos experience direct tailpipe plumes and resuspension. However, metro travel is not a blanket solution: underground station platforms (especially without platform screen doors) can have elevated coarse/metallic brake dust, and first-mile/last-mile open walking often constitutes the majority of cumulative journey inhalation dose.',
        pollutantContext: `Roadway PM10: ${Math.round(env.pollutants['pm10']?.value ?? 400)} µg/m³ • NO2: ${Math.round(env.pollutants['no2']?.value ?? 150)} µg/m³`,
        evidence: {
          organization: 'TERI',
          reference: 'Goel, R., & Kumar, P. (2015). Characterisation of nanoparticles emitted from on-road vehicles and their exposure during active commuting in Delhi. Atmospheric Environment, 107, 102–114; and TERI Urban Commuter Exposure Studies (2021)',
          guideline: 'Personal exposure varies by transit microenvironment; open-air two-wheelers receive highest direct exhaust doses, while closed train coaches reduce in-vehicle particulate exposure, provided first- and last-mile exposure is controlled.',
          year: 2021,
          applicability: 'Commuters traveling along major Delhi arterial corridors (Ring Road, GT Karnal Road, Outer Ring Road).',
          limitations: 'Exposure reduction depends on station type (underground vs elevated), presence of Platform Screen Doors (PSDs), and duration of unmasked first/last-mile walking segments.',
          confidence: 'high',
        },
        timestamp: env.observedAtUtc,
        limitations: 'Underground platforms have high particulate resuspension from mechanical braking. Maintain a tight respirator seal throughout platforms, concourses, and street transfers.',
        confidence: 'high',
        alternatives: [
          'If driving by car, set ventilation to 100% Recirculation mode with a clean cabin HEPA/carbon filter',
          'Use designated metro feeder shuttles or covered e-rickshaws to reduce first-mile outdoor exposure',
        ],
      }
    },
  },

  /* ── 5. Indoor Microclimate, HEPA Sizing & CO2 Ventilation Control ─────── */
  {
    id: 'indoor-ventilation-cadre',
    name: 'Indoor HEPA CADR & Controlled Ventilation Protocol',
    evaluate: (env, user) => {
      const isSevere = env.aqi >= 301

      return {
        id: 'rec-indoor-air',
        title: isSevere ? 'Operate True HEPA Filtration in Sealed Indoor Zone' : 'Maintain HEPA Air Sanctuary with Controlled Air Exchange',
        action: 'Operate a True HEPA (H13) air purifier matched to room volume (≥4–5 ACH). Perform brief cross-ventilation only when outdoor air improves or via mechanical filtered exchange.',
        priority: isSevere ? 'high' : 'general',
        category: 'indoor',
        reason: 'Without filtration, indoor PM2.5 in typical Delhi residential buildings reaches 60–80% of outdoor ambient levels via building envelope infiltration. Operating a True HEPA mechanical filter effectively captures fine respirable aerosols. However, keeping living quarters permanently sealed for extended hours causes indoor carbon dioxide (CO2) to accumulate above 1000–1200 ppm, precipitating headaches, drowsiness, and cognitive impairment.',
        pollutantContext: `Ambient AQI: ${env.aqi} (${env.category.toUpperCase()}) • Target Indoor PM2.5: < 15 µg/m³ (WHO Interim Target 4)`,
        evidence: {
          organization: 'US-EPA',
          reference: 'United States Environmental Protection Agency (US-EPA), Guide to Air Cleaners in the Home (2nd Edition, 2018) & ANSI/AHAM AC-1 Clean Air Delivery Rate (CADR) Standard (2020)',
          guideline: 'Air cleaners must provide a Clean Air Delivery Rate (CADR) of at least 2/3 of room floor area (sq ft) to deliver 4 to 5 Air Changes per Hour (ACH) for effective particulate removal.',
          year: 2020,
          applicability: 'Residential living spaces and bedrooms in Delhi NCR.',
          limitations: 'Houseplants, negative ion generators, and essential oil diffusers do NOT replace mechanical HEPA filtration. Ozone-generating devices should never be operated in occupied spaces.',
          confidence: 'high',
        },
        timestamp: env.observedAtUtc,
        limitations: 'Mandatory Safety Warning: Do not maintain an unventilated sealed space continuously. Practice brief cross-ventilation when ambient levels ease or operate purifiers in tandem with controlled mechanical intake.',
        confidence: 'high',
        alternatives: [
          'Run purifier at high speed for 30 minutes to clean room air quickly, then reduce to quiet auto/sleep mode',
          'Position purifier centrally or within 1.5 meters of the bed, away from direct draft obstructions',
        ],
      }
    },
  },

  /* ── 6. Sensitive Vulnerability Protocol (Clinician Plan Adherence) ─────── */
  {
    id: 'sensitive-health-alert',
    name: 'Vulnerable Respiratory Protection (Asthma Action Plan)',
    evaluate: (env, user) => {
      const hasAsthmaOrCopd = user.sensitivities.includes('asthma') || user.sensitivities.includes('copd')
      const isSenior = user.ageGroup === 'senior'
      const isChild = user.ageGroup === 'child'

      if (!hasAsthmaOrCopd && !isSenior && !isChild && !user.isPregnant) return null
      if (env.aqi < 151) return null

      return {
        id: 'rec-asthma-protection',
        title: hasAsthmaOrCopd
          ? 'Asthma & Respiratory Protection (Adhere to Personal Action Plan)'
          : 'Vulnerable Group Ambient Exposure Shield',
        action: hasAsthmaOrCopd
          ? 'Review and strictly adhere to your clinician-provided written Asthma Action Plan (AAP). Maintain physician-prescribed controller medications and avoid outdoor ambient triggers.'
          : 'Eliminate outdoor exposure during peak pollution hours. Maintain purified indoor air sanctuary.',
        priority: env.aqi >= 201 ? 'critical-safety' : 'high',
        category: 'routine',
        reason: `Elevated respirable particulates (PM2.5) and gaseous co-pollutants (${env.dominantPollutant.toUpperCase()}) trigger airway hyperresponsiveness, mucosal inflammation, and acute bronchospasm. Clinical guidelines emphasize adhering strictly to your personal medical provider's written Asthma Action Plan rather than making self-directed adjustments to medication regimens.`,
        pollutantContext: `Current AQI: ${env.aqi} (${env.category.toUpperCase()}) • Dominant: ${env.dominantPollutant.toUpperCase()} • Exceeds sensitive trigger threshold`,
        evidence: {
          organization: 'GINA',
          reference: 'Global Initiative for Asthma (GINA), Global Strategy for Asthma Management and Prevention (2023 Update); and ICMR-AIIMS Respiratory Health Guidelines (2022)',
          guideline: 'Patients with asthma exposed to environmental pollution must follow their written Asthma Action Plan for symptom-driven escalation and maintain prescribed anti-inflammatory controller therapy.',
          year: 2023,
          applicability: 'Individuals with reported asthma, COPD, pediatric, senior, or cardiovascular sensitivities.',
          limitations: 'BreatheWise provides environmental exposure mitigation and NEVER prescribes medications or directs changes to inhaler dosages. Consult your licensed physician for clinical management.',
          confidence: 'high',
        },
        timestamp: env.observedAtUtc,
        limitations: 'Seek immediate emergency clinical care if you develop acute dyspnea, persistent wheezing, chest tightness, or blueness of lips/fingertips.',
        confidence: 'high',
        alternatives: [
          'Ensure immediate family or colleagues are familiar with your written emergency Asthma Action Plan',
          'Remain in an air-purified room with PM2.5 levels maintained below 25 µg/m³',
        ],
      }
    },
  },

  /* ── 7. Data Stale / CAAQMS Telemetry Latency Alert ─────────────────────── */
  {
    id: 'stale-data-alert',
    name: 'Monitoring Telemetry Latency Warning',
    evaluate: (env) => {
      if (!env.isStale) return null

      return {
        id: 'rec-stale-data-alert',
        title: 'CAAQMS Station Latency Advisory',
        action: 'Station observation telemetry is delayed (>3 hours old). Cross-reference active adjacent CAAQMS stations before planning outdoor exposure.',
        priority: 'general',
        category: 'alert',
        reason: `Station ${env.stationName} has not reported updated sensor data for over 3 hours. Rapidly evolving weather conditions, boundary-layer shifts, or localized industrial/traffic plumes may have altered local particulate levels significantly since the last recorded transmission.`,
        pollutantContext: `Station: ${env.stationName} (ID: ${env.stationId}) • Observation: ${env.observedAtUtc}`,
        evidence: {
          organization: 'CPCB',
          reference: 'Central Pollution Control Board (CPCB), Technical Guidelines for CAAQMS Operations and Telemetry Validation, New Delhi (2020)',
          guideline: 'Continuous ambient air quality data must be transmitted hourly for regulatory and public health assessment; telemetry interruptions require validation against adjacent spatial monitors.',
          year: 2020,
          applicability: 'Triggered when automated timestamp verification detects telemetry latency > 180 minutes.',
          limitations: 'Station may be temporarily offline for routine span-gas calibration or maintenance.',
          confidence: 'moderate',
        },
        timestamp: env.observedAtUtc,
        limitations: 'Nearby continuous stations (e.g. Anand Vihar, RK Puram, Punjabi Bagh) provide secondary spatial validation.',
        confidence: 'moderate',
        alternatives: [
          'Select an adjacent reporting DPCC/CPCB station in the Air Quality Explorer',
          'Apply precautionary avoidance measures assuming elevated winter ambient background',
        ],
      }
    },
  },
]
