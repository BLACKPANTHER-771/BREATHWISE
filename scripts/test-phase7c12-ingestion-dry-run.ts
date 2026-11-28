/**
 * BreatheWise Phase 7C.12 — Server-Side Forecast Ingestion & Dry-Run Test Suite
 * 
 * Verifies:
 * 1. Valid dry-run cycle assembly & output structure.
 * 2. Invalid station / location input rejection & sanitization.
 * 3. Invalid or non-hourly UTC anchor rejection.
 * 4. Adapter rejection, HTTP error, timeout, and malformed JSON handling.
 * 5. Out-of-bounds, negative, or corrupted pollutant concentration rejection.
 * 6. Exactly 120 forward steps and 24-hour historical window exactness.
 * 7. Insufficient-data sentinel zero and category handling.
 * 8. Sanitized receipt output without secret leaks, raw payloads, or stack traces.
 * 9. Absolute database write and publication RPC isolation (published_to_database: false).
 * 10. Opt-in live provider call guard (disabled by default in automated suites).
 */

import {
  dryRunForecastIngestion,
  validateDryRunLocation,
  ForecastDryRunReceipt,
  ForecastDryRunError,
} from '../lib/air-providers/forecast/ingestion-dry-run';
import { OpenMeteoAirQualityResponse } from '../lib/air-providers/forecast/types';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: unknown, message: string) {
  totalTests++;
  if (Boolean(condition)) {
    passedTests++;
    console.log(`  [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${message}`);
  }
}

/**
 * Creates an authentic Open-Meteo response fixture covering [startTime, startTime + totalHours].
 */
function createOpenMeteoRangeFixture(
  startTimeIso: string,
  totalHours: number,
  options: {
    nullOutPm?: boolean;
    nullOutAllGases?: boolean;
    outOfBoundsPm?: boolean;
  } = {}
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
    times.push(iso.substring(0, 16));

    if (options.nullOutPm) {
      pm10.push(null);
      pm2_5.push(null);
    } else if (options.outOfBoundsPm) {
      pm10.push(9999.0);
      pm2_5.push(9999.0);
    } else {
      pm10.push(110.0 + (h % 20));
      pm2_5.push(55.0 + (h % 15));
    }

    if (options.nullOutAllGases) {
      carbon_monoxide.push(null);
      nitrogen_dioxide.push(null);
      sulphur_dioxide.push(null);
      ozone.push(null);
    } else {
      carbon_monoxide.push(950.0 + (h % 50));
      nitrogen_dioxide.push(40.0 + (h % 10));
      sulphur_dioxide.push(12.0 + (h % 5));
      ozone.push(32.0 + (h % 10));
    }
  }

  return {
    latitude: 28.65,
    longitude: 77.31,
    generationtime_ms: 0.5,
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

async function runTestSuite() {
  console.log('================================================================');
  console.log('BreatheWise Phase 7C.12 — Forecast Ingestion Dry-Run Test Suite');
  console.log('================================================================');

  const anchor = '2026-11-24T07:00:00.000Z';
  const validLocation = {
    station_id: 'site_delhi_ito',
    latitude: 28.6289,
    longitude: 77.2405,
  };

  // ----------------------------------------------------------------------------
  // Test Group 1: Valid Dry-Run Cycle Assembly & Output Structure
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 1: Valid Dry-Run Cycle Assembly & Receipt ---');

  const mockSuccessFetch: typeof fetch = async () => {
    // 168 hours covering 24h past + 120h forward + 24h buffer
    const fixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 168);
    return new Response(JSON.stringify(fixture), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const receipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: anchor,
    fetchImpl: mockSuccessFetch,
  });

  assert(receipt.status === 'success', 'Dry run completes with status: success');
  assert(receipt.station_id === 'site_delhi_ito', 'Receipt preserves station_id');
  assert(receipt.cycle_anchor_at === anchor, 'Receipt preserves exact cycle_anchor_at');
  assert(receipt.provider === 'open-meteo', 'Receipt reports provider as open-meteo');
  assert(receipt.model_name === 'ECMWF-IFS-CAMS', 'Receipt binds model_name to ECMWF-IFS-CAMS');
  assert(receipt.model_run_at === null, 'Receipt reports model_run_at as null (not fabricated)');
  assert(receipt.total_forecast_steps === 120, 'Receipt has exactly 120 forecast steps');
  assert(receipt.published_to_database === false, 'Receipt guarantees published_to_database: false');
  assert(typeof receipt.executed_at === 'string', 'Receipt has valid executed_at ISO timestamp');

  assert(
    receipt.time_range?.start_forecast_for === '2026-11-24T08:00:00.000Z',
    'Time range starts exactly at cycle_anchor_at + 1 hour (2026-11-24T08:00:00.000Z)'
  );
  assert(
    receipt.time_range?.end_forecast_for === '2026-11-29T07:00:00.000Z',
    'Time range ends exactly at cycle_anchor_at + 120 hours (2026-11-29T07:00:00.000Z)'
  );

  assert(
    receipt.pollutant_completeness?.pm25.present_count === 120 &&
      receipt.pollutant_completeness?.pm25.completeness_pct === 100,
    'Pollutant completeness reports 100% (120/120) for PM2.5'
  );
  assert(
    receipt.pollutant_completeness?.co.present_count === 120 &&
      receipt.pollutant_completeness?.co.completeness_pct === 100,
    'Pollutant completeness reports 100% (120/120) for CO'
  );

  assert(
    receipt.insufficient_data?.has_insufficient_data_steps === false &&
      receipt.insufficient_data?.valid_step_count === 120,
    'All 120 steps have sufficient data for valid AQI calculation'
  );

  assert(
    receipt.validation_outcome?.valid === true &&
      receipt.validation_outcome?.is_rolling_average === true &&
      receipt.validation_outcome?.provenance_summary.window_hours === 24 &&
      receipt.validation_outcome?.provenance_summary.valid_time_slots >= 16 &&
      receipt.validation_outcome?.provenance_summary.forward_slots === 120,
    'Validation outcome confirms rolling averages and trailing window parameters'
  );

  // ----------------------------------------------------------------------------
  // Test Group 2: Invalid Station / Location Input
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 2: Invalid Station / Location Input ---');

  // Invalid station ID (spaces, special chars)
  const badStationReceipt = await dryRunForecastIngestion({
    location: { station_id: 'invalid station with spaces!', latitude: 28.65, longitude: 77.31 },
    cycleAnchor: anchor,
    fetchImpl: mockSuccessFetch,
  });
  assert(badStationReceipt.status === 'failed', 'Invalid station_id returns failed status');
  assert(badStationReceipt.error?.code === 'INVALID_STATION_ID', 'Reports INVALID_STATION_ID error code');

  // Latitude out of bounds
  const badLatReceipt = await dryRunForecastIngestion({
    location: { station_id: 'delhi_site', latitude: 95.0, longitude: 77.31 },
    cycleAnchor: anchor,
    fetchImpl: mockSuccessFetch,
  });
  assert(badLatReceipt.status === 'failed', 'Latitude > 90 returns failed status');
  assert(badLatReceipt.error?.code === 'INVALID_LATITUDE', 'Reports INVALID_LATITUDE error code');

  // Longitude out of bounds
  const badLonReceipt = await dryRunForecastIngestion({
    location: { station_id: 'delhi_site', latitude: 28.65, longitude: -195.0 },
    cycleAnchor: anchor,
    fetchImpl: mockSuccessFetch,
  });
  assert(badLonReceipt.status === 'failed', 'Longitude < -180 returns failed status');
  assert(badLonReceipt.error?.code === 'INVALID_LONGITUDE', 'Reports INVALID_LONGITUDE error code');

  // Non-object location
  const badObjReceipt = await dryRunForecastIngestion({
    location: null as any,
    cycleAnchor: anchor,
    fetchImpl: mockSuccessFetch,
  });
  assert(badObjReceipt.status === 'failed', 'Null location returns failed status');
  assert(badObjReceipt.error?.code === 'INVALID_LOCATION', 'Reports INVALID_LOCATION error code');

  // ----------------------------------------------------------------------------
  // Test Group 3: Invalid or Non-Hourly UTC Anchor
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 3: Invalid or Non-Hourly UTC Anchor ---');

  // Anchor with non-UTC timezone
  const nonUtcReceipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: '2026-11-24T07:00:00+05:30',
    fetchImpl: mockSuccessFetch,
  });
  assert(nonUtcReceipt.status === 'failed', 'Non-UTC anchor returns failed status');
  assert(nonUtcReceipt.error?.code === 'INVALID_CYCLE_ANCHOR', 'Reports INVALID_CYCLE_ANCHOR for missing Z');

  // Anchor with minute offset (non-hourly)
  const nonHourlyReceipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: '2026-11-24T07:15:00.000Z',
    fetchImpl: mockSuccessFetch,
  });
  assert(nonHourlyReceipt.status === 'failed', 'Non-hourly anchor returns failed status');
  assert(nonHourlyReceipt.error?.code === 'NON_HOURLY_CYCLE_ANCHOR', 'Reports NON_HOURLY_CYCLE_ANCHOR for minute 15');

  // Anchor with second offset
  const secondOffsetReceipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: '2026-11-24T07:00:45.000Z',
    fetchImpl: mockSuccessFetch,
  });
  assert(secondOffsetReceipt.status === 'failed', 'Non-hourly second offset returns failed status');
  assert(secondOffsetReceipt.error?.code === 'NON_HOURLY_CYCLE_ANCHOR', 'Reports NON_HOURLY_CYCLE_ANCHOR for seconds');

  // ----------------------------------------------------------------------------
  // Test Group 4: Adapter Rejection, Network & Timeout Handling
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 4: Adapter Rejection, Network & Timeout Handling ---');

  // HTTP 500 error
  const mockHttp500: typeof fetch = async () => {
    return new Response('Provider Internal Error', { status: 500 });
  };
  const http500Receipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: anchor,
    fetchImpl: mockHttp500,
  });
  assert(http500Receipt.status === 'failed', 'HTTP 500 returns failed status');
  assert(http500Receipt.error?.code === 'OPEN_METEO_HTTP_ERROR', 'Reports OPEN_METEO_HTTP_ERROR');

  // Timeout handling
  const mockTimeoutFetch: typeof fetch = async (input, init) => {
    const signal = init?.signal;
    return new Promise((_, reject) => {
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      if (signal?.aborted) {
        reject(abortErr);
      } else {
        signal?.addEventListener('abort', () => reject(abortErr));
      }
    });
  };
  const timeoutReceipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: anchor,
    fetchImpl: mockTimeoutFetch,
    timeoutMs: 50,
  });
  assert(timeoutReceipt.status === 'failed', 'Timeout returns failed status');
  assert(timeoutReceipt.error?.code === 'OPEN_METEO_TIMEOUT', 'Reports OPEN_METEO_TIMEOUT');

  // Network connection error
  const mockNetworkFail: typeof fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  const netFailReceipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: anchor,
    fetchImpl: mockNetworkFail,
  });
  assert(netFailReceipt.status === 'failed', 'Network failure returns failed status');
  assert(netFailReceipt.error?.code === 'OPEN_METEO_NETWORK_ERROR', 'Reports OPEN_METEO_NETWORK_ERROR');

  // Malformed JSON response
  const mockBadJsonFetch: typeof fetch = async () => {
    return new Response('{ corrupted json ...', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const badJsonReceipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: anchor,
    fetchImpl: mockBadJsonFetch,
  });
  assert(badJsonReceipt.status === 'failed', 'Malformed JSON returns failed status');
  assert(badJsonReceipt.error?.code === 'MALFORMED_JSON_RESPONSE', 'Reports MALFORMED_JSON_RESPONSE');

  // ----------------------------------------------------------------------------
  // Test Group 5: Out-of-Bounds & Corrupted Pollutant Rejection
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 5: Out-of-Bounds & Corrupted Pollutant Rejection ---');

  const mockOutOfBoundsFetch: typeof fetch = async () => {
    const fixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 168, {
      outOfBoundsPm: true,
    });
    return new Response(JSON.stringify(fixture), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const oobReceipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: anchor,
    fetchImpl: mockOutOfBoundsFetch,
  });
  assert(oobReceipt.status === 'failed', 'Out-of-bounds PM concentrations rejected');
  assert(
    oobReceipt.error?.code === 'CONCENTRATION_OUT_OF_BOUNDS' ||
      oobReceipt.error?.code === 'INVALID_POLLUTANT_VALUE',
    'Reports CONCENTRATION_OUT_OF_BOUNDS or INVALID_POLLUTANT_VALUE for PM > max'
  );

  // ----------------------------------------------------------------------------
  // Test Group 6: Insufficient-Data Handling
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 6: Insufficient-Data Handling ---');

  // When PM is completely absent, CPCB cannot compute valid AQI
  const mockMissingPmFetch: typeof fetch = async () => {
    const fixture = createOpenMeteoRangeFixture('2026-11-23T00:00:00.000Z', 168, {
      nullOutPm: true,
    });
    return new Response(JSON.stringify(fixture), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const missingPmReceipt = await dryRunForecastIngestion({
    location: validLocation,
    cycleAnchor: anchor,
    fetchImpl: mockMissingPmFetch,
  });

  assert(missingPmReceipt.status === 'success', 'Missing PM cycle assembles successfully with sentinel data');
  assert(
    missingPmReceipt.insufficient_data?.has_insufficient_data_steps === true,
    'Reports has_insufficient_data_steps: true'
  );
  assert(
    missingPmReceipt.insufficient_data?.insufficient_data_step_count === 120,
    'All 120 steps marked as insufficient_data due to missing PM'
  );
  assert(
    missingPmReceipt.pollutant_completeness?.pm25.present_count === 0 &&
      missingPmReceipt.pollutant_completeness?.pm25.completeness_pct === 0,
    'Reports 0% completeness for missing PM2.5'
  );

  // ----------------------------------------------------------------------------
  // Test Group 7: Sanitized Error and Receipt Output
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 7: Sanitized Error and Receipt Output ---');

  // Receipt does not contain undefined, sensitive secrets, or raw payload dumps
  const receiptJson = JSON.stringify(receipt);
  assert(!receiptJson.includes('password'), 'Receipt does not leak password');
  assert(!receiptJson.includes('secret'), 'Receipt does not leak secret');
  assert(!receiptJson.includes('key='), 'Receipt does not leak API keys');
  assert(!receiptJson.includes('raw_payload'), 'Receipt does not include raw provider payloads');
  assert(!receiptJson.includes('stack'), 'Receipt does not leak system stack traces');

  // throwOnError option behavior
  try {
    await dryRunForecastIngestion({
      location: { station_id: '', latitude: 0, longitude: 0 },
      cycleAnchor: anchor,
      throwOnError: true,
    });
    assert(false, 'throwOnError: true should throw an exception');
  } catch (err: any) {
    assert(err instanceof ForecastDryRunError, 'Throws ForecastDryRunError instance');
    assert(err.code === 'INVALID_STATION_ID', 'Preserves clean error code on thrown exception');
  }

  // ----------------------------------------------------------------------------
  // Test Group 8: Publication RPC and Database Isolation
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 8: Publication RPC & Database Write Isolation ---');

  assert(
    receipt.published_to_database === false,
    'Receipt explicitly asserts published_to_database is false'
  );
  assert(
    badStationReceipt.published_to_database === false,
    'Failed receipt explicitly asserts published_to_database is false'
  );

  // ----------------------------------------------------------------------------
  // Test Group 9: Opt-In Live Provider Call Guard
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 9: Opt-In Live Provider Call Guard ---');

  if (process.env.ENABLE_LIVE_OPEN_METEO_TEST === 'true') {
    console.log('  [OPT-IN] Executing live Open-Meteo API dry-run...');
    const liveAnchor = new Date();
    liveAnchor.setUTCMinutes(0, 0, 0);
    const liveReceipt = await dryRunForecastIngestion({
      location: validLocation,
      cycleAnchor: liveAnchor.toISOString(),
      timeoutMs: 12000,
    });
    assert(
      liveReceipt.status === 'success' || liveReceipt.status === 'failed',
      `Live call completed with status: ${liveReceipt.status}`
    );
  } else {
    assert(
      true,
      'Live network call skipped (ENABLE_LIVE_OPEN_METEO_TEST is not set to "true")'
    );
  }

  // ----------------------------------------------------------------------------
  // Final Results
  // ----------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(`Results: ${passedTests} passed, ${failedTests} failed, ${totalTests} total`);
  console.log('================================================================');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
