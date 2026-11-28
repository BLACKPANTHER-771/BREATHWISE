import { PersonalizationEngine } from '../lib/personalization/engine'
import { SafetyValidator } from '../lib/personalization/safety'
import { WhatIfEngine } from '../lib/personalization/what-if'
import { buildEnvironmentalContext } from '../lib/personalization/context'
import type { EnvironmentalContext, UserContext, PersonalizedRecommendation } from '../lib/personalization/types'

let passed = 0
let failed = 0

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`)
    passed++
  } else {
    console.error(`  ❌ FAIL: ${testName}`)
    failed++
  }
}

console.log('════════════════════════════════════════════════════════════════════════════════')
console.log('🧪 BREATHEWISE PHASE 4 — PERSONALIZATION & SAFETY ENGINE TEST SUITE')
console.log('════════════════════════════════════════════════════════════════════════════════\n')

// ── TEST SUITE 1: Severe Smog Emergency Protocol (GRAP IV) ─────────────────
console.log('▶ Test 1: Severe Smog Emergency (AQI > 400)')
const severeEnv: EnvironmentalContext = {
  aqi: 465,
  category: 'severe',
  dominantPollutant: 'pm2.5',
  pollutants: {
    'pm2.5': { value: 395, unit: 'µg/m³' },
    'pm10': { value: 580, unit: 'µg/m³' },
  },
  stationName: 'Anand Vihar, New Delhi - DPCC',
  stationId: 235,
  observedAtUtc: new Date().toISOString(),
  isStale: false,
}

const severeUser: UserContext = {
  ageGroup: 'adult',
  sensitivities: [],
  commuteMode: 'car-ac',
  workoutTiming: 'morning',
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 250,
  budgetTier: 'medium',
  isAnonymous: false,
}

const severeRecs = PersonalizationEngine.generate(severeEnv, severeUser)
const hasEmergency = severeRecs.some((r) => r.id === 'rec-severe-emergency')
const hasOutdoorExercise = severeRecs.some(
  (r) => r.category === 'exercise' && r.title.toLowerCase().includes('run')
)

assert(hasEmergency, 'Severe smog rule is triggered under AQI 465')
assert(!hasOutdoorExercise, 'Outdoor exercise recommendation is strictly suppressed under AQI > 400')
assert(severeRecs[0].priority === 'critical-safety', 'Top recommendation is designated critical-safety')

// ── TEST SUITE 2: Asthma & Respiratory Sensitivity ────────────────────────
console.log('\n▶ Test 2: Vulnerable Group / Asthma Protection (AQI > 200)')
const poorEnv: EnvironmentalContext = {
  aqi: 286,
  category: 'poor',
  dominantPollutant: 'pm2.5',
  pollutants: { 'pm2.5': { value: 145, unit: 'µg/m³' } },
  stationName: 'R K Puram, Delhi - DPCC',
  stationId: 17,
  observedAtUtc: new Date().toISOString(),
  isStale: false,
}

const asthmaUser: UserContext = {
  ageGroup: 'adult',
  sensitivities: ['asthma', 'copd'],
  commuteMode: 'metro',
  workoutTiming: 'morning',
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 200,
  budgetTier: 'medium',
  isAnonymous: false,
}

const asthmaRecs = PersonalizationEngine.generate(poorEnv, asthmaUser)
const hasAsthmaRule = asthmaRecs.some((r) => r.id === 'rec-asthma-protection')
assert(hasAsthmaRule, 'Asthma protection protocol triggers when user has asthma sensitivity')
const asthmaRec = asthmaRecs.find((r) => r.id === 'rec-asthma-protection')
assert(
  asthmaRec?.evidence.organization === 'GINA',
  'Asthma recommendation cites authoritative body (GINA)'
)

// ── TEST SUITE 3: Data Freshness & Stale Station Warning ──────────────────
console.log('\n▶ Test 3: Stale Station Latency Alert (> 3 hours old)')
const fourHoursAgo = new Date(Date.now() - 4 * 3600 * 1000).toISOString()
const staleEnv = buildEnvironmentalContext({
  station: { name: 'Civil Lines', id: 16 },
  aqi: 210,
  category: 'poor',
  observedAtUtc: fourHoursAgo,
})

const staleRecs = PersonalizationEngine.generate(staleEnv)
const hasStaleWarning = staleRecs.some((r) => r.id === 'rec-stale-data-alert')
assert(staleEnv.isStale === true, 'buildEnvironmentalContext detects > 3hr delay as stale')
assert(hasStaleWarning, 'Stale data rule triggers advisory to verify with adjacent stations')

// ── TEST SUITE 4: Safety Validator CO2 Ventilation & Plants Guardrails ───
console.log('\n▶ Test 4: Safety Validator Non-Negotiable Medical & Physics Guardrails')
const testRecs: PersonalizedRecommendation[] = [
  {
    id: 'test-rec-1',
    category: 'indoor',
    priority: 'high',
    title: 'Keep All Windows Sealed',
    action: 'Keep doors and windows completely shut to block PM2.5.',
    reason: 'Seal all vents tightly.',
    pollutantContext: 'PM2.5',
    timestamp: new Date().toISOString(),
    confidence: 'high',
    limitations: 'Windows must stay closed.',
    alternatives: [],
    evidence: {
      organization: 'CPCB',
      reference: 'Indoor Guidelines 2020',
      guideline: 'Seal rooms',
      year: 2020,
      confidence: 'high',
      applicability: 'All homes',
      limitations: 'Windows must stay closed.',
    },
  },
  {
    id: 'test-rec-2',
    category: 'exercise',
    priority: 'general',
    title: 'Go for a Vigorous Outdoor Jog',
    action: 'Cardio outdoor running in the morning.',
    reason: 'High intensity aerobic exercise.',
    pollutantContext: 'PM2.5',
    timestamp: new Date().toISOString(),
    confidence: 'high',
    limitations: 'None',
    alternatives: [],
    evidence: {
      organization: 'WHO',
      reference: 'Fitness Standards',
      guideline: 'Cardio',
      year: 2021,
      confidence: 'high',
      applicability: 'General',
      limitations: 'None',
    },
  },
]

const validatedRecs = SafetyValidator.validate(testRecs, severeEnv, severeUser)
assert(
  validatedRecs.some((r) => r.id === 'test-rec-1'),
  'Sealing recommendation is retained'
)
const validatedSealRec = validatedRecs.find((r) => r.id === 'test-rec-1')
assert(
  Boolean(
    validatedSealRec?.evidence.limitations?.includes('CO2') ||
      validatedSealRec?.reason.includes('CO2')
  ),
  'SafetyValidator automatically appends mandatory CO2 ventilation notice to window sealing'
)
assert(
  !validatedRecs.some((r) => r.id === 'test-rec-2'),
  'SafetyValidator stripped vigorous outdoor jog recommendation under severe AQI'
)

// PII Redaction
const piiString = 'Contact Dr. Gupta at dr.gupta@delhihospital.org or call +91 9876543210 for emergency'
const redacted = SafetyValidator.redactSensitiveInfo(piiString)
assert(!redacted.includes('dr.gupta@delhihospital.org'), 'SafetyValidator redacts email addresses')
assert(!redacted.includes('9876543210'), 'SafetyValidator redacts telephone numbers')

// ── TEST SUITE 5: What-If Simulation Engine ──────────────────────────────
console.log('\n▶ Test 5: What-If Quantitative Simulation Engine')
const workoutSimulation = WhatIfEngine.simulate({
  scenarioType: 'workout-shift',
  proposedChange: 'Shift morning jog to indoor gym with HEPA filter',
  context: { environment: poorEnv, user: severeUser },
})

assert(workoutSimulation.modeledExposureDeltaPct > 0, 'Workout shift models positive particulate reduction')
assert(workoutSimulation.inhaledPm25AvoidedUgApprox > 0, 'Avoided particulate mass is calculated (> 0 µg)')
assert(workoutSimulation.assumptions.length >= 2, 'Assumptions are explicitly documented')
assert(workoutSimulation.limitations.length >= 1, 'Honest limitations are stated')

const commuteSimulation = WhatIfEngine.simulate({
  scenarioType: 'commute-shift',
  proposedChange: 'Switch two-wheeler to Delhi Metro',
  context: { environment: poorEnv, user: { ...severeUser, commuteMode: 'twowheeler' } },
})

assert(
  commuteSimulation.modeledExposureDeltaPct === 58 || commuteSimulation.modeledExposureDeltaPct === 55,
  'Two-wheeler to Metro commute models reproducible 55–58% reduction based on 4-segment exposure model'
)

console.log('\n════════════════════════════════════════════════════════════════════════════════')
console.log(`SUMMARY: ${passed} PASSED | ${failed} FAILED`)
console.log('════════════════════════════════════════════════════════════════════════════════')

if (failed > 0) {
  process.exit(1)
}
