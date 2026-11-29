/**
 * BreatheWise Phase 7C.27 — Live Deployment Verification & Data Integrity Test Suite
 *
 * Verifies:
 * 1. Absence of synthetic trend curves in TodaySection
 * 2. Elimination of hardcoded AQI 286 fallback in AqiOverviewCard
 * 3. Honest insufficient-data and empty states across readings and trends
 * 4. Clear labeling of sample/demo routines in MyDaySection
 * 5. Honest non-fabricated metrics in ImpactSection
 * 6. Explicit archival station banner in StationPanel when offline/stale
 * 7. Map tile resilience (Esri aerial + Carto hybrid direct stream without API key watermark)
 */

import fs from 'fs'
import path from 'path'

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  FAIL: ${msg}`)
    throw new Error(`Assertion failed: ${msg}`)
  }
  console.log(`  ✓ ${msg}`)
}

async function runPhase7C27Tests() {
  console.log('\n=== Phase 7C.27: Live Deployment & Data Integrity Verification Suite ===\n')

  // Check 1: AqiOverviewCard has no hardcoded 286 fallback
  console.log('Check 1: AqiOverviewCard Honest Readings')
  const overviewCardSrc = fs.readFileSync(
    path.join(process.cwd(), 'components/dashboard/aqi-overview-card.tsx'),
    'utf-8'
  )
  assert(!overviewCardSrc.includes('286'), 'AqiOverviewCard does not contain hardcoded 286 fallback')
  assert(overviewCardSrc.includes('aqi={reading.aqi}'), 'AqiOverviewCard honestly passes reading.aqi to AqiGauge')
  assert(overviewCardSrc.includes('No discrete criteria pollutant sensors active'), 'AqiOverviewCard handles 0 active pollutants honestly')

  // Check 2: TodaySection has no synthetic trend curve generation
  console.log('\nCheck 2: TodaySection Honest Trend & Readings')
  const todaySectionSrc = fs.readFileSync(
    path.join(process.cwd(), 'components/sections/today-section.tsx'),
    'utf-8'
  )
  assert(!todaySectionSrc.includes('buildStatutoryTrend'), 'TodaySection has no synthetic buildStatutoryTrend function')
  assert(!todaySectionSrc.includes('[98, 134, 127'), 'TodaySection has no synthetic PM2.5 baseValues array')
  assert(todaySectionSrc.includes("status: 'insufficient_data'"), 'TodaySection sets status: insufficient_data when trend is unavailable')
  assert(todaySectionSrc.includes("category: 'insufficient-data'"), 'TodaySection honestly marks category as insufficient-data when CPCB NAQI is invalid')

  // Check 3: MyDaySection clear labeling of sample routine
  console.log('\nCheck 3: MyDaySection Sample Profile Labeling')
  const myDaySrc = fs.readFileSync(
    path.join(process.cwd(), 'components/sections/my-day-section.tsx'),
    'utf-8'
  )
  assert(myDaySrc.includes('Sample Routine'), 'MyDaySection labels schedule header badge as Sample Routine')
  assert(myDaySrc.includes('Sample Profile'), 'MyDaySection labels activities list as Sample Profile')

  // Check 4: ImpactSection honest metrics without hardcoded -18%
  console.log('\nCheck 4: ImpactSection Data Integrity')
  const impactSrc = fs.readFileSync(
    path.join(process.cwd(), 'components/sections/impact-section.tsx'),
    'utf-8'
  )
  assert(!impactSrc.includes('Weekly Reduction: -18% PM2.5 Inhalation'), 'ImpactSection does not hardcode Weekly Reduction: -18%')
  assert(impactSrc.includes('Demo Benchmarks'), 'ImpactSection clearly labels community goals as Demo Benchmarks')
  assert(impactSrc.includes('No actions logged yet this week'), 'ImpactSection honestly handles empty ledger states')

  // Check 5: StationPanel archival notice banner
  console.log('\nCheck 5: StationPanel Stale / Offline Notification')
  const stationPanelSrc = fs.readFileSync(
    path.join(process.cwd(), 'components/map/station-panel.tsx'),
    'utf-8'
  )
  assert(stationPanelSrc.includes('Archival Station Notice'), 'StationPanel displays Archival Station Notice banner when station is not reporting')

  // Check 6: AqiMap Direct Resilient Aerial Stream (No API Key Required)
  console.log('\nCheck 6: AqiMap Satellite Layer Resilience')
  const aqiMapSrc = fs.readFileSync(
    path.join(process.cwd(), 'components/map/aqi-map.tsx'),
    'utf-8'
  )
  assert(aqiMapSrc.includes('SATELLITE_HYBRID_DIRECT_STYLE'), 'AqiMap exports SATELLITE_HYBRID_DIRECT_STYLE')
  assert(aqiMapSrc.includes('server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile'), 'AqiMap uses direct ArcGIS World Imagery satellite tiles')
  assert(aqiMapSrc.includes('basemaps.cartocdn.com/rastertiles/voyager_only_labels'), 'AqiMap uses Carto transparent labels for hybrid overlay')

  console.log('\n------------------------------------------------------------')
  console.log('Phase 7C.27 Verification Suite: All Checks Passed (0 Failed)')
  console.log('------------------------------------------------------------\n')
}

runPhase7C27Tests().catch((err) => {
  console.error(err)
  process.exit(1)
})
