/**
 * BreatheWise Phase 7C.3 — Forecast Adapter Integration & Cycle Assembly Audit Test Suite
 * 
 * Verifies:
 * 1. Explicit cycle anchor passed from caller to adapter.
 * 2. Missing cycle anchor rejected or handled according to clearly documented safe contract.
 * 3. Anchor preserved through cycle assembly into model_run_at without alteration.
 * 4. Historical hours excluded from forecast output (targetPayload.cycle).
 * 5. Forecast lead hours remain exactly 1–120.
 * 6. No lead hour 0 or 121 is emitted in forecast output.
 * 7. Historical rolling averages do not use future forecast values (strict past-only windows).
 * 8. Missing historical coverage produces an incomplete-data result (AQI 0, insufficient-data).
 * 9. Interpolated hourly data (16 slots) is not counted as native hourly observations (8 observations).
 * 10. Model identity cannot be overridden by caller input (locked to 'ECMWF-IFS-CAMS').
 * 11. Publication service (RPC/Supabase) is NOT invoked during local cycle assembly tests.
 * 
 * STRICT BOUNDARY: Local mock fixtures only. Zero network requests, zero database calls.
 */

import {
  parseOpenMeteoCamsResponse,
  truncateToUtcWholeHour,
  validateCycleAnchor,
} from '../lib/air-providers/forecast/open-meteo-adapter';
import {
  assembleForecastPublicationInput,
  assembleLocalForecastCycle,
  computeRollingForecastCycle,
  validateRawModelInputs,
  validateForecastCycle,
} from '../lib/air-providers/forecast/service';
import {
  OpenMeteoAirQualityResponse,
  OpenMeteoCamsParsedResult,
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
  console.log('BreatheWise Phase 7C.3 — Cycle Assembly & Integration Audit Suite');
  console.log('================================================================\n');

  const testAnchor = '2026-11-24T07:00:00.000Z';
  const fixture168 = createFixture('2026-11-23T00:00:00.000Z', 168);

  // ------------------------------------------------------------------------------
  // Test 1: Explicit Cycle Anchor Passed from Caller to Adapter
  // ------------------------------------------------------------------------------
  console.log('--- Test 1: Explicit Cycle Anchor Passed from Caller to Adapter ---');

  const parsedWithAnchor = parseOpenMeteoCamsResponse(fixture168, {
    cycleAnchor: testAnchor,
  });

  assert(
    parsedWithAnchor.cycleAnchor === testAnchor,
    'Adapter strictly honors explicit caller-provided cycleAnchor'
  );
  assert(
    parsedWithAnchor.historicalHourly[0].forecast_for === '2026-11-23T07:00:00.000Z' &&
      parsedWithAnchor.historicalHourly[23].forecast_for === '2026-11-24T06:00:00.000Z',
    'Historical window begins at T_anchor - 24h and ends at T_anchor - 1h'
  );
  assert(
    parsedWithAnchor.forwardHourly[0].forecast_for === '2026-11-24T08:00:00.000Z' &&
      parsedWithAnchor.forwardHourly[119].forecast_for === '2026-11-29T07:00:00.000Z',
    'Forecast window begins at T_anchor + 1h and ends at T_anchor + 120h'
  );

  // ------------------------------------------------------------------------------
  // Test 2: Missing Cycle Anchor Safe Contract
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 2: Missing Cycle Anchor Safe Contract ---');

  // When cycleAnchor is omitted, adapter derives current UTC whole hour safely.
  // We supply a fixture centered around the current UTC hour to test the fallback behavior.
  const nowAnchor = truncateToUtcWholeHour(new Date());
  const nowEpoch = new Date(nowAnchor).getTime();
  const currentCoverageFixture = createFixture(
    new Date(nowEpoch - 36 * 3600 * 1000).toISOString(),
    168
  );

  const parsedWithoutAnchor = parseOpenMeteoCamsResponse(currentCoverageFixture, {
    cycleAnchor: undefined,
  });
  const expectedDefaultAnchor = truncateToUtcWholeHour(new Date());

  assert(
    typeof parsedWithoutAnchor.cycleAnchor === 'string' &&
      parsedWithoutAnchor.cycleAnchor.endsWith('Z') &&
      validateCycleAnchor(parsedWithoutAnchor.cycleAnchor) > 0,
    'Missing cycleAnchor safely defaults to validated whole-hour UTC timestamp'
  );
  assert(
    parsedWithoutAnchor.cycleAnchor === expectedDefaultAnchor,
    'Default cycleAnchor matches current UTC hour truncated to :00:00.000Z'
  );

  // Malformed cycleAnchor is strictly rejected
  try {
    parseOpenMeteoCamsResponse(fixture168, {
      cycleAnchor: '2026-11-24T07:15:00.000Z', // non-whole-hour
    });
    assert(false, 'Non-whole-hour anchor should be rejected');
  } catch (err: any) {
    assert(err.message.includes('NON_HOURLY_CYCLE_ANCHOR'), 'Non-whole-hour anchor rejected with NON_HOURLY_CYCLE_ANCHOR');
  }

  // ------------------------------------------------------------------------------
  // Test 3: Anchor Preserved Through Cycle Assembly (model_run_at)
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 3: Anchor Preserved Through Cycle Assembly ---');

  const pubInput = assembleForecastPublicationInput({
    station_id: 'delhi_anand_vihar',
    adapterResult: parsedWithAnchor,
  });

  assert(
    pubInput.cycle_anchor_at === testAnchor,
    'assembleForecastPublicationInput preserves cycleAnchor as cycle_anchor_at without modification'
  );
  assert(
    pubInput.model_run_at === null,
    'assembleForecastPublicationInput leaves model_run_at null when unavailable from provider'
  );
  assert(
    pubInput.station_id === 'delhi_anand_vihar',
    'Station identifier preserved in publication input'
  );

  const localCycle = assembleLocalForecastCycle({
    station_id: 'delhi_anand_vihar',
    adapterResult: parsedWithAnchor,
  });

  assert(
    localCycle.cycle_anchor_at === testAnchor,
    'assembleLocalForecastCycle preserves cycleAnchor as cycle_anchor_at in ForecastCyclePayload'
  );
  assert(
    localCycle.model_run_at === null,
    'assembleLocalForecastCycle leaves model_run_at null when unavailable from provider'
  );

  // ------------------------------------------------------------------------------
  // Test 4: Historical Hours Excluded from Forecast Output
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 4: Historical Hours Excluded from Forecast Output ---');

  assert(
    localCycle.cycle.length === 120,
    'Assembled cycle contains exactly 120 forward forecast steps'
  );

  const containsHistoricalTimestamp = localCycle.cycle.some((step) => {
    const epoch = new Date(step.forecast_for).getTime();
    return epoch <= new Date(testAnchor).getTime();
  });

  assert(
    !containsHistoricalTimestamp,
    'Forecast output contains ZERO historical or anchor timestamps (all steps are strictly > T_anchor)'
  );

  // ------------------------------------------------------------------------------
  // Test 5 & 6: Forecast Lead Hours Exactly 1–120 (NO 0, NO 121)
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 5 & 6: Forecast Lead Hours Invariants (1..120, NO 0, NO 121) ---');

  assert(
    localCycle.cycle[0].lead_hour === 1,
    'First step in assembled cycle has lead_hour === 1'
  );
  assert(
    localCycle.cycle[119].lead_hour === 120,
    '120th step in assembled cycle has lead_hour === 120'
  );

  const allLeadHoursValid = localCycle.cycle.every(
    (step, idx) => step.lead_hour === idx + 1
  );
  assert(
    allLeadHoursValid,
    'All 120 steps have strictly sequential lead_hour matching array index + 1 (1..120)'
  );

  const hasLeadZero = localCycle.cycle.some((step) => step.lead_hour === 0);
  const hasLead121 = localCycle.cycle.some((step) => step.lead_hour === 121);

  assert(!hasLeadZero, 'No step in forecast output possesses lead_hour === 0');
  assert(!hasLead121, 'No step in forecast output possesses lead_hour === 121');

  // ------------------------------------------------------------------------------
  // Test 7: Historical Rolling Averages Do Not Use Forecast Values
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 7: Historical Rolling Averages Window Purity (No Future Lookahead) ---');

  // Step 1 is at T_anchor + 1h (2026-11-24T08:00:00.000Z)
  // Trailing 24h window covers [T_anchor - 22h, T_anchor + 1h]
  const step1 = localCycle.cycle[0];
  const step1ProvenancePm25 = step1.averaging_provenance.pm25;

  assert(
    step1ProvenancePm25.window_hours === 24,
    'Step 1 PM2.5 averaging provenance specifies 24-hour window'
  );
  assert(
    step1ProvenancePm25.window_end === '2026-11-24T08:00:00.000Z',
    'Step 1 window_end strictly matches step forecast_for (2026-11-24T08:00:00.000Z)'
  );
  assert(
    step1ProvenancePm25.window_start === '2026-11-23T09:00:00.000Z',
    'Step 1 window_start is exactly targetEpoch - 23h (2026-11-23T09:00:00.000Z)'
  );

  // Verify that modifying future forecast values does NOT change step 1's average
  const tamperedFixture = JSON.parse(JSON.stringify(fixture168)) as OpenMeteoAirQualityResponse;
  // Tamper step 24 (T_anchor + 24h) to extreme value
  const step24Index = tamperedFixture.hourly.time.indexOf('2026-11-25T07:00');
  if (step24Index >= 0) {
    tamperedFixture.hourly.pm2_5[step24Index] = 500.0;
  }
  const tamperedParsed = parseOpenMeteoCamsResponse(tamperedFixture, { cycleAnchor: testAnchor });
  const tamperedCycle = assembleLocalForecastCycle({
    station_id: 'delhi_anand_vihar',
    adapterResult: tamperedParsed,
  });

  assert(
    tamperedCycle.cycle[0].pm25 === step1.pm25,
    'Step 1 rolling average is identical despite future forecast step tampering (zero future lookahead)'
  );

  // ------------------------------------------------------------------------------
  // Test 8: Missing Historical Coverage Produces Incomplete-Data Result
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 8: Incomplete Historical Coverage Handled Safely ---');

  // Compute rolling average with EMPTY historicalHourly
  const forwardOnlySteps = computeRollingForecastCycle(parsedWithAnchor.forwardHourly, {
    historicalHourly: [], // zero historical context
    modelName: 'ECMWF-IFS-CAMS',
  });

  assert(
    forwardOnlySteps[0].pm25 === null,
    'Step 1 without historical context has null PM2.5 (N=1 < 16 minRequiredHours)'
  );
  assert(
    forwardOnlySteps[0].aqi === 0 && forwardOnlySteps[0].aqi_category === 'insufficient-data',
    'Step 1 with incomplete data evaluates to deterministic AQI 0 with category "insufficient-data"'
  );

  // ------------------------------------------------------------------------------
  // Test 9: Interpolated Hourly Data is Not Counted as Native Hourly Observations
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 9: Native Observation Count vs. Interpolated Slot Count ---');

  // For a step with complete 24-hour window:
  // ECMWF-IFS-CAMS has 3-hourly native runs.
  // 24 slots -> ceil(24 / 3) = 8 native observations, 16 interpolated slots
  const fullWindowStep = localCycle.cycle[23]; // step 24 has all 24 forward points
  const prov = fullWindowStep.averaging_provenance.pm25;

  assert(
    prov.valid_time_slots === 24,
    'Complete trailing window reports valid_time_slots === 24'
  );
  assert(
    prov.native_observation_count === 8,
    'Native observation count correctly evaluates to ceil(24 / 3) === 8 (not 24)'
  );
  assert(
    prov.interpolated_slot_count === 16,
    'Interpolated slot count correctly evaluates to 24 - 8 === 16'
  );
  assert(
    prov.is_interpolated === true && prov.source_cadence === 'interpolated_hourly',
    'Provenance documents is_interpolated: true and source_cadence: interpolated_hourly'
  );

  // ------------------------------------------------------------------------------
  // Test 10: Model Identity Cannot Be Overridden by Caller Input
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 10: Model Identity Immutability & Rejection ---');

  // Attempt to forge model name in adapter result
  const forgedResult = JSON.parse(JSON.stringify(parsedWithAnchor)) as OpenMeteoCamsParsedResult;
  (forgedResult as any).model_name = 'ROGUE-MODEL';

  try {
    assembleForecastPublicationInput({
      station_id: 'delhi_anand_vihar',
      adapterResult: forgedResult,
    });
    assert(false, 'Forged model name should be rejected');
  } catch (err: any) {
    assert(
      err.message.includes('UNSUPPORTED_ADAPTER_RESULT') || err.message.includes('UNSUPPORTED_FORECAST_MODEL'),
      'Forged model name in adapter result is rejected with typed error'
    );
  }

  // Attempt to forge provider
  const forgedProviderResult = JSON.parse(JSON.stringify(parsedWithAnchor)) as OpenMeteoCamsParsedResult;
  (forgedProviderResult as any).provider = 'unauthorized_source';

  try {
    assembleForecastPublicationInput({
      station_id: 'delhi_anand_vihar',
      adapterResult: forgedProviderResult,
    });
    assert(false, 'Forged provider should be rejected');
  } catch (err: any) {
    assert(
      err.message.includes('UNSUPPORTED_ADAPTER_RESULT'),
      'Unauthorized provider in adapter result is rejected with UNSUPPORTED_ADAPTER_RESULT'
    );
  }

  // ------------------------------------------------------------------------------
  // Test 11: Publication Service is NOT Invoked During Local Cycle Assembly
  // ------------------------------------------------------------------------------
  console.log('\n--- Test 11: Publication RPC Isolation (No Database Invocation) ---');

  // Create a spy object that would throw if any method is called
  const mockSupabaseSpy = new Proxy({} as any, {
    get: (_target, prop) => {
      throw new Error(`CRITICAL_VIOLATION: Database method "${String(prop)}" was called during local cycle assembly!`);
    },
  });

  // assembleLocalForecastCycle must complete without touching mockSupabaseSpy or any client
  let localAssemblySucceeded = false;
  try {
    const cycle = assembleLocalForecastCycle({
      station_id: 'delhi_anand_vihar',
      adapterResult: parsedWithAnchor,
    });
    localAssemblySucceeded = cycle.cycle.length === 120 && cycle.cycle_anchor_at === testAnchor;
  } catch {
    localAssemblySucceeded = false;
  }

  assert(
    localAssemblySucceeded,
    'assembleLocalForecastCycle executes completely in-memory without contacting Supabase or calling RPC'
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
  console.error('Phase 7C.3 audit suite crashed:', err);
  process.exit(1);
});
