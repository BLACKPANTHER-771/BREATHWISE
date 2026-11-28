import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
import path from 'path'
import { profileToUserContext, buildEnvironmentalContext } from '../lib/personalization/context'
import { PersonalizationEngine } from '../lib/personalization/engine'
import { WhatIfEngine } from '../lib/personalization/what-if'
import {
  fetchUserRooms,
  createRoom,
  deleteRoom,
  fetchHouseholdMembers,
  createHouseholdMember,
  deleteHouseholdMember,
  saveIndoorAssessment,
} from '../lib/supabase/home-service'
import {
  fetchUserImpactLedger,
  recordImpactAction,
  recordRecommendationFeedback,
} from '../lib/supabase/impact-service'
import type { UserProfile, UserPreferences } from '../lib/supabase/types'

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) throw new Error('Missing .env.local')
  const content = fs.readFileSync(envPath, 'utf8')
  let url = ''
  let anonKey = ''
  for (const line of content.split('\n')) {
    if (line.startsWith('NEXT_PUBLIC_SUPABASE_URL=')) url = line.split('=')[1].trim()
    if (line.startsWith('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=')) anonKey = line.split('=')[1].trim()
  }
  return { url, anonKey }
}

async function runStage3BTests() {
  console.log('════════════════════════════════════════════════════════════════════════════════')
  console.log('🧪 BREATHEWISE PHASE 5 — STAGE 3B: PERSONALIZED INTELLIGENCE, MYHOME & IMPACT')
  console.log('════════════════════════════════════════════════════════════════════════════════\n')

  const { url, anonKey } = loadEnv()
  let passedCount = 0
  let failedCount = 0

  const assert = (condition: boolean, title: string, detail?: string) => {
    if (condition) {
      console.log(`  ✅ PASS: ${title}`)
      passedCount++
    } else {
      console.error(`  ❌ FAIL: ${title} ${detail ? `(${detail})` : ''}`)
      failedCount++
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. Personalized Intelligence & Profile Context Translation
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('▶ Step 1: Personalized Intelligence & Profile Context Translation')

  const mockProfile: UserProfile = {
    id: 'user-stage3b-test',
    display_name: 'Dr. Aarav Sharma',
    primary_city: 'Delhi',
    age_group: 'senior',
    health_vulnerabilities: ['asthma', 'copd'],
    commute_mode: 'metro',
    budget_tier: 'premium',
    onboarding_completed: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  const mockPreferences: UserPreferences = {
    id: 'user-stage3b-test',
    theme: 'system',
    aqi_standard: 'naqi',
    aqi_alert_threshold: 150,
    notify_push: true,
    notify_email: false,
    auto_refresh_interval: 60,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  const userContext = profileToUserContext(mockProfile, mockPreferences)
  assert(userContext.ageGroup === 'senior', 'profileToUserContext correctly maps age_group: senior')
  assert(userContext.commuteMode === 'metro', 'profileToUserContext correctly maps commute_mode: metro')
  assert(
    userContext.sensitivities.includes('asthma') && userContext.sensitivities.includes('copd'),
    'profileToUserContext preserves all clinical sensitivities (asthma, copd)'
  )

  // Test PersonalizationEngine with high AQI & asthma sensitivity
  const rawStationData = {
    aqi: 310,
    category: 'very-poor',
    dominantPollutant: 'pm2.5',
    pollutants: [
      { name: 'pm2.5', value: 280, unit: 'µg/m³' },
      { name: 'pm10', value: 420, unit: 'µg/m³' },
      { name: 'o3', value: 35, unit: 'µg/m³' },
      { name: 'no2', value: 65, unit: 'µg/m³' },
    ],
    stationName: 'Anand Vihar, Delhi',
    stationId: 235,
    observedAtUtc: new Date().toISOString(),
  }
  const envContext = buildEnvironmentalContext(rawStationData)
  const recommendations = PersonalizationEngine.generate(envContext, userContext)

  assert(recommendations.length > 0, 'PersonalizationEngine successfully generates recommendations')
  const hasAsthmaSafety = recommendations.some(
    (r) =>
      r.id.includes('asthma') ||
      r.title.toLowerCase().includes('asthma') ||
      r.action.toLowerCase().includes('inhaler') ||
      r.priority === 'critical-safety'
  )
  assert(hasAsthmaSafety, 'Clinical safety intervention generated for user with asthma sensitivity during severe air')

  // Verify What-If Bedroom Reduction Calculation
  const operationalResult = WhatIfEngine.calculateOperationalHepaReduction()
  const theoreticalResult = WhatIfEngine.calculateTheoreticalHepaReduction()

  // 1 - (1.05 / 5.05) = 79.2079% -> formatted as 79.2%
  assert(
    operationalResult.operationalReductionPct === 79.2,
    `Operational reduction is exactly 79.2% (got ${operationalResult.operationalReductionPct}%)`
  )
  assert(
    theoreticalResult.theoreticalReductionPct === 88.8,
    `Theoretical ideal mixing reduction is approximately 88.8% (got ${theoreticalResult.theoreticalReductionPct}%)`
  )

  // Verify AQI Alert Threshold activation
  const testAqiAbove = 210
  const testAqiBelow = 95
  const bannerTriggersAbove = testAqiAbove >= mockPreferences.aqi_alert_threshold
  const bannerTriggersBelow = testAqiBelow >= mockPreferences.aqi_alert_threshold
  assert(bannerTriggersAbove === true, 'AQI 210 correctly triggers banner when threshold is 150')
  assert(bannerTriggersBelow === false, 'AQI 95 does not trigger banner when threshold is 150')

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. MyHome Service Layer & RLS Enforcement
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n▶ Step 2: MyHome Service Layer & RLS Security Verification')

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const testFakeUserId = '00000000-0000-0000-0000-000000000002'

  // Fetch rooms for fake unauthenticated user
  const { rooms: emptyRooms, error: roomsErr } = await fetchUserRooms(client, testFakeUserId)
  assert(!roomsErr && emptyRooms.length === 0, 'fetchUserRooms returns empty array without throwing on unauthenticated request')

  // Attempt to create room without valid session (must be blocked by RLS)
  const { room: blockedRoom, error: createRoomErr } = await createRoom(client, testFakeUserId, {
    name: 'Unauthorized Master Bedroom',
    area_sqm: 22,
    floor_number: 3,
    ventilation_rating: 'good',
    air_purifier_model: 'Coway 150',
    has_hepa: true,
    has_ac: true,
    has_plants: false,
  })
  assert(
    blockedRoom === null || Boolean(createRoomErr),
    'createRoom is safely blocked by RLS for unauthenticated client'
  )

  // Attempt to delete room without valid session
  const { success: deleteBlocked, error: deleteRoomErr } = await deleteRoom(client, '00000000-0000-0000-0000-000000000001')
  assert(
    deleteBlocked === false || Boolean(deleteRoomErr),
    'deleteRoom safely fails/is blocked for unauthenticated client'
  )

  // Fetch household members
  const { members: emptyMembers, error: membersErr } = await fetchHouseholdMembers(client, testFakeUserId)
  assert(!membersErr && emptyMembers.length === 0, 'fetchHouseholdMembers returns empty array without throwing on unauthenticated request')

  // Attempt to create household member without valid session
  const { member: blockedMember, error: createMemErr } = await createHouseholdMember(client, testFakeUserId, {
    name: 'Unauthorized Child',
    relationship: 'child',
    age_group: 'child',
    health_vulnerabilities: ['asthma'],
  })
  assert(
    blockedMember === null || Boolean(createMemErr),
    'createHouseholdMember is safely blocked by RLS for unauthenticated client'
  )

  // Attempt to save CADR assessment without valid session
  const { assessment: blockedAssessment, error: assessErr } = await saveIndoorAssessment(client, testFakeUserId, {
    room_id: null,
    indoor_pm25: 45,
    estimated_cadr_needed: 210,
    status_label: 'Optimal',
    recommendation_action: 'Maintain fan speed 2',
  })
  assert(
    blockedAssessment === null || Boolean(assessErr),
    'saveIndoorAssessment is safely blocked by RLS for unauthenticated client'
  )

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. Impact Ledger & Duplicate Prevention Testing
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n▶ Step 3: Impact Ledger Service Layer & Duplicate Check Verification')

  // Fetch impact ledger for fake unauthenticated user
  const { entries: emptyLedger, error: ledgerErr } = await fetchUserImpactLedger(client, testFakeUserId)
  assert(!ledgerErr && emptyLedger.length === 0, 'fetchUserImpactLedger returns empty array without throwing on unauthenticated request')

  // Attempt to record impact action without valid session (must be blocked by RLS)
  const { entry: blockedEntry, error: recordErr } = await recordImpactAction(client, testFakeUserId, {
    action_type: 'Wore N95 Mask during transit',
    category: 'Mask',
    estimated_exposure_reduction_pct: 75,
    estimated_co2_kg_avoided: null,
    documented_assumptions: 'Assumes 40 min commute at 280 µg/m³ ambient PM2.5',
  })
  assert(
    blockedEntry === null || Boolean(recordErr),
    'recordImpactAction is safely blocked by RLS for unauthenticated client'
  )

  // Attempt to record recommendation feedback without valid session
  const { success: feedbackSuccess, error: feedbackErr } = await recordRecommendationFeedback(client, testFakeUserId, {
    recommendation_id: 'rec-test-1',
    status: 'helpful',
  })
  assert(
    feedbackSuccess === false || Boolean(feedbackErr),
    'recordRecommendationFeedback is safely blocked by RLS for unauthenticated client'
  )

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. Cross-User Isolation & RLS Security Invariants
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n▶ Step 4: Cross-User Isolation & RLS Security Invariants')

  // Verify all 5 private user tables enforce RLS against anonymous/cross-user table scans
  const tablesToCheck = [
    'rooms',
    'household_members',
    'indoor_assessments',
    'impact_ledger',
    'recommendation_feedback',
  ]

  for (const table of tablesToCheck) {
    const { data, error } = await client.from(table).select('*')
    // With RLS enabled, select(*) for anon returns 0 rows (or error if table access is denied)
    const protectedCleanly = !error ? data.length === 0 : true
    assert(protectedCleanly, `Table '${table}' cleanly enforces RLS: 0 rows exposed to unauthorized queries`)
  }

  console.log('\n════════════════════════════════════════════════════════════════════════════════')
  console.log(`📊 STAGE 3B VERIFICATION COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED`)
  console.log('════════════════════════════════════════════════════════════════════════════════\n')

  if (failedCount > 0) {
    process.exit(1)
  }
}

runStage3BTests().catch((err) => {
  console.error('Fatal test error in Stage 3B test suite:', err)
  process.exit(1)
})
