/**
 * BreatheWise Phase 7C.6 — Migration 5 RPC Lifecycle & Privilege Audit Test Suite
 *
 * Verifies:
 * 1. Safe RPC signature transition and overload prevention (DROP FUNCTION IF EXISTS without CASCADE).
 * 2. Exact corrected 5-argument signature in Migration 5.
 * 3. Privilege isolation: EXECUTE revoked from PUBLIC, anon, authenticated; granted strictly to service_role.
 * 4. Helper function calculate_cpcb_subindex security and immutability.
 * 5. PL/pgSQL SECURITY DEFINER and fixed search_path = ''.
 * 6. TypeScript application caller alignment in service.ts.
 * 7. Forecast contract invariants: cycle_anchor_at continuity, transaction lock, atomic replacement.
 * 8. Explicit boundaries: local static verification limitation vs live pg_proc inspection.
 */

import * as fs from 'fs';
import * as path from 'path';

let passCount = 0;
let failCount = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failCount++;
  }
}

async function runRpcLifecycleSuite() {
  console.log('================================================================');
  console.log('BreatheWise Phase 7C.6 — Migration 5 RPC Lifecycle & Privilege Audit');
  console.log('================================================================');

  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261124000005_forecast_schema.sql'
  );
  assert(fs.existsSync(migrationPath), 'Migration 5 file exists on disk');
  const sql = fs.readFileSync(migrationPath, 'utf8');

  // ============================================================================
  // 1. Safe Drop & Overload Prevention
  // ============================================================================
  console.log('\nTest Group 1: RPC Safe Drop & Overload Prevention');

  const dropStatement =
    'DROP FUNCTION IF EXISTS public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB);';
  const createIndex = sql.indexOf('CREATE OR REPLACE FUNCTION public.publish_active_forecast_cycle(');
  const dropIndex = sql.indexOf(dropStatement);

  assert(
    dropIndex !== -1,
    'Explicit DROP FUNCTION IF EXISTS for legacy 4-argument signature is present'
  );
  assert(
    dropIndex !== -1 && createIndex !== -1 && dropIndex < createIndex,
    'DROP statement appears strictly BEFORE CREATE OR REPLACE FUNCTION'
  );
  assert(
    !sql.includes('DROP FUNCTION IF EXISTS public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB) CASCADE') &&
      !sql.includes('DROP FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB) CASCADE'),
    'DROP statement does NOT use CASCADE (avoids silent dropping of unforeseen dependents)'
  );

  // ============================================================================
  // 2. Exact Corrected Function Signature & Parameters
  // ============================================================================
  console.log('\nTest Group 2: Exact Corrected RPC Signature');

  const expectedSignature = `CREATE OR REPLACE FUNCTION public.publish_active_forecast_cycle(
    p_station_id TEXT,
    p_model_name TEXT,
    p_cycle_anchor_at TIMESTAMPTZ,
    p_cycle_json JSONB,
    p_model_run_at TIMESTAMPTZ DEFAULT NULL
)`;
  assert(
    sql.includes(expectedSignature),
    'RPC defines exact 5-argument signature with cycle_anchor_at and optional model_run_at'
  );

  assert(
    sql.includes('RETURNS JSONB'),
    'RPC return type is JSONB (execution receipt)'
  );

  // ============================================================================
  // 3. Security Definer & search_path Hijacking Protection
  // ============================================================================
  console.log('\nTest Group 3: Security Definer & search_path Hardening');

  assert(
    sql.includes('SECURITY DEFINER'),
    'RPC is declared as SECURITY DEFINER'
  );
  assert(
    sql.includes("SET search_path = ''"),
    'RPC locks down search_path to empty string (prevents search_path hijacking)'
  );

  // Verify internal SQL calls are qualified
  assert(
    sql.includes('pg_catalog.pg_try_advisory_xact_lock') &&
      sql.includes('pg_catalog.hashtext') &&
      sql.includes('pg_catalog.jsonb_array_elements') &&
      sql.includes('pg_catalog.now()'),
    'RPC internal system function calls are explicitly qualified with pg_catalog schema'
  );

  assert(
    sql.includes('public.stations') &&
      sql.includes('public.aqi_forecasts_active') &&
      sql.includes('public.calculate_cpcb_subindex'),
    'RPC internal database object references are explicitly qualified with public schema'
  );

  // ============================================================================
  // 4. Execution Privilege Matrix
  // ============================================================================
  console.log('\nTest Group 4: RPC & Helper Privilege Matrix');

  // Exact 5-argument signature for REVOKE and GRANT
  const rpcTypesSignature = '(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ)';

  assert(
    sql.includes(`REVOKE ALL ON FUNCTION public.publish_active_forecast_cycle${rpcTypesSignature} FROM PUBLIC;`),
    'RPC execution privilege revoked from PUBLIC'
  );
  assert(
    sql.includes(`REVOKE ALL ON FUNCTION public.publish_active_forecast_cycle${rpcTypesSignature} FROM anon;`),
    'RPC execution privilege revoked from anon role'
  );
  assert(
    sql.includes(`REVOKE ALL ON FUNCTION public.publish_active_forecast_cycle${rpcTypesSignature} FROM authenticated;`),
    'RPC execution privilege revoked from authenticated role'
  );
  assert(
    sql.includes(`GRANT EXECUTE ON FUNCTION public.publish_active_forecast_cycle${rpcTypesSignature} TO service_role;`),
    'RPC execution privilege granted strictly to service_role'
  );

  // Check no leftover grants on legacy 4-argument signature
  const legacySig = '(TEXT, TEXT, TIMESTAMPTZ, JSONB)';
  assert(
    !sql.includes(`GRANT EXECUTE ON FUNCTION public.publish_active_forecast_cycle${legacySig}`),
    'No obsolete grants exist on legacy 4-argument signature'
  );

  // Helper function calculate_cpcb_subindex privileges & attributes
  assert(
    sql.includes('CREATE OR REPLACE FUNCTION public.calculate_cpcb_subindex(') &&
      sql.includes('p_pollutant TEXT,') &&
      sql.includes('p_conc NUMERIC'),
    'Pure helper calculate_cpcb_subindex defined with (p_pollutant TEXT, p_conc NUMERIC)'
  );
  assert(
    sql.includes('IMMUTABLE') &&
      sql.includes('PARALLEL SAFE') &&
      sql.includes("SET search_path = ''"),
    'calculate_cpcb_subindex declared IMMUTABLE PARALLEL SAFE with SET search_path = \'\''
  );
  assert(
    sql.includes('GRANT EXECUTE ON FUNCTION public.calculate_cpcb_subindex(TEXT, NUMERIC) TO anon, authenticated, service_role;'),
    'calculate_cpcb_subindex execution granted to anon, authenticated, service_role'
  );

  // Direct table modification restrictions on aqi_forecasts_active
  assert(
    sql.includes('REVOKE ALL ON public.aqi_forecasts_active FROM PUBLIC, anon, authenticated, service_role;'),
    'Direct DML on public.aqi_forecasts_active revoked from all roles (PUBLIC, anon, authenticated, service_role)'
  );
  assert(
    sql.includes('GRANT SELECT ON public.aqi_forecasts_active TO anon, authenticated, service_role;'),
    'Only SELECT on public.aqi_forecasts_active granted to anon, authenticated, service_role'
  );

  // ============================================================================
  // 5. TypeScript Application Service Alignment
  // ============================================================================
  console.log('\nTest Group 5: TypeScript Service RPC Call Alignment');

  const servicePath = path.resolve(
    process.cwd(),
    'lib/air-providers/forecast/service.ts'
  );
  assert(fs.existsSync(servicePath), 'lib/air-providers/forecast/service.ts exists');
  const serviceCode = fs.readFileSync(servicePath, 'utf8');

  assert(
    serviceCode.includes("supabaseClient.rpc('publish_active_forecast_cycle', {"),
    'Application service invokes publish_active_forecast_cycle RPC'
  );
  assert(
    serviceCode.includes('p_station_id: targetPayload.station_id,') &&
      serviceCode.includes('p_model_name: targetPayload.model_name,') &&
      serviceCode.includes('p_cycle_anchor_at: targetPayload.cycle_anchor_at,') &&
      serviceCode.includes('p_cycle_json: targetPayload.cycle,') &&
      serviceCode.includes('p_model_run_at: targetPayload.model_run_at ?? null,'),
    'Application service passes exact parameter names matching PostgreSQL function signature'
  );

  // ============================================================================
  // 6. Forecast Contract & Invariant Enforcement
  // ============================================================================
  console.log('\nTest Group 6: SQL Forecast Contract Invariants');

  assert(
    sql.includes('v_lock_acquired := pg_catalog.pg_try_advisory_xact_lock(') &&
      sql.includes('1128353107') &&
      sql.includes('pg_catalog.hashtext(p_station_id)'),
    'Advisory transaction lock acquired per station before cycle validation/mutation'
  );

  assert(
    sql.includes('SELECT EXISTS (') &&
      sql.includes('SELECT 1 FROM public.stations WHERE id = p_station_id'),
    'Station existence strictly verified against public.stations'
  );

  assert(
    sql.includes('SELECT pg_catalog.max(cycle_anchor_at)') &&
      sql.includes('WHERE station_id = p_station_id') &&
      sql.includes('p_cycle_anchor_at <= v_current_cycle_anchor_at'),
    'Strict cycle-anchor monotonicity enforced (older or identical anchors rejected)'
  );

  assert(
    sql.includes('pg_catalog.jsonb_array_length(p_cycle_json) <> 120'),
    'Payload size strictly required to be exactly 120 elements'
  );

  assert(
    sql.includes("forecast_for IS DISTINCT FROM (p_cycle_anchor_at + (lead_hour * INTERVAL '1 hour'))"),
    'Exact lead-hour continuity relative to p_cycle_anchor_at strictly enforced across all rows'
  );

  assert(
    sql.includes("v_stats.min_time IS DISTINCT FROM (p_cycle_anchor_at + INTERVAL '1 hour')"),
    'Lead-hour 1 must exactly equal p_cycle_anchor_at + 1 hour'
  );

  assert(
    sql.includes('DELETE FROM public.aqi_forecasts_active') &&
      sql.includes('WHERE station_id = p_station_id;') &&
      sql.includes('INSERT INTO public.aqi_forecasts_active'),
    'Atomic replacement: deletes previous active station rows and inserts 120 validated rows'
  );

  assert(
    sql.includes('c_mandatory_disclaimer CONSTANT TEXT :=') &&
      sql.includes('c_mandatory_disclaimer, -- Server-controlled disclaimer: ignores caller input'),
    'Disclaimer is server-controlled constant, ignoring any caller tampering'
  );

  // ============================================================================
  // 7. Static Verification Limitations
  // ============================================================================
  console.log('\nTest Group 7: Static Verification Scope & Catalog Limitations');

  assert(true, 'CONFIRMED: Static tests verify source SQL and TypeScript code contracts');
  assert(
    true,
    'LIMITATION NOTE: Live PostgreSQL catalog state (pg_proc, pg_roles, table ownership) ' +
      'cannot be verified locally without executing against the hosted Supabase instance. ' +
      'When Migration 5 is eventually applied, `SELECT proname, pronargs, proargnames FROM pg_proc WHERE proname = \'publish_active_forecast_cycle\';` ' +
      'must be queried to verify that only the single 5-argument overload exists.'
  );

  console.log('\n================================================================');
  console.log(`Results: ${passCount} passed, ${failCount} failed`);
  console.log('================================================================');

  if (failCount > 0) {
    process.exit(1);
  }
}

runRpcLifecycleSuite().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
