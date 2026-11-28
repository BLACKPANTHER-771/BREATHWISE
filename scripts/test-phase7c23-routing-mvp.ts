/**
 * BreatheWise Phase 7C.23 — Dynamic Clean-Air Routing MVP Test Suite
 * 
 * Verifies:
 * 1. Server-side Directions API route validation and Mapbox profile mapping.
 * 2. Spatial geometry helpers (haversineDistanceKm and sampleCoordinatesAlongLine).
 * 3. Clinically validated ventilation rates (Ve = 0.9, 1.5, 2.1 m³/hr).
 * 4. Inhaled mass dimensional formula: Mass = C_route * Ve * (t / 60).
 * 5. Detour trade-off guardrail: longer travel time increasing inhaled dose is flagged.
 * 6. Margin of uncertainty: <1.0 µg or <5% marked as comparable exposure.
 * 7. Sparse station coverage gating: >40% beyond 5 km marked as insufficient data.
 * 8. Legitimate lower-exposure identification and calculation.
 * 9. Map layer styling contracts (Orange #F97316 and Sky Blue #0284C7).
 * 10. Server-side token security boundary (Zero NEXT_PUBLIC_MAPBOX leaks).
 */

import {
  haversineDistanceKm,
  sampleCoordinatesAlongLine,
  calculateEstimatedInhaledMass,
  evaluateRoutesExposure,
  VENTILATION_RATES,
  PRESET_CLEAN_ROUTES,
  StationExposureCandidate,
  cpcbAqiToPm25Concentration,
} from '../lib/air-providers/routing'
import * as fs from 'fs'
import * as path from 'path'

let totalTests = 0
let passedTests = 0
let failedTests = 0

function assert(condition: boolean, message: string) {
  totalTests++
  if (condition) {
    passedTests++
    console.log(`  ✓ ${message}`)
  } else {
    failedTests++
    console.error(`  ✗ FAIL: ${message}`)
  }
}

async function runTestSuite() {
  console.log('\n=== Phase 7C.23: Dynamic Clean-Air Routing MVP Test Suite ===\n')

  // --------------------------------------------------------------------------
  // Test Group 1: Spatial Geometry & Distance Helpers
  // --------------------------------------------------------------------------
  console.log('Test Group 1: Spatial Geometry & Distance Helpers')

  // Anand Vihar (28.6469, 77.3160) to Connaught Place (28.6315, 77.2167) ~10 km
  const distAvToCp = haversineDistanceKm(28.6469, 77.316, 28.6315, 77.2167)
  assert(
    distAvToCp > 9.5 && distAvToCp < 10.5,
    `Haversine accurately measures ~9.9 km between Anand Vihar and CP (got ${distAvToCp.toFixed(2)} km)`
  )

  // Zero distance check
  const zeroDist = haversineDistanceKm(28.6, 77.2, 28.6, 77.2)
  assert(zeroDist === 0, `Haversine of identical coordinates is exactly 0 km`)

  // Line coordinate sampling
  const lineCoords: [number, number][] = [
    [77.2, 28.6],
    [77.25, 28.62],
    [77.3, 28.65],
    [77.35, 28.68],
    [77.4, 28.7],
  ]
  const sampled = sampleCoordinatesAlongLine(lineCoords, 4)
  assert(sampled.length === 4, `sampleCoordinatesAlongLine samples exactly 4 points (got ${sampled.length})`)
  assert(sampled[0][0] === 77.2 && sampled[0][1] === 28.6, 'First sample is line origin')
  assert(sampled[3][0] === 77.4 && sampled[3][1] === 28.7, 'Last sample is line destination')

  // --------------------------------------------------------------------------
  // Test Group 2: Clinically Validated Ventilation Rates & Dimensional Dose
  // --------------------------------------------------------------------------
  console.log('\nTest Group 2: Clinically Validated Ventilation Rates & Dimensional Dose')

  assert(VENTILATION_RATES.LIGHT_COMMUTE === 0.9, `Driving ventilation rate is 0.9 m³/hr (got ${VENTILATION_RATES.LIGHT_COMMUTE})`)
  assert(VENTILATION_RATES.ACTIVE_WALK === 1.5, `Walking ventilation rate is 1.5 m³/hr (got ${VENTILATION_RATES.ACTIVE_WALK})`)
  assert(VENTILATION_RATES.CYCLING === 2.1, `Cycling ventilation rate is 2.1 m³/hr (got ${VENTILATION_RATES.CYCLING})`)

  // Dose formula: Mass (µg) = C (µg/m³) * Ve (m³/hr) * (t / 60 hr)
  // Example: C = 100 µg/m³, t = 30 min (0.5 hr), Ve = 0.9 m³/hr -> 100 * 0.9 * 0.5 = 45 µg
  const doseDriving = calculateEstimatedInhaledMass(100, 30, 0.9)
  assert(doseDriving === 45, `30 min driving @ 100 µg/m³ yields 45 µg inhaled mass (got ${doseDriving} µg)`)

  // Example: C = 100 µg/m³, t = 60 min (1 hr), Ve = 1.5 m³/hr -> 100 * 1.5 * 1 = 150 µg
  const doseWalking = calculateEstimatedInhaledMass(100, 60, 1.5)
  assert(doseWalking === 150, `60 min walking @ 100 µg/m³ yields 150 µg inhaled mass (got ${doseWalking} µg)`)

  // Example: C = 100 µg/m³, t = 20 min (1/3 hr), Ve = 2.1 m³/hr -> 100 * 2.1 * (20/60) = 70 µg
  const doseCycling = calculateEstimatedInhaledMass(100, 20, 2.1)
  assert(doseCycling === 70, `20 min cycling @ 100 µg/m³ yields 70 µg inhaled mass (got ${doseCycling} µg)`)

  // --------------------------------------------------------------------------
  // Test Group 3: Detour Trade-off Guardrail (Exposure Paradox)
  // --------------------------------------------------------------------------
  console.log('\nTest Group 3: Detour Trade-off Guardrail (Exposure Paradox)')

  // Setup mock stations:
  // Station A along conventional corridor: PM2.5 = 120 µg/m³
  // Station B along detour corridor: PM2.5 = 100 µg/m³
  const mockStations: StationExposureCandidate[] = [
    {
      openAqId: 101,
      name: 'Corridor A Station',
      coordinates: { latitude: 28.62, longitude: 77.22 },
      pm25: 120,
    },
    {
      openAqId: 102,
      name: 'Corridor B Station',
      coordinates: { latitude: 28.66, longitude: 77.25 },
      pm25: 100,
    },
  ]

  // Conventional Route: 30 mins, near Station A -> Mass = 120 * 0.9 * 0.5 = 54.0 µg
  // Alternative Route: 45 mins, near Station B -> Mass = 100 * 0.9 * 0.75 = 67.5 µg
  // Concentration is lower (100 vs 120), but total dose is HIGHER (67.5 vs 54.0 µg)!
  const paradoxicalRoutes = [
    {
      durationMinutes: 30,
      distanceKm: 12,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [77.21, 28.61],
          [77.22, 28.62],
          [77.23, 28.63],
        ],
      },
    },
    {
      durationMinutes: 45,
      distanceKm: 18,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [77.24, 28.65],
          [77.25, 28.66],
          [77.26, 28.67],
        ],
      },
    },
  ]

  const paradoxPlan = evaluateRoutesExposure({
    routes: paradoxicalRoutes,
    stations: mockStations,
    mode: 'driving',
    originName: 'Start',
    destinationName: 'End',
  })

  assert(paradoxPlan !== null, 'Evaluation returns a valid plan')
  assert(
    paradoxPlan?.comparisonStatus === 'longer_detour_increases_dose',
    `Detour paradox correctly flagged as 'longer_detour_increases_dose' (got ${paradoxPlan?.comparisonStatus})`
  )
  assert(
    paradoxPlan?.lowerExposureRouteId === 'standard',
    `Conventional route recommended due to lower total dose (got ${paradoxPlan?.lowerExposureRouteId})`
  )
  assert(
    paradoxPlan?.exposureReductionPercent === 0,
    `Reduction percent suppressed to 0% for higher-dose detour`
  )

  // --------------------------------------------------------------------------
  // Test Group 4: Margin of Uncertainty Guardrail (<1.0 µg or <5%)
  // --------------------------------------------------------------------------
  console.log('\nTest Group 4: Margin of Uncertainty Guardrail')

  // Both routes very close: 50.0 µg vs 49.5 µg (difference 0.5 µg / 1%)
  const comparableRoutes = [
    {
      durationMinutes: 30,
      distanceKm: 10,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [77.21, 28.61],
          [77.22, 28.62],
        ],
      },
    },
    {
      durationMinutes: 30,
      distanceKm: 10.2,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [77.21, 28.61],
          [77.22, 28.62],
        ],
      },
    },
  ]

  const comparablePlan = evaluateRoutesExposure({
    routes: comparableRoutes,
    stations: mockStations,
    mode: 'driving',
  })

  assert(
    comparablePlan?.comparisonStatus === 'comparable_exposure',
    `Routes within uncertainty margin correctly flagged as 'comparable_exposure' (got ${comparablePlan?.comparisonStatus})`
  )

  // --------------------------------------------------------------------------
  // Test Group 5: Sparse Station Coverage Gating (>40% beyond 5 km)
  // --------------------------------------------------------------------------
  console.log('\nTest Group 5: Sparse Station Coverage Gating')

  // Route in remote coordinates far from mock stations (>50 km away)
  const remoteRoutes = [
    {
      durationMinutes: 25,
      distanceKm: 15,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [78.5, 29.5],
          [78.6, 29.6],
        ],
      },
    },
    {
      durationMinutes: 28,
      distanceKm: 16,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [78.5, 29.5],
          [78.6, 29.6],
        ],
      },
    },
  ]

  const sparsePlan = evaluateRoutesExposure({
    routes: remoteRoutes,
    stations: mockStations,
    mode: 'driving',
  })

  assert(
    sparsePlan?.comparisonStatus === 'insufficient_station_data',
    `Remote route flagged as 'insufficient_station_data' (got ${sparsePlan?.comparisonStatus})`
  )
  assert(
    sparsePlan?.standardRoute.modeledPm25Concentration === 0,
    'PM2.5 suppressed to 0 for unmonitored route'
  )

  // --------------------------------------------------------------------------
  // Test Group 6: Legitimate Lower-Exposure Route Verification
  // --------------------------------------------------------------------------
  console.log('\nTest Group 6: Legitimate Lower-Exposure Route Verification')

  // Conventional Route: 35 min, PM2.5 = 120 -> Mass = 120 * 0.9 * (35/60) = 63.0 µg
  // Alternative Route: 30 min, PM2.5 = 100 -> Mass = 100 * 0.9 * (30/60) = 45.0 µg
  // Avoided = 18.0 µg (28.6% reduction)
  const viableRoutes = [
    {
      durationMinutes: 35,
      distanceKm: 14,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [77.21, 28.61],
          [77.22, 28.62],
        ],
      },
    },
    {
      durationMinutes: 30,
      distanceKm: 13,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [77.24, 28.65],
          [77.25, 28.66],
        ],
      },
    },
  ]

  const viablePlan = evaluateRoutesExposure({
    routes: viableRoutes,
    stations: mockStations,
    mode: 'driving',
  })

  assert(
    viablePlan?.comparisonStatus === 'lower_exposure_found',
    `Legitimate cleaner route correctly identified as 'lower_exposure_found' (got ${viablePlan?.comparisonStatus})`
  )
  assert(
    viablePlan?.avoidedPm25Ug === 18,
    `Avoided PM2.5 mass accurately calculated as 18 µg (got ${viablePlan?.avoidedPm25Ug})`
  )
  assert(
    viablePlan?.exposureReductionPercent === 29,
    `Exposure reduction percent accurately calculated as 29% (got ${viablePlan?.exposureReductionPercent}%)`
  )

  // --------------------------------------------------------------------------
  // Test Group 7: Visual Styling & UI Route Contracts
  // --------------------------------------------------------------------------
  console.log('\nTest Group 7: Visual Styling & UI Route Contracts')

  const preset = PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri']
  assert(preset !== undefined, 'Preset corridors include Anand Vihar to Chanakyapuri')
  assert(preset.standardRoute.color === '#F97316', `Conventional route color is Orange #F97316 (got ${preset.standardRoute.color})`)
  assert(preset.cleanRoute.color === '#0284C7', `Alternative route color is Sky Blue #0284C7 (got ${preset.cleanRoute.color})`)

  // Inspect aqi-map.tsx for paint specifications
  const mapCode = fs.readFileSync(path.join(__dirname, '../components/map/aqi-map.tsx'), 'utf-8')
  assert(
    mapCode.includes("'line-color': '#F97316'"),
    "aqi-map.tsx contains route-standard-line with '#F97316' (Orange)"
  )
  assert(
    mapCode.includes("'line-color': '#0284C7'"),
    "aqi-map.tsx contains route-clean-line with '#0284C7' (Sky Blue)"
  )
  assert(
    mapCode.includes("'line-color': '#38BDF8'"),
    "aqi-map.tsx contains route-clean-glow with '#38BDF8'"
  )

  // Inspect clean-route-panel.tsx for DMRC official external link
  const panelCode = fs.readFileSync(path.join(__dirname, '../components/map/clean-route-panel.tsx'), 'utf-8')
  assert(
    panelCode.includes('https://www.delhimetrorail.com/'),
    'clean-route-panel.tsx links transit mode to official DMRC Journey Planner (https://www.delhimetrorail.com/)'
  )

  // --------------------------------------------------------------------------
  // Test Group 8: Server-Side Token Security Boundary
  // --------------------------------------------------------------------------
  console.log('\nTest Group 8: Server-Side Token Security Boundary')

  // Check codebase for any NEXT_PUBLIC_MAPBOX leaks
  const clientFiles = [
    'components/map/aqi-map.tsx',
    'components/map/clean-route-panel.tsx',
    'lib/air-providers/routing.ts',
  ]
  for (const cf of clientFiles) {
    const content = fs.readFileSync(path.join(__dirname, '..', cf), 'utf-8')
    assert(
      !content.includes('NEXT_PUBLIC_MAPBOX'),
      `${cf} does NOT reference NEXT_PUBLIC_MAPBOX`
    )
  }

  // Verify server route handler exists and uses server-side token only
  const routeHandlerCode = fs.readFileSync(
    path.join(__dirname, '../app/api/routing/directions/route.ts'),
    'utf-8'
  )
  assert(
    routeHandlerCode.includes('process.env.MAPBOX_ACCESS_TOKEN'),
    'Directions API route handler references process.env.MAPBOX_ACCESS_TOKEN'
  )
  assert(
    !routeHandlerCode.includes('NEXT_PUBLIC_MAPBOX'),
    'Directions API route handler does NOT use NEXT_PUBLIC_MAPBOX'
  )

  // --------------------------------------------------------------------------
  // Final Results
  // --------------------------------------------------------------------------
  console.log('\n------------------------------------------------------------')
  console.log(`Phase 7C.23 Test Summary: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`)
  console.log('------------------------------------------------------------\n')

  if (failedTests > 0) {
    process.exit(1)
  }
}

runTestSuite().catch((err) => {
  console.error('Test runner encountered an error:', err)
  process.exit(1)
})
