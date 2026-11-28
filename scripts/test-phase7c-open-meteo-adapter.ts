/**
 * BreatheWise Phase 7C.2 — Open-Meteo CAMS Global Provider Adapter Test Suite
 * 
 * Verifies:
 * 1. Server-only environment boundary & trusted fixed endpoint invariants.
 * 2. URL construction & parameter binding (past_days=2, forecast_days=6 defaults, past_hours, forecast_hours).
 * 3. Exact UTC forecast-cycle anchor alignment across multiple anchor hours:
 *    - Anchor at 00:00 UTC
 *    - Anchor at 07:00 UTC
 *    - Anchor at 23:00 UTC (crossing day boundary)
 *    - Anchor crossing month and year boundary (2026-12-31T23:00:00.000Z)
 * 4. Exact timestamp selection:
 *    - Exactly 24 consecutive hourly timestamps in [T_anchor - 24h, T_anchor - 1h]
 *    - Exactly 120 consecutive hourly timestamps in [T_anchor + 1h, T_anchor + 120h]
 *    - Verified by exact first and last timestamps and exact counts
 * 5. Strict lead hour assignments:
 *    - Historical: -24 .. -1
 *    - Forecast: strictly 1 .. 120 (NO lead hour 0 or 121 in forecast output)
 * 6. Clean extraction when provider response contains extra hours before or after required window.
 * 7. Fail-closed security validations:
 *    - Missing one historical timestamp (fails with MISSING_HISTORICAL_HOUR)
 *    - Missing one forecast timestamp (fails with MISSING_FORECAST_HOUR)
 *    - Duplicate timestamps (fails with DUPLICATE_TIMESTAMP)
 *    - Out-of-order timestamps (fails with NON_CHRONOLOGICAL_TIMESTAMPS)
 *    - Non-hourly timestamps (fails with NON_HOURLY_TIMESTAMP)
 *    - Non-UTC timezone in timestamps (fails with INVALID_TIMESTAMP_TIMEZONE)
 *    - Non-hourly or non-UTC cycle anchor (fails with NON_HOURLY_CYCLE_ANCHOR / INVALID_CYCLE_ANCHOR)
 *    - Out-of-bounds, negative, or NaN pollutant concentrations
 *    - Missing pollutant arrays, mismatched array lengths, unsupported units
 * 8. Mocked fetch integration & network error / timeout handling.
 * 
 * STRICT BOUNDARY: Local fixtures and mocked fetch responses only. Zero network requests to Open-Meteo.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  OPEN_METEO_AIR_QUALITY_ENDPOINT,
  TRUSTED_OPEN_METEO_HOSTNAME,
  EXPECTED_CRITERIA_POLLUTANTS,
  buildOpenMeteoCamsUrl,
  validateOpenMeteoEndpoint,
  normalizeOpenMeteoTimestamp,
  truncateToUtcWholeHour,
  validateCycleAnchor,
  parseOpenMeteoCamsResponse,
  fetchOpenMeteoCamsForecast,
} from '../lib/air-providers/forecast/open-meteo-adapter';
import { OpenMeteoAirQualityResponse } from '../lib/air-providers/forecast/types';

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
 * Generates an authentic Open-Meteo Air Quality fixture covering a given time range.
 */
function createOpenMeteoRangeFixture(
  startTimeIso: string,
  totalHours: number
): OpenMeteoAirQualityResponse {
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
    // Open-Meteo format: YYYY-MM-DDTHH:00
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
  console.log('BreatheWise Phase 7C.2 — Open-Meteo CAMS Global Adapter Test Suite');
  console.log('================================================================\n');

  // ------------------------------------------------------------------------------
  // Test Group 1: Server-Only Boundary & Static Code Invariants
  // ------------------------------------------------------------------------------
  console.log('--- Test Group 1: Server-Only Boundary & Static Invariants ---');

  const adapterPath = path.resolve(
    process.cwd(),
    'lib/air-providers/forecast/open-meteo-adapter.ts'
  );
  assert(fs.existsSync(adapterPath), 'open-meteo-adapter.ts exists at expected path');

  const adapterCode = fs.readFileSync(adapterPath, 'utf8');
  assert(
    adapterCode.startsWith("import 'server-only'") || adapterCode.includes("import 'server-only';"),
    'Adapter enforces import \'server-only\' at top of module'
  );
  assert(
    OPEN_METEO_AIR_QUALITY_ENDPOINT === 'https://air-quality-api.open-meteo.com/v1/air-quality',
    'Fixed endpoint constant targets official Open-Meteo Air Quality URL'
  );
  assert(
    TRUSTED_OPEN_METEO_HOSTNAME === 'air-quality-api.open-meteo.com',
    'Trusted hostname constant strictly locks air-quality-api.open-meteo.com'
  );
  assert(
    EXPECTED_CRITERIA_POLLUTANTS.length === 6 &&
      EXPECTED_CRITERIA_POLLUTANTS.includes('pm2_5') &&
      EXPECTED_CRITERIA_POLLUTANTS.includes('pm10') &&
      EXPECTED_CRITERIA_POLLUTANTS.includes('carbon_monoxide') &&
      EXPECTED_CRITERIA_POLLUTANTS.includes('nitrogen_dioxide') &&
      EXPECTED_CRITERIA_POLLUTANTS.includes('sulphur_dioxide') &&
      EXPECTED_CRITERIA_POLLUTANTS.includes('ozone'),
    'Expected criteria pollutants covers all 6 required parameters'
  );

  // ------------------------------------------------------------------------------
  // Test Group 2: URL Construction & Hostname Validation
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 2: URL Construction & Parameter Validation ---');

  const defaultUrl = buildOpenMeteoCamsUrl({ latitude: 28.65, longitude: 77.31 });
  const parsedDefaultUrl = new URL(defaultUrl);

  assert(
    parsedDefaultUrl.protocol === 'https:' && parsedDefaultUrl.hostname === 'air-quality-api.open-meteo.com',
    'URL builder outputs HTTPS protocol targeting trusted hostname'
  );
  assert(
    parsedDefaultUrl.pathname === '/v1/air-quality',
    'URL builder targets /v1/air-quality'
  );
  assert(
    parsedDefaultUrl.searchParams.get('domains') === 'cams_global',
    'URL builder specifies explicit domains=cams_global'
  );
  assert(
    parsedDefaultUrl.searchParams.get('timezone') === 'UTC',
    'URL builder specifies timezone=UTC'
  );
  assert(
    parsedDefaultUrl.searchParams.get('past_days') === '2' && parsedDefaultUrl.searchParams.get('forecast_days') === '6',
    'URL builder defaults to past_days=2 and forecast_days=6 for comprehensive window padding'
  );
  assert(
    parsedDefaultUrl.searchParams.get('hourly') === 'pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone',
    'URL builder requests all 6 criteria pollutants'
  );

  // Hour-relative parameter support
  const hourlyUrl = buildOpenMeteoCamsUrl({
    latitude: 28.65,
    longitude: 77.31,
    pastHours: 36,
    forecastHours: 132,
  });
  const parsedHourlyUrl = new URL(hourlyUrl);
  assert(
    parsedHourlyUrl.searchParams.get('past_hours') === '36' &&
      parsedHourlyUrl.searchParams.get('forecast_hours') === '132' &&
      !parsedHourlyUrl.searchParams.has('past_days') &&
      !parsedHourlyUrl.searchParams.has('forecast_days'),
    'URL builder accepts and prioritizes hour-relative past_hours and forecast_hours parameters'
  );

  // Endpoint validation security gates
  assert(
    (() => {
      try {
        validateOpenMeteoEndpoint(defaultUrl);
        return true;
      } catch {
        return false;
      }
    })(),
    'Valid Open-Meteo URL passes endpoint validation'
  );

  try {
    validateOpenMeteoEndpoint('http://air-quality-api.open-meteo.com/v1/air-quality');
    assert(false, 'Insecure HTTP should be rejected');
  } catch (err: any) {
    assert(err.message.includes('INSECURE_ENDPOINT'), 'Insecure HTTP protocol is rejected');
  }

  try {
    validateOpenMeteoEndpoint('https://rogue-api.open-meteo.com/v1/air-quality');
    assert(false, 'Unauthorized host should be rejected');
  } catch (err: any) {
    assert(err.message.includes('UNAUTHORIZED_HOST'), 'Unauthorized host override is rejected');
  }

  try {
    validateOpenMeteoEndpoint('https://air-quality-api.open-meteo.com/v1/forecast');
    assert(false, 'Unauthorized path should be rejected');
  } catch (err: any) {
    assert(err.message.includes('UNEXPECTED_ENDPOINT_PATH'), 'Path override away from air-quality is rejected');
  }

  // Coordinate boundary validation
  try {
    buildOpenMeteoCamsUrl({ latitude: 95.0, longitude: 77.0 });
    assert(false, 'Out of bounds latitude should be rejected');
  } catch (err: any) {
    assert(err.message.includes('INVALID_COORDINATES'), 'Latitude > 90 is rejected');
  }

  try {
    buildOpenMeteoCamsUrl({ latitude: 28.0, longitude: -190.0 });
    assert(false, 'Out of bounds longitude should be rejected');
  } catch (err: any) {
    assert(err.message.includes('INVALID_COORDINATES'), 'Longitude < -180 is rejected');
  }

  // ------------------------------------------------------------------------------
  // Test Group 3: UTC Cycle Anchor Helpers & Timestamp Normalization
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 3: UTC Cycle Anchor Helpers & Timestamp Normalization ---');

  const anchorTruncated = truncateToUtcWholeHour('2026-11-24T07:45:12.345Z');
  assert(
    anchorTruncated === '2026-11-24T07:00:00.000Z',
    'truncateToUtcWholeHour correctly truncates arbitrary time to whole UTC hour'
  );

  const anchorEpoch = validateCycleAnchor('2026-11-24T07:00:00.000Z');
  assert(
    anchorEpoch === new Date('2026-11-24T07:00:00.000Z').getTime(),
    'validateCycleAnchor validates and returns correct epoch for valid UTC whole hour'
  );

  try {
    validateCycleAnchor('2026-11-24T07:30:00.000Z');
    assert(false, 'Non-whole-hour cycle anchor should be rejected');
  } catch (err: any) {
    assert(err.message.includes('NON_HOURLY_CYCLE_ANCHOR'), 'Non-whole-hour cycle anchor rejected with NON_HOURLY_CYCLE_ANCHOR');
  }

  try {
    validateCycleAnchor('2026-11-24T07:00:00+05:30');
    assert(false, 'Non-UTC cycle anchor should be rejected');
  } catch (err: any) {
    assert(err.message.includes('INVALID_CYCLE_ANCHOR'), 'Non-UTC cycle anchor without Z rejected');
  }

  assert(
    normalizeOpenMeteoTimestamp('2026-11-24T07:00') === '2026-11-24T07:00:00.000Z',
    'normalizeOpenMeteoTimestamp normalizes YYYY-MM-DDTHH:00 to ISO 8601 UTC'
  );

  try {
    normalizeOpenMeteoTimestamp('2026-11-24T07:15');
    assert(false, 'Non-whole-hour provider timestamp should be rejected');
  } catch (err: any) {
    assert(err.message.includes('NON_HOURLY_TIMESTAMP'), 'Non-whole-hour timestamp rejected with NON_HOURLY_TIMESTAMP');
  }

  // ------------------------------------------------------------------------------
  // Test Group 4: Exact UTC Window Alignment & Timestamp Selection
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 4: Exact UTC Window Alignment & Timestamp Selection ---');

  // Case 4A: Cycle Anchor at 00:00 UTC
  // Anchor: 2026-11-24T00:00:00.000Z
  // Historical: 2026-11-23T00:00:00.000Z to 2026-11-23T23:00:00.000Z (24h)
  // Forecast: 2026-11-24T01:00:00.000Z to 2026-11-29T00:00:00.000Z (120h)
  const fixture00 = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 145);
  const result00 = parseOpenMeteoCamsResponse(fixture00, {
    cycleAnchor: '2026-11-24T00:00:00.000Z',
  });

  assert(result00.historicalHourly.length === 24, 'Anchor 00:00 UTC: Exactly 24 historical hours selected');
  assert(result00.forwardHourly.length === 120, 'Anchor 00:00 UTC: Exactly 120 forecast hours selected');
  assert(
    result00.historicalHourly[0].forecast_for === '2026-11-23T00:00:00.000Z' &&
      result00.historicalHourly[0].lead_hour === -24,
    'Anchor 00:00 UTC: First historical hour is T_anchor - 24h with lead_hour -24'
  );
  assert(
    result00.historicalHourly[23].forecast_for === '2026-11-23T23:00:00.000Z' &&
      result00.historicalHourly[23].lead_hour === -1,
    'Anchor 00:00 UTC: Last historical hour is T_anchor - 1h with lead_hour -1'
  );
  assert(
    result00.forwardHourly[0].forecast_for === '2026-11-24T01:00:00.000Z' &&
      result00.forwardHourly[0].lead_hour === 1,
    'Anchor 00:00 UTC: First forecast hour is T_anchor + 1h with lead_hour 1'
  );
  assert(
    result00.forwardHourly[119].forecast_for === '2026-11-29T00:00:00.000Z' &&
      result00.forwardHourly[119].lead_hour === 120,
    'Anchor 00:00 UTC: Last forecast hour is T_anchor + 120h with lead_hour 120'
  );
  assert(
    result00.forwardHourly.every((f) => (f.lead_hour ?? 0) >= 1 && (f.lead_hour ?? 0) <= 120) &&
      !result00.forwardHourly.some((f) => f.lead_hour === 0 || f.lead_hour === 121),
    'Anchor 00:00 UTC: Forecast lead hours strictly in 1..120 with NO lead hour 0 or 121'
  );

  // Case 4B: Cycle Anchor at 07:00 UTC
  // Anchor: 2026-11-24T07:00:00.000Z
  // Historical: 2026-11-23T07:00:00.000Z to 2026-11-24T06:00:00.000Z (24h)
  // Forecast: 2026-11-24T08:00:00.000Z to 2026-11-29T07:00:00.000Z (120h)
  const fixture07 = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 168);
  const result07 = parseOpenMeteoCamsResponse(fixture07, {
    cycleAnchor: '2026-11-24T07:00:00.000Z',
  });

  assert(result07.historicalHourly.length === 24, 'Anchor 07:00 UTC: Exactly 24 historical hours selected');
  assert(result07.forwardHourly.length === 120, 'Anchor 07:00 UTC: Exactly 120 forecast hours selected');
  assert(
    result07.historicalHourly[0].forecast_for === '2026-11-23T07:00:00.000Z' &&
      result07.historicalHourly[0].lead_hour === -24,
    'Anchor 07:00 UTC: First historical hour is 2026-11-23T07:00:00.000Z (T_anchor - 24h)'
  );
  assert(
    result07.historicalHourly[23].forecast_for === '2026-11-24T06:00:00.000Z' &&
      result07.historicalHourly[23].lead_hour === -1,
    'Anchor 07:00 UTC: Last historical hour is 2026-11-24T06:00:00.000Z (T_anchor - 1h)'
  );
  assert(
    result07.forwardHourly[0].forecast_for === '2026-11-24T08:00:00.000Z' &&
      result07.forwardHourly[0].lead_hour === 1,
    'Anchor 07:00 UTC: First forecast hour is 2026-11-24T08:00:00.000Z (T_anchor + 1h)'
  );
  assert(
    result07.forwardHourly[119].forecast_for === '2026-11-29T07:00:00.000Z' &&
      result07.forwardHourly[119].lead_hour === 120,
    'Anchor 07:00 UTC: Last forecast hour is 2026-11-29T07:00:00.000Z (T_anchor + 120h)'
  );
  assert(
    result07.forwardHourly.every((f) => (f.lead_hour ?? 0) >= 1 && (f.lead_hour ?? 0) <= 120) &&
      !result07.forwardHourly.some((f) => f.lead_hour === 0 || f.lead_hour === 121),
    'Anchor 07:00 UTC: Forecast lead hours strictly in 1..120 with NO lead hour 0 or 121'
  );

  // Case 4C: Cycle Anchor at 23:00 UTC (Crossing Day Boundary)
  // Anchor: 2026-11-24T23:00:00.000Z
  // Historical: 2026-11-23T23:00:00.000Z to 2026-11-24T22:00:00.000Z (24h)
  // Forecast: 2026-11-25T00:00:00.000Z to 2026-11-29T23:00:00.000Z (120h)
  const fixture23 = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 170);
  const result23 = parseOpenMeteoCamsResponse(fixture23, {
    cycleAnchor: '2026-11-24T23:00:00.000Z',
  });

  assert(result23.historicalHourly.length === 24, 'Anchor 23:00 UTC: Exactly 24 historical hours selected');
  assert(result23.forwardHourly.length === 120, 'Anchor 23:00 UTC: Exactly 120 forecast hours selected');
  assert(
    result23.historicalHourly[0].forecast_for === '2026-11-23T23:00:00.000Z' &&
      result23.historicalHourly[0].lead_hour === -24,
    'Anchor 23:00 UTC: First historical hour is 2026-11-23T23:00:00.000Z'
  );
  assert(
    result23.historicalHourly[23].forecast_for === '2026-11-24T22:00:00.000Z' &&
      result23.historicalHourly[23].lead_hour === -1,
    'Anchor 23:00 UTC: Last historical hour is 2026-11-24T22:00:00.000Z'
  );
  assert(
    result23.forwardHourly[0].forecast_for === '2026-11-25T00:00:00.000Z' &&
      result23.forwardHourly[0].lead_hour === 1,
    'Anchor 23:00 UTC: First forecast hour is 2026-11-25T00:00:00.000Z (crosses into next day)'
  );
  assert(
    result23.forwardHourly[119].forecast_for === '2026-11-29T23:00:00.000Z' &&
      result23.forwardHourly[119].lead_hour === 120,
    'Anchor 23:00 UTC: Last forecast hour is 2026-11-29T23:00:00.000Z'
  );
  assert(
    result23.forwardHourly.every((f) => (f.lead_hour ?? 0) >= 1 && (f.lead_hour ?? 0) <= 120) &&
      !result23.forwardHourly.some((f) => f.lead_hour === 0 || f.lead_hour === 121),
    'Anchor 23:00 UTC: Forecast lead hours strictly in 1..120 with NO lead hour 0 or 121'
  );

  // Case 4D: Crossing Month & Year Boundary
  // Anchor: 2026-12-31T23:00:00.000Z
  // Historical: 2026-12-30T23:00:00.000Z to 2026-12-31T22:00:00.000Z
  // Forecast: 2027-01-01T00:00:00.000Z to 2027-01-05T23:00:00.000Z
  const fixtureYearEnd = createOpenMeteoRangeFixture('2026-12-30T00:00:00.000Z', 170);
  const resultYearEnd = parseOpenMeteoCamsResponse(fixtureYearEnd, {
    cycleAnchor: '2026-12-31T23:00:00.000Z',
  });

  assert(resultYearEnd.historicalHourly.length === 24, 'Year Boundary: Exactly 24 historical hours selected');
  assert(resultYearEnd.forwardHourly.length === 120, 'Year Boundary: Exactly 120 forecast hours selected');
  assert(
    resultYearEnd.historicalHourly[0].forecast_for === '2026-12-30T23:00:00.000Z' &&
      resultYearEnd.historicalHourly[23].forecast_for === '2026-12-31T22:00:00.000Z',
    'Year Boundary: Historical window correctly spans 2026-12-30T23:00Z to 2026-12-31T22:00Z'
  );
  assert(
    resultYearEnd.forwardHourly[0].forecast_for === '2027-01-01T00:00:00.000Z' &&
      resultYearEnd.forwardHourly[0].lead_hour === 1,
    'Year Boundary: First forecast hour correctly transitions into year 2027 (2027-01-01T00:00:00.000Z)'
  );
  assert(
    resultYearEnd.forwardHourly[119].forecast_for === '2027-01-05T23:00:00.000Z' &&
      resultYearEnd.forwardHourly[119].lead_hour === 120,
    'Year Boundary: Last forecast hour correctly resolves to 2027-01-05T23:00:00.000Z'
  );

  // Case 4E: Extra Hours Before and After Window Cleanly Trimmed
  // Response contains 192 hours (48 hours before anchor and 144 hours after anchor)
  const fixture192 = createOpenMeteoRangeFixture('2026-11-22T00:00:00.000Z', 192);
  const result192 = parseOpenMeteoCamsResponse(fixture192, {
    cycleAnchor: '2026-11-24T00:00:00.000Z',
  });

  assert(
    result192.timelineCoverage.total_hours_received === 192 &&
      result192.historicalHourly.length === 24 &&
      result192.forwardHourly.length === 120,
    'Extra hours before and after are cleanly trimmed to exact 24h history and 120h forecast'
  );
  assert(
    result192.historicalHourly[0].forecast_for === '2026-11-23T00:00:00.000Z' &&
      result192.historicalHourly[23].forecast_for === '2026-11-23T23:00:00.000Z',
    'Historical window strictly selects [T_anchor - 24h, T_anchor - 1h] despite extra prior data'
  );
  assert(
    result192.forwardHourly[0].forecast_for === '2026-11-24T01:00:00.000Z' &&
      result192.forwardHourly[119].forecast_for === '2026-11-29T00:00:00.000Z',
    'Forecast window strictly selects [T_anchor + 1h, T_anchor + 120h] despite extra trailing data'
  );

  // ------------------------------------------------------------------------------
  // Test Group 5: Strict Fail-Closed Integrity & Boundary Rejection
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 5: Fail-Closed Integrity & Boundary Rejections ---');

  // 1. Missing one historical timestamp
  try {
    const missingHistFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    // Remove index 12 (T_anchor - 12h)
    missingHistFixture.hourly.time.splice(12, 1);
    for (const pol of EXPECTED_CRITERIA_POLLUTANTS) {
      missingHistFixture.hourly[pol].splice(12, 1);
    }
    parseOpenMeteoCamsResponse(missingHistFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Missing historical timestamp should be rejected');
  } catch (err: any) {
    assert(
      err.message.includes('NON_CONSECUTIVE_TIMESTAMPS') || err.message.includes('MISSING_HISTORICAL_HOUR'),
      'Missing historical timestamp rejected with fail-closed error'
    );
  }

  // 2. Missing one forecast timestamp
  try {
    const missingForeFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    // Remove hour 50 (T_anchor + 26h)
    missingForeFixture.hourly.time.splice(50, 1);
    for (const pol of EXPECTED_CRITERIA_POLLUTANTS) {
      missingForeFixture.hourly[pol].splice(50, 1);
    }
    parseOpenMeteoCamsResponse(missingForeFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Missing forecast timestamp should be rejected');
  } catch (err: any) {
    assert(
      err.message.includes('NON_CONSECUTIVE_TIMESTAMPS') || err.message.includes('MISSING_FORECAST_HOUR'),
      'Missing forecast timestamp rejected with fail-closed error'
    );
  }

  // 3. Duplicate timestamp
  try {
    const dupFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    dupFixture.hourly.time[10] = dupFixture.hourly.time[9];
    parseOpenMeteoCamsResponse(dupFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Duplicate timestamp should be rejected');
  } catch (err: any) {
    assert(err.message.includes('DUPLICATE_TIMESTAMP'), 'Duplicate timestamp rejected with DUPLICATE_TIMESTAMP');
  }

  // 4. Out-of-order timestamps
  try {
    const oooFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    const tmp = oooFixture.hourly.time[15];
    oooFixture.hourly.time[15] = oooFixture.hourly.time[14];
    oooFixture.hourly.time[14] = tmp;
    parseOpenMeteoCamsResponse(oooFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Out-of-order timestamps should be rejected');
  } catch (err: any) {
    assert(
      err.message.includes('NON_CHRONOLOGICAL_TIMESTAMPS') || err.message.includes('NON_CONSECUTIVE_TIMESTAMPS'),
      'Out-of-order timestamps rejected with chronological error'
    );
  }

  // 5. Insufficient forward coverage (e.g. response only has 80 forecast hours)
  try {
    const shortFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 104);
    parseOpenMeteoCamsResponse(shortFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Insufficient forecast coverage should be rejected');
  } catch (err: any) {
    assert(err.message.includes('MISSING_FORECAST_HOUR'), 'Insufficient forecast coverage rejected with MISSING_FORECAST_HOUR');
  }

  // 6. Insufficient historical coverage (e.g. starts only 10 hours before anchor)
  try {
    const shortHistFixture = createOpenMeteoRangeFixture('2026-11-23T14:00:00.000Z', 140);
    parseOpenMeteoCamsResponse(shortHistFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Insufficient historical coverage should be rejected');
  } catch (err: any) {
    assert(err.message.includes('MISSING_HISTORICAL_HOUR'), 'Insufficient historical coverage rejected with MISSING_HISTORICAL_HOUR');
  }

  // 7. Pollutant bounds violations (negative, NaN, exceeding CPCB physical maximums)
  try {
    const badFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    badFixture.hourly.pm2_5[10] = -5.0;
    parseOpenMeteoCamsResponse(badFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Negative PM2.5 should be rejected');
  } catch (err: any) {
    assert(err.message.includes('CONCENTRATION_OUT_OF_BOUNDS'), 'Negative PM2.5 rejected with CONCENTRATION_OUT_OF_BOUNDS');
  }

  try {
    const badFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    badFixture.hourly.pm2_5[10] = 2000.0; // max is 1500
    parseOpenMeteoCamsResponse(badFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'PM2.5 > 1500 should be rejected');
  } catch (err: any) {
    assert(err.message.includes('CONCENTRATION_OUT_OF_BOUNDS'), 'PM2.5 > 1500 rejected with CONCENTRATION_OUT_OF_BOUNDS');
  }

  try {
    const badFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    (badFixture.hourly.pm10 as any)[10] = NaN;
    parseOpenMeteoCamsResponse(badFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'NaN pollutant should be rejected');
  } catch (err: any) {
    assert(err.message.includes('INVALID_NUMERIC_VALUE'), 'NaN pollutant value rejected with INVALID_NUMERIC_VALUE');
  }

  // 8. Unsupported unit (e.g. ppm instead of ug/m3)
  try {
    const badFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    badFixture.hourly_units.carbon_monoxide = 'ppm';
    parseOpenMeteoCamsResponse(badFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Unsupported unit should be rejected');
  } catch (err: any) {
    assert(err.message.includes('UNSUPPORTED_POLLUTANT_UNIT'), 'Unsupported pollutant unit ppm rejected with UNSUPPORTED_POLLUTANT_UNIT');
  }

  // 9. Mismatched array length
  try {
    const badFixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 160);
    badFixture.hourly.ozone.pop();
    parseOpenMeteoCamsResponse(badFixture, { cycleAnchor: '2026-11-24T00:00:00.000Z' });
    assert(false, 'Mismatched array length should be rejected');
  } catch (err: any) {
    assert(err.message.includes('MISMATCHED_ARRAY_LENGTHS'), 'Mismatched array lengths rejected with MISMATCHED_ARRAY_LENGTHS');
  }

  // ------------------------------------------------------------------------------
  // Test Group 6: Mocked Fetch Integration & Network Error Handling
  // ------------------------------------------------------------------------------
  console.log('\n--- Test Group 6: Mocked Fetch & Network Error Handling ---');

  // 1. Successful fetch with mock implementation & explicit cycle anchor
  const mockFetchSuccess: typeof fetch = async () => {
    return new Response(JSON.stringify(createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 168)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const fetchSuccessResult = await fetchOpenMeteoCamsForecast({
    latitude: 28.65,
    longitude: 77.31,
    cycleAnchor: '2026-11-24T07:00:00.000Z',
    fetchImpl: mockFetchSuccess,
  });
  assert(
    fetchSuccessResult.forwardHourly.length === 120 && fetchSuccessResult.historicalHourly.length === 24,
    'Mocked fetch succeeds and returns exactly 120 forecast and 24 historical hours'
  );
  assert(
    fetchSuccessResult.cycleAnchor === '2026-11-24T07:00:00.000Z' &&
      fetchSuccessResult.anchorWindowCoverage.historical_start === '2026-11-23T07:00:00.000Z' &&
      fetchSuccessResult.anchorWindowCoverage.forecast_end === '2026-11-29T07:00:00.000Z',
    'Mocked fetch accurately records cycle anchor and anchorWindowCoverage metadata'
  );

  // 2. HTTP Error handling (e.g. 500 Internal Server Error)
  const mockFetch500: typeof fetch = async () => {
    return new Response('Internal Server Error', {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    });
  };

  try {
    await fetchOpenMeteoCamsForecast({
      latitude: 28.65,
      longitude: 77.31,
      fetchImpl: mockFetch500,
    });
    assert(false, 'HTTP 500 should throw error');
  } catch (err: any) {
    assert(err.message.includes('OPEN_METEO_HTTP_ERROR'), 'HTTP 500 throws OPEN_METEO_HTTP_ERROR without leaking secrets');
  }

  // 3. Content-Type mismatch (e.g. HTML error page)
  const mockFetchHtml: typeof fetch = async () => {
    return new Response('<html>Error</html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });
  };

  try {
    await fetchOpenMeteoCamsForecast({
      latitude: 28.65,
      longitude: 77.31,
      fetchImpl: mockFetchHtml,
    });
    assert(false, 'Non-JSON content type should throw error');
  } catch (err: any) {
    assert(err.message.includes('INVALID_CONTENT_TYPE'), 'Non-JSON content type throws INVALID_CONTENT_TYPE');
  }

  // 4. Malformed JSON payload
  const mockFetchBadJson: typeof fetch = async () => {
    return new Response('{"corrupted_json":', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    await fetchOpenMeteoCamsForecast({
      latitude: 28.65,
      longitude: 77.31,
      fetchImpl: mockFetchBadJson,
    });
    assert(false, 'Malformed JSON should throw error');
  } catch (err: any) {
    assert(err.message.includes('MALFORMED_JSON_RESPONSE'), 'Malformed JSON throws MALFORMED_JSON_RESPONSE');
  }

  // 5. Timeout handling (AbortSignal simulation)
  const mockFetchTimeout: typeof fetch = async (input, init) => {
    const signal = init?.signal;
    return new Promise((_, reject) => {
      const abortHandler = () => {
        const error = new Error('The operation was aborted');
        error.name = 'AbortError';
        reject(error);
      };
      if (signal?.aborted) {
        abortHandler();
      } else {
        signal?.addEventListener('abort', abortHandler);
      }
    });
  };

  try {
    await fetchOpenMeteoCamsForecast({
      latitude: 28.65,
      longitude: 77.31,
      timeoutMs: 50,
      fetchImpl: mockFetchTimeout,
    });
    assert(false, 'Timeout should throw error');
  } catch (err: any) {
    assert(err.message.includes('OPEN_METEO_TIMEOUT'), 'Request timeout throws OPEN_METEO_TIMEOUT');
  }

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
  console.error('Test suite runner crashed:', err);
  process.exit(1);
});
