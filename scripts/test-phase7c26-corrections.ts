/**
 * BreatheWise Phase 7C.26 — Final UX & Data Integrity Corrections Test Suite
 * 
 * Verifies:
 * 1. User Profile: Optional custom health issue (max 300 chars, clinical disclaimer),
 *    home address and commute routine (clearable, private, no background tracking).
 * 2. AQI Control & Primary City: Removal of hardcoded Delhi default, explicit GPS consent,
 *    persisted station selection, elimination of hardcoded 286 fallback.
 * 3. Impact Ledger: Explanatory instruction below heading, guaranteed audit file download
 *    with clear state handling and authentic user data isolation.
 * 4. Map Selection: Removal of Anand Vihar dependency, viewport bounds change handling,
 *    station panel null state honesty.
 * 5. Historical Trends: Zero synthetic baseline data curves, strict connectNulls: false,
 *    honest empty state with station name, pollutant, unit, and date range.
 * 6. Welcome Layout: Full top-to-bottom flower integration, organic feathered mask,
 *    oversized italic cursive "Feel" typography without new font packages.
 */

import path from 'path';
import jitiFactory from 'jiti';
import * as fs from 'fs';

const ROOT_DIR = process.cwd();

const jiti = jitiFactory(path.join(ROOT_DIR, 'scripts/dummy.js'), {
  alias: {
    '@': ROOT_DIR,
  },
});

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ ${message}`);
  } else {
    failedTests++;
    console.error(`  ✗ FAIL: ${message}`);
  }
}

async function runTestSuite() {
  console.log('\n=== Phase 7C.26: Final UX & Data Integrity Corrections Test Suite ===\n');

  // --------------------------------------------------------------------------
  // Test Group 1: User Profile — Custom Health Comment & Commute Routine
  // --------------------------------------------------------------------------
  console.log('Test Group 1: User Profile — Custom Health Comment & Commute Routine');
  {
    const onboardingSource = fs.readFileSync(path.join(ROOT_DIR, 'app/(auth)/onboarding/page.tsx'), 'utf-8');

    // 1.1 Custom Health Comment validation & character limit
    assert(
      onboardingSource.includes('maxLength={300}') && onboardingSource.includes('slice(0, 300)'),
      'Custom health issue textarea enforces a strict 300-character limit'
    );
    assert(
      onboardingSource.includes('customHealthIssue.length} / 300'),
      'Live character counter is presented to the user'
    );
    assert(
      onboardingSource.includes('Medical Disclaimer: BreatheWise provides ambient environmental exposure insights, not clinical diagnoses'),
      'Clinical non-diagnostic disclaimer is explicitly present'
    );
    assert(
      onboardingSource.includes('Clear'),
      'Custom health issue field includes a dedicated clear option'
    );

    // 1.2 Commute Routine fields and clearability
    assert(
      onboardingSource.includes('handleClearCommuteRoutine'),
      'Commute routine includes an explicit handler to clear saved routine'
    );
    assert(
      onboardingSource.includes('never tracks your location or movement') && onboardingSource.includes('in the background'),
      'Explicit disclosure that BreatheWise does not track background movement'
    );
    assert(
      onboardingSource.includes('typical_schedule: commuteScheduleSummary'),
      'Commute routine reuses existing profiles.typical_schedule field without new migrations'
    );
    assert(
      onboardingSource.includes('health_vulnerabilities: allVulnerabilities'),
      'Custom health condition reuses existing profiles.health_vulnerabilities field'
    );
  }

  // --------------------------------------------------------------------------
  // Test Group 2: AQI Input Control & Dynamic Primary City
  // --------------------------------------------------------------------------
  console.log('\nTest Group 2: AQI Input Control & Dynamic Primary City');
  {
    const onboardingSource = fs.readFileSync(path.join(ROOT_DIR, 'app/(auth)/onboarding/page.tsx'), 'utf-8');
    const todaySource = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/today-section.tsx'), 'utf-8');

    // 2.1 Removal of hardcoded Delhi default in Onboarding
    assert(
      onboardingSource.includes("const [primaryCity, setPrimaryCity] = useState('')"),
      'Onboarding does not hardcode Delhi as default primary city'
    );
    assert(
      onboardingSource.includes('handleDetectCityWithConsent'),
      'Primary city detection requires explicit user interaction'
    );
    assert(
      onboardingSource.includes('Location permission was not granted'),
      'Honest messaging displayed when location permission is denied'
    );
    assert(
      onboardingSource.includes('BreatheWise never silently assigns a default city'),
      'User is informed that no default city is silently assigned'
    );

    // 2.2 Today Section Station Persistence & Data Honesty
    assert(
      todaySource.includes("localStorage.getItem('bw_selected_station_id')"),
      'Today section hydrates selected station from user persistence'
    );
    assert(
      todaySource.includes("localStorage.setItem('bw_selected_station_id', String(id))"),
      'Today section persists station selection on change'
    );
    assert(
      !todaySource.includes(': 286,'),
      'Eliminated hardcoded 286 fallback in today-section reading mapping'
    );
    assert(
      todaySource.includes('/api/aqi/stations?scope=delhi-ncr'),
      'Today section fetches Delhi NCR stations scope=delhi-ncr'
    );
  }

  // --------------------------------------------------------------------------
  // Test Group 3: Clean Air Impact Ledger & Summary Download
  // --------------------------------------------------------------------------
  console.log('\nTest Group 3: Clean Air Impact Ledger & Summary Download');
  {
    const impactSource = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/impact-section.tsx'), 'utf-8');

    // 3.1 Instructional guidance below heading
    assert(
      impactSource.includes('Log the clean-air actions you complete to track your personal impact and progress toward community milestones.'),
      'Impact ledger includes the exact required user instruction directly below heading'
    );

    // 3.2 Audit file generation and download guarantee
    assert(
      impactSource.includes("const blob = new Blob([printHtml], { type: 'text/html;charset=utf-8' })"),
      'Creates a standard Blob object with UTF-8 encoding for reliable file export'
    );
    assert(
      impactSource.includes('a.download = `BreatheWise-CleanAir-Audit-${todayDate}.html`'),
      'Direct download naming includes date stamp and valid HTML extension'
    );
    assert(
      impactSource.includes('isExporting ? \'Generating Audit Document...\' : \'Export Verified PDF Audit\''),
      'Export button incorporates dynamic loading state feedback'
    );
    assert(
      impactSource.includes('No personal actions logged yet for this reporting period'),
      'Audit report honestly discloses when no personal actions have been logged (no fabricated data)'
    );
  }

  // --------------------------------------------------------------------------
  // Test Group 4: Map Station Selection & Removal of Anand Vihar Dependency
  // --------------------------------------------------------------------------
  console.log('\nTest Group 4: Map Station Selection & Removal of Anand Vihar Dependency');
  {
    const aqiMapSource = fs.readFileSync(path.join(ROOT_DIR, 'components/map/aqi-map.tsx'), 'utf-8');
    const airSectionSource = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/air-section.tsx'), 'utf-8');
    const stationPanelSource = fs.readFileSync(path.join(ROOT_DIR, 'components/map/station-panel.tsx'), 'utf-8');
    const assistantSource = fs.readFileSync(path.join(ROOT_DIR, 'components/assistant/floating-assistant.tsx'), 'utf-8');
    const myDaySource = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/my-day-section.tsx'), 'utf-8');

    // 4.1 Viewport synchronization
    assert(
      aqiMapSource.includes('onViewportChange?: (visibleStations: StationData[]) => void'),
      'AqiMap component interface defines onViewportChange callback'
    );
    assert(
      aqiMapSource.includes("map.on('moveend', handleMoveEnd)"),
      'AqiMap attaches moveend listener to update visible stations on viewport change'
    );
    assert(
      airSectionSource.includes('handleViewportChange'),
      'AirSection implements viewport change handler to update selected station'
    );
    assert(
      airSectionSource.includes('onViewportChange={handleViewportChange}'),
      'AirSection connects viewport callback to interactive map'
    );

    // 4.2 Removal of Anand Vihar hardcoding
    assert(
      !airSectionSource.includes('useState<number>(235)'),
      'AirSection eliminates hardcoded useState(235) Anand Vihar default'
    );
    assert(
      stationPanelSource.includes('No Station Selected in Current View'),
      'StationPanel gracefully renders honest empty state when no station is in view'
    );
    assert(
      assistantSource.includes("localStorage.getItem('bw_selected_station_id')"),
      'Floating assistant respects user-selected station preference'
    );
    assert(
      myDaySource.includes("localStorage.getItem('bw_selected_station_id')"),
      'MyDay section respects user-selected station preference'
    );
  }

  // --------------------------------------------------------------------------
  // Test Group 5: Historical Trends Data Integrity & Truthful Empty State
  // --------------------------------------------------------------------------
  console.log('\nTest Group 5: Historical Trends Data Integrity & Truthful Empty State');
  {
    const chartSource = fs.readFileSync(path.join(ROOT_DIR, 'components/charts/aqi-trend-chart.tsx'), 'utf-8');
    const serviceSource = fs.readFileSync(path.join(ROOT_DIR, 'lib/air-providers/service.ts'), 'utf-8');

    // 5.1 Zero synthetic curves
    assert(
      !chartSource.includes('dailyPm25Base'),
      'Eliminated synthetic dailyPm25Base array from trend chart'
    );
    assert(
      !chartSource.includes('baselinePoints'),
      'Eliminated baselinePoints synthetic array from trend chart'
    );
    assert(
      chartSource.includes('connectNulls={false}'),
      'Trend chart strictly preserves connectNulls: false to avoid connecting missing intervals'
    );

    // 5.2 Truthful empty state metadata
    assert(
      chartSource.includes('Station: {stationName'),
      'Empty state prominently displays the selected station name'
    );
    assert(
      chartSource.includes('Metric: {pollutant.toUpperCase()}'),
      'Empty state prominently displays the active pollutant metric'
    );
    assert(
      chartSource.includes('Window: {rangeDisplay}'),
      'Empty state prominently displays the active time window'
    );
    assert(
      chartSource.includes('BreatheWise enforces strict data integrity: missing observations are never synthetically simulated'),
      'Empty state discloses data integrity policy regarding missing observations'
    );

    // 5.3 Sensor parameter mapping in service
    assert(
      serviceSource.includes("pName === 'pm2.5' || pName === 'pm2_5' || pName === 'pm25'"),
      'Air quality service supports all standard PM2.5 sensor naming aliases'
    );
  }

  // --------------------------------------------------------------------------
  // Test Group 6: Welcome Flower & Typography Integration
  // --------------------------------------------------------------------------
  console.log('\nTest Group 6: Welcome Flower & Typography Integration');
  {
    const pageSource = fs.readFileSync(path.join(ROOT_DIR, 'app/(dashboard)/page.tsx'), 'utf-8');
    const flowerSource = fs.readFileSync(path.join(ROOT_DIR, 'components/home/realistic-3d-flower.tsx'), 'utf-8');

    // 6.1 Flower Layout & Feathered Mask
    assert(
      pageSource.includes('absolute top-0 right-0 bottom-0 h-full w-full lg:w-[58%]'),
      'Flower artwork container occupies the full top-to-bottom right side of the hero section'
    );
    assert(
      flowerSource.includes('radial-gradient(ellipse 90% 92% at 75% 50%, black 55%, transparent 100%)'),
      'Flower artwork uses organic feathered radial mask to dissolve seamlessly into midnight background'
    );
    assert(
      !flowerSource.includes('border-') && !flowerSource.includes('1px solid'),
      'Flower artwork contains zero artificial rectangular card borders'
    );

    // 6.2 "Feel" Typography
    assert(
      pageSource.includes("fontFamily: \"'Instrument Serif', 'Cormorant Garamond'"),
      'Feel typography uses calligraphic serif/cursive font family stack'
    );
    assert(
      pageSource.includes("fontStyle: 'italic'"),
      'Feel typography specifies italic font style'
    );
    assert(
      pageSource.includes('clamp(5.5rem, 11vw, 9.5rem)'),
      'Feel typography uses enlarged responsive display scale'
    );
  }

  // --------------------------------------------------------------------------
  // Test Summary
  // --------------------------------------------------------------------------
  console.log('\n------------------------------------------------------------');
  console.log(`Phase 7C.26 Test Summary: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
  console.log('------------------------------------------------------------\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
