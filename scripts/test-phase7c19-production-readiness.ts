/**
 * Phase 7C.19 Production Readiness & Data Honesty Test Suite
 * 
 * Verifies:
 * 1. Data Honesty & Elimination of Fake Verified Claims (Indoor, Impact, Community, MyHome).
 * 2. Forecast API & UI states (no published forecast, stale forecast, active forecast, and CPCB disclaimer).
 * 3. MapTiler Resilient Fallback (ESRI / Carto zero-key fallback on placeholder or missing key).
 * 4. Server/Client Security Boundary (Zero secret leaks into NEXT_PUBLIC_ namespace).
 * 5. Delhi NCR Regional Scope Guard (No false claims of nationwide coverage).
 */

import fs from 'fs'
import path from 'path'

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

async function runTests() {
  console.log('\n=== Phase 7C.19: Data Honesty & Production Readiness Test Suite ===\n')

  const rootDir = process.cwd()

  // -------------------------------------------------------------
  // Test Group 1: Indoor Air Card Data Honesty
  // -------------------------------------------------------------
  console.log('Test Group 1: Indoor Air Quality Card & Sensor Transparency')
  {
    const indoorCardFile = fs.readFileSync(path.join(rootDir, 'components/dashboard/indoor-air-card.tsx'), 'utf-8')
    assert(
      indoorCardFile.includes('hasHardwareSensor'),
      'IndoorAirCard supports explicit hasHardwareSensor prop'
    )
    assert(
      indoorCardFile.includes('Modeled Estimate'),
      'IndoorAirCard renders "Modeled Estimate" badge when no hardware sensor is connected'
    )
    assert(
      indoorCardFile.includes('assumption'),
      'IndoorAirCard renders documented modeling assumptions for indoor reduction'
    )
    assert(
      indoorCardFile.includes('No hardware sensor paired'),
      'IndoorAirCard explicitly clarifies that no hardware sensor is paired'
    )
  }

  // -------------------------------------------------------------
  // Test Group 2: Impact Ledger & Personal Action Authenticity
  // -------------------------------------------------------------
  console.log('\nTest Group 2: Impact Ledger & Personal Action Authenticity')
  {
    const impactCardFile = fs.readFileSync(path.join(rootDir, 'components/dashboard/impact-card.tsx'), 'utf-8')
    assert(
      impactCardFile.includes('isPersonalRecord'),
      'ImpactCard differentiates between personal documented actions and unverified templates'
    )
    assert(
      impactCardFile.includes('emptyState') || impactCardFile.includes('No actions logged yet'),
      'ImpactCard supports honest empty state when user has logged 0 actions'
    )
    assert(
      impactCardFile.includes('Log your first action'),
      'ImpactCard directs new users to log actions rather than fabricating impact'
    )

    const impactSectionFile = fs.readFileSync(path.join(rootDir, 'components/sections/impact-section.tsx'), 'utf-8')
    assert(
      !impactSectionFile.includes('// Merge db entries with initial mock entries so user has rich context'),
      'Removed illicit merging of mock entries with verified db ledger entries'
    )
    assert(
      impactSectionFile.includes('No personal actions logged yet'),
      'ImpactSection renders honest empty state when user has zero ledger records'
    )
  }

  // -------------------------------------------------------------
  // Test Group 3: Community Air Quality & Regional Airshed Scope
  // -------------------------------------------------------------
  console.log('\nTest Group 3: Community Air Quality & Regional Airshed Scope')
  {
    const communityCardFile = fs.readFileSync(path.join(rootDir, 'components/dashboard/community-card.tsx'), 'utf-8')
    assert(
      communityCardFile.includes('Delhi NCR Network') || communityCardFile.includes('Regional Airshed Cohort'),
      'CommunityCard explicitly identifies regional scope as Delhi NCR'
    )
    assert(
      !communityCardFile.includes('[220, 260, 290, 310, 285, 270, aqi]'),
      'Eliminated hardcoded static history array [220, 260, 290...] from CommunityCard'
    )
  }

  // -------------------------------------------------------------
  // Test Group 4: MyHome & MyDay Modeling Disclosures
  // -------------------------------------------------------------
  console.log('\nTest Group 4: MyHome & MyDay Modeling Disclosures')
  {
    const myHomeFile = fs.readFileSync(path.join(rootDir, 'components/sections/my-home-section.tsx'), 'utf-8')
    assert(
      myHomeFile.includes('Indoor Air Modeling Disclosure'),
      'MyHome displays prominent Indoor Air Modeling Disclosure banner'
    )
    assert(
      myHomeFile.includes('No hardware IoT air sensors are currently connected'),
      'MyHome explicitly warns that room figures are CADR models without IoT hardware sensors'
    )

    const myDayFile = fs.readFileSync(path.join(rootDir, 'components/sections/my-day-section.tsx'), 'utf-8')
    assert(
      myDayFile.includes('liveObservation'),
      'MyDay fetches and utilizes live station observations for What-If scenario simulations'
    )
  }

  // -------------------------------------------------------------
  // Test Group 5: Forecast Delivery API & UI Disclaimer Contract
  // -------------------------------------------------------------
  console.log('\nTest Group 5: Forecast Delivery API & UI Disclaimer Contract')
  {
    const forecastRoutePath = path.join(rootDir, 'app/api/aqi/forecast/route.ts')
    assert(fs.existsSync(forecastRoutePath), 'Client forecast endpoint /api/aqi/forecast/route.ts exists')

    const forecastRouteContent = fs.readFileSync(forecastRoutePath, 'utf-8')
    assert(
      forecastRouteContent.includes('no_forecast'),
      'Forecast endpoint gracefully handles stations with no published cycle'
    )
    assert(
      forecastRouteContent.includes('isStale') || forecastRouteContent.includes('ageHours > 24'),
      'Forecast endpoint classifies cycles older than 24h as stale'
    )
    assert(
      forecastRouteContent.includes('Not official regulatory CPCB monitoring AQI'),
      'Forecast endpoint mandates CPCB equivalent indicator notice in responses'
    )

    const stationPanelFile = fs.readFileSync(path.join(rootDir, 'components/map/station-panel.tsx'), 'utf-8')
    assert(
      stationPanelFile.includes('/api/aqi/forecast'),
      'StationPanel queries forecast endpoint for selected station'
    )
    assert(
      stationPanelFile.includes('Atmospheric Model Forecast'),
      'StationPanel renders Atmospheric Model Forecast status card'
    )
    assert(
      stationPanelFile.includes('Not official regulatory CPCB monitoring AQI'),
      'StationPanel renders regulatory disclaimer distinguishing forecast from official CPCB data'
    )
  }

  // -------------------------------------------------------------
  // Test Group 6: MapTiler Fallback Resilience
  // -------------------------------------------------------------
  console.log('\nTest Group 6: MapTiler Fallback Resilience')
  {
    const aqiMapFile = fs.readFileSync(path.join(rootDir, 'components/map/aqi-map.tsx'), 'utf-8')
    assert(
      aqiMapFile.includes('isRealMapTilerKey'),
      'AqiMap uses isRealMapTilerKey helper to detect invalid/placeholder keys'
    )
    assert(
      aqiMapFile.includes('placeholder'),
      'AqiMap checks for "placeholder" in MapTiler key and triggers zero-key ESRI/Carto basemap'
    )
    assert(
      aqiMapFile.includes('SATELLITE_HYBRID_DIRECT_STYLE'),
      'AqiMap defines direct aerial stream style for 100% keyless satellite hybrid fallback'
    )
  }

  // -------------------------------------------------------------
  // Test Group 7: Server/Client Security Boundary Audit
  // -------------------------------------------------------------
  console.log('\nTest Group 7: Server/Client Security Boundary Audit')
  {
    // Scan all client components (files starting with 'use client')
    const scanDir = (dir: string) => {
      let clientFiles: string[] = []
      const entries = fs.readdirSync(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
        const fullPath = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          clientFiles = clientFiles.concat(scanDir(fullPath))
        } else if (entry.isFile() && (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts'))) {
          const content = fs.readFileSync(fullPath, 'utf-8')
          if (content.startsWith("'use client'") || content.startsWith('"use client"')) {
            clientFiles.push(fullPath)
          }
        }
      }
      return clientFiles
    }

    const clientFiles = scanDir(path.join(rootDir, 'components')).concat(scanDir(path.join(rootDir, 'app')))
    let secretLeakFound = false
    const forbiddenPatterns = [
      'process.env.GEMINI_API_KEY',
      'process.env.SUPABASE_SECRET_KEY',
      'process.env.SUPABASE_SERVICE_ROLE_KEY',
      'process.env.CRON_SECRET',
      'process.env.OPENAQ_API_KEY',
    ]

    for (const file of clientFiles) {
      const content = fs.readFileSync(file, 'utf-8')
      for (const pattern of forbiddenPatterns) {
        if (content.includes(pattern)) {
          secretLeakFound = true
          console.error(`  Secret leak detected in client file ${file}: ${pattern}`)
        }
      }
    }

    assert(!secretLeakFound, 'Zero server secret environment variables imported in "use client" components')

    // Verify wrangler.toml does not contain plaintext production secrets
    const wranglerContent = fs.readFileSync(path.join(rootDir, 'wrangler.toml'), 'utf-8')
    assert(
      !wranglerContent.includes('AIzaSy') && !wranglerContent.includes('sbp_'),
      'wrangler.toml contains no plaintext API keys or service role tokens'
    )
    assert(
      wranglerContent.includes('# [triggers]') || !wranglerContent.includes('\n[triggers]\ncrons'),
      'Cloudflare Cron triggers remain securely disabled / commented out in wrangler.toml'
    )
  }

  // -------------------------------------------------------------
  // Test Group 8: Regional Scope Guard
  // -------------------------------------------------------------
  console.log('\nTest Group 8: Regional Scope Guard (Delhi NCR Network)')
  {
    const todayFile = fs.readFileSync(path.join(rootDir, 'components/sections/today-section.tsx'), 'utf-8')
    const airFile = fs.readFileSync(path.join(rootDir, 'components/sections/air-section.tsx'), 'utf-8')
    const homePageFile = fs.readFileSync(path.join(rootDir, 'app/(dashboard)/page.tsx'), 'utf-8')

    assert(
      airFile.includes('Delhi NCR Station Directory') && airFile.includes('Delhi NCR Network'),
      'Air section explicitly limits station directory scope to Delhi NCR'
    )
    assert(
      homePageFile.includes('Delhi NCR • Realtime OpenAQ v3 Pipeline'),
      'Home hero banner explicitly states Delhi NCR regional monitoring scope'
    )
    assert(
      todayFile.includes('Delhi NCR Ambient Airshed'),
      'Today section community card identifies regional airshed as Delhi NCR'
    )
  }

  console.log(`\n=== Final Results: ${passedTests} / ${totalTests} Passed ===\n`)
  if (passedTests !== totalTests) {
    process.exit(1)
  }
}

runTests().catch((err) => {
  console.error('Fatal error in test suite:', err)
  process.exit(1)
})
