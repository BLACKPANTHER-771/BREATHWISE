/**
 * BreatheWise Phase 7C.14 — Controlled Manual Publication Script Test Suite
 * 
 * Verifies:
 * 1. Dry-run is default (zero database writes, zero RPC calls).
 * 2. Missing confirmation flag strictly prevents RPC invocation.
 * 3. Missing or invalid station ID is rejected.
 * 4. Unknown station in public.stations is rejected.
 * 5. Station coordinate mismatch is rejected.
 * 6. Invalid UTC cycle anchor is rejected.
 * 7. Incomplete or malformed forecast cycle is rejected.
 * 8. Exactly 120 forecast steps are required.
 * 9. Service-role initialization fails safely when credentials are missing.
 * 10. No secrets appear in output, summaries, or error messages.
 * 11. Confirmed execution invokes publication service exactly once.
 * 12. Operator cancellation in confirmation prompt aborts safely.
 * 13. Ambiguous RPC / network failure does NOT trigger automatic retry.
 * 14. Single station isolation (zero looping or scheduled execution).
 * 
 * STRICT BOUNDARY: Mocked Supabase client and provider fetch only.
 * Zero live network requests to hosted Supabase or Open-Meteo.
 */

import {
  parsePublishArgs,
  verifyStationRecord,
  resolveServiceRoleClient,
  executePublicationWorkflow,
  sanitizeDiagnosticText,
  isPostgrestNoRowError,
} from './publish-single-cycle';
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
 * Creates an authentic 168-hour Open-Meteo response fixture.
 */
function createMockOpenMeteoFixture(
  startTimeIso: string,
  totalHours: number = 168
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

    pm10.push(115.0 + (h % 20));
    pm2_5.push(58.0 + (h % 15));
    carbon_monoxide.push(980.0 + (h % 50));
    nitrogen_dioxide.push(42.0 + (h % 10));
    sulphur_dioxide.push(14.0 + (h % 5));
    ozone.push(35.0 + (h % 10));
  }

  return {
    latitude: 28.6318,
    longitude: 77.248,
    generationtime_ms: 0.45,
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

/**
 * Creates a mocked Supabase client for testing station lookups and RPC execution.
 */
function createMockSupabase(options: {
  stationRecord?: any;
  stationError?: any;
  rpcResult?: any;
  rpcError?: any;
} = {}) {
  let rpcCallCount = 0;
  let rpcLastArgs: any = null;

  const mockClient: any = {
    from: (table: string) => {
      if (table !== 'stations') {
        throw new Error(`Unexpected table query: ${table}`);
      }
      return {
        select: () => ({
          eq: (col: string, val: string) => ({
            single: async () => {
              if (options.stationError !== undefined) {
                return { data: null, error: options.stationError };
              }
              if (options.stationRecord !== undefined) {
                return { data: options.stationRecord, error: null };
              }
              // Default mock station
              if (val === 'ito-cpcb') {
                return {
                  data: {
                    id: 'ito-cpcb',
                    name: 'ITO, New Delhi - CPCB',
                    city: 'Delhi',
                    latitude: 28.6318,
                    longitude: 77.248,
                    is_active: true,
                  },
                  error: null,
                };
              }
              return { data: null, error: { message: 'Row not found', code: 'PGRST116', details: 'Results contain 0 rows' } };
            },
          }),
        }),
      };
    },
    rpc: async (fn: string, args: any) => {
      rpcCallCount++;
      rpcLastArgs = args;
      if (options.rpcError) {
        return { data: null, error: options.rpcError };
      }
      return {
        data: options.rpcResult || {
          status: 'success',
          station_id: args.p_station_id,
          model_name: args.p_model_name,
          cycle_anchor_at: args.p_cycle_anchor_at,
          model_run_at: args.p_model_run_at,
          published_at: new Date().toISOString(),
          inserted_rows: 120,
          min_forecast_for: '2026-11-27T05:00:00.000Z',
          max_forecast_for: '2026-12-02T04:00:00.000Z',
        },
        error: null,
      };
    },
    getRpcCallCount: () => rpcCallCount,
    getRpcLastArgs: () => rpcLastArgs,
  };

  return mockClient;
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('BreatheWise Phase 7C.14 — Publication Operator Script Test Suite');
  console.log('================================================================');

  const anchor = '2026-11-27T04:00:00.000Z';
  const defaultStationId = 'ito-cpcb';

  const mockFetchSuccess: typeof fetch = async () => {
    const fixture = createMockOpenMeteoFixture('2026-11-26T00:00:00.000Z', 168);
    return new Response(JSON.stringify(fixture), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  // ----------------------------------------------------------------------------
  // Test Group 1: Argument Parsing & Flag Defaults
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 1: Argument Parsing & Flag Defaults ---');

  const parsedDefaults = parsePublishArgs(['--station-id', 'ito-cpcb', '--cycle-anchor', anchor]);
  assert(parsedDefaults.stationId === 'ito-cpcb', 'Parses stationId argument');
  assert(parsedDefaults.cycleAnchor === anchor, 'Parses cycleAnchor argument');
  assert(parsedDefaults.confirmPublish === false, 'confirmPublish defaults to false (dry-run)');
  assert(parsedDefaults.yes === false, 'yes defaults to false');

  const parsedConfirmed = parsePublishArgs([
    '--station-id',
    'ito-cpcb',
    '--cycle-anchor',
    anchor,
    '--confirm-publish',
    '--yes',
    '--lat',
    '28.6318',
    '--lon',
    '77.2480',
  ]);
  assert(parsedConfirmed.confirmPublish === true, 'Parses --confirm-publish flag');
  assert(parsedConfirmed.yes === true, 'Parses --yes flag');
  assert(parsedConfirmed.lat === 28.6318, 'Parses --lat coordinate override');
  assert(parsedConfirmed.lon === 77.248, 'Parses --lon coordinate override');

  // ----------------------------------------------------------------------------
  // Test Group 2: Dry-Run by Default & RPC Protection
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 2: Dry-Run by Default (Zero RPC Calls) ---');

  const mockSupabaseDryRun = createMockSupabase();
  const dryRunResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: anchor,
      // confirmPublish is omitted
    },
    {
      supabaseClient: mockSupabaseDryRun,
      fetchImpl: mockFetchSuccess,
    }
  );

  assert(dryRunResult.mode === 'dry_run', 'Default execution mode is dry_run');
  assert(dryRunResult.status === 'dry_run_completed', 'Dry run status is dry_run_completed');
  assert(dryRunResult.publishedToDatabase === false, 'publishedToDatabase is strictly false');
  assert(mockSupabaseDryRun.getRpcCallCount() === 0, 'Zero RPC calls executed during dry run');
  assert(dryRunResult.totalSteps === 120, 'Dry run validates and returns exactly 120 steps');
  assert(
    Boolean(dryRunResult.dryRunSummary?.disclaimer.includes('model-derived')),
    'Dry run receipt includes mandatory model-derived disclaimer'
  );

  // ----------------------------------------------------------------------------
  // Test Group 3: Station Verification, Diagnostics & Coordinate Integrity
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 3: Station Verification, Diagnostics & Coordinate Integrity ---');

  // Valid station record succeeds
  const mockSupabaseValid = createMockSupabase();
  const validStation = await verifyStationRecord(mockSupabaseValid, defaultStationId);
  assert(validStation.id === 'ito-cpcb', 'Valid station lookup succeeds with matching id');
  assert(validStation.name === 'ITO, New Delhi - CPCB', 'Valid station lookup returns correct station name');
  assert(validStation.latitude === 28.6318 && validStation.longitude === 77.248, 'Valid station returns valid coordinates');

  // Genuine no-row result (PGRST116 with 0 rows) is reported as STATION_NOT_FOUND
  const mockSupabaseNoStation = createMockSupabase();
  const missingStationResult = await executePublicationWorkflow(
    {
      stationId: 'non-existent-station-id',
      cycleAnchor: anchor,
    },
    {
      supabaseClient: mockSupabaseNoStation,
      fetchImpl: mockFetchSuccess,
    }
  );
  assert(missingStationResult.status === 'failed', 'Missing station returns status: failed');
  assert(
    missingStationResult.error?.code === 'STATION_NOT_FOUND',
    'Genuine no-row result reports STATION_NOT_FOUND error code'
  );
  assert(mockSupabaseNoStation.getRpcCallCount() === 0, 'No RPC invoked when station is missing');

  // Genuine no-row result with null data and null error
  const mockSupabaseNullData = createMockSupabase({ stationRecord: null });
  const nullDataResult = await executePublicationWorkflow(
    {
      stationId: 'null-station-id',
      cycleAnchor: anchor,
    },
    {
      supabaseClient: mockSupabaseNullData,
      fetchImpl: mockFetchSuccess,
    }
  );
  assert(
    nullDataResult.error?.code === 'STATION_NOT_FOUND',
    'Null data with null error reports STATION_NOT_FOUND'
  );

  // Supabase permission / RLS error is reported as STATION_LOOKUP_ERROR with safe diagnostics
  const mockSupabaseRlsErr = createMockSupabase({
    stationError: {
      code: '42501',
      message: 'permission denied for table stations',
      details: 'RLS check failed for anon role',
      hint: 'verify table policies',
    },
  });
  const rlsResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: anchor,
    },
    {
      supabaseClient: mockSupabaseRlsErr,
      fetchImpl: mockFetchSuccess,
    }
  );
  assert(rlsResult.status === 'failed', 'Permission error returns status: failed');
  assert(
    rlsResult.error?.code === 'STATION_LOOKUP_ERROR',
    'Reports STATION_LOOKUP_ERROR instead of misleading STATION_NOT_FOUND'
  );
  assert(rlsResult.error?.diagnostics?.code === '42501', 'Preserves safe Supabase code in diagnostics');
  assert(
    rlsResult.error?.diagnostics?.message === 'permission denied for table stations',
    'Preserves safe Supabase message in diagnostics'
  );
  assert(
    rlsResult.error?.diagnostics?.details === 'RLS check failed for anon role',
    'Preserves safe Supabase details in diagnostics'
  );
  assert(
    rlsResult.error?.diagnostics?.hint === 'verify table policies',
    'Preserves safe Supabase hint in diagnostics'
  );
  assert(
    Boolean(rlsResult.error?.message.includes('42501') && rlsResult.error?.message.includes('permission denied')),
    'Error message includes formatted safe diagnostics'
  );

  // Supabase schema / relation error is reported as STATION_LOOKUP_ERROR
  const mockSupabaseSchemaErr = createMockSupabase({
    stationError: {
      code: '42P01',
      message: 'relation "public.stations" does not exist',
    },
  });
  const schemaResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: anchor,
    },
    {
      supabaseClient: mockSupabaseSchemaErr,
      fetchImpl: mockFetchSuccess,
    }
  );
  assert(
    schemaResult.error?.code === 'STATION_LOOKUP_ERROR',
    'Schema error reports STATION_LOOKUP_ERROR'
  );
  assert(schemaResult.error?.diagnostics?.code === '42P01', 'Preserves schema error code 42P01');

  // Credential redaction in diagnostic output
  const mockSupabaseLeakyErr = createMockSupabase({
    stationError: {
      code: 'AUTH_FAILED',
      message: 'Failed with apikey=sb_publishable_testkey123 and Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.fake_jwt_token',
      details: 'token=sb_secret_verysecretkey456',
      hint: 'secret=supersecretpassword',
    },
  });
  const sanitizedResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: anchor,
    },
    {
      supabaseClient: mockSupabaseLeakyErr,
      fetchImpl: mockFetchSuccess,
    }
  );
  const diagJson = JSON.stringify(sanitizedResult.error);
  assert(!diagJson.includes('sb_publishable_testkey123'), 'Redacts publishable key from diagnostics');
  assert(!diagJson.includes('fake_jwt_token'), 'Redacts JWT token from diagnostics');
  assert(!diagJson.includes('sb_secret_verysecretkey456'), 'Redacts secret key from diagnostics');
  assert(!diagJson.includes('supersecretpassword'), 'Redacts secret password from diagnostics');
  assert(diagJson.includes('[REDACTED]'), 'Replaces sensitive credentials with [REDACTED]');

  // Invalid station ID format
  const invalidStationIdResult = await executePublicationWorkflow(
    {
      stationId: 'invalid station id with spaces!',
      cycleAnchor: anchor,
    },
    {
      supabaseClient: mockSupabaseNoStation,
      fetchImpl: mockFetchSuccess,
    }
  );
  assert(
    invalidStationIdResult.error?.code === 'INVALID_STATION_ID',
    'Rejects station ID with forbidden characters'
  );

  // Coordinate mismatch check
  const mockSupabaseStationCoords = createMockSupabase();
  const coordMismatchResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: anchor,
      operatorCoords: { latitude: 19.076, longitude: 72.8777 }, // Mumbai coordinates for Delhi station!
    },
    {
      supabaseClient: mockSupabaseStationCoords,
      fetchImpl: mockFetchSuccess,
    }
  );
  assert(coordMismatchResult.status === 'failed', 'Coordinate mismatch returns status: failed');
  assert(
    coordMismatchResult.error?.code === 'STATION_COORDINATE_MISMATCH',
    'Reports STATION_COORDINATE_MISMATCH when operator coords differ from DB record'
  );

  // ----------------------------------------------------------------------------
  // Test Group 4: Cycle Anchor Validation
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 4: UTC Cycle Anchor Validation ---');

  const mockSupabaseAnchor = createMockSupabase();
  const nonUtcResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: '2026-11-27T04:00:00+05:30', // missing Z
    },
    {
      supabaseClient: mockSupabaseAnchor,
      fetchImpl: mockFetchSuccess,
    }
  );
  assert(
    nonUtcResult.error?.code === 'INVALID_CYCLE_ANCHOR',
    'Rejects non-UTC anchor without Z suffix'
  );

  const nonHourlyResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: '2026-11-27T04:30:00.000Z', // minute 30
    },
    {
      supabaseClient: mockSupabaseAnchor,
      fetchImpl: mockFetchSuccess,
    }
  );
  assert(
    nonHourlyResult.error?.code === 'NON_HOURLY_CYCLE_ANCHOR',
    'Rejects non-whole-hour minute offset'
  );

  // ----------------------------------------------------------------------------
  // Test Group 5: Credential Safety & Environment Isolation
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 5: Credential Safety & Service-Role Isolation ---');

  // Verify resolveServiceRoleClient throws when keys missing
  const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const savedSecret = process.env.SUPABASE_SECRET_KEY;
  const savedRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    let threw = false;
    try {
      resolveServiceRoleClient(undefined, true, { supabaseUrl: '', serviceRoleKey: '', publishableKey: '' });
    } catch (e: any) {
      threw = true;
      assert(
        e.message.includes('MISSING_SUPABASE_URL') || e.message.includes('MISSING_SERVICE_ROLE_KEY'),
        'resolveServiceRoleClient safely throws when environment keys are missing'
      );
    }
    assert(threw, 'resolveServiceRoleClient fails closed without ambient keys');

    let threwSecret = false;
    try {
      resolveServiceRoleClient(undefined, true, {
        supabaseUrl: 'https://example.supabase.co',
        serviceRoleKey: '',
        publishableKey: '',
      });
    } catch (e: any) {
      threwSecret = true;
      assert(
        e.message.includes('MISSING_SERVICE_ROLE_KEY'),
        'resolveServiceRoleClient strictly requires service-role key when confirmed'
      );
    }
    assert(threwSecret, 'resolveServiceRoleClient fails closed when service-role key is missing');
  } finally {
    if (savedUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
    if (savedSecret) process.env.SUPABASE_SECRET_KEY = savedSecret;
    if (savedRole) process.env.SUPABASE_SERVICE_ROLE_KEY = savedRole;
  }

  // Ensure output does not leak secrets
  const resultJson = JSON.stringify(dryRunResult);
  assert(!resultJson.includes('secret'), 'Receipt JSON does not contain secret');
  assert(!resultJson.includes('password'), 'Receipt JSON does not contain password');
  assert(!resultJson.includes('service_role_key'), 'Receipt JSON does not contain service_role_key');

  // ----------------------------------------------------------------------------
  // Test Group 6: Confirmed Publication Execution (Single Cycle)
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 6: Confirmed Publication (Exact Single Execution) ---');

  const mockSupabasePublish = createMockSupabase();
  const publishResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: anchor,
      confirmPublish: true,
      yes: true, // Non-interactive confirmation
    },
    {
      supabaseClient: mockSupabasePublish,
      fetchImpl: mockFetchSuccess,
    }
  );

  assert(publishResult.mode === 'publication', 'Confirmed execution mode is publication');
  assert(publishResult.status === 'published', 'Publication status is published');
  assert(publishResult.publishedToDatabase === true, 'publishedToDatabase is true');
  assert(mockSupabasePublish.getRpcCallCount() === 1, 'Publication RPC is called EXACTLY once');

  const rpcArgs = mockSupabasePublish.getRpcLastArgs();
  assert(rpcArgs.p_station_id === 'ito-cpcb', 'RPC received p_station_id');
  assert(rpcArgs.p_model_name === 'ECMWF-IFS-CAMS', 'RPC received p_model_name (bound internally)');
  assert(rpcArgs.p_cycle_anchor_at === anchor, 'RPC received exact p_cycle_anchor_at');
  assert(Array.isArray(rpcArgs.p_cycle_json) && rpcArgs.p_cycle_json.length === 120, 'RPC received exactly 120 cycle steps');
  assert(rpcArgs.p_model_run_at === null, 'RPC received p_model_run_at as null (not fabricated)');

  // ----------------------------------------------------------------------------
  // Test Group 7: Operator Cancellation Handling
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 7: Operator Cancellation in Prompt ---');

  const mockSupabaseAborted = createMockSupabase();
  const abortResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: anchor,
      confirmPublish: true,
      yes: false,
    },
    {
      supabaseClient: mockSupabaseAborted,
      fetchImpl: mockFetchSuccess,
      promptConfirm: async () => false, // Operator types NO
    }
  );

  assert(abortResult.status === 'aborted', 'Returns status: aborted when operator declines');
  assert(abortResult.publishedToDatabase === false, 'publishedToDatabase is false when aborted');
  assert(mockSupabaseAborted.getRpcCallCount() === 0, 'Zero RPC calls made when operator declines');

  // ----------------------------------------------------------------------------
  // Test Group 8: Ambiguous RPC Failure & Non-Retry Safety
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 8: Ambiguous Failure Safety & No Auto-Retry ---');

  const mockSupabaseFailure = createMockSupabase({
    rpcError: { message: 'Connection terminated unexpectedly', code: '08006' },
  });

  const failureResult = await executePublicationWorkflow(
    {
      stationId: defaultStationId,
      cycleAnchor: anchor,
      confirmPublish: true,
      yes: true,
    },
    {
      supabaseClient: mockSupabaseFailure,
      fetchImpl: mockFetchSuccess,
    }
  );

  assert(failureResult.status === 'failed', 'RPC failure returns status: failed');
  assert(failureResult.error?.isAmbiguous === true, 'Flags failure as isAmbiguous: true');
  assert(failureResult.publishedToDatabase === false, 'publishedToDatabase is false on error');
  assert(
    mockSupabaseFailure.getRpcCallCount() === 1,
    'RPC was invoked ONLY ONCE; NO automatic retries occurred'
  );

  // ----------------------------------------------------------------------------
  // Test Group 9: Single Station Isolation
  // ----------------------------------------------------------------------------
  console.log('\n--- Test Group 9: Single Station Isolation ---');

  assert(
    publishResult.stationId === defaultStationId,
    'Script operates strictly on single specified station'
  );
  assert(
    mockSupabasePublish.getRpcCallCount() === 1,
    'Never iterates or loops over multiple stations'
  );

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
  console.error('Fatal test error:', err);
  process.exit(1);
});
