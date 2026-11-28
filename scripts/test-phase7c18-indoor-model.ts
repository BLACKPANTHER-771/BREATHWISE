/**
 * BreatheWise Phase 7C.18 — Indoor Air Quality Model & New-User Defaults Test Suite
 * 
 * Verifies:
 * 1. New-user unconfigured state (no fake purifier, no fake AQI, honest unconfigured state).
 * 2. Incomplete input handling (missing, negative, or invalid outdoor PM2.5).
 * 3. Stale outdoor observation handling (>24 hours old rejected honestly).
 * 4. Deterministic mass-balance physical calculation: C_in = (P × a × C_out) / (a + k + CADR/V).
 * 5. Purifier model registry and filter age degradation derating heuristic.
 * 6. Model qualification and scientific source citations metadata.
 * 7. Hardware sensor gating (unverified devices strictly rejected).
 * 8. User-scoped storage isolation (User A vs User B vs Guest).
 * 9. Selected outdoor station baseline & demo template tagging.
 */

import {
  calculateIndoorPm25Estimate,
  resolveAirExchangeRate,
  resolveEffectiveCadr,
  mapPm25ToCategory,
  formatCategoryLabel,
  getRoomStorageKey,
  KNOWN_PURIFIER_CADR_M3H,
  INDOOR_MODEL_CITATIONS,
  type IndoorModelInput,
} from '../lib/personalization/indoor-model'
import {
  fetchUserRooms,
  createRoom,
  deleteRoom,
} from '../lib/supabase/home-service'

let totalTests = 0
let passedTests = 0

function assert(condition: boolean | undefined | null, testName: string, details?: string) {
  totalTests++
  if (condition === true) {
    passedTests++
    console.log(`  ✓ ${testName}`)
  } else {
    console.error(`  ✗ FAIL: ${testName}`)
    if (details) console.error(`    Details: ${details}`)
  }
}

async function runTestSuite() {
  console.log('\n=== Phase 7C.18: Indoor Air Quality Model & New-User Defaults Test Suite ===\n')

  // -------------------------------------------------------------
  // Test Group 1: New-User Unconfigured State
  // -------------------------------------------------------------
  console.log('Test Group 1: New-User Unconfigured State')
  {
    // Case 1A: Null room configuration (new user visiting dashboard)
    const resultNullRoom = calculateIndoorPm25Estimate({
      outdoorPm25: 180,
      outdoorTimestamp: new Date().toISOString(),
      room: null,
    })

    assert(resultNullRoom.status === 'unconfigured', 'New user with null room has status "unconfigured"')
    assert(resultNullRoom.indoorPm25 === null, 'New user indoorPm25 is strictly null (zero fabricated concentration)')
    assert(resultNullRoom.category === null, 'New user category is null')
    assert(resultNullRoom.categoryLabel === 'Not Configured', 'Category label is "Not Configured"')
    assert(resultNullRoom.purifierActive === false, 'New user purifier is NOT claimed active')
    assert(resultNullRoom.hasHardwareSensor === false, 'New user does not claim hardware sensor')
    assert(resultNullRoom.confidence === 'none', 'Unconfigured state confidence is "none"')
    assert(
      resultNullRoom.assumption.includes('Indoor estimate not configured'),
      'Assumption clearly states estimate is not configured'
    )
    assert(
      resultNullRoom.tip.includes('MyHome'),
      'Tip provides clear setup CTA guiding user to MyHome'
    )

    // Case 1B: Empty/zero area room
    const resultZeroArea = calculateIndoorPm25Estimate({
      outdoorPm25: 180,
      outdoorTimestamp: new Date().toISOString(),
      room: { name: 'Empty Room', area_sqm: 0 },
    })

    assert(resultZeroArea.status === 'unconfigured', 'Room with 0 sqm is handled as unconfigured')
    assert(resultZeroArea.indoorPm25 === null, 'Room with 0 sqm returns null pm25')
  }

  // -------------------------------------------------------------
  // Test Group 2: Incomplete & Stale Outdoor Observation Handling
  // -------------------------------------------------------------
  console.log('\nTest Group 2: Incomplete & Stale Outdoor Observation Handling')
  {
    const validRoom = {
      name: 'Master Bedroom',
      area_sqm: 20,
      ventilation_rating: 'poor' as const,
      has_hepa: true,
      air_purifier_model: 'Coway Airmega 150',
    }

    // Case 2A: Null outdoor PM2.5
    const resultNullOutdoor = calculateIndoorPm25Estimate({
      outdoorPm25: null,
      outdoorTimestamp: new Date().toISOString(),
      outdoorStationName: 'R K Puram, Delhi - DPCC',
      room: validRoom,
    })
    assert(resultNullOutdoor.status === 'incomplete_outdoor_data', 'Null outdoor PM2.5 returns incomplete_outdoor_data')
    assert(resultNullOutdoor.indoorPm25 === null, 'Indoor PM2.5 is null when outdoor data is absent')
    assert(
      resultNullOutdoor.assumption.includes('R K Puram, Delhi - DPCC'),
      'Identifies the specific station being queried for outdoor baseline'
    )

    // Case 2B: Negative outdoor PM2.5 (sensor glitch/uncalibrated)
    const resultNegOutdoor = calculateIndoorPm25Estimate({
      outdoorPm25: -5,
      outdoorTimestamp: new Date().toISOString(),
      room: validRoom,
    })
    assert(resultNegOutdoor.status === 'incomplete_outdoor_data', 'Negative outdoor PM2.5 is rejected safely')
    assert(resultNegOutdoor.indoorPm25 === null, 'Negative outdoor PM2.5 yields null indoor estimate')

    // Case 2C: Stale outdoor observation (>24 hours old)
    const twentyFiveHoursAgo = new Date(Date.now() - 25 * 3600 * 1000).toISOString()
    const resultStaleOutdoor = calculateIndoorPm25Estimate({
      outdoorPm25: 220,
      outdoorTimestamp: twentyFiveHoursAgo,
      outdoorStationName: 'Punjabi Bagh, Delhi - DPCC',
      room: validRoom,
    })
    assert(resultStaleOutdoor.status === 'incomplete_outdoor_data', 'Observation >24h old flags incomplete_outdoor_data')
    assert(resultStaleOutdoor.indoorPm25 === null, 'Indoor PM2.5 suspended when outdoor baseline is stale')
    assert(
      resultStaleOutdoor.assumption.includes('over 24 hours old'),
      'Assumption notes outdoor observation age exceeds 24 hours'
    )
  }

  // -------------------------------------------------------------
  // Test Group 3: Deterministic Mass-Balance Calculation Integrity
  // -------------------------------------------------------------
  console.log('\nTest Group 3: Deterministic Mass-Balance Calculation Integrity')
  {
    // Theoretical scenario:
    // Room: Area 20 m², ceiling 2.7m -> Volume V = 54 m³
    // Ventilation: 'poor' -> a = 0.50 h⁻¹
    // Deposition: k = 0.20 h⁻¹
    // Penetration: P = 0.80
    // Purifier: Coway Airmega 150 -> CADR = 250 m³/h
    // Filtration ACH = 250 / 54 = 4.6296 h⁻¹
    // Total ACH = a + k + CADR/V = 0.50 + 0.20 + 4.6296 = 5.3296 h⁻¹
    // Numerator = P * a * C_out = 0.80 * 0.50 * 150 = 60
    // Steady-state C_in = 60 / 5.3296 = 11.258 µg/m³ -> 11 µg/m³
    const roomWithPurifier = {
      name: 'Master Bedroom',
      area_sqm: 20,
      ventilation_rating: 'poor' as const,
      has_hepa: true,
      air_purifier_model: 'Coway Airmega 150',
    }

    const resultPurified = calculateIndoorPm25Estimate({
      outdoorPm25: 150,
      outdoorTimestamp: new Date().toISOString(),
      outdoorStationName: 'Anand Vihar, Delhi - DPCC',
      room: roomWithPurifier,
    })

    assert(resultPurified.status === 'modeled', 'Configured room with live outdoor PM2.5 is "modeled"')
    assert(resultPurified.indoorPm25 === 11, 'Calculated indoor PM2.5 exactly matches mass-balance steady state (11 µg/m³)')
    assert(resultPurified.category === 'good', '11 µg/m³ maps to "good" NAQI category (<=30 µg/m³)')
    assert(resultPurified.categoryLabel === 'Good Tier', 'Category label indicates concentration tier, not official AQI')
    assert(resultPurified.purifierActive === true, 'Purifier is active for configured HEPA room')
    assert(resultPurified.parameters?.reductionPct === 87, 'Reports expected ~87% concentration reduction')
    assert(
      resultPurified.assumption.includes('C_in = (P × a × C_out) / (a + k + CADR/V)'),
      'Assumption formula is transparently disclosed'
    )
    assert(
      resultPurified.assumption.includes('NOT an official CPCB AQI'),
      'Mandatory disclaimer that estimate is NOT an official CPCB AQI'
    )
    assert(
      resultPurified.assumption.includes('Anand Vihar, Delhi - DPCC'),
      'Assumption references the user-selected outdoor station'
    )

    // Unpurified Room scenario:
    // CADR = 0, Denominator = 0.50 + 0.20 = 0.70 h⁻¹
    // C_in = 60 / 0.70 = 85.71 µg/m³ -> 86 µg/m³
    const roomNoPurifier = {
      name: 'Living Room',
      area_sqm: 20,
      ventilation_rating: 'poor' as const,
      has_hepa: false,
    }

    const resultUnpurified = calculateIndoorPm25Estimate({
      outdoorPm25: 150,
      outdoorTimestamp: new Date().toISOString(),
      room: roomNoPurifier,
    })

    assert(resultUnpurified.indoorPm25 === 86, 'Unpurified room matches infiltration baseline (86 µg/m³)')
    assert(resultUnpurified.category === 'moderate', '86 µg/m³ maps to "moderate" category')
    assert(resultUnpurified.categoryLabel === 'Moderate Tier', 'Category label is "Moderate Tier"')
    assert(resultUnpurified.purifierActive === false, 'Purifier is inactive when has_hepa is false')

    // Physical Non-Exceedance Boundary: C_in must never exceed C_out
    const extremeVentilationRoom = {
      name: 'Open Balcony Room',
      area_sqm: 20,
      ventilation_rating: 'good' as const, // a = 2.0 h⁻¹
      has_hepa: false,
    }
    const resultHighVent = calculateIndoorPm25Estimate({
      outdoorPm25: 100,
      outdoorTimestamp: new Date().toISOString(),
      room: extremeVentilationRoom,
    })
    assert(
      (resultHighVent.indoorPm25 ?? 0) <= 100,
      'Indoor concentration is physically bounded by outdoor concentration'
    )
  }

  // -------------------------------------------------------------
  // Test Group 4: Purifier Model Registry & Conservative Heuristic Derating
  // -------------------------------------------------------------
  console.log('\nTest Group 4: Purifier Model Registry & Conservative Heuristic Derating')
  {
    // Model lookup
    assert(KNOWN_PURIFIER_CADR_M3H['coway airmega 150'] === 250, 'Coway Airmega 150 CADR is 250 m³/h')
    assert(KNOWN_PURIFIER_CADR_M3H['philips 2000i'] === 330, 'Philips 2000i CADR is 330 m³/h')
    assert(KNOWN_PURIFIER_CADR_M3H['mi smart air 4'] === 400, 'Mi Smart Air 4 CADR is 400 m³/h')

    // Filter derating heuristic qualification:
    // Fresh filter (<180 days) -> factor 1.0, isHeuristic: false
    const freshCadr = resolveEffectiveCadr(true, 'Coway Airmega 150', new Date().toISOString())
    assert(freshCadr.cadr === 250, 'Fresh filter retains 100% CADR (250 m³/h)')
    assert(freshCadr.degradationFactor === 1.0, 'Fresh filter degradation factor is 1.0')
    assert(freshCadr.isHeuristic === false, 'Fresh filter does not trigger age heuristic')

    // Aged filter (200 days old) -> factor 0.85 (15% derating), isHeuristic: true
    const twoHundredDaysAgo = new Date(Date.now() - 200 * 24 * 3600 * 1000).toISOString()
    const agedCadr = resolveEffectiveCadr(true, 'Coway Airmega 150', twoHundredDaysAgo)
    assert(agedCadr.cadr === 213, '200-day filter derated by 15% (213 m³/h)')
    assert(agedCadr.degradationFactor === 0.85, 'Aged filter degradation factor is 0.85')
    assert(agedCadr.isHeuristic === true, 'Aged filter derating is explicitly qualified as an illustrative heuristic')

    // Very old filter (400 days old) -> factor 0.70 (30% derating), isHeuristic: true
    const fourHundredDaysAgo = new Date(Date.now() - 400 * 24 * 3600 * 1000).toISOString()
    const oldCadr = resolveEffectiveCadr(true, 'Coway Airmega 150', fourHundredDaysAgo)
    assert(oldCadr.cadr === 175, '400-day filter derated by 30% (175 m³/h)')
    assert(oldCadr.degradationFactor === 0.70, 'Old filter degradation factor is 0.70')
    assert(oldCadr.isHeuristic === true, 'Old filter derating is flagged as heuristic')

    // Verify model output includes conservative age heuristic note in assumption
    const resultWithAgedFilter = calculateIndoorPm25Estimate({
      outdoorPm25: 150,
      outdoorTimestamp: new Date().toISOString(),
      room: {
        name: 'Bedroom',
        area_sqm: 20,
        has_hepa: true,
        air_purifier_model: 'Coway Airmega 150',
        filter_last_replaced: twoHundredDaysAgo,
      },
    })
    assert(
      resultWithAgedFilter.assumption.includes('conservative age heuristic'),
      'Assumption footnote explicitly qualifies filter derating as a conservative age heuristic'
    )
  }

  // -------------------------------------------------------------
  // Test Group 5: Model Assumptions & Scientific Source Citations
  // -------------------------------------------------------------
  console.log('\nTest Group 5: Model Assumptions & Scientific Source Citations')
  {
    assert(INDOOR_MODEL_CITATIONS.length === 6, 'Provides exactly 6 documented model parameter citations')

    const pCitation = INDOOR_MODEL_CITATIONS.find((c) => c.parameter.includes('Penetration'))
    assert(Boolean(pCitation?.sourceReference.includes('US-EPA')), 'Penetration coefficient references US-EPA literature')

    const aCitation = INDOOR_MODEL_CITATIONS.find((c) => c.parameter.includes('Infiltration'))
    assert(Boolean(aCitation?.sourceReference.includes('ASHRAE')), 'Infiltration rates cite ASHRAE Fundamentals')

    const kCitation = INDOOR_MODEL_CITATIONS.find((c) => c.parameter.includes('Deposition'))
    assert(Boolean(kCitation?.sourceReference.includes('Thatcher & Layton')), 'Deposition rate cites Thatcher & Layton (1995)')

    const vCitation = INDOOR_MODEL_CITATIONS.find((c) => c.parameter.includes('Ceiling Height'))
    assert(Boolean(vCitation?.sourceReference.includes('Bureau of Indian Standards')), 'Ceiling height cites Bureau of Indian Standards SP 7')

    const cadrCitation = INDOOR_MODEL_CITATIONS.find((c) => c.parameter.includes('CADR'))
    assert(Boolean(cadrCitation?.sourceReference.includes('AHAM AC-1')), 'CADR specifications cite ANSI/AHAM AC-1 standard')

    const degCitation = INDOOR_MODEL_CITATIONS.find((c) => c.parameter.includes('Filter Age'))
    assert(Boolean(degCitation?.qualification.includes('Conservative operational heuristic')), 'Filter derating is qualified as conservative operational heuristic')
  }

  // -------------------------------------------------------------
  // Test Group 6: Hardware Sensor Verification Gating
  // -------------------------------------------------------------
  console.log('\nTest Group 6: Hardware Sensor Verification Gating')
  {
    // Case 6A: Unverified sensor claim (paired: true, isVerifiedDevice: false) MUST NOT be granted sensor_measured
    const unverifiedSensor = {
      paired: true,
      isVerifiedDevice: false,
      pm25: 18,
      sensorName: 'Unverified Sensor Hack',
    }
    const resultUnverified = calculateIndoorPm25Estimate({
      outdoorPm25: 150,
      outdoorTimestamp: new Date().toISOString(),
      room: { name: 'Living Room', area_sqm: 20, has_hepa: true },
      hardwareSensor: unverifiedSensor,
    })
    assert(
      resultUnverified.status !== 'sensor_measured',
      'Unverified hardware sensor claim is strictly rejected from sensor_measured status'
    )
    assert(resultUnverified.status === 'modeled', 'Unverified sensor claim falls back to modeled status')
    assert(resultUnverified.hasHardwareSensor === false, 'hasHardwareSensor remains false when device is unverified')

    // Case 6B: Cryptographically verified sensor (paired: true, isVerifiedDevice: true)
    const verifiedSensor = {
      paired: true,
      isVerifiedDevice: true,
      pm25: 18,
      sensorName: 'Aeroqual Series 500',
    }
    const resultVerified = calculateIndoorPm25Estimate({
      outdoorPm25: 150,
      outdoorTimestamp: new Date().toISOString(),
      room: { name: 'Living Room', area_sqm: 20, has_hepa: true },
      hardwareSensor: verifiedSensor,
    })
    assert(resultVerified.status === 'sensor_measured', 'Verified sensor enters sensor_measured status')
    assert(resultVerified.hasHardwareSensor === true, 'hasHardwareSensor is true for verified device')
    assert(resultVerified.indoorPm25 === 18, 'pm25 reflects genuine verified physical measurement')
    assert(resultVerified.isEstimated === false, 'isEstimated is false for verified physical hardware sensor')
    assert(
      resultVerified.assumption.includes('verified IoT hardware sensor'),
      'Assumption notes verified IoT hardware measurement'
    )
  }

  // -------------------------------------------------------------
  // Test Group 7: User-Scoped Storage Isolation & Auth Lifecycle
  // -------------------------------------------------------------
  console.log('\nTest Group 7: User-Scoped Storage Isolation & Auth Lifecycle')
  {
    // Storage keys are strictly partitioned
    assert(getRoomStorageKey('user-alpha') === 'breathewise_rooms_user-alpha', 'User Alpha key is scoped to user-alpha')
    assert(getRoomStorageKey('user-beta') === 'breathewise_rooms_user-beta', 'User Beta key is scoped to user-beta')
    assert(getRoomStorageKey(null) === 'breathewise_rooms_guest', 'Guest key is scoped to breathewise_rooms_guest')
    assert(getRoomStorageKey(undefined) === 'breathewise_rooms_guest', 'Undefined user key is scoped to breathewise_rooms_guest')

    // Cross-user isolation in database service layer
    const mockDbUserA = [{ id: 'room-1', user_id: 'user-alpha', name: 'Alpha Suite', area_sqm: 25, has_hepa: true }]
    const mockDbUserB = [{ id: 'room-2', user_id: 'user-beta', name: 'Beta Den', area_sqm: 18, has_hepa: false }]

    const createMockSupabase = (currentUserId: string) => ({
      from: (table: string) => ({
        select: (cols: string) => ({
          eq: (field: string, val: string) => ({
            order: (col: string, opt: any) => {
              if (table === 'rooms' && field === 'user_id') {
                if (val === 'user-alpha') return Promise.resolve({ data: mockDbUserA, error: null })
                if (val === 'user-beta') return Promise.resolve({ data: mockDbUserB, error: null })
                return Promise.resolve({ data: [], error: null })
              }
              return Promise.resolve({ data: [], error: null })
            },
          }),
        }),
      }),
    })

    const supabaseA = createMockSupabase('user-alpha') as any
    const { rooms: roomsA } = await fetchUserRooms(supabaseA, 'user-alpha')
    assert(roomsA.length === 1 && roomsA[0].name === 'Alpha Suite', 'User Alpha fetches only Alpha rooms')

    const { rooms: leakAttempt } = await fetchUserRooms(supabaseA, 'unknown-user')
    assert(leakAttempt.length === 0, 'Zero rooms returned for unauthenticated or non-matching user')
  }

  // -------------------------------------------------------------
  // Test Group 8: Demo Template Tagging & Transparent Attribution
  // -------------------------------------------------------------
  console.log('\nTest Group 8: Demo Template Tagging & Transparent Attribution')
  {
    const demoRoom = {
      name: 'Master Bedroom (Demo)',
      area_sqm: 20,
      ventilation_rating: 'poor' as const,
      has_hepa: true,
      air_purifier_model: 'Coway Airmega 150',
      isDemo: true,
    }

    const demoResult = calculateIndoorPm25Estimate({
      outdoorPm25: 150,
      outdoorTimestamp: new Date().toISOString(),
      outdoorStationName: 'ITO, New Delhi - CPCB',
      room: demoRoom,
    })

    assert(demoResult.isDemo === true, 'demoResult is explicitly flagged with isDemo: true')
    assert(
      demoResult.assumption.startsWith('[DEMO TEMPLATE]'),
      'Assumption prominently starts with [DEMO TEMPLATE] tag'
    )
    assert(
      demoResult.assumption.includes('ITO, New Delhi - CPCB'),
      'Demo result links to selected outdoor station baseline'
    )
  }

  // -------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------
  console.log('\n=============================================================')
  console.log(`Phase 7C.18 Test Results: ${passedTests}/${totalTests} Passed (${totalTests - passedTests} Failed)`)
  console.log('=============================================================\n')

  if (passedTests === totalTests) {
    console.log('✓ All Phase 7C.18 Indoor Air Quality & New-User Default tests passed successfully!\n')
  } else {
    process.exit(1)
  }
}

runTestSuite().catch((err) => {
  console.error('Test suite failed:', err)
  process.exit(1)
})
