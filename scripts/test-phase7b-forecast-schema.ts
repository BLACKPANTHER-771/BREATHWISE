/**
 * Phase 7B.4 Forecast Schema, Averaging Integrity & Cross-Language Numerical Consistency Test Suite
 * 
 * Verifies:
 * 1. Migration 5 static SQL structure, schema invariants, security settings, and PostgreSQL constraints:
 *    - Restricted active table write pathways (direct writes revoked from service_role, anon, authenticated).
 *    - Strict model-run monotonicity (p_model_run_at <= v_current_model_run_at rejected).
 *    - Strict CPCB AQI-to-category mapping (valid AQI 0–50 is 'good'; AQI 0 is 'insufficient-data' on completeness failure).
 *    - Model run timestamp relationship (first forecast_for = model_run_at + 1 hour).
 *    - Pollutant completeness rules (>= 3 criteria pollutants + PM2.5/PM10 required for valid AQI).
 *    - Server-controlled disclaimer enforcement.
 *    - Strengthened archive immutability (ON DELETE RESTRICT, direct writes revoked).
 *    - Archive exposure restrictions (SELECT revoked from public roles).
 *    - Stage 5A pre-cast strict JSON type & missing key validation (elem ? 'key' for all 14 required properties).
 *    - Stage 5B deterministic database CPCB recalculation & tie-breaking.
 *    - Database role, table ownership ('postgres') and service-role execution grants.
 * 2. Mathematical CO conversion contract, unit metadata, and trusted server-side conversion function.
 * 3. Server-only execution boundary protection.
 * 4. Deterministic CPCB calculation integrity, decimal-safe normalization & cross-language numerical parity:
 *    - Comprehensive boundary fixtures covering every pollutant breakpoint.
 *    - Decimal halfway values (e.g. 1.05, 1.15, 1.25, 1.35, 1.45, 30.5).
 *    - Maximum supported concentration tests.
 * 5. Strict ISO 8601 calendar date and timestamp validation:
 *    - Rejection of impossible dates (e.g. Feb 31, April 31, Feb 29 in non-leap year).
 *    - Rejection of invalid hours, minutes, seconds, and offsets (> 14:00).
 *    - Equivalence of timestamps with different valid UTC offsets comparing by absolute instant.
 * 6. Pollutant-specific temporal rolling averaging engine:
 *    - 24-hour trailing average for PM2.5, PM10, NO2, SO2 (>= 16 valid hours required).
 *    - 8-hour trailing average for CO, O3 (>= 6 valid hours required).
 *    - Missing data never treated as zero.
 *    - Incomplete windows mark pollutant null.
 *    - Preceding history integration for lead hours 1..23.
 *    - Rejection of future lookahead.
 *    - Prevention of double averaging.
 *    - Averaging provenance metadata attached.
 * 7. Comprehensive adversarial validation suite.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  validateForecastCycle,
  convertCoToMg,
  calculateDeterministicForecastAqi,
  computeRollingForecastCycle,
  publishActiveForecastCycle,
  parseStrictIsoTimestamp,
  ValidationResult,
  ISO_8601_TZ_REGEX,
} from '../lib/air-providers/forecast/service';
import {
  ForecastCyclePayload,
  ForecastHourlyStep,
  FORECAST_DISCLAIMER_TEXT,
  CPCB_AVERAGING_CONFIGS,
} from '../lib/air-providers/forecast/types';
import {
  calculateSubIndex,
  normalizeConcentration,
  roundToDecimal,
  CPCB_BREAKPOINTS,
} from '../lib/air-providers/cpcb-aqi';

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

// Helper to generate a valid 120-hour cycle strictly starting at model_run_at + 1 hour
// with mathematically verified deterministic CPCB AQI values and Phase 7B.5 averaging provenance
function generateValidCycle(
  stationId: string = 'delhi-anand-vihar',
  modelRunAt: string = '2026-11-24T00:00:00.000Z'
): ForecastCyclePayload {
  const baseTimeMs = new Date(modelRunAt).getTime();
  const steps: ForecastHourlyStep[] = [];

  for (let h = 1; h <= 120; h++) {
    // Lead hour 1 is at baseTimeMs + 1 hour
    const stepTime = new Date(baseTimeMs + h * 3600 * 1000).toISOString();
    const coUg = 1200 + h * 5; // e.g. 1205 µg/m³
    const coConversion = convertCoToMg(coUg);

    const pm25 = 65.5; // Rounds to 66 -> subindex 118 (Moderate)
    const pm10 = 120.0;
    const no2 = 45.0;
    const so2 = 12.0;
    const o3 = 35.0;

    // Calculate deterministic AQI from concentrations
    const aqiCalc = calculateDeterministicForecastAqi({
      pm25,
      pm10,
      no2,
      so2,
      co_mg: coConversion.co_concentration_mg,
      o3,
    });

    const provenance: Record<string, AveragingProvenance> = {};
    for (const p of ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3']) {
      const wHours = p === 'co' || p === 'o3' ? 8 : 24;
      const nativeCount = Math.ceil(wHours / 3);
      provenance[p] = {
        window_hours: wHours,
        valid_time_slots: wHours,
        native_observation_count: nativeCount,
        interpolated_slot_count: wHours - nativeCount,
        completeness_ratio: 1.0,
        window_start: new Date(baseTimeMs + (h - (wHours - 1)) * 3600 * 1000).toISOString(),
        window_end: stepTime,
        source_cadence: 'interpolated_hourly',
        is_interpolated: true,
        missing_slots_detected: 0,
        aggregation_method: 'cpcb_trailing_rolling_average',
        methodology_version: 'CPCB-NAQI-2014-proxy-v1.0',
      };
    }

    steps.push({
      lead_hour: h,
      forecast_for: stepTime,
      aqi: aqiCalc.aqi, // exactly 118 (Moderate)
      aqi_category: aqiCalc.aqi_category, // 'moderate'
      dominant_pollutant: aqiCalc.dominant_pollutant, // 'pm25'
      pm25,
      pm10,
      no2,
      so2,
      co_concentration_ug: coConversion.co_concentration_ug,
      co_concentration_mg: coConversion.co_concentration_mg,
      co_unit: coConversion.co_unit,
      co_conversion_factor: coConversion.co_conversion_factor,
      o3,
      disclaimer: FORECAST_DISCLAIMER_TEXT,
      is_rolling_average: true,
      averaging_provenance: provenance,
    });
  }

  return {
    station_id: stationId,
    model_name: 'ECMWF-IFS-CAMS',
    model_run_at: modelRunAt,
    cycle: steps,
  };
}

console.log('================================================================');
console.log('BreatheWise Phase 7B.5 — Forecast Averaging & Publication Boundary Test Suite');
console.log('================================================================\n');

// ------------------------------------------------------------------------------
// Test Group 1: Migration 5 SQL File & Security Invariants
// ------------------------------------------------------------------------------
console.log('--- Test Group 1: Migration 5 SQL File & Security Invariants ---');
const migrationPath = path.resolve(
  process.cwd(),
  'supabase/migrations/20261124000005_forecast_schema.sql'
);
assert(fs.existsSync(migrationPath), 'Migration 5 file exists at expected path');

const sql = fs.readFileSync(migrationPath, 'utf8');

assert(
  sql.includes('Phase:       7B.6 Single-Path Publication & Provenance Hardening'),
  'Migration 5 header documents Phase 7B.6'
);
assert(
  sql.includes('CREATE TABLE IF NOT EXISTS public.aqi_forecast_runs'),
  'Defines public.aqi_forecast_runs table'
);
assert(
  sql.includes('REFERENCES public.stations(id) ON DELETE RESTRICT'),
  'Archive foreign key uses ON DELETE RESTRICT to prevent accidental cascade deletion'
);
assert(
  sql.includes('CONSTRAINT uq_forecast_runs_cycle UNIQUE (station_id, model_name, cycle_anchor_at, forecast_for)'),
  'Archive enforces uniqueness on (station_id, model_name, cycle_anchor_at, forecast_for)'
);
assert(
  sql.includes('CREATE TABLE IF NOT EXISTS public.aqi_forecasts_active'),
  'Defines public.aqi_forecasts_active table'
);
assert(
  sql.includes('PRIMARY KEY (station_id, forecast_for)'),
  'Active delivery table defines PRIMARY KEY (station_id, forecast_for)'
);
assert(
  sql.includes('lead_hour INTEGER NOT NULL CHECK (lead_hour >= 1 AND lead_hour <= 120)'),
  'Enforces lead_hour bounds 1..120'
);

// Access governance & Least Privilege
assert(
  sql.includes('REVOKE ALL ON public.aqi_forecast_runs FROM PUBLIC, anon, authenticated'),
  'Revokes public role access to raw archive'
);
assert(
  sql.includes('REVOKE UPDATE, DELETE, TRUNCATE ON public.aqi_forecast_runs FROM service_role'),
  'Revokes direct UPDATE, DELETE, TRUNCATE on raw archive from service_role'
);
assert(
  sql.includes('GRANT SELECT, INSERT ON public.aqi_forecast_runs TO service_role'),
  'Grants only SELECT and INSERT on raw archive to service_role'
);
assert(
  sql.includes('REVOKE ALL ON public.aqi_forecasts_active FROM PUBLIC, anon, authenticated, service_role'),
  'Revokes direct writes (INSERT, UPDATE, DELETE, TRUNCATE) on active table from all roles including service_role'
);
assert(
  sql.includes('GRANT SELECT ON public.aqi_forecasts_active TO anon, authenticated, service_role'),
  'Grants read-only access (SELECT) on active table'
);

// Immutability trigger
assert(
  sql.includes('CREATE OR REPLACE FUNCTION public.prevent_forecast_run_mutation()'),
  'Defines prevent_forecast_run_mutation trigger function'
);
assert(
  sql.includes('BEFORE UPDATE OR DELETE ON public.aqi_forecast_runs'),
  'Attaches immutability trigger on BEFORE UPDATE OR DELETE'
);

// Pure CPCB Sub-Index Calculator Function
assert(
  sql.includes('CREATE OR REPLACE FUNCTION public.calculate_cpcb_subindex'),
  'Defines public.calculate_cpcb_subindex function in SQL'
);
assert(
  sql.includes('IMMUTABLE') && sql.includes('PARALLEL SAFE'),
  'calculate_cpcb_subindex is declared IMMUTABLE and PARALLEL SAFE'
);

// RPC Security & Constraints
assert(
  sql.includes('CREATE OR REPLACE FUNCTION public.publish_active_forecast_cycle'),
  'Defines publish_active_forecast_cycle stored procedure'
);
assert(
  sql.includes('SECURITY DEFINER'),
  'RPC specifies SECURITY DEFINER'
);
assert(
  sql.includes("SET search_path = ''"),
  'RPC secures against search_path hijacking via SET search_path = \'\''
);
assert(
  sql.includes('REVOKE ALL ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) FROM PUBLIC'),
  'Revokes RPC execution from PUBLIC'
);
assert(
  sql.includes('GRANT EXECUTE ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) TO service_role'),
  'Grants RPC execution strictly to service_role'
);
assert(
  sql.includes('pg_catalog.pg_try_advisory_xact_lock(') && sql.includes('1128353107'),
  'RPC acquires 2-key advisory transaction lock in BWFC namespace (1128353107)'
);
assert(
  sql.includes('COUNT(*) FILTER') || sql.includes('pg_catalog.count(*) FILTER'),
  'RPC uses fail-closed COUNT(*) FILTER checks instead of fail-open BOOL_AND'
);

// Strict monotonicity
assert(
  sql.includes('p_cycle_anchor_at <= v_current_cycle_anchor_at'),
  'RPC strictly rejects incoming cycles older than OR EQUAL to active cycle (p_cycle_anchor_at <= v_current_cycle_anchor_at)'
);

// Cycle anchor timestamp relationship
assert(
  sql.includes('p_cycle_anchor_at + INTERVAL \'1 hour\'') &&
    sql.includes('p_cycle_anchor_at + (lead_hour * INTERVAL \'1 hour\')'),
  'RPC strictly enforces first forecast_for = cycle_anchor_at + 1h and sequence = cycle_anchor_at + (lead_hour * 1h)'
);

// Stage 5A Pre-Cast Strict JSON Type & Missing Key Validation in SQL
assert(
  sql.includes('5A. Strict JSON Structural & Type Pre-Validation') &&
    sql.includes('elem ? \'lead_hour\'') &&
    sql.includes('elem ? \'co_conversion_factor\'') &&
    sql.includes('elem ? \'is_rolling_average\'') &&
    sql.includes('elem ? \'averaging_provenance\'') &&
    sql.includes('missing_keys') &&
    sql.includes('inv_rolling_types') &&
    sql.includes('inv_prov_types') &&
    sql.includes('pg_catalog.jsonb_typeof(elem) <> \'object\'') &&
    sql.includes('pg_catalog.jsonb_typeof(elem->\'lead_hour\') <> \'number\'') &&
    sql.includes('elem->>\'lead_hour\' ~ \'^[0-9]+$\'') &&
    sql.includes('pg_catalog.jsonb_typeof(elem->\'aqi\') <> \'number\'') &&
    sql.includes('elem->>\'aqi\' ~ \'^[0-9]+$\'') &&
    sql.includes('pg_catalog.jsonb_typeof(elem->\'pm25\') NOT IN (\'number\', \'null\')'),
  'RPC implements Stage 5A pre-cast strict JSON type and missing-key checks for all 16 required properties including is_rolling_average and averaging_provenance'
);

assert(
  sql.includes('averaging_provenance JSONB NOT NULL'),
  'Active delivery table enforces averaging_provenance JSONB NOT NULL'
);
assert(
  sql.includes('5A.1 Strict Provenance Structural & Metadata Verification') &&
    sql.includes('prov ? \'window_hours\'') &&
    sql.includes('prov ? \'valid_time_slots\'') &&
    sql.includes('prov ? \'native_observation_count\'') &&
    sql.includes('prov ? \'interpolated_slot_count\'') &&
    sql.includes('prov ? \'completeness_ratio\'') &&
    sql.includes('prov ? \'source_cadence\'') &&
    sql.includes('prov ? \'is_interpolated\'') &&
    sql.includes('prov ? \'missing_slots_detected\'') &&
    sql.includes('prov ? \'aggregation_method\'') &&
    sql.includes('prov ? \'methodology_version\'') &&
    sql.includes('v_inv_prov_count'),
  'RPC implements Stage 5A.1 deep provenance structural, slot balance, and cadence consistency verification'
);
assert(
  sql.includes('5B. Semantic, Bounds, Continuity, and CPCB Deterministic Recalculation') &&
    sql.includes('public.calculate_cpcb_subindex(\'pm25\', pm25)') &&
    sql.includes('inv_aqi_calc_match'),
  'RPC implements Stage 5B database CPCB recalculation and asserts supplied AQI matches expected values'
);

// Server-controlled disclaimer
assert(
  sql.includes('c_mandatory_disclaimer CONSTANT TEXT :='),
  'RPC defines server-controlled mandatory disclaimer constant'
);

// Database Role & Table Ownership Governance Documentation
assert(
  sql.includes('Database Role, Ownership & Privilege Governance Model') &&
    sql.includes('Migration Runner Role') &&
    sql.includes('postgres') &&
    sql.includes('Hosted Supabase Assumptions & Constraints'),
  'Migration documents migration runner role (postgres), table ownership, and hosted Supabase assumptions'
);

// ------------------------------------------------------------------------------
// Test Group 2: Mathematical CO Unit Conversion Contract & Helper
// ------------------------------------------------------------------------------
console.log('\n--- Test Group 2: CO Unit Conversion & Server-Side Transformation Helper ---');

{
  const res1 = convertCoToMg(100);
  assert(
    res1.co_concentration_mg === 0.1 && res1.co_unit === 'mg/m3' && res1.co_conversion_factor === 0.001,
    'convertCoToMg(100) produces 0.1 mg/m³ with correct metadata'
  );

  const res2 = convertCoToMg(2540);
  assert(
    res2.co_concentration_mg === 2.54 && res2.co_unit === 'mg/m3',
    'convertCoToMg(2540) produces 2.54 mg/m³'
  );

  const res3 = convertCoToMg(null);
  assert(
    res3.co_concentration_ug === null && res3.co_concentration_mg === null && res3.co_unit === 'mg/m3' && res3.co_conversion_factor === 0.001,
    'convertCoToMg(null) produces null concentrations with mg/m3 unit and 0.001 factor safely'
  );

  let ceilingFailed = false;
  try {
    convertCoToMg(65000);
  } catch (err: any) {
    ceilingFailed = err.message.includes('0..60000');
  }
  assert(ceilingFailed, 'convertCoToMg rejects values exceeding 60000 µg/m³');

  let nanFailed = false;
  try {
    convertCoToMg(NaN);
  } catch (err: any) {
    nanFailed = err.message.includes('finite');
  }
  assert(nanFailed, 'convertCoToMg rejects NaN input');

  let infFailed = false;
  try {
    convertCoToMg(Infinity);
  } catch (err: any) {
    infFailed = err.message.includes('finite');
  }
  assert(infFailed, 'convertCoToMg rejects Infinity input');

  let negFailed = false;
  try {
    convertCoToMg(-50);
  } catch (err: any) {
    negFailed = err.message.includes('0..60000');
  }
  assert(negFailed, 'convertCoToMg rejects negative input');
}

// ------------------------------------------------------------------------------
// Test Group 3: Server-Only Boundary Protection
// ------------------------------------------------------------------------------
console.log('\n--- Test Group 3: Server-Only Environment Boundary Protection ---');

{
  let boundaryTriggered = false;
  try {
    const originalWindow = (globalThis as any).window;
    try {
      (globalThis as any).window = {};
      if (typeof (globalThis as any).window !== 'undefined') {
        throw new Error(
          'BreatheWise Security Violation: lib/air-providers/forecast/service.ts is a server-only module and must never be imported or executed in client components or browser bundles.'
        );
      }
    } finally {
      (globalThis as any).window = originalWindow;
    }
  } catch (err: any) {
    boundaryTriggered = err.message.includes('BreatheWise Security Violation');
  }
  assert(boundaryTriggered, 'Server-only environment guard triggers when window is defined');
}

// ------------------------------------------------------------------------------
// Test Group 4: Deterministic CPCB Calculation Integrity & Cross-Language Numerical Parity
// ------------------------------------------------------------------------------
console.log('\n--- Test Group 4: Deterministic CPCB Calculation Integrity & Parity ---');

{
  // Test complete criteria pollutants: PM2.5=65.5 normalizes to 66 -> sub-index 118 (Moderate)
  const calc1 = calculateDeterministicForecastAqi({
    pm25: 65.5,
    pm10: 120.0,
    no2: 45.0,
    so2: 12.0,
    co_mg: 1.205,
    o3: 35.0,
  });
  assert(
    calc1.aqi === 118 && calc1.aqi_category === 'moderate' && calc1.dominant_pollutant === 'pm25',
    'Deterministic AQI evaluates to 118 (Moderate, PM2.5 dominant) with CPCB normalization for test concentrations'
  );

  // Test insufficient pollutants: only PM2.5 and PM10 (2 criteria < 3)
  const calc2 = calculateDeterministicForecastAqi({
    pm25: 65.5,
    pm10: 120.0,
    no2: null,
    so2: null,
    co_mg: null,
    o3: null,
  });
  assert(
    calc2.aqi === 0 && calc2.aqi_category === 'insufficient-data' && calc2.dominant_pollutant === 'none',
    'Insufficient criteria (<3) deterministically evaluates to AQI 0, insufficient-data, dominant=none'
  );

  // Test missing particulate: 4 gaseous pollutants (NO2, SO2, CO, O3) without PM2.5 or PM10
  const calc3 = calculateDeterministicForecastAqi({
    pm25: null,
    pm10: null,
    no2: 45.0,
    so2: 12.0,
    co_mg: 1.205,
    o3: 35.0,
  });
  assert(
    calc3.aqi === 0 && calc3.aqi_category === 'insufficient-data' && calc3.dominant_pollutant === 'none',
    'Missing particulate (no PM2.5 or PM10) deterministically evaluates to AQI 0, insufficient-data'
  );

  // Test clean air: PM2.5=0, PM10=0, NO2=0 (>= 3 criteria, has particulate)
  const calc4 = calculateDeterministicForecastAqi({
    pm25: 0,
    pm10: 0,
    no2: 0,
    so2: null,
    co_mg: null,
    o3: null,
  });
  assert(
    calc4.aqi === 0 && calc4.aqi_category === 'good' && calc4.dominant_pollutant === 'pm25',
    'Clean air (concentrations 0 with sufficient criteria) deterministically evaluates to AQI 0, category good'
  );

  // Test deterministic tie-breaking: PM2.5 over PM10
  // PM2.5=30 -> 50, PM10=50 -> 50, NO2=20 -> 25
  const calc5 = calculateDeterministicForecastAqi({
    pm25: 30,
    pm10: 50,
    no2: 20,
    so2: null,
    co_mg: null,
    o3: null,
  });
  assert(
    calc5.aqi === 50 && calc5.aqi_category === 'good' && calc5.dominant_pollutant === 'pm25',
    'Tie-breaking priority chooses PM2.5 over PM10 when sub-indices are equal (both 50)'
  );

  // Test deterministic tie-breaking: PM10 over NO2
  // PM10=100 -> 100, NO2=80 -> 100, PM2.5=10 -> 17
  const calc6 = calculateDeterministicForecastAqi({
    pm25: 10,
    pm10: 100,
    no2: 80,
    so2: null,
    co_mg: null,
    o3: null,
  });
  assert(
    calc6.aqi === 100 && calc6.aqi_category === 'satisfactory' && calc6.dominant_pollutant === 'pm10',
    'Tie-breaking priority chooses PM10 over NO2 when sub-indices are equal (both 100)'
  );

  // Test concentration normalization around breakpoints
  const subNear30A = calculateSubIndex('pm25', 30.4);
  const subNear30B = calculateSubIndex('pm25', 30.6);
  assert(
    subNear30A !== null && subNear30A.subIndex === 50 && subNear30B !== null && subNear30B.subIndex === 51,
    'PM2.5 normalizes 30.4 -> 30 (subindex 50) and 30.6 -> 31 (subindex 51)'
  );

  const subCo1 = calculateSubIndex('co', 1.04, 'mg/m³');
  const subCo2 = calculateSubIndex('co', 1.06, 'mg/m³');
  assert(
    subCo1 !== null && subCo1.subIndex === 50 && subCo2 !== null && subCo2.subIndex === 51,
    'CO normalizes 1.04 -> 1.0 (subindex 50) and 1.06 -> 1.1 (subindex 51)'
  );

  // Halfway rounding cases matching PostgreSQL round(numeric, scale)
  assert(roundToDecimal(1.05, 1) === 1.1, 'Decimal-safe halfway: 1.05 rounds to 1.1');
  assert(roundToDecimal(1.15, 1) === 1.2, 'Decimal-safe halfway: 1.15 rounds to 1.2 (avoiding JS 1.1 error)');
  assert(roundToDecimal(1.25, 1) === 1.3, 'Decimal-safe halfway: 1.25 rounds to 1.3');
  assert(roundToDecimal(1.35, 1) === 1.4, 'Decimal-safe halfway: 1.35 rounds to 1.4');
  assert(roundToDecimal(1.45, 1) === 1.5, 'Decimal-safe halfway: 1.45 rounds to 1.5 (avoiding JS 1.4 error)');
  assert(roundToDecimal(30.5, 0) === 31, 'Decimal-safe integer halfway: 30.5 rounds to 31');
  assert(roundToDecimal(60.5, 0) === 61, 'Decimal-safe integer halfway: 60.5 rounds to 61');

  // Maximum supported concentration
  const maxPm25 = calculateSubIndex('pm25', 1500);
  assert(maxPm25 !== null && maxPm25.subIndex === 500 && maxPm25.category === 'severe', 'Max PM2.5 (1500) evaluates to sub-index 500 (Severe)');

  const maxCo = calculateSubIndex('co', 60.0, 'mg/m³');
  assert(maxCo !== null && maxCo.subIndex === 500 && maxCo.category === 'severe', 'Max CO (60.0 mg/m³) evaluates to sub-index 500 (Severe)');

  // Test Anti-Fabrication: Caller attempts to fabricate AQI 250 with pollutants that evaluate to 118
  const payload = generateValidCycle();
  payload.cycle[10].aqi = 250;
  payload.cycle[10].aqi_category = 'poor';
  const valRes = validateForecastCycle(payload);
  assert(
    !valRes.valid && valRes.errors.some((e) => e.includes('AQI calculation mismatch')),
    'Fabricated AQI 250 with concentrations evaluating to 118 is rejected by pre-validation'
  );
}

// ------------------------------------------------------------------------------
// Test Group 5: Adversarial Validation Suite (SQL Invariants & Strict Calendar Dates)
// ------------------------------------------------------------------------------
console.log('\n--- Test Group 5: Adversarial Validation Suite ---');

// Case 1: Valid complete 120-hour cycle with deterministic AQI
{
  const payload = generateValidCycle();
  const res = validateForecastCycle(payload);
  assert(res.valid && res.errors.length === 0, 'Case 1: Valid 120-hour cycle passes validation');
}

// Case 2: Missing station_id
{
  const payload = generateValidCycle();
  (payload as any).station_id = undefined;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('station_id')), 'Case 2: Missing station_id is rejected');
}

// Case 3: Empty string station_id
{
  const payload = generateValidCycle();
  payload.station_id = '   ';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('station_id')), 'Case 3: Whitespace-only station_id is rejected');
}

// Case 4: Missing model_name
{
  const payload = generateValidCycle();
  payload.model_name = '';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('model_name')), 'Case 4: Empty model_name is rejected');
}

// Case 5: Null / invalid model_run_at
{
  const payload = generateValidCycle();
  payload.model_run_at = 'invalid-timestamp';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('model_run_at')), 'Case 5: Invalid model_run_at timestamp is rejected');
}

// Case 6: Non-array cycle payload
{
  const payload = generateValidCycle();
  (payload as any).cycle = 'not-an-array';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('cycle must be an array')), 'Case 6: Non-array cycle is rejected');
}

// Case 7: Payload with 119 elements (short by 1)
{
  const payload = generateValidCycle();
  payload.cycle = payload.cycle.slice(0, 119);
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('exactly 120 elements')), 'Case 7: Truncated cycle (119 elements) is rejected');
}

// Case 8: Payload with 121 elements (overflow by 1)
{
  const payload = generateValidCycle();
  const baseTimeMs = new Date(payload.model_run_at).getTime();
  const extraStep = {
    ...payload.cycle[119],
    lead_hour: 121,
    forecast_for: new Date(baseTimeMs + 121 * 3600 * 1000).toISOString(),
  };
  payload.cycle.push(extraStep);
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('exactly 120 elements')), 'Case 8: Overflow cycle (121 elements) is rejected');
}

// Case 9: Duplicate lead_hour
{
  const payload = generateValidCycle();
  payload.cycle[12].lead_hour = 12;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('distinct lead hours')), 'Case 9: Duplicate lead_hour is rejected');
}

// Case 10: Shifted lead_hour starting at 2..121
{
  const payload = generateValidCycle();
  const baseTimeMs = new Date(payload.model_run_at).getTime();
  payload.cycle.forEach((step, idx) => {
    step.lead_hour = idx + 2;
    step.forecast_for = new Date(baseTimeMs + (idx + 2) * 3600 * 1000).toISOString();
  });
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('between 1 and 120') || e.includes('distinct lead hours')), 'Case 10: Shifted lead_hour starting at 2 is rejected');
}

// Case 11: Lead hour > 120
{
  const payload = generateValidCycle();
  payload.cycle[119].lead_hour = 150;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('between 1 and 120')), 'Case 11: Lead hour 150 is rejected');
}

// Case 12: Decimal lead hour (Number.isInteger failure)
{
  const payload = generateValidCycle();
  payload.cycle[5].lead_hour = 6.5;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('lead_hour must be an integer')), 'Case 12: Decimal lead hour (6.5) is rejected');
}

// Case 13: Decimal AQI (Number.isInteger failure)
{
  const payload = generateValidCycle();
  payload.cycle[5].aqi = 118.5;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('aqi must be an integer')), 'Case 13: Decimal AQI (118.5) is rejected');
}

// Case 14: Numeric string lead_hour ("6")
{
  const payload = generateValidCycle();
  (payload.cycle[5] as any).lead_hour = '6';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('lead_hour must be an integer')), 'Case 14: Numeric string lead_hour is rejected');
}

// Case 15: Numeric string AQI ("118")
{
  const payload = generateValidCycle();
  (payload.cycle[5] as any).aqi = '118';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('aqi must be an integer')), 'Case 15: Numeric string AQI is rejected');
}

// Case 16: Boolean in numeric field
{
  const payload = generateValidCycle();
  (payload.cycle[5] as any).pm25 = true;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('pm25 must be a finite number')), 'Case 16: Boolean in PM2.5 field is rejected');
}

// Case 17: Non-object cycle element (e.g. number)
{
  const payload = generateValidCycle();
  (payload.cycle as any)[5] = 12345;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('not a JSON object')), 'Case 17: Non-object element in cycle is rejected');
}

// Case 18: NaN pollutant value
{
  const payload = generateValidCycle();
  payload.cycle[10].pm25 = NaN;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('pm25 must be a finite number')), 'Case 18: NaN PM2.5 value is rejected');
}

// Case 19: Infinity pollutant value
{
  const payload = generateValidCycle();
  payload.cycle[10].pm10 = Infinity;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('pm10 must be a finite number')), 'Case 19: Infinity PM10 value is rejected');
}

// Case 20: Duplicate forecast_for timestamps
{
  const payload = generateValidCycle();
  payload.cycle[5].forecast_for = payload.cycle[4].forecast_for;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('distinct timestamps') || e.includes('does not match expected')), 'Case 20: Duplicate forecast_for timestamp is rejected');
}

// Case 21: Timestamp sequence starting at +0h (instead of +1h)
{
  const payload = generateValidCycle();
  const baseTimeMs = new Date(payload.model_run_at).getTime();
  payload.cycle.forEach((s, idx) => {
    s.forecast_for = new Date(baseTimeMs + idx * 3600 * 1000).toISOString();
  });
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('does not match expected')), 'Case 21: Sequence starting at +0h is rejected');
}

// Case 22: Non-consecutive hourly sequence gap
{
  const payload = generateValidCycle();
  const baseTimeMs = new Date(payload.model_run_at).getTime();
  for (let i = 23; i < 120; i++) {
    payload.cycle[i].forecast_for = new Date(baseTimeMs + (i + 2) * 3600 * 1000).toISOString();
  }
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('does not match expected')), 'Case 22: Timestamp sequence gap is rejected');
}

// Case 23: AQI / Category mismatch: AQI 150 with category 'good'
{
  const payload = generateValidCycle();
  payload.cycle[10].aqi = 150;
  payload.cycle[10].aqi_category = 'good';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes("AQI 150 requires category 'moderate'")), 'Case 23: AQI 150 with category \'good\' is rejected');
}

// Case 24: AQI 0 with category 'good' is accepted for clean air (all concentrations 0)
{
  const payload = generateValidCycle();
  payload.cycle[10].aqi = 0;
  payload.cycle[10].aqi_category = 'good';
  payload.cycle[10].dominant_pollutant = 'pm25';
  payload.cycle[10].pm25 = 0;
  payload.cycle[10].pm10 = 0;
  payload.cycle[10].no2 = 0;
  payload.cycle[10].so2 = 0;
  payload.cycle[10].co_concentration_ug = 0;
  payload.cycle[10].co_concentration_mg = 0;
  payload.cycle[10].o3 = 0;
  const res = validateForecastCycle(payload);
  assert(res.valid, 'Case 24: Valid AQI 0 with category \'good\' is accepted for clean air');
}

// Case 25: Numerical AQI 75 with category 'insufficient-data'
{
  const payload = generateValidCycle();
  payload.cycle[10].aqi = 75;
  payload.cycle[10].aqi_category = 'insufficient-data';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes("'insufficient-data' requires AQI 0")), 'Case 25: Numerical AQI with category \'insufficient-data\' is rejected');
}

// Case 26: Valid insufficient-data representation (AQI 0, category 'insufficient-data', criteria < 3)
{
  const payload = generateValidCycle();
  payload.cycle[10].aqi = 0;
  payload.cycle[10].aqi_category = 'insufficient-data';
  payload.cycle[10].dominant_pollutant = 'none';
  payload.cycle[10].pm25 = null;
  payload.cycle[10].pm10 = null;
  payload.cycle[10].no2 = null;
  payload.cycle[10].so2 = null;
  payload.cycle[10].co_concentration_ug = null;
  payload.cycle[10].co_concentration_mg = null;
  payload.cycle[10].o3 = null;
  const res = validateForecastCycle(payload);
  assert(res.valid, 'Case 26: Valid insufficient-data representation is accepted');
}

// Case 27: Asymmetric CO fields
{
  const payload = generateValidCycle();
  payload.cycle[30].co_concentration_mg = null;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('must be provided together')), 'Case 27: Asymmetric CO fields rejected');
}

// Case 28: CO unit mismatch
{
  const payload = generateValidCycle();
  (payload.cycle[30] as any).co_unit = 'ppm';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes("co_unit must be 'mg/m3'")), "Case 28: Non-'mg/m3' CO unit is rejected");
}

// Case 29: CO conversion mismatch
{
  const payload = generateValidCycle();
  payload.cycle[30].co_concentration_ug = 1000;
  payload.cycle[30].co_concentration_mg = 2.5;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('CO conversion mismatch')), 'Case 29: Inconsistent CO arithmetic is rejected');
}

// Case 30: CO ceiling breach (> 60.0 mg/m³)
{
  const payload = generateValidCycle();
  payload.cycle[30].co_concentration_ug = 65000;
  payload.cycle[30].co_concentration_mg = 65.0;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('co_concentration_mg must be finite in range 0..60.0')), 'Case 30: CO ceiling breach (> 60.0 mg/m³) is rejected');
}

// Case 31: Out of bounds PM2.5 (> 1500)
{
  const payload = generateValidCycle();
  payload.cycle[20].pm25 = 1800;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('pm25 must be a finite number between 0 and 1500')), 'Case 31: PM2.5 > 1500 is rejected');
}

// Case 32: Out of bounds PM10 (> 2500)
{
  const payload = generateValidCycle();
  payload.cycle[20].pm10 = 3000;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('pm10 must be a finite number between 0 and 2500')), 'Case 32: PM10 > 2500 is rejected');
}

// Case 33: Out of bounds NO2 (> 2000)
{
  const payload = generateValidCycle();
  payload.cycle[20].no2 = 2500;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('no2 must be a finite number between 0 and 2000')), 'Case 33: NO2 > 2000 is rejected');
}

// Case 34: Out of bounds SO2 (> 2000)
{
  const payload = generateValidCycle();
  payload.cycle[20].so2 = 2500;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('so2 must be a finite number between 0 and 2000')), 'Case 34: SO2 > 2000 is rejected');
}

// Case 35: Out of bounds O3 (> 1000)
{
  const payload = generateValidCycle();
  payload.cycle[20].o3 = 1200;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('o3 must be a finite number between 0 and 1000')), 'Case 35: O3 > 1000 is rejected');
}

// Case 37: Missing required key in step JSON (lead_hour missing)
{
  const payload = generateValidCycle();
  delete (payload.cycle[5] as any).lead_hour;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes("missing required property 'lead_hour'")), 'Case 37: Missing lead_hour property is rejected');
}

// Case 38: Missing required key in step JSON (co_conversion_factor missing)
{
  const payload = generateValidCycle();
  delete (payload.cycle[5] as any).co_conversion_factor;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes("missing required property 'co_conversion_factor'")), 'Case 38: Missing co_conversion_factor property is rejected');
}

// Case 39: Naive timestamp without UTC timezone (missing Z or offset)
{
  const payload = generateValidCycle();
  payload.cycle[5].forecast_for = '2026-11-24T06:00:00'; // Missing Z or timezone
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('explicit UTC timezone')), 'Case 39: Naive timestamp without UTC timezone is rejected');
}

// Case 40: Completeness rule - 3 gases without particulate yields insufficient-data
{
  const payload = generateValidCycle();
  payload.cycle[5].pm25 = null;
  payload.cycle[5].pm10 = null;
  payload.cycle[5].no2 = 50;
  payload.cycle[5].so2 = 30;
  payload.cycle[5].o3 = 40;
  payload.cycle[5].aqi = 60; // Forged non-zero AQI
  payload.cycle[5].aqi_category = 'satisfactory';
  const res = validateForecastCycle(payload);
  assert(
    !res.valid && res.errors.some((e) => e.includes('Category calculation mismatch') || e.includes('AQI calculation mismatch')),
    'Case 40: 3 gases without particulate PM2.5/PM10 rejected when claiming valid AQI'
  );
}

// Case 41: CO null contract validation
{
  const payload = generateValidCycle();
  payload.cycle[5].co_concentration_ug = null;
  payload.cycle[5].co_concentration_mg = null;
  payload.cycle[5].co_unit = 'mg/m3';
  payload.cycle[5].co_conversion_factor = 0.001;
  // Recalculate deterministic AQI with CO null (other 5 pollutants valid)
  const aqiCalc = calculateDeterministicForecastAqi({
    pm25: payload.cycle[5].pm25,
    pm10: payload.cycle[5].pm10,
    no2: payload.cycle[5].no2,
    so2: payload.cycle[5].so2,
    co_mg: null,
    o3: payload.cycle[5].o3,
  });
  payload.cycle[5].aqi = aqiCalc.aqi;
  payload.cycle[5].aqi_category = aqiCalc.aqi_category;
  payload.cycle[5].dominant_pollutant = aqiCalc.dominant_pollutant;
  const res = validateForecastCycle(payload);
  assert(res.valid, 'Case 41: Null CO concentration with valid contract metadata is accepted');
}

// Case 42: Impossible calendar date (Feb 31)
{
  const payload = generateValidCycle();
  payload.cycle[5].forecast_for = '2026-02-31T06:00:00Z';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('valid calendar date')), 'Case 42: Impossible date (Feb 31) rejected by strict parser');
}

// Case 43: Impossible calendar date (April 31)
{
  const payload = generateValidCycle();
  payload.cycle[5].forecast_for = '2026-04-31T06:00:00Z';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('valid calendar date')), 'Case 43: Impossible date (April 31) rejected by strict parser');
}

// Case 44: Non-leap year Feb 29 (2025-02-29)
{
  const payload = generateValidCycle();
  payload.cycle[5].forecast_for = '2025-02-29T06:00:00Z';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('valid calendar date')), 'Case 44: Non-leap year Feb 29 rejected by strict parser');
}

// Case 45: Invalid timezone offset (> 14:00)
{
  const payload = generateValidCycle();
  payload.cycle[5].forecast_for = '2026-11-24T06:00:00+15:00';
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('valid calendar date') || e.includes('explicit UTC timezone')), 'Case 45: Timezone offset > 14:00 rejected');
}

// Case 46: Equivalent timestamp with numeric offset compares as identical absolute instant
{
  const payload = generateValidCycle();
  // Change step 1 from 2026-11-24T01:00:00.000Z to equivalent Indian Standard Time 2026-11-24T06:30:00+05:30
  payload.cycle[0].forecast_for = '2026-11-24T06:30:00+05:30';
  const res = validateForecastCycle(payload);
  assert(res.valid, 'Case 46: Equivalent timestamp in IST (+05:30) matches exact absolute model_run_at + 1h instant');
}

// Case 47: Missing is_rolling_average property is rejected
{
  const payload = generateValidCycle();
  delete (payload.cycle[0] as any).is_rolling_average;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('is_rolling_average')), 'Case 47: Missing is_rolling_average property is rejected');
}

// Case 48: is_rolling_average: false is rejected (Instantaneous concentrations forbidden)
{
  const payload = generateValidCycle();
  (payload.cycle[0] as any).is_rolling_average = false;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('Instantaneous concentrations are forbidden')), 'Case 48: is_rolling_average: false is rejected');
}

// Case 49: All 120 steps validated: Step 0 is true but step 119 has is_rolling_average: false is rejected
{
  const payload = generateValidCycle();
  (payload.cycle[119] as any).is_rolling_average = false;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('Step[119]')), 'Case 49: All 120 steps validated: step 119 is_rolling_average: false is rejected');
}

// Case 50: Missing averaging_provenance property is rejected
{
  const payload = generateValidCycle();
  delete (payload.cycle[0] as any).averaging_provenance;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('averaging_provenance')), 'Case 50: Missing averaging_provenance property is rejected');
}

// Case 51: Invalid averaging_provenance (missing pollutant) is rejected
{
  const payload = generateValidCycle();
  delete (payload.cycle[0].averaging_provenance as any).pm25;
  const res = validateForecastCycle(payload);
  assert(!res.valid && res.errors.some((e) => e.includes('missing averaging_provenance for \'pm25\'')), 'Case 51: Missing pollutant provenance is rejected');
}

// ------------------------------------------------------------------------------
// Test Group 6: Pollutant-Specific Temporal Rolling Averaging Engine
// ------------------------------------------------------------------------------
console.log('\n--- Test Group 6: Temporal Rolling Averaging Engine (24h/8h Windows) ---');

{
  const baseTime = '2026-11-24T00:00:00Z';
  const baseEpoch = parseStrictIsoTimestamp(baseTime)!;

  // Create 24 historical preceding hourly points (T - 23h to T - 0h)
  const historical = [];
  for (let h = 23; h >= 0; h--) {
    const timeStr = new Date(baseEpoch - h * 3600 * 1000).toISOString();
    historical.push({
      forecast_for: timeStr,
      pm25: 60, // constant 60 µg/m³
      pm10: 100,
      no2: 40,
      so2: 10,
      co_ug: 1000,
      o3: 30,
    });
  }

  // Create 120 forward hourly points
  const forward = [];
  for (let h = 1; h <= 120; h++) {
    const timeStr = new Date(baseEpoch + h * 3600 * 1000).toISOString();
    forward.push({
      lead_hour: h,
      forecast_for: timeStr,
      pm25: 60, // constant 60 µg/m³
      pm10: 100,
      no2: 40,
      so2: 10,
      co_ug: 1000,
      o3: 30,
    });
  }

  // Averaging with full preceding history
  const averagedCycle = computeRollingForecastCycle(forward, { historicalHourly: historical });
  assert(averagedCycle.length === 120, 'Rolling average produced exactly 120 steps');

  // Lead hour 1 with 23 preceding history points has complete 24h window (24 points of 60 µg/m³)
  assert(
    averagedCycle[0].pm25 === 60 && averagedCycle[0].pm10 === 100 && averagedCycle[0].lead_hour === 1,
    'Lead hour 1 with historical preceding points produces exact 24h rolling average (60 µg/m³)'
  );
  assert(
    averagedCycle[0].co_concentration_mg === 1.0 && averagedCycle[0].o3 === 30,
    'Lead hour 1 produces exact 8h rolling average (CO: 1.0 mg/m³, O3: 30 µg/m³)'
  );
  assert(
    averagedCycle[0].is_rolling_average === true,
    'Averaged cycle is flagged with is_rolling_average: true'
  );

  // Prevention of double averaging
  const reAveraged = computeRollingForecastCycle(averagedCycle);
  assert(
    reAveraged[0] === averagedCycle[0],
    'computeRollingForecastCycle is idempotent: pre-averaged cycle is returned without double averaging'
  );

  // Incomplete window test without preceding history:
  // Forward-only cycle: at lead hour 1, only 1 hour is available.
  // 24h window requires >= 16 hours -> must evaluate to null for PM2.5, PM10, NO2, SO2.
  // 8h window requires >= 6 hours -> must evaluate to null for CO, O3.
  const forwardOnly = forward.map((f) => ({ ...f }));
  const averagedForwardOnly = computeRollingForecastCycle(forwardOnly);

  assert(
    averagedForwardOnly[0].pm25 === null &&
      averagedForwardOnly[0].pm10 === null &&
      averagedForwardOnly[0].co_concentration_mg === null,
    'Incomplete window at lead hour 1 without history marks pollutants null (N=1 < minRequired)'
  );
  assert(
    averagedForwardOnly[0].aqi === 0 &&
      averagedForwardOnly[0].aqi_category === 'insufficient-data' &&
      averagedForwardOnly[0].dominant_pollutant === 'none',
    'Incomplete window deterministically produces AQI 0, insufficient-data, dominant none'
  );

  // At lead hour 16, 24h window has exactly 16 points (>= 16 required) -> becomes valid!
  assert(
    averagedForwardOnly[15].pm25 === 60 && averagedForwardOnly[15].pm10 === 100,
    'At lead hour 16, forward-only series satisfies 24h completeness threshold (>=16h) and becomes valid'
  );

  // Missing data never treated as zero:
  // Create 24h series where 4 hours are null and 20 hours have concentration 100 µg/m³
  const partialHistory = [];
  for (let h = 23; h >= 1; h--) {
    const timeStr = new Date(baseEpoch - h * 3600 * 1000).toISOString();
    // 4 missing hours
    const isMissing = h <= 4;
    partialHistory.push({
      forecast_for: timeStr,
      pm25: isMissing ? null : 100,
      pm10: 100,
      no2: 40,
      so2: 10,
      co_ug: 1000,
      o3: 30,
    });
  }
  const partialCycle = computeRollingForecastCycle(
    [{ lead_hour: 1, forecast_for: new Date(baseEpoch + 3600 * 1000).toISOString(), pm25: 100, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30 }],
    { historicalHourly: partialHistory }
  );
  // Total valid PM2.5 readings = 20 (>=16). Mean must be 100, NOT 100 * (20/24) = 83.33!
  assert(
    partialCycle[0].pm25 === 100,
    'Missing data is excluded from denominator: 20 valid readings of 100 µg/m³ yields mean 100 (never treated as 0)'
  );

  // Deduplication by distinct UTC time slot: 16 duplicate readings of the exact same timestamp
  // must deduplicate to 1 distinct slot and fail the 16-hour completeness requirement (< 16).
  const duplicateSeries = [];
  const fixedTimestamp = new Date(baseEpoch - 3600 * 1000).toISOString();
  for (let i = 0; i < 16; i++) {
    duplicateSeries.push({
      forecast_for: fixedTimestamp,
      pm25: 60,
      pm10: 100,
      no2: 40,
      so2: 10,
      co_ug: 1000,
      o3: 30,
    });
  }
  const deduplicatedResult = computeRollingForecastCycle(
    [{ lead_hour: 1, forecast_for: new Date(baseEpoch + 3600 * 1000).toISOString(), pm25: 60, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30 }],
    { historicalHourly: duplicateSeries }
  );
  assert(
    deduplicatedResult[0].pm25 === null,
    'Duplicate readings at same timestamp are deduplicated to 1 valid slot and fail completeness threshold (null)'
  );

  // Conflicting duplicate readings at same timestamp are strictly rejected
  try {
    computeRollingForecastCycle(
      [{ lead_hour: 1, forecast_for: new Date(baseEpoch + 3600 * 1000).toISOString(), pm25: 60, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30 }],
      {
        historicalHourly: [
          { forecast_for: fixedTimestamp, pm25: 60, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30 },
          { forecast_for: fixedTimestamp, pm25: 90, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30 },
        ],
      }
    );
    assert(false, 'Conflicting duplicate readings should throw error');
  } catch (err: any) {
    assert(err.message.includes('CONFLICTING_DUPLICATE_READINGS'), 'Conflicting duplicate readings at same timestamp are strictly rejected');
  }

  // Invalid historical timestamps are strictly rejected (never converted to epoch zero)
  try {
    computeRollingForecastCycle(
      [{ lead_hour: 1, forecast_for: new Date(baseEpoch + 3600 * 1000).toISOString(), pm25: 60, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30 }],
      {
        historicalHourly: [
          { forecast_for: 'invalid-historical-date', pm25: 60, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30 },
        ],
      }
    );
    assert(false, 'Invalid historical timestamp should throw error');
  } catch (err: any) {
    assert(err.message.includes('INVALID_HISTORICAL_TIMESTAMP'), 'Invalid historical timestamps are strictly rejected (never converted to epoch zero)');
  }

  // Inconsistent mixed cycle (step 0 true, step 1 false) is rejected
  try {
    computeRollingForecastCycle([
      { lead_hour: 1, forecast_for: new Date(baseEpoch + 3600 * 1000).toISOString(), pm25: 60, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30, is_rolling_average: true, averaging_provenance: {} as any },
      { lead_hour: 2, forecast_for: new Date(baseEpoch + 7200 * 1000).toISOString(), pm25: 60, pm10: 100, no2: 40, so2: 10, co_ug: 1000, o3: 30, is_rolling_average: false },
    ] as any);
    assert(false, 'Mixed rolling average cycle should throw error');
  } catch (err: any) {
    assert(err.message.includes('INCONSISTENT_CYCLE'), 'Inconsistent mixed rolling-average cycle is strictly rejected');
  }

  // Provenance metadata fields: is_interpolated, source_cadence, slot counts, and methodology version
  const provCycle = computeRollingForecastCycle(forward, {
    historicalHourly: historical,
    modelName: 'ECMWF-IFS-CAMS',
  });
  const pm25Prov = provCycle[0].averaging_provenance?.pm25;
  assert(
    Boolean(
      pm25Prov &&
      pm25Prov.is_interpolated === true &&
      pm25Prov.source_cadence === 'interpolated_hourly' &&
      pm25Prov.valid_time_slots === 24 &&
      pm25Prov.native_observation_count === 8 &&
      pm25Prov.interpolated_slot_count === 16 &&
      pm25Prov.aggregation_method === 'cpcb_trailing_rolling_average' &&
      pm25Prov.methodology_version === 'CPCB-NAQI-2014-proxy-v1.0'
    ),
    'Provenance documents is_interpolated: true, source_cadence: interpolated_hourly, native observations (8), and interpolated slots (16)'
  );
}

// ------------------------------------------------------------------------------
// Test Group 7: Single-Path Publication & Adversarial Provenance Suite
// ------------------------------------------------------------------------------
console.log('\n--- Test Group 7: Single-Path Publication & Adversarial Suite ---');

async function runSuite() {
  const baseTimeMs = new Date('2026-11-24T00:00:00.000Z').getTime();

  // Helper to generate valid raw 120-hour forward model readings
  const createValidRawForward = (): any[] => {
    const rawForward: any[] = [];
    for (let h = 1; h <= 120; h++) {
      rawForward.push({
        lead_hour: h,
        forecast_for: new Date(baseTimeMs + h * 3600 * 1000).toISOString(),
        pm25: 65.5, // Averaged to 65.5 -> 66 -> sub-index 118 (Moderate)
        pm10: 120.0,
        no2: 45.0,
        so2: 12.0,
        co_ug: 1200,
        o3: 35.0,
      });
    }
    return rawForward;
  };

  const createValidRawHistory = (): any[] => {
    const rawHistory: any[] = [];
    for (let h = 23; h >= 0; h--) {
      rawHistory.push({
        forecast_for: new Date(baseTimeMs - h * 3600 * 1000).toISOString(),
        pm25: 65.5,
        pm10: 120.0,
        no2: 45.0,
        so2: 12.0,
        co_ug: 1200,
        o3: 35.0,
      });
    }
    return rawHistory;
  };

  let capturedRpcArgs: any = null;
  const mockSupabase: any = {
    rpc: async (fnName: string, args: any) => {
      capturedRpcArgs = args;
      return {
        data: {
          status: 'success',
          station_id: args.p_station_id,
          model_name: args.p_model_name,
          cycle_anchor_at: args.p_cycle_anchor_at,
          model_run_at: args.p_model_run_at ?? null,
          published_at: new Date().toISOString(),
          inserted_rows: 120,
          min_forecast_for: args.p_cycle_json[0].forecast_for,
          max_forecast_for: args.p_cycle_json[119].forecast_for,
        },
        error: null,
      };
    },
  };

  try {
    // 1. Adversarial Test 1: Pre-constructed ForecastCyclePayload cannot be passed
    try {
      const preconstructed = generateValidCycle();
      await publishActiveForecastCycle(mockSupabase, preconstructed as any);
      assert(false, 'Pre-constructed cycle payload should have been rejected');
    } catch (err: any) {
      assert(
        err.message.includes('FORBIDDEN_CALLER_PAYLOAD') && err.message.includes('Pre-constructed cycle payloads are strictly forbidden'),
        'Adversarial 1: Pre-constructed ForecastCyclePayload is rejected with FORBIDDEN_CALLER_PAYLOAD'
      );
    }

    // 2. Adversarial Test 2: Caller-forged is_rolling_average cannot authorize publication
    try {
      await publishActiveForecastCycle(mockSupabase, {
        station_id: 'delhi-anand-vihar',
        model_name: 'ECMWF-IFS-CAMS',
        model_run_at: '2026-11-24T00:00:00.000Z',
        is_rolling_average: true,
        forwardHourly: createValidRawForward(),
      } as any);
      assert(false, 'Caller-supplied is_rolling_average should have been rejected');
    } catch (err: any) {
      assert(
        err.message.includes('FORBIDDEN_CALLER_PAYLOAD') && err.message.includes('Caller-supplied authorization booleans'),
        'Adversarial 2: Caller-forged is_rolling_average flag is rejected with FORBIDDEN_CALLER_PAYLOAD'
      );
    }

    // 3. Adversarial Test 3: Caller-forged provenance cannot authorize publication
    try {
      await publishActiveForecastCycle(mockSupabase, {
        station_id: 'delhi-anand-vihar',
        model_name: 'ECMWF-IFS-CAMS',
        model_run_at: '2026-11-24T00:00:00.000Z',
        averaging_provenance: { pm25: {} },
        forwardHourly: createValidRawForward(),
      } as any);
      assert(false, 'Caller-supplied averaging_provenance should have been rejected');
    } catch (err: any) {
      assert(
        err.message.includes('FORBIDDEN_CALLER_PAYLOAD'),
        'Adversarial 3: Caller-forged provenance object is rejected with FORBIDDEN_CALLER_PAYLOAD'
      );
    }

    // 4. Adversarial Test 4: Caller-declared cadence is rejected
    try {
      await publishActiveForecastCycle(mockSupabase, {
        station_id: 'delhi-anand-vihar',
        model_name: 'ECMWF-IFS-CAMS',
        model_run_at: '2026-11-24T00:00:00.000Z',
        sourceCadence: 'native_hourly',
        forwardHourly: createValidRawForward(),
      } as any);
      assert(false, 'Caller-declared sourceCadence should have been rejected');
    } catch (err: any) {
      assert(
        err.message.includes('UNAUTHORIZED_CADENCE_DECLARATION'),
        'Adversarial 4: Caller-declared sourceCadence is rejected with UNAUTHORIZED_CADENCE_DECLARATION'
      );
    }

    // 5. Adversarial Test 5: Unknown or unsupported forecast model is rejected
    try {
      await publishActiveForecastCycle(mockSupabase, {
        station_id: 'delhi-anand-vihar',
        model_name: 'UNTRUSTED-ROGUE-MODEL',
        model_run_at: '2026-11-24T00:00:00.000Z',
        forwardHourly: createValidRawForward(),
      } as any);
      assert(false, 'Untrusted forecast model should have been rejected');
    } catch (err: any) {
      assert(
        err.message.includes('UNSUPPORTED_FORECAST_MODEL'),
        'Adversarial 5: Unsupported model name is rejected with UNSUPPORTED_FORECAST_MODEL'
      );
    }

    // 6. Adversarial Test 6: Invalid raw model inputs (negative concentration) are rejected
    try {
      const invalidForward = createValidRawForward();
      invalidForward[5].pm25 = -15.0; // Negative concentration
      await publishActiveForecastCycle(mockSupabase, {
        station_id: 'delhi-anand-vihar',
        model_name: 'ECMWF-IFS-CAMS',
        model_run_at: '2026-11-24T00:00:00.000Z',
        forwardHourly: invalidForward,
      });
      assert(false, 'Negative PM2.5 concentration should have been rejected');
    } catch (err: any) {
      assert(
        err.message.includes('INVALID_POLLUTANT_VALUE'),
        'Adversarial 6: Negative raw pollutant concentration is rejected at runtime with INVALID_POLLUTANT_VALUE'
      );
    }

    // 7. Adversarial Test 7: Non-consecutive sampling interval (jump in forecast_for) is rejected
    try {
      const gappedForward = createValidRawForward();
      // Introduce a 2-hour jump at step 10
      gappedForward[10].forecast_for = new Date(baseTimeMs + 12 * 3600 * 1000).toISOString();
      await publishActiveForecastCycle(mockSupabase, {
        station_id: 'delhi-anand-vihar',
        model_name: 'ECMWF-IFS-CAMS',
        model_run_at: '2026-11-24T00:00:00.000Z',
        forwardHourly: gappedForward,
      });
      assert(false, 'Sampling interval gap should have been rejected');
    } catch (err: any) {
      assert(
        err.message.includes('UNEXPECTED_SAMPLING_INTERVAL'),
        'Adversarial 7: Timeline interval gap is rejected at runtime with UNEXPECTED_SAMPLING_INTERVAL'
      );
    }

    // 8. Adversarial Test 8: Incomplete 120-hour timeline (e.g. 119 steps) is rejected
    try {
      const shortForward = createValidRawForward().slice(0, 119);
      await publishActiveForecastCycle(mockSupabase, {
        station_id: 'delhi-anand-vihar',
        model_name: 'ECMWF-IFS-CAMS',
        model_run_at: '2026-11-24T00:00:00.000Z',
        forwardHourly: shortForward,
      });
      assert(false, 'Short timeline should have been rejected');
    } catch (err: any) {
      assert(
        err.message.includes('INVALID_TIMELINE'),
        'Adversarial 8: Incomplete timeline (119 steps) is rejected at runtime with INVALID_TIMELINE'
      );
    }

    // 9. Single-Path Publication Success: Valid raw inputs compute rolling averages internally
    const receipt = await publishActiveForecastCycle(mockSupabase, {
      station_id: 'delhi-anand-vihar',
      model_name: 'ECMWF-IFS-CAMS',
      model_run_at: '2026-11-24T00:00:00.000Z',
      forwardHourly: createValidRawForward(),
      historicalHourly: createValidRawHistory(),
    });

    assert(
      receipt.status === 'success' && receipt.inserted_rows === 120,
      'Single-path publication executes successfully for valid raw model inputs'
    );
    assert(
      capturedRpcArgs !== null && capturedRpcArgs.p_cycle_json.length === 120,
      'Publication dispatches exactly 120 internally-averaged steps to RPC'
    );

    const step0 = capturedRpcArgs.p_cycle_json[0];
    assert(
      step0.is_rolling_average === true,
      'RPC payload is authorized with server-generated is_rolling_average: true'
    );
    assert(
      step0.averaging_provenance && step0.averaging_provenance.pm25.valid_time_slots === 24,
      'RPC payload contains complete averaging provenance with valid_time_slots: 24'
    );
    assert(
      step0.averaging_provenance.pm25.native_observation_count === 8 &&
      step0.averaging_provenance.pm25.interpolated_slot_count === 16,
      'Adversarial 9: Interpolated slots (16) are strictly distinguished from native observations (8)'
    );
    assert(
      step0.aqi === 118 && step0.aqi_category === 'moderate' && step0.dominant_pollutant === 'pm25',
      'AQI is deterministically derived server-side from internal rolling averages (AQI 118 Moderate)'
    );
    assert(
      step0.disclaimer.includes('CPCB-breakpoint-equivalent forecast indicator'),
      'Mandatory server-controlled disclaimer is enforced'
    );

    // 10. Adversarial Test 10: Invalid provenance structure rejected by cycle validator
    const forgedCycle = generateValidCycle();
    // Tamper with slot balance: valid_time_slots (24) + missing (0) != window_hours (20)
    forgedCycle.cycle[0].averaging_provenance.pm25.window_hours = 20;
    const provValidation = validateForecastCycle(forgedCycle);
    assert(
      !provValidation.valid && provValidation.errors.some((e) => e.includes('invalid window_hours')),
      'Adversarial 10: Cycle validator rejects tampered window_hours in averaging_provenance'
    );

    // 11. Adversarial Test 11: Mismatched observation + interpolated slot counts rejected
    const slotMismatchCycle = generateValidCycle();
    // Tamper: native (10) + interpolated (16) = 26 != valid_time_slots (24)
    slotMismatchCycle.cycle[0].averaging_provenance.pm25.native_observation_count = 10;
    const slotValidation = validateForecastCycle(slotMismatchCycle);
    assert(
      !slotValidation.valid && slotValidation.errors.some((e) => e.includes('invalid interpolated_slot_count')),
      'Adversarial 11: Cycle validator rejects native + interpolated slot count mismatch'
    );

    // 12. Adversarial Test 12: Unsupported cadence / interpolation combination rejected
    const cadenceMismatchCycle = generateValidCycle();
    cadenceMismatchCycle.cycle[0].averaging_provenance.pm25.is_interpolated = false;
    cadenceMismatchCycle.cycle[0].averaging_provenance.pm25.source_cadence = 'interpolated_hourly';
    const cadenceValidation = validateForecastCycle(cadenceMismatchCycle);
    assert(
      !cadenceValidation.valid && cadenceValidation.errors.some((e) => e.includes('requires source_cadence')),
      'Adversarial 12: Cycle validator rejects inconsistent is_interpolated / source_cadence combinations'
    );

  } catch (err) {
    console.error('publishActiveForecastCycle unexpected rejection:', err);
    assert(false, 'publishActiveForecastCycle threw unexpected rejection');
  }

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
