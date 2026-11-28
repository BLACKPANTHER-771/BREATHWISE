import { PersonalizationEngine } from '../lib/personalization/engine'
import { SafetyValidator } from '../lib/personalization/safety'
import { WhatIfEngine } from '../lib/personalization/what-if'
import { RECOMMENDATION_RULES } from '../lib/personalization/rules'
import { evaluateGrapStatus, getActiveGrapSchedule } from '../lib/personalization/grap-config'
import { GeminiClient } from '../lib/ai/gemini-client'
import { buildEnvironmentalContext } from '../lib/personalization/context'
import type { EnvironmentalContext, UserContext, PersonalizedRecommendation } from '../lib/personalization/types'

let passed = 0
let failed = 0

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`)
    passed++
  } else {
    console.error(`  ❌ FAIL: ${testName} ${detail ? `(${detail})` : ''}`)
    failed++
  }
}

console.log('════════════════════════════════════════════════════════════════════════════════')
console.log('🧪 BREATHEWISE PHASE 4 — FINAL SOURCE-LEVEL AUDIT & REGRESSION TEST SUITE')
console.log('════════════════════════════════════════════════════════════════════════════════\n')

// ── 1. WORKOUT GUIDANCE: SENSITIVE VS GENERAL POPULATION (AQI > 200) ─────────
console.log('▶ Test 1: Workout Guidance — Sensitive vs. General Population Alignment')
const poorEnv: EnvironmentalContext = {
  aqi: 265, // CPCB Poor (201–300)
  category: 'poor',
  dominantPollutant: 'pm2.5',
  pollutants: {
    'pm2.5': { value: 135, unit: 'µg/m³' },
    'o3': { value: 45, unit: 'µg/m³' },
  },
  stationName: 'ITO, Delhi - CPCB',
  stationId: 5613,
  observedAtUtc: '2026-11-23T14:00:00Z',
  isStale: false,
}

// 1A. General Population User (Healthy Adult)
const generalUser: UserContext = {
  ageGroup: 'adult',
  sensitivities: [],
  commuteMode: 'metro',
  workoutTiming: 'morning',
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 220,
  budgetTier: 'medium',
}

const generalRecs = PersonalizationEngine.generate(poorEnv, generalUser)
const generalWorkoutRec = generalRecs.find((r) => r.category === 'exercise')

assert(
  generalWorkoutRec !== undefined &&
    generalWorkoutRec.action.toLowerCase().includes('reduce intensity') &&
    !generalWorkoutRec.action.toLowerCase().includes('prohibit all outdoor'),
  'Healthy general population at AQI 265 receives advice to REDUCE intensity/duration (no blanket ban)'
)
assert(
  generalWorkoutRec !== undefined && !generalWorkoutRec.action.toLowerCase().includes('1:00 pm'),
  'No unconditional 1 PM–3:30 PM outdoor workout window is assumed'
)

// 1B. Sensitive Group User (Asthma / COPD / Senior)
const sensitiveUser: UserContext = {
  ageGroup: 'adult',
  sensitivities: ['asthma'],
  commuteMode: 'metro',
  workoutTiming: 'morning',
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 220,
  budgetTier: 'medium',
}

const sensitiveRecs = PersonalizationEngine.generate(poorEnv, sensitiveUser)
const sensitiveWorkoutRec = sensitiveRecs.find((r) => r.category === 'exercise')

assert(
  sensitiveWorkoutRec !== undefined &&
    sensitiveWorkoutRec.action.toLowerCase().includes('indoors') &&
    sensitiveWorkoutRec.action.toLowerCase().includes('hepa'),
  'Sensitive group at AQI 265 is advised to shift workouts indoors to True HEPA space'
)

// 1C. Severe AQI (425) — Everyone Ceases Outdoor Physical Activity
const severeEnv: EnvironmentalContext = {
  aqi: 425,
  category: 'severe',
  dominantPollutant: 'pm2.5',
  pollutants: { 'pm2.5': { value: 340, unit: 'µg/m³' } },
  stationName: 'Anand Vihar, New Delhi - DPCC',
  stationId: 235,
  observedAtUtc: new Date().toISOString(),
  isStale: false,
}

const severeGeneralRecs = PersonalizationEngine.generate(severeEnv, generalUser)
const severeWorkoutRec = severeGeneralRecs.find((r) => r.category === 'exercise')
assert(
  severeWorkoutRec !== undefined && severeWorkoutRec.action.toLowerCase().includes('cease all outdoor'),
  'At Severe AQI (425), ALL individuals are advised to cease outdoor physical activity'
)

// 1D. High Ozone Alert Check (NAAQS 1-Hour > 180 µg/m³ or Dominant Pollutant)
const ozoneDominantEnv: EnvironmentalContext = {
  aqi: 145,
  category: 'moderate',
  dominantPollutant: 'o3',
  pollutants: {
    'pm2.5': { value: 30, unit: 'µg/m³' },
    'o3': { value: 160, unit: 'µg/m³' },
  },
  stationName: 'JLN Stadium, Delhi - DPCC',
  stationId: 104,
  observedAtUtc: '2026-11-23T14:30:00Z',
  isStale: false,
}

const ozoneDomRecs = PersonalizationEngine.generate(ozoneDominantEnv, generalUser)
const ozoneDomRec = ozoneDomRecs.find((r) => r.category === 'exercise')
assert(
  ozoneDomRec !== undefined && ozoneDomRec.reason.toLowerCase().includes('ozone'),
  'O3 as dominant pollutant triggers specific photochemical ozone caution'
)

// 1E. Ozone 1-Hour Exceedance (> 180 µg/m³) even when PM2.5 is dominant
const ozone1HrEnv: EnvironmentalContext = {
  aqi: 95,
  category: 'satisfactory',
  dominantPollutant: 'pm2.5',
  pollutants: {
    'pm2.5': { value: 35, unit: 'µg/m³' },
    'o3': { value: 195, unit: 'µg/m³' }, // Exceeds 1-hour NAAQS standard (180 µg/m³)
  },
  stationName: 'Major Dhyan Chand Stadium - DPCC',
  stationId: 105,
  observedAtUtc: '2026-11-23T14:30:00Z',
  isStale: false,
}
const ozone1HrRecs = PersonalizationEngine.generate(ozone1HrEnv, generalUser)
const ozone1HrRec = ozone1HrRecs.find((r) => r.category === 'exercise')
assert(
  ozone1HrRec !== undefined && ozone1HrRec.reason.includes('180 µg/m³'),
  'Ozone exceeding 1-hour NAAQS standard (180 µg/m³) triggers acute workout caution'
)

// 1F. Instantaneous Ozone between 100 and 180 µg/m³ does NOT trigger acute alert if not dominant
const ozoneSub180Env: EnvironmentalContext = {
  aqi: 75,
  category: 'satisfactory',
  dominantPollutant: 'pm2.5',
  pollutants: {
    'pm2.5': { value: 25, unit: 'µg/m³' },
    'o3': { value: 125, unit: 'µg/m³' }, // > 100 (8-hr standard) but < 180 (1-hr standard)
  },
  stationName: 'Lodhi Road - IITM',
  stationId: 106,
  observedAtUtc: '2026-11-23T14:30:00Z',
  isStale: false,
}
const ozoneSub180Recs = PersonalizationEngine.generate(ozoneSub180Env, generalUser)
const ozoneSub180Rec = ozoneSub180Recs.find((r) => r.category === 'exercise')
assert(
  ozoneSub180Rec === undefined,
  'Instantaneous O3 reading between 100 and 180 µg/m³ is NOT treated as an acute 1-hour violation when not dominant'
)

// ── 2. CAQM GRAP CONFIGURATION & STATUTORY THRESHOLDS ───────────────────────
console.log('\n▶ Test 2: CAQM GRAP Schedule (Direction No. 77 / Provisional 2026) & Statutory Decoupling')
const grapSchedule = getActiveGrapSchedule()

assert(
  grapSchedule.statutoryReference.includes('Direction No. 77') &&
    grapSchedule.statutoryReference.includes('F. No. A-11011/1/2021-CAQM') &&
    grapSchedule.statutoryReference.includes('October 6, 2023'),
  'GRAP schedule cites statutory Direction No. 77 (F. No. A-11011/1/2021-CAQM, dated October 6, 2023)'
)
assert(
  grapSchedule.officialUrl === 'https://caqm.nic.in',
  'GRAP schedule cites official CAQM portal: https://caqm.nic.in'
)
assert(
  grapSchedule.provisionalNotice.includes('Provisional administrative schedule') &&
    grapSchedule.provisionalNotice.includes('CAQM Sub-Committee executive orders'),
  'September 2026 schedule is designated as "Provisional administrative schedule — subject to formal CAQM Sub-Committee executive orders"'
)
assert(
  grapSchedule.stages.stage1.minAqi === 201 && grapSchedule.stages.stage1.maxAqi === 300,
  'GRAP Stage I threshold is 201–300 (Poor)'
)
assert(
  grapSchedule.stages.stage2.minAqi === 301 && grapSchedule.stages.stage2.maxAqi === 400,
  'GRAP Stage II threshold is 301–400 (Very Poor)'
)
assert(
  grapSchedule.stages.stage3.minAqi === 401 && grapSchedule.stages.stage3.maxAqi === 450,
  'GRAP Stage III threshold is 401–450 (Severe)'
)
assert(
  grapSchedule.stages.stage4.minAqi === 451 && grapSchedule.stages.stage4.maxAqi === 500,
  'GRAP Stage IV threshold is 451–500 (Severe+)'
)

// Dynamic Evaluation
const eval420 = evaluateGrapStatus(420)
assert(eval420.applicableStage?.stage === 3, 'AQI 420 aligns with CAQM GRAP Stage III (Severe)')
assert(!eval420.distinctionFromCpcb.includes('Stage IV'), 'AQI 420 is NOT conflated with GRAP Stage IV')

const eval465 = evaluateGrapStatus(465)
assert(eval465.applicableStage?.stage === 4, 'AQI 465 aligns with CAQM GRAP Stage IV (Severe+)')

// Statutory status notice check
assert(
  eval420.statutorySourceNotice.includes('Commission for Air Quality Management') &&
    eval420.statutorySourceNotice.includes('https://caqm.nic.in'),
  'GRAP evaluation explicitly states that statutory enforcement requires CAQM administrative notification (https://caqm.nic.in)'
)

// ── 3. ASTHMA SAFETY: CLINICIAN ACTION PLAN ADHERENCE (NO MEDICATION DRUGS) ──
console.log('\n▶ Test 3: Asthma Safety — Clinician Action Plan vs. Drug Directives')
const asthmaRecs = PersonalizationEngine.generate(poorEnv, sensitiveUser)
const asthmaRec = asthmaRecs.find((r) => r.id === 'rec-asthma-protection')

assert(
  asthmaRec !== undefined &&
    asthmaRec.action.includes('Asthma Action Plan') &&
    !asthmaRec.action.toLowerCase().includes('increase your inhaler dose') &&
    !asthmaRec.action.toLowerCase().includes('take puffs'),
  'Asthma recommendation strictly instructs adhering to personal Asthma Action Plan (AAP) without prescribing medications'
)
assert(
  asthmaRec !== undefined && asthmaRec.evidence.organization === 'GINA',
  'Asthma recommendation cites GINA (Global Initiative for Asthma, 2023 Update)'
)

// SafetyValidator intercept
const unsafePrescriptionRec: PersonalizedRecommendation = {
  id: 'unsafe-presc-rec',
  title: 'Change Medication',
  action: 'Increase your inhaler dose to 3 puffs daily',
  priority: 'critical-safety',
  category: 'routine',
  reason: 'Smog exacerbation.',
  pollutantContext: 'PM2.5',
  timestamp: new Date().toISOString(),
  confidence: 'high',
  limitations: 'None',
  alternatives: [],
  evidence: {
    organization: 'ICMR',
    reference: 'Advisory',
    guideline: 'Care',
    year: 2022,
    confidence: 'high',
    applicability: 'All',
    limitations: 'None',
  },
}

const intercepted = SafetyValidator.validate([unsafePrescriptionRec], poorEnv, sensitiveUser)
assert(intercepted.length === 0, 'SafetyValidator strictly intercepts and strips direct prescription attempts')

// ── 4. WHAT-IF VALIDATION: DIMENSIONAL ANALYSIS & UNVALIDATED LABELS ────────
console.log('\n▶ Test 4: What-If Equations — Dimensional Analysis & Model Status')
const scenarios = ['workout-shift', 'commute-shift', 'purifier-usage', 'mask-adherence'] as const

for (const sc of scenarios) {
  const sim = WhatIfEngine.simulate({
    scenarioType: sc,
    proposedChange: '',
    context: { environment: poorEnv, user: generalUser },
  })

  assert(
    sim.modelStatus === 'Illustrative unvalidated model — not a measured clinical or environmental result',
    `Scenario '${sc}' carries the exact mandatory unvalidated model status label`
  )
  assert(
    sim.inhaledPm25AvoidedUgApprox > 0,
    `Scenario '${sc}' avoided mass is physically positive (> 0 µg PM2.5)`
  )
  assert(
    sim.calculationMethodology.includes('Equation') || sim.calculationMethodology.includes('Model') || sim.calculationMethodology.includes('Dose'),
    `Scenario '${sc}' documents explicit mathematical equation with dimensional units`
  )
  assert(
    Boolean(sim.sourceReference && sim.sourceReference.length > 20),
    `Scenario '${sc}' has verifiable bibliographic source reference`
  )
}

// 4B. Exact Numerical Integrity Verification at Standardized 250 µg/m³ PM2.5 Baseline:
const stdEnv: EnvironmentalContext = {
  ...poorEnv,
  pollutants: { 'pm2.5': { value: 250, unit: 'µg/m³' } },
}

// 1. Workout Shift: 394 µg outdoor vs 39 µg indoor -> 90% in-session reduction
const workoutSim = WhatIfEngine.simulate({
  scenarioType: 'workout-shift',
  proposedChange: '',
  context: { environment: stdEnv, user: generalUser },
})
assert(
  workoutSim.modeledExposureDeltaPct === 90 && workoutSim.inhaledPm25AvoidedUgApprox === 354,
  'Workout Shift: 394 µg outdoor vs 39 µg indoor yields exactly 90% in-session reduction (354 µg avoided)'
)
assert(
  workoutSim.assumptions.some((a) => a.includes('550 µg') && a.includes('hypothetical')),
  'Workout Shift: 550 µg daily baseline is explicitly labeled as a hypothetical reference baseline in assumptions'
)
assert(
  workoutSim.calculationMethodology.includes('hypothetical reference baseline') &&
    workoutSim.calculationMethodology.includes('NOT a personalized or measured exposure value'),
  'Workout Shift: Avoids presenting 64% whole-day figure as a personalized exposure reduction'
)

// 2. Metro Commute: 270 µg road vs 114.5 µg metro -> 58% reduction (156 µg avoided)
const commuteSim = WhatIfEngine.simulate({
  scenarioType: 'commute-shift',
  proposedChange: '',
  context: { environment: stdEnv, user: generalUser },
})
assert(
  commuteSim.modeledExposureDeltaPct === 58 && commuteSim.inhaledPm25AvoidedUgApprox === 156,
  'Metro Commute: 270 µg road vs 114.5 µg metro yields reproducible 58% reduction (156 µg avoided)'
)

// 3. Bedroom HEPA: Mass-balance steady-state reconciliation (88.8% theoretical vs 79.2% operational calculation)
const theoreticalHepa = WhatIfEngine.calculateTheoreticalHepaReduction()
assert(
  theoreticalHepa.theoreticalReductionPct === 88.8,
  'Bedroom HEPA Theoretical: Closed-form mass balance with ideal mixing (ε = 1.0) yields exactly 88.8% reduction'
)

const operationalHepa = WhatIfEngine.calculateOperationalHepaReduction()
assert(
  operationalHepa.operationalReductionPct === 79.2,
  'Bedroom HEPA Operational: Infiltration 0.85, deposition 0.20, CADR/V 4.0 yields exactly 79.2% reduction (1 - 1.05/5.05 = 79.21%)'
)

const purifierSim = WhatIfEngine.simulate({
  scenarioType: 'purifier-usage',
  proposedChange: '',
  context: { environment: stdEnv, user: generalUser },
})
assert(
  purifierSim.modeledExposureDeltaPct === 89 && purifierSim.inhaledPm25AvoidedUgApprox === 365,
  'Bedroom HEPA Simulation: Closed-form steady-state yields exact 88.8% (~89%) overnight dose reduction (365 µg avoided at 250 µg/m³)'
)
assert(
  purifierSim.calculationMethodology.includes('88.8%') && purifierSim.calculationMethodology.includes('79.2%'),
  'Bedroom HEPA: Methodology documents both exact 88.8% theoretical mass balance and 79.2% operational calculation'
)
assert(
  !purifierSim.calculationMethodology.includes('78%'),
  'Bedroom HEPA: Stale ~78% figure is completely eliminated and corrected to 79.2%'
)
assert(
  purifierSim.assumptions.some((a) => a.includes('illustrative modeling assumptions') && a.includes('79.2%')),
  'Bedroom HEPA: Assumptions clearly describe mixing efficiency and door exchange as illustrative modeling assumptions'
)
assert(
  purifierSim.limitations.some((l) => l.includes('guaranteed real-world purifier performance result')),
  'Bedroom HEPA: Limitations explicitly state neither percentage is a guaranteed real-world performance result'
)

// 4. Respirator (BIS IS 9473 / NIOSH N95): 15% TIL -> 85% wearer protection
const maskSim = WhatIfEngine.simulate({
  scenarioType: 'mask-adherence',
  proposedChange: '',
  context: { environment: stdEnv, user: generalUser },
})
assert(
  maskSim.modeledExposureDeltaPct === 85 && maskSim.inhaledPm25AvoidedUgApprox > 100,
  'Respirator: Accounting for 15% TIL in public wear yields 85% effective wearer protection'
)

// ── 5. METRO COMMUTE & PLATFORM DUST TRACEABILITY ───────────────────────────
console.log('\n▶ Test 5: Metro Commute & Platform Dust Traceable Sources')
const twoWheelerUser: UserContext = {
  ageGroup: 'adult',
  sensitivities: [],
  commuteMode: 'twowheeler',
  workoutTiming: 'none',
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 200,
  budgetTier: 'medium',
}

const metroRecs = PersonalizationEngine.generate(poorEnv, twoWheelerUser)
const metroRec = metroRecs.find((r) => r.id === 'rec-commute-metro')

assert(
  metroRec !== undefined &&
    metroRec.reason.toLowerCase().includes('platform') &&
    metroRec.reason.toLowerCase().includes('brake dust'),
  'Metro recommendation explicitly notes underground platform resuspended brake dust'
)
assert(
  metroRec !== undefined &&
    metroRec.evidence.reference.includes('Goel, R., & Kumar, P.') &&
    metroRec.evidence.reference.includes('Atmospheric Environment'),
  'Metro guidance cites peer-reviewed in-transit exposure research (Goel & Kumar, 2015)'
)

// BIS N95 Standard Check
const maskRec = metroRecs.find((r) => r.id === 'rec-mask-n95')
assert(
  maskRec !== undefined &&
    maskRec.evidence.organization === 'BIS' &&
    maskRec.evidence.reference.includes('IS 9473:2002'),
  'Respiratory guidance cites authentic Bureau of Indian Standards (BIS IS 9473:2002)'
)

// ── 6. GEMINI CLIENT: MODEL MIGRATION & CANDIDATE FALLBACK PATHS ────────────
console.log('\n▶ Test 6: Gemini Developer API Model Migration & Fallback Verification')
const activeModel = GeminiClient.getModel()
assert(
  activeModel === 'gemini-3.8-flash' || Boolean(process.env.GEMINI_MODEL),
  `Gemini primary model is '${activeModel}' (configured via GEMINI_MODEL)`
)

const candidateModels = GeminiClient.getCandidateModels()
assert(
  candidateModels.includes('gemini-2.5-flash') && candidateModels.includes('gemini-2.0-flash'),
  'Gemini candidate fallback list includes verified developer API models (gemini-2.5-flash, gemini-2.0-flash)'
)

// Test actual client dispatch with placeholder credentials (verifies fallback behavior)
async function testClientFallback() {
  const res = await GeminiClient.generate({
    prompt: 'Summarize Delhi air quality guidance for healthy adults',
  })

  assert(
    res.success === false && Boolean(res.fallbackNotice),
    'GeminiClient gracefully catches unconfigured/placeholder credentials and returns deterministic fallback notice'
  )
}

testClientFallback().then(() => {
  console.log('\n════════════════════════════════════════════════════════════════════════════════')
  console.log(`FINAL AUDIT SUMMARY: ${passed} PASSED | ${failed} FAILED`)
  console.log('════════════════════════════════════════════════════════════════════════════════')

  if (failed > 0) {
    process.exit(1)
  }
})
