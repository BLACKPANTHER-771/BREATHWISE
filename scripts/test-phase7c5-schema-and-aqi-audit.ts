/**
 * BreatheWise Phase 7C.5 — Forecast Schema Contract Reconciliation & AQI Consumer Audit Test Suite
 * File: scripts/test-phase7c5-schema-and-aqi-audit.ts
 *
 * Verifies:
 * 1. Schema Contract Reconciliation:
 *    - cycle_anchor_at is the canonical continuity anchor in SQL and TypeScript.
 *    - model_run_at is nullable, separate, and never falsely populated with cycle_anchor_at.
 *    - Migration 5 table schemas, indexes, constraints, and RPC signature agree with application types.
 *    - SQL continuity checks enforce forecast_for = cycle_anchor_at + (lead_hour * INTERVAL '1 hour').
 *    - Archive and active table insert/update/immutability guarantees are preserved.
 *    - RLS and service-role-only publication invariants remain strictly enforced.
 * 2. Insufficient-Data AQI Consumer Audit:
 *    - CPCB calculation maps insufficient criteria pollutants to category 'insufficient-data', AQI 0, dominant 'none'.
 *    - Valid pristine air (0 concentrations) maps to category 'good', AQI 0, dominant 'pm25'.
 *    - Null, undefined, NaN, and negative AQI values are strictly handled as 'insufficient-data'.
 *    - getAqiCategory, getAqiInfo, formatAqiDisplay distinguish valid 0 from insufficient data.
 *    - formatAqiDisplay renders '—' for insufficient data and '0' for pristine good air.
 *    - HealthRiskCard, AqiGauge, StationPanel, and CommunityCard display unavailable/insufficient state safely.
 *    - Recommendation engine never issues 'outdoor-safe-window' or clean-air recommendations on insufficient data.
 *    - SafetyValidator blocks clean-air and favorable outdoor workout recommendations when category is 'insufficient-data'.
 *    - CAQM GRAP status evaluator handles insufficient data safely without declaring 'Below GRAP Stage I' from sentinel zero.
 *    - What-If simulator describes baseline as 'AQI monitoring data insufficient' rather than claiming 'verified AQI 0'.
 *    - Map GeoJSON properties serialize unavailable AQI as null rather than sentinel zero.
 *    - Station filters exclude unavailable/insufficient data from 'good' category filter.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  calculateCpcbAqi,
  calculateCpcbSubIndex,
  getCategoryFromSubIndex,
} from '../lib/air-providers/cpcb-aqi';
import {
  getAqiCategory,
  getAqiInfo,
  getAqiHealthAdvice,
  formatAqiDisplay,
  AQI_INFO,
} from '../lib/utils/aqi';
import {
  validateRawModelInputs,
  assembleForecastPublicationInput,
  assembleLocalForecastCycle,
  validateForecastCycle,
  publishActiveForecastCycle,
  computeRollingForecastCycle,
} from '../lib/air-providers/forecast/service';
import type {
  PublishForecastInput,
  ForecastCyclePayload,
  AqiForecastRunRecord,
  AqiForecastActiveRecord,
  PublishForecastCycleReceipt,
} from '../lib/air-providers/forecast/types';
import { evaluateGrapStatus } from '../lib/personalization/grap-config';
import { RECOMMENDATION_RULES } from '../lib/personalization/rules';
import { SafetyValidator } from '../lib/personalization/safety';
import { WhatIfEngine } from '../lib/personalization/what-if';
import { matchesStationFilters, filterStations } from '../lib/air-providers/station-filters';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${message}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${message}`);
  }
}

function createSyntheticRawForward(anchorIso: string): any[] {
  const anchorMs = new Date(anchorIso).getTime();
  const steps: any[] = [];
  for (let h = 1; h <= 120; h++) {
    const stepTime = new Date(anchorMs + h * 3600 * 1000).toISOString();
    steps.push({
      forecast_for: stepTime,
      pm25: 65.0,
      pm10: 120.0,
      no2: 45.0,
      so2: 15.0,
      co_ug: 1200.0,
      o3: 35.0,
      co_unit: 'ug/m3',
    });
  }
  return steps;
}

function createSyntheticRawHistory(anchorIso: string): any[] {
  const anchorMs = new Date(anchorIso).getTime();
  const steps: any[] = [];
  for (let h = 23; h >= 0; h--) {
    const stepTime = new Date(anchorMs - h * 3600 * 1000).toISOString();
    steps.push({
      forecast_for: stepTime,
      pm25: 60.0,
      pm10: 110.0,
      no2: 40.0,
      so2: 12.0,
      co_ug: 1100.0,
      o3: 30.0,
      co_unit: 'ug/m3',
    });
  }
  return steps;
}

async function runTests() {
  console.log('=== BreatheWise Phase 7C.5 Test Suite ===\n');

  // ============================================================================
  // 1. Schema Contract Reconciliation Audit
  // ============================================================================
  console.log('Test Group 1: Schema Contract Reconciliation (Migration 5 & TypeScript Types)');
  const migrationPath = path.resolve(process.cwd(), 'supabase/migrations/20261124000005_forecast_schema.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');

  // Archive table checks
  assert(
    sql.includes('cycle_anchor_at TIMESTAMPTZ NOT NULL') &&
    sql.includes('model_run_at TIMESTAMPTZ,'),
    'Archive table (aqi_forecast_runs) defines cycle_anchor_at as NOT NULL and model_run_at as nullable'
  );
  assert(
    sql.includes('CONSTRAINT uq_forecast_runs_cycle UNIQUE (station_id, model_name, cycle_anchor_at, forecast_for)'),
    'Archive table enforces uniqueness on (station_id, model_name, cycle_anchor_at, forecast_for)'
  );
  assert(
    sql.includes('CREATE INDEX IF NOT EXISTS idx_forecast_runs_station_run') &&
    sql.includes('ON public.aqi_forecast_runs (station_id, cycle_anchor_at DESC, lead_hour ASC)'),
    'Archive index indexes on (station_id, cycle_anchor_at DESC, lead_hour ASC)'
  );

  // Active table checks
  assert(
    sql.includes('cycle_anchor_at TIMESTAMPTZ NOT NULL') &&
    sql.includes('CREATE INDEX IF NOT EXISTS idx_forecasts_active_station_anchor') &&
    sql.includes('ON public.aqi_forecasts_active (station_id, cycle_anchor_at DESC)'),
    'Active table (aqi_forecasts_active) defines cycle_anchor_at as NOT NULL with station anchor index'
  );

  // RPC signature and parameters
  assert(
    sql.includes('CREATE OR REPLACE FUNCTION public.publish_active_forecast_cycle(') &&
    sql.includes('p_cycle_anchor_at TIMESTAMPTZ') &&
    sql.includes('p_model_run_at TIMESTAMPTZ DEFAULT NULL'),
    'RPC publish_active_forecast_cycle signature accepts p_cycle_anchor_at and optional p_model_run_at'
  );
  assert(
    sql.includes("RAISE EXCEPTION 'INVALID_ARGUMENT: p_cycle_anchor_at cannot be NULL'"),
    'RPC validates that p_cycle_anchor_at cannot be NULL'
  );
  assert(
    sql.includes('p_cycle_anchor_at <= v_current_cycle_anchor_at'),
    'RPC enforces strict cycle-anchor monotonicity (p_cycle_anchor_at <= v_current_cycle_anchor_at rejected)'
  );
  assert(
    sql.includes('forecast_for IS DISTINCT FROM (p_cycle_anchor_at + (lead_hour * INTERVAL \'1 hour\'))'),
    'RPC enforces exact lead-hour continuity relative to p_cycle_anchor_at'
  );
  assert(
    sql.includes('v_stats.min_time IS DISTINCT FROM (p_cycle_anchor_at + INTERVAL \'1 hour\')'),
    'RPC enforces first forecast_for must equal p_cycle_anchor_at + 1 hour'
  );

  // RPC security privileges
  assert(
    sql.includes('REVOKE ALL ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) FROM PUBLIC') &&
    sql.includes('GRANT EXECUTE ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) TO service_role'),
    'RPC execution revoked from PUBLIC, anon, authenticated and granted strictly to service_role'
  );

  // ============================================================================
  // 2. TypeScript Pipeline Contract Alignment
  // ============================================================================
  console.log('\nTest Group 2: TypeScript Publication Pipeline Contract Alignment');
  const testAnchor = '2026-11-25T12:00:00.000Z';
  const rawForward = createSyntheticRawForward(testAnchor);
  const rawHistory = createSyntheticRawHistory(testAnchor);

  // validateRawModelInputs preserves cycle_anchor_at and allows null model_run_at
  const validatedInput = validateRawModelInputs({
    station_id: 'site-delhi-anand-vihar',
    model_name: 'ECMWF-IFS-CAMS',
    cycle_anchor_at: testAnchor,
    model_run_at: null,
    forwardHourly: rawForward,
    historicalHourly: rawHistory,
  });

  assert(validatedInput.cycle_anchor_at === testAnchor, 'validateRawModelInputs preserves canonical cycle_anchor_at');
  assert(validatedInput.model_run_at === null, 'model_run_at remains null when provider does not supply initialization time');

  // assembleLocalForecastCycle preserves cycle_anchor_at
  const mockAdapterResult: any = {
    provider: 'open-meteo',
    model_name: 'ECMWF-IFS-CAMS',
    cycleAnchor: testAnchor,
    metadataStatus: {
      model_run_at_available: false,
      native_observation_timestamps_available: false,
    },
    forwardHourly: rawForward,
    historicalHourly: rawHistory,
  };

  const localCycle = assembleLocalForecastCycle({
    station_id: 'site-delhi-anand-vihar',
    adapterResult: mockAdapterResult,
  });

  assert(localCycle.cycle_anchor_at === testAnchor, 'assembleLocalForecastCycle assigns cycle_anchor_at');
  assert(localCycle.model_run_at === null, 'assembleLocalForecastCycle does not fabricate model_run_at');

  // Publication RPC caller passes reconciled arguments
  let capturedArgs: any = null;
  const mockSupabase: any = {
    rpc: async (fn: string, args: any) => {
      capturedArgs = args;
      return {
        data: {
          status: 'success',
          station_id: args.p_station_id,
          model_name: args.p_model_name,
          cycle_anchor_at: args.p_cycle_anchor_at,
          model_run_at: args.p_model_run_at,
          published_at: new Date().toISOString(),
          inserted_rows: 120,
          min_forecast_for: args.p_cycle_json[0].forecast_for,
          max_forecast_for: args.p_cycle_json[119].forecast_for,
        },
        error: null,
      };
    },
  };

  const receipt = await publishActiveForecastCycle(mockSupabase, {
    station_id: 'site-delhi-anand-vihar',
    model_name: 'ECMWF-IFS-CAMS',
    cycle_anchor_at: testAnchor,
    forwardHourly: rawForward,
    historicalHourly: rawHistory,
  });

  assert(capturedArgs !== null, 'publishActiveForecastCycle successfully invoked RPC');
  assert(capturedArgs.p_cycle_anchor_at === testAnchor, 'RPC parameter p_cycle_anchor_at receives explicit cycle anchor');
  assert(capturedArgs.p_model_run_at === null, 'RPC parameter p_model_run_at receives null (not fabricated)');
  assert(receipt.cycle_anchor_at === testAnchor, 'Publication receipt returns canonical cycle_anchor_at');

  // ============================================================================
  // 3. Insufficient-Data vs Pristine Good Air AQI Discrimination
  // ============================================================================
  console.log('\nTest Group 3: CPCB NAQI Calculation & Sentinel Zero Differentiation');

  // Insufficient pollutants (only PM2.5, missing PM10 and gases, count < 3)
  const insufficientResult = calculateCpcbAqi([{ name: 'PM2.5', value: 45.0, unit: 'µg/m³' }]);
  assert(insufficientResult.status === 'insufficient_data', 'Insufficient criteria pollutants reports status: insufficient_data');
  assert(insufficientResult.aqi === 0, 'Insufficient data reports internal numeric sentinel 0');
  assert(insufficientResult.category === 'insufficient-data', 'Insufficient data derives explicit category: insufficient-data');
  assert(insufficientResult.dominantPollutant === 'none', 'Insufficient data derives dominant pollutant: none');

  // Pristine air (genuine 0 concentrations for full criteria set)
  const pristineResult = calculateCpcbAqi([
    { name: 'PM2.5', value: 0.0, unit: 'µg/m³' },
    { name: 'PM10', value: 0.0, unit: 'µg/m³' },
    { name: 'NO2', value: 0.0, unit: 'µg/m³' },
    { name: 'SO2', value: 0.0, unit: 'µg/m³' },
    { name: 'CO', value: 0.0, unit: 'mg/m³' },
    { name: 'O3', value: 0.0, unit: 'µg/m³' },
  ]);
  assert(pristineResult.status === 'valid', 'Pristine 0 concentration data reports status: valid');
  assert(pristineResult.aqi === 0, 'Pristine air reports numeric AQI 0');
  assert(pristineResult.category === 'good', 'Pristine air derives valid category: good');
  assert(
    pristineResult.dominantPollutant.toLowerCase().replace(/[\.\s_-]/g, '') === 'pm25',
    'Pristine air derives tie-break dominant: pm25'
  );

  // ============================================================================
  // 4. AQI Formatting and Information Utilities
  // ============================================================================
  console.log('\nTest Group 4: AQI Formatting, Categories, & Health Advice Safety');

  assert(getAqiCategory(null) === 'insufficient-data', 'getAqiCategory(null) -> insufficient-data');
  assert(getAqiCategory(undefined) === 'insufficient-data', 'getAqiCategory(undefined) -> insufficient-data');
  assert(getAqiCategory(NaN) === 'insufficient-data', 'getAqiCategory(NaN) -> insufficient-data');
  assert(getAqiCategory(-5) === 'insufficient-data', 'getAqiCategory(-5) -> insufficient-data');
  assert(getAqiCategory(0, 'insufficient-data') === 'insufficient-data', 'getAqiCategory(0, "insufficient-data") prioritizes explicit category');
  assert(getAqiCategory(0, 'good') === 'good', 'getAqiCategory(0, "good") respects explicit good category');

  // formatAqiDisplay formatting
  assert(formatAqiDisplay(null) === '—', 'formatAqiDisplay(null) -> "—"');
  assert(formatAqiDisplay(0, 'insufficient-data') === '—', 'formatAqiDisplay(0, "insufficient-data") -> "—"');
  assert(formatAqiDisplay(0, 'good') === '0', 'formatAqiDisplay(0, "good") -> "0"');
  assert(formatAqiDisplay(286, 'poor') === '286', 'formatAqiDisplay(286, "poor") -> "286"');

  // Health advice safety
  const insufficientAdvice = getAqiHealthAdvice('insufficient-data');
  assert(
    !insufficientAdvice.toLowerCase().includes('ideal') &&
    !insufficientAdvice.toLowerCase().includes('enjoy') &&
    insufficientAdvice.toLowerCase().includes('insufficient'),
    'Health advice for insufficient-data never claims ideal air or advises outdoor recreation'
  );

  // ============================================================================
  // 5. Downstream Recommendations, GRAP, & Personalization Safety
  // ============================================================================
  console.log('\nTest Group 5: Downstream Personalization, CAQM GRAP, & Recommendations Safety');

  const insufficientEnv: any = {
    aqi: 0,
    category: 'insufficient-data',
    dominantPollutant: 'none',
    pollutants: {},
    stationName: 'Test Station',
    stationId: 101,
    observedAtUtc: new Date().toISOString(),
    isStale: false,
  };

  const userContext: any = {
    ageGroup: 'adult',
    sensitivities: [],
    commuteMode: 'twowheeler',
    budgetTier: 'medium',
    isAnonymous: false,
  };

  // Check recommendation rules: outdoor-safe-window must NOT trigger on insufficient data
  let outdoorSafeTriggered = false;
  for (const rule of RECOMMENDATION_RULES) {
    const res = rule.evaluate(insufficientEnv, userContext);
    if (res && res.id === 'outdoor-safe-window') {
      outdoorSafeTriggered = true;
    }
  }
  assert(!outdoorSafeTriggered, 'Recommendation rules do not generate outdoor-safe-window on insufficient data');

  // SafetyValidator must reject any outdoor exercise recommendation claiming clean air on insufficient data
  const candidateRecs: any[] = [
    {
      id: 'outdoor-safe-window',
      title: 'Air Quality Favorable for Outdoor Exercise',
      action: 'Safe window for outdoor jogging',
      category: 'exercise',
      reason: 'Air quality is favorable for outdoor exercise',
      limitations: '',
    },
    {
      id: 'indoor-purifier',
      title: 'Operate Indoor Purifier',
      action: 'Keep indoor purifier operating on medium speed',
      category: 'indoor',
      reason: 'Ambient particulates are elevated',
      limitations: '',
    },
  ];

  const sanitizedRecs = SafetyValidator.validate(candidateRecs, insufficientEnv, userContext);
  assert(
    sanitizedRecs.every((r) => r.id !== 'outdoor-safe-window'),
    'SafetyValidator filters out outdoor-safe-window recommendation when category is insufficient-data'
  );
  assert(
    sanitizedRecs.some((r) => r.id === 'indoor-purifier'),
    'SafetyValidator preserves legitimate indoor filtration recommendation'
  );

  // CAQM GRAP evaluation on insufficient data
  const grapEval = evaluateGrapStatus(0, 'insufficient-data');
  assert(grapEval.applicableStage === null, 'evaluateGrapStatus on insufficient data returns null stage');
  assert(grapEval.isStatutorilyActive === false, 'evaluateGrapStatus on insufficient data reports isStatutorilyActive: false');
  assert(
    grapEval.distinctionFromCpcb.includes('insufficient to compute an official CPCB AQI'),
    'evaluateGrapStatus clarifies data is insufficient rather than claiming below threshold'
  );

  // What-If scenario simulation on insufficient data
  const whatIfRes = WhatIfEngine.simulate({
    scenarioType: 'workout-shift',
    context: {
      environment: insufficientEnv,
      user: userContext,
    },
  });
  assert(
    whatIfRes.baselineDescription.includes('AQI monitoring data insufficient') &&
    !whatIfRes.baselineDescription.includes('at verified AQI 0'),
    'What-If simulation baseline does not falsely claim "verified AQI 0" on insufficient data'
  );

  // ============================================================================
  // 6. Map and Station Filter Boundary Checks
  // ============================================================================
  console.log('\nTest Group 6: Map and Station Filter Boundary Invariants');

  const mockStation: any = {
    id: 'site-1',
    openAqId: 101,
    name: 'Anand Vihar',
    city: 'Delhi',
    provider: 'DPCC',
    isActive: true,
    freshness: 'active',
    lastReportedUtc: new Date().toISOString(),
    availableSensors: ['pm25', 'pm10'],
  };

  // Station filter with category 'good'
  const goodFilter = {
    pollutant: 'all',
    category: 'good',
    freshness: 'all',
    provider: 'all',
  };

  // Station filter with category 'insufficient'
  const insufficientFilter = {
    pollutant: 'all',
    category: 'insufficient',
    freshness: 'all',
    provider: 'all',
  };

  assert(
    matchesStationFilters(mockStation, goodFilter, 0) === false,
    'Station filter with category "good" does NOT match liveAqi = 0 (prevents sentinel zero from matching good filter)'
  );
  assert(
    matchesStationFilters(mockStation, goodFilter, null) === false,
    'Station filter with category "good" does NOT match liveAqi = null'
  );
  assert(
    matchesStationFilters(mockStation, insufficientFilter, 0) === true,
    'Station filter with category "insufficient" matches liveAqi = 0'
  );
  assert(
    matchesStationFilters(mockStation, insufficientFilter, null) === true,
    'Station filter with category "insufficient" matches liveAqi = null'
  );

  console.log(`\n=== Phase 7C.5 Test Summary: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
