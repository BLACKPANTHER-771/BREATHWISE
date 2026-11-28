/**
 * BreatheWise Phase 7C.4 — Forecast Metadata Semantics & Insufficient-Data Safety Audit Test Suite
 * 
 * Verifies:
 * 1. Cycle anchor is not falsely labelled as actual CAMS model initialization time.
 * 2. Missing provider model-run timestamp remains explicitly unavailable (model_run_at_available: false).
 * 3. Native observation count is not presented as exact when native timestamps are unavailable.
 * 4. Estimated count metadata (is_native_count_estimated: true) is clearly distinguished from verified counts.
 * 5. Insufficient-data results cannot be displayed as Good AQI (label: 'Insufficient Data', format: '—').
 * 6. Insufficient-data results cannot trigger clean-air alerts or 'Low Risk' recommendations.
 * 7. Null, undefined, NaN or unavailable AQI is handled safely in UI and utility consumers.
 * 8. Valid AQI zero (pristine air quality with complete criteria pollutants) remains distinguishable
 *    from insufficient-data sentinel zero.
 * 
 * STRICT BOUNDARY: Local mock fixtures only. Zero network requests, zero database calls.
 */

import {
  parseOpenMeteoCamsResponse,
  truncateToUtcWholeHour,
} from '../lib/air-providers/forecast/open-meteo-adapter';
import {
  assembleForecastPublicationInput,
  assembleLocalForecastCycle,
  calculateDeterministicForecastAqi,
  computeRollingForecastCycle,
} from '../lib/air-providers/forecast/service';
import {
  getAqiCategory,
  getAqiInfo,
  getAqiHealthAdvice,
  formatAqiDisplay,
  AQI_INFO,
} from '../lib/utils/aqi';
import {
  OpenMeteoAirQualityResponse,
} from '../lib/air-providers/forecast/types';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${message}`);
  }
}

/**
 * Creates an authentic Open-Meteo Air Quality fixture.
 */
function createFixture(startTimeIso: string, totalHours: number): OpenMeteoAirQualityResponse {
  const startMs = new Date(startTimeIso).getTime();
  const times: string[] = [];
  const pm10: (number | null)[] = [];
  const pm2_5: (number | null)[] = [];
  const carbon_monoxide: (number | null)[] = [];
  const nitrogen_dioxide: (number | null)[] = [];
  const sulphur_dioxide: (number | null)[] = [];
  const ozone: (number | null)[] = [];

  for (let h = 0; h < totalHours; h++) {
    const currentMs = startMs + h * 3600 * 1000;
    const iso = new Date(currentMs).toISOString();
    times.push(iso.substring(0, 16));

    pm10.push(110.0 + (h % 30));
    pm2_5.push(55.0 + (h % 20));
    carbon_monoxide.push(950.0 + (h % 100));
    nitrogen_dioxide.push(40.0 + (h % 15));
    sulphur_dioxide.push(12.0 + (h % 5));
    ozone.push(32.0 + (h % 10));
  }

  return {
    latitude: 28.65,
    longitude: 77.31,
    generationtime_ms: 0.421,
    utc_offset_seconds: 0,
    timezone: 'UTC',
    timezone_abbreviation: 'UTC',
    hourly_units: {
      time: 'iso8601',
      pm10: 'μg/m³',
      pm2_5: 'μg/m³',
      carbon_monoxide: 'μg/m³',
      nitrogen_dioxide: 'μg/m³',
      sulphur_dioxide: 'μg/m³',
      ozone: 'μg/m³',
    },
    hourly: {
      time: times,
      pm10,
      pm2_5,
      carbon_monoxide,
      nitrogen_dioxide,
      sulphur_dioxide,
      ozone,
    },
  };
}

async function runSuite() {
  console.log('================================================================');
  console.log('BreatheWise Phase 7C.4 — Metadata Semantics & AQI Safety Audit');
  console.log('================================================================\n');

  const testAnchor = '2026-11-24T07:00:00.000Z';
  const fixture = createFixture('2026-11-23T00:00:00.000Z', 168);
  const parsed = parseOpenMeteoCamsResponse(fixture, { cycleAnchor: testAnchor });

  // ------------------------------------------------------------------------------
  // Test Group 1: Cycle Anchor vs. Model-Run Timestamp
  // ------------------------------------------------------------------------------
  console.log('--- Test Group 1: Cycle Anchor vs. Model-Run Timestamp ---');

  assert(
    parsed.cycleAnchor === testAnchor,
    'Adapter explicitly binds cycleAnchor to the BreatheWise forecast anchor instant'
  );
  assert(
    parsed.metadataStatus.model_run_at_available === false,
    'Metadata status truthfully reports model_run_at_available === false (CAMS initialization time is not fabricated)'
  );
  assert(
    parsed.metadataStatus.provider_run_id_available === false,
    'Metadata status truthfully reports provider_run_id_available === false'
  );

  const pubInput = assembleForecastPublicationInput({
    station_id: 'delhi_anand_vihar',
    adapterResult: parsed,
  });

  assert(
    pubInput.cycle_anchor_at === testAnchor,
    'assembleForecastPublicationInput preserves cycle_anchor_at as explicit first-class field'
  );
  assert(
    pubInput.model_run_at === null,
    'model_run_at is not falsely populated with cycleAnchor as physical model metadata'
  );

  const localCycle = assembleLocalForecastCycle({
    station_id: 'delhi_anand_vihar',
    adapterResult: parsed,
  });

  assert(
    localCycle.cycle_anchor_at === testAnchor,
    'ForecastCyclePayload preserves explicit cycle_anchor_at'
  );
  assert(
    localCycle.model_run_at === null,
    'ForecastCyclePayload model_run_at remains null when provider initialization is unavailable'
  );

  // ------------------------------------------------------------------------------
  // Test Group 2: Native Observation Count & Interpolation Estimation Metadata
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 2: Native Observation Count vs. Interpolated Slots ---');

  const step1Provenance = localCycle.cycle[0].averaging_provenance.pm25;
  assert(
    step1Provenance.is_interpolated === true,
    'Provenance documents is_interpolated === true for ECMWF CAMS hourly interpolated data'
  );
  assert(
    step1Provenance.is_native_count_estimated === true,
    'Provenance explicitly flags is_native_count_estimated === true (not verified native timestamps)'
  );
  assert(
    parsed.metadataStatus.exact_native_timestamps_available === false,
    'Adapter metadata truthfully declares exact_native_timestamps_available === false'
  );

  const step24Provenance = localCycle.cycle[23].averaging_provenance.pm25;
  assert(
    step24Provenance.valid_time_slots === 24,
    'Step 24 valid time slots count is 24'
  );
  assert(
    step24Provenance.native_observation_count === 8,
    'native_observation_count evaluates to ceil(24 / 3) = 8'
  );
  assert(
    step24Provenance.interpolated_slot_count === 16,
    'interpolated_slot_count evaluates to 24 - 8 = 16'
  );
  assert(
    step24Provenance.native_observation_count + step24Provenance.interpolated_slot_count === step24Provenance.valid_time_slots,
    'Slot balance invariant: native_observation_count + interpolated_slot_count === valid_time_slots'
  );

  // ------------------------------------------------------------------------------
  // Test Group 3: Insufficient-Data AQI Safety in Utility Functions
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 3: Insufficient-Data AQI Safety in Utility Functions ---');

  // getAqiCategory with insufficient-data explicit category
  assert(
    getAqiCategory(0, 'insufficient-data') === 'insufficient-data',
    'getAqiCategory(0, "insufficient-data") strictly returns "insufficient-data" (NEVER "good")'
  );
  assert(
    getAqiCategory(25, 'insufficient-data') === 'insufficient-data',
    'getAqiCategory with explicit insufficient-data returns "insufficient-data" regardless of number'
  );

  // getAqiCategory with null / undefined / NaN
  assert(
    getAqiCategory(null) === 'insufficient-data',
    'getAqiCategory(null) returns "insufficient-data"'
  );
  assert(
    getAqiCategory(undefined) === 'insufficient-data',
    'getAqiCategory(undefined) returns "insufficient-data"'
  );
  assert(
    getAqiCategory(NaN) === 'insufficient-data',
    'getAqiCategory(NaN) returns "insufficient-data"'
  );

  // Sentinel 0 with missing category context returns insufficient-data
  assert(
    getAqiCategory(0) === 'insufficient-data',
    'getAqiCategory(0) without explicit "good" category safely returns "insufficient-data"'
  );

  // getAqiInfo for insufficient data
  const infoInsufficient = getAqiInfo(0, 'insufficient-data');
  assert(
    infoInsufficient.category === 'insufficient-data',
    'getAqiInfo(0, "insufficient-data").category is "insufficient-data"'
  );
  assert(
    infoInsufficient.label === 'Insufficient Data',
    'getAqiInfo(0, "insufficient-data").label is "Insufficient Data" (NEVER "Good")'
  );
  assert(
    infoInsufficient.hex === '#64748B',
    'getAqiInfo(0, "insufficient-data").hex is slate neutral (#64748B), not green (#10B981)'
  );

  // formatAqiDisplay formatting safety
  assert(
    formatAqiDisplay(0, 'insufficient-data') === '—',
    'formatAqiDisplay(0, "insufficient-data") returns "—" (NEVER "0")'
  );
  assert(
    formatAqiDisplay(null) === '—',
    'formatAqiDisplay(null) returns "—"'
  );
  assert(
    formatAqiDisplay(undefined) === '—',
    'formatAqiDisplay(undefined) returns "—"'
  );
  assert(
    formatAqiDisplay(NaN) === '—',
    'formatAqiDisplay(NaN) returns "—"'
  );

  // ------------------------------------------------------------------------------
  // Test Group 4: Health Advice & Recommendation Safety
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 4: Health Advice & Recommendation Safety ---');

  const adviceInsufficient = getAqiHealthAdvice('insufficient-data');
  assert(
    adviceInsufficient.toLowerCase().includes('insufficient') &&
      adviceInsufficient.toLowerCase().includes('caution') &&
      !adviceInsufficient.toLowerCase().includes('enjoy outdoor activities'),
    'Health advice for insufficient-data advises caution and NEVER recommends outdoor activities'
  );

  const adviceGood = getAqiHealthAdvice('good');
  assert(
    adviceGood.toLowerCase().includes('satisfactory') || adviceGood.toLowerCase().includes('enjoy'),
    'Health advice for genuine "good" air quality confirms acceptable conditions'
  );

  // ------------------------------------------------------------------------------
  // Test Group 5: Valid AQI Zero vs. Insufficient-Data Distinction
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 5: Valid AQI Zero vs. Insufficient-Data Distinction ---');

  // Case A: Pristine air quality where criteria pollutants are all genuinely 0
  const pristineResult = calculateDeterministicForecastAqi({
    pm25: 0.0,
    pm10: 0.0,
    no2: 0.0,
    so2: 0.0,
    co_mg: 0.0,
    o3: 0.0,
  });

  assert(
    pristineResult.validCriteriaCount === 6 && pristineResult.hasParticulate === true,
    'Pristine air reading satisfies full CPCB completeness (6 criteria, has particulate)'
  );
  assert(
    pristineResult.aqi === 0,
    'Pristine air reading evaluates to deterministic AQI 0'
  );
  assert(
    pristineResult.aqi_category === 'good',
    'Pristine air reading evaluates to category "good"'
  );
  assert(
    pristineResult.dominant_pollutant === 'pm25',
    'Pristine air reading resolves dominant pollutant to "pm25" (tie-break order)'
  );

  // Valid AQI 0 displays as genuine '0' and 'Good'
  assert(
    getAqiCategory(0, 'good') === 'good',
    'getAqiCategory(0, "good") returns "good"'
  );
  assert(
    getAqiInfo(0, 'good').label === 'Good',
    'getAqiInfo(0, "good").label is "Good"'
  );
  assert(
    formatAqiDisplay(0, 'good') === '0',
    'formatAqiDisplay(0, "good") displays as "0"'
  );

  // Case B: Incomplete criteria where PM is missing
  const incompleteResult = calculateDeterministicForecastAqi({
    pm25: null, // missing PM2.5
    pm10: null, // missing PM10
    no2: 25.0,
    so2: 10.0,
    co_mg: 0.5,
    o3: 20.0,
  });

  assert(
    incompleteResult.hasParticulate === false,
    'Incomplete criteria reading lacks particulate measurements'
  );
  assert(
    incompleteResult.aqi === 0,
    'Incomplete criteria reading evaluates to sentinel AQI 0'
  );
  assert(
    incompleteResult.aqi_category === 'insufficient-data',
    'Incomplete criteria reading evaluates to category "insufficient-data"'
  );
  assert(
    incompleteResult.dominant_pollutant === 'none',
    'Incomplete criteria reading evaluates to dominant pollutant "none"'
  );

  // Insufficient-data displays as '—' and 'Insufficient Data'
  assert(
    getAqiCategory(incompleteResult.aqi, incompleteResult.aqi_category) === 'insufficient-data',
    'Incomplete criteria result maps to category "insufficient-data"'
  );
  assert(
    getAqiInfo(incompleteResult.aqi, incompleteResult.aqi_category).label === 'Insufficient Data',
    'Incomplete criteria result displays label "Insufficient Data"'
  );
  assert(
    formatAqiDisplay(incompleteResult.aqi, incompleteResult.aqi_category) === '—',
    'Incomplete criteria result displays as "—"'
  );

  // ------------------------------------------------------------------------------
  // Test Summary
  // ------------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(`Results: ${passedTests} / ${totalTests} tests passed (${failedTests} failures)`);
  console.log('================================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error('Phase 7C.4 test suite crashed:', err);
  process.exit(1);
});
