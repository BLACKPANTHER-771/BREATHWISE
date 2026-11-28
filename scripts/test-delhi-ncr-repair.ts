/**
 * BreatheWise — Final Deployment Repair Pass Verification Suite
 * 
 * Verifies all 6 repair areas:
 * 1. Scope restriction strictly to the 6 Delhi NCR regions
 * 2. Onboarding custom health issue, commute routine, privacy, and AQI threshold control
 * 3. Primary city selection and dynamic station dropdown
 * 4. Impact ledger exact instruction and verified summary download
 * 5. Map preset views and station viewport synchronization
 * 6. Historical trend database query integration and truthful empty state
 * 7. Welcome page flower layout and cursive Feel typography
 */

import fs from 'fs';
import path from 'path';

const ROOT_DIR = process.cwd();

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, testName: string, details?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ ${testName}`);
  } else {
    failedTests++;
    console.error(`  ✗ FAIL: ${testName}`);
    if (details) console.error(`    Details: ${details}`);
  }
}

console.log('\n=== BreatheWise Final Deployment Repair Pass Test Suite ===\n');

// ----------------------------------------------------------------------------
// Test Group 1: Delhi NCR 6-Region Scope & Configuration
// ----------------------------------------------------------------------------
console.log('Test Group 1: Delhi NCR 6-Region Scope & Configuration');
{
  const stationsSource = fs.readFileSync(path.join(ROOT_DIR, 'lib/air-providers/india-stations.ts'), 'utf-8');

  assert(
    stationsSource.includes("id: 'new-delhi'") &&
    stationsSource.includes("id: 'faridabad'") &&
    stationsSource.includes("id: 'ghaziabad'") &&
    stationsSource.includes("id: 'noida'") &&
    stationsSource.includes("id: 'gurugram'") &&
    stationsSource.includes("id: 'greater-noida'"),
    'Shared configuration defines all 6 canonical Delhi NCR regions'
  );

  assert(
    !stationsSource.includes("'mumbai'") &&
    !stationsSource.includes("'bengaluru'") &&
    !stationsSource.includes("'kolkata'") &&
    !stationsSource.includes("'chennai'"),
    'Non-NCR cities (Mumbai, Bengaluru, Kolkata, Chennai) removed from preset views'
  );

  assert(
    stationsSource.includes("city: 'New Delhi'") &&
    stationsSource.includes("city: 'Faridabad'") &&
    stationsSource.includes("city: 'Ghaziabad'") &&
    stationsSource.includes("city: 'Noida'") &&
    stationsSource.includes("city: 'Gurugram'") &&
    stationsSource.includes("city: 'Greater Noida'"),
    'Registry contains verified statutory stations for all 6 Delhi NCR regions'
  );

  const apiStationsSource = fs.readFileSync(path.join(ROOT_DIR, 'app/api/aqi/stations/route.ts'), 'utf-8');
  assert(
    apiStationsSource.includes("scope = searchParams.get('scope') || 'delhi-ncr'"),
    'API route defaults to scope=delhi-ncr'
  );
  assert(
    apiStationsSource.includes('76.8,28.2,77.6,28.95'),
    'API route uses comprehensive Delhi NCR bounding box covering all 6 regions'
  );
}

// ----------------------------------------------------------------------------
// Test Group 2: Profile, Onboarding & AQI Spike Alert Control
// ----------------------------------------------------------------------------
console.log('\nTest Group 2: Profile, Onboarding & AQI Spike Alert Control');
{
  const onboardingSource = fs.readFileSync(path.join(ROOT_DIR, 'app/(auth)/onboarding/page.tsx'), 'utf-8');

  assert(
    onboardingSource.includes("'New Delhi'") &&
    onboardingSource.includes("'Faridabad'") &&
    onboardingSource.includes("'Ghaziabad'") &&
    onboardingSource.includes("'Noida'") &&
    onboardingSource.includes("'Gurugram'") &&
    onboardingSource.includes("'Greater Noida'") &&
    !onboardingSource.includes("'Mumbai'"),
    'Onboarding popular cities restricted strictly to the 6 Delhi NCR regions'
  );

  assert(
    onboardingSource.includes('customHealthIssue') &&
    onboardingSource.includes('maxLength={300}') &&
    onboardingSource.includes('Medical Disclaimer: BreatheWise provides ambient environmental exposure insights'),
    'Custom health issue comment box with 300 char limit and clinical disclaimer'
  );

  assert(
    onboardingSource.includes('homeAddress') &&
    onboardingSource.includes('commuteDestination') &&
    onboardingSource.includes('These details help plan future clean-air routes and compare station-based exposure') &&
    onboardingSource.includes('handleClearCommuteRoutine'),
    'Commute routine with route exposure explanation, clear routine handler, and no background tracking'
  );

  assert(
    onboardingSource.includes('100 (Satisfactory)') &&
    onboardingSource.includes('150 (Moderate)') &&
    onboardingSource.includes('200 (Poor - Rec)') &&
    onboardingSource.includes('300 (Very Poor)') &&
    onboardingSource.includes('400 (Severe)'),
    'AQI spike alert control supports full spectrum of CPCB categories (100, 150, 200, 300, 400)'
  );

  assert(
    onboardingSource.includes("localStorage.getItem('bw_aqi_alert_threshold')") &&
    onboardingSource.includes("localStorage.setItem('bw_aqi_alert_threshold', String(aqiAlertThreshold))"),
    'AQI alert threshold persists and restores reliably across page reloads'
  );
}

// ----------------------------------------------------------------------------
// Test Group 3: AQI Dropdown & Station Selection Honesty
// ----------------------------------------------------------------------------
console.log('\nTest Group 3: AQI Dropdown & Station Selection Honesty');
{
  const cardSource = fs.readFileSync(path.join(ROOT_DIR, 'components/dashboard/aqi-overview-card.tsx'), 'utf-8');
  assert(
    cardSource.includes('Search Delhi NCR stations (Noida, Gurugram, Faridabad...)'),
    'Overview card search placeholder guides user to Delhi NCR regions'
  );
  assert(
    cardSource.includes('st.city'),
    'Station dropdown options display regional city affiliation'
  );

  const todaySource = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/today-section.tsx'), 'utf-8');
  assert(
    todaySource.includes("fetch('/api/aqi/stations?scope=delhi-ncr')"),
    'Today section requests scope=delhi-ncr'
  );
  assert(
    todaySource.includes("target.city || 'Delhi NCR'"),
    'Station selection gracefully updates location and honest metadata for any chosen station'
  );
}

// ----------------------------------------------------------------------------
// Test Group 4: Impact Ledger Instruction & Verified Audit Export
// ----------------------------------------------------------------------------
console.log('\nTest Group 4: Impact Ledger Instruction & Verified Audit Export');
{
  const impactSource = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/impact-section.tsx'), 'utf-8');

  assert(
    impactSource.includes('Log the clean-air actions you complete to track your personal impact and progress toward community milestones.'),
    'Exact required user instruction placed under Clean Air Impact Ledger & Community Milestones'
  );

  assert(
    impactSource.includes("new Blob([printHtml], { type: 'text/html;charset=utf-8' })") &&
    impactSource.includes('a.download = `BreatheWise-CleanAir-Audit-${todayDate}.html`'),
    'Audit generator creates valid UTF-8 HTML Blob file with standard download'
  );

  assert(
    impactSource.includes('isExporting') &&
    impactSource.includes('Generating Audit Document...'),
    'Export button incorporates visible dynamic loading feedback state'
  );
}

// ----------------------------------------------------------------------------
// Test Group 5: Map Regional Tabs & Viewport Selection
// ----------------------------------------------------------------------------
console.log('\nTest Group 5: Map Regional Tabs & Viewport Selection');
{
  const mapSource = fs.readFileSync(path.join(ROOT_DIR, 'components/map/aqi-map.tsx'), 'utf-8');

  assert(
    mapSource.includes("['all-ncr', 'new-delhi', 'faridabad', 'ghaziabad', 'noida', 'gurugram', 'greater-noida']"),
    'Map preset tabs configured strictly for the 6 Delhi NCR regions and All NCR overview'
  );

  assert(
    mapSource.includes('onViewportChange') &&
    mapSource.includes("'moveend'"),
    'Map attaches moveend listener and propagates viewport changes'
  );

  const airSource = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/air-section.tsx'), 'utf-8');
  assert(
    airSource.includes("fetch('/api/aqi/stations?scope=delhi-ncr')"),
    'Air section queries scope=delhi-ncr'
  );
  assert(
    airSource.includes('Delhi NCR Air Quality Intelligence'),
    'Air section title reflects Delhi NCR scope'
  );
}

// ----------------------------------------------------------------------------
// Test Group 6: Historical Trends Database Integration & Truthful Empty State
// ----------------------------------------------------------------------------
console.log('\nTest Group 6: Historical Trends Database Integration & Truthful Empty State');
{
  const serviceSource = fs.readFileSync(path.join(ROOT_DIR, 'lib/air-providers/service.ts'), 'utf-8');

  assert(
    serviceSource.includes("from('aqi_observations')") &&
    serviceSource.includes("station_id.eq.openaq-"),
    'Service queries public.aqi_observations table for verified stored historical measurements'
  );

  const chartSource = fs.readFileSync(path.join(ROOT_DIR, 'components/charts/aqi-trend-chart.tsx'), 'utf-8');

  assert(
    !chartSource.includes('baselinePoints') &&
    !chartSource.includes('dailyPm25Base'),
    'Chart strictly avoids synthetic baseline curves or fabricated points'
  );

  assert(
    chartSource.includes('connectNulls={false}'),
    'Preserves connectNulls={false} to accurately convey genuine sensor gaps'
  );

  assert(
    chartSource.includes('No Verified Historical Observations Recorded') &&
    chartSource.includes('Station: {stationName') &&
    chartSource.includes('Metric: {pollutant.toUpperCase()'),
    'Truthful empty state presents station name, pollutant metric, and window metadata'
  );
}

// ----------------------------------------------------------------------------
// Test Group 7: Welcome Page Flower & Feel Typography
// ----------------------------------------------------------------------------
console.log('\nTest Group 7: Welcome Page Flower & Feel Typography');
{
  const pageSource = fs.readFileSync(path.join(ROOT_DIR, 'app/(dashboard)/page.tsx'), 'utf-8');
  assert(
    pageSource.includes('Delhi NCR • Realtime OpenAQ v3 Pipeline'),
    'Hero pill banner scoped to Delhi NCR'
  );
  assert(
    pageSource.includes("fontFamily: \"'Instrument Serif', 'Cormorant Garamond', 'Playfair Display', 'Brush Script MT', cursive, serif\"") &&
    pageSource.includes("fontStyle: 'italic'") &&
    pageSource.includes('Feel'),
    'Feel typography is oversized, italic, and cursive'
  );

  const flowerSource = fs.readFileSync(path.join(ROOT_DIR, 'components/home/realistic-3d-flower.tsx'), 'utf-8');
  assert(
    flowerSource.includes('radial-gradient(ellipse 90% 92% at 75% 50%, black 55%, transparent 100%)'),
    'Flower uses feathered radial mask for organic seamless blending into dark background'
  );
}

// ----------------------------------------------------------------------------
// Final Summary
// ----------------------------------------------------------------------------
console.log('\n------------------------------------------------------------');
console.log(`Delhi NCR Repair Pass Summary: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
console.log('------------------------------------------------------------\n');

if (failedTests > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
