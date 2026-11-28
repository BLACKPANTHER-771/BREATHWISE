#!/usr/bin/env node
/**
 * BreatheWise — Single-Cycle Forecast Publication Operator Script
 * Phase 7C.14: Controlled Manual Single-Cycle Publication Script
 * 
 * Secure, operator-invoked script for executing exactly ONE validated forecast
 * cycle publication to hosted Supabase under strict operator confirmation.
 * 
 * SAFETY INVARIANTS:
 * 1. Default mode is DRY-RUN: zero database writes occur unless --confirm-publish is passed.
 * 2. Confirmed publication requires explicit double-confirmation (interactive prompt or --yes).
 * 3. Verifies target station existence in public.stations before invoking RPC.
 * 4. Verifies station coordinates match database record before querying atmospheric model.
 * 5. Uses official Open-Meteo CAMS adapter with fixed endpoint and domain.
 * 6. Strictly enforces canonical 5-argument RPC:
 *    publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ DEFAULT NULL)
 * 7. Fails closed on any error; NEVER automatically retries on ambiguous RPC failures.
 * 8. Never loops over stations; publishes exactly ONE station cycle per invocation.
 * 9. Server-only execution; service-role key is never logged or exposed.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

import {
  fetchOpenMeteoCamsForecast,
  validateCycleAnchor,
} from '../lib/air-providers/forecast/open-meteo-adapter';
import {
  assembleForecastPublicationInput,
  publishActiveForecastCycle,
  validateForecastCycle,
} from '../lib/air-providers/forecast/service';
import {
  PublishForecastInput,
  PublishForecastCycleReceipt,
  FORECAST_DISCLAIMER_TEXT,
} from '../lib/air-providers/forecast/types';

export interface PublishScriptArgs {
  stationId?: string;
  cycleAnchor?: string;
  lat?: number;
  lon?: number;
  confirmPublish: boolean;
  yes: boolean;
  help: boolean;
}

export interface VerifiedStationInfo {
  id: string;
  name: string;
  city: string;
  latitude: number;
  longitude: number;
  isActive: boolean;
}

export interface PublishWorkflowOptions {
  stationId: string;
  cycleAnchor: string;
  operatorCoords?: { latitude?: number; longitude?: number };
  confirmPublish?: boolean;
  yes?: boolean;
  timeoutMs?: number;
}

export interface SafeSupabaseDiagnostics {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

export interface PublishWorkflowResult {
  mode: 'dry_run' | 'publication';
  status: 'dry_run_completed' | 'published' | 'aborted' | 'failed';
  stationId: string;
  cycleAnchor: string;
  modelName: string;
  totalSteps: number;
  publishedToDatabase: boolean;
  receipt?: PublishForecastCycleReceipt;
  dryRunSummary?: {
    stationName: string;
    coordinates: { latitude: number; longitude: number };
    timeRange: { start: string; end: string };
    disclaimer: string;
  };
  error?: {
    code: string;
    message: string;
    isAmbiguous?: boolean;
    diagnostics?: SafeSupabaseDiagnostics;
  };
}

/**
 * Parses command-line arguments for the publication script.
 */
export function parsePublishArgs(argv: string[]): PublishScriptArgs {
  const args: PublishScriptArgs = {
    confirmPublish: false,
    yes: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      args.help = true;
    } else if (arg === '--confirm-publish') {
      args.confirmPublish = true;
    } else if (arg === '--yes' || arg === '-y') {
      args.yes = true;
    } else if (arg === '--station-id' && i + 1 < argv.length) {
      args.stationId = argv[++i];
    } else if (arg === '--cycle-anchor' && i + 1 < argv.length) {
      args.cycleAnchor = argv[++i];
    } else if (arg === '--lat' && i + 1 < argv.length) {
      args.lat = parseFloat(argv[++i]);
    } else if (arg === '--lon' && i + 1 < argv.length) {
      args.lon = parseFloat(argv[++i]);
    }
  }

  return args;
}

/**
 * Loads server-side Supabase credentials from process.env or .env.local without exposing secrets.
 */
export function loadServerEnv(customEnvPath?: string): { supabaseUrl: string; serviceRoleKey: string; publishableKey: string } {
  let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  let serviceRoleKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  let publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';

  const envPath = customEnvPath !== undefined ? customEnvPath : path.join(process.cwd(), '.env.local');
  if (envPath && fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key === 'NEXT_PUBLIC_SUPABASE_URL' && !supabaseUrl) {
        supabaseUrl = val;
      }
      if ((key === 'SUPABASE_SECRET_KEY' || key === 'SUPABASE_SERVICE_ROLE_KEY') && !serviceRoleKey) {
        serviceRoleKey = val;
      }
      if (key === 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY' && !publishableKey) {
        publishableKey = val;
      }
    }
  }

  return { supabaseUrl, serviceRoleKey, publishableKey };
}

/**
 * Initializes a Supabase client with the service-role key (or publishable key in safe dry-run mode).
 */
export function resolveServiceRoleClient(
  overrideClient?: SupabaseClient,
  requireServiceRole: boolean = true,
  envOverride?: { supabaseUrl?: string; serviceRoleKey?: string; publishableKey?: string }
): SupabaseClient {
  if (overrideClient) {
    return overrideClient;
  }

  const env = envOverride || loadServerEnv();
  const supabaseUrl = env.supabaseUrl || '';
  const serviceRoleKey = env.serviceRoleKey || '';
  const publishableKey = env.publishableKey || '';

  if (!supabaseUrl) {
    throw new Error('MISSING_SUPABASE_URL: NEXT_PUBLIC_SUPABASE_URL is not configured.');
  }

  const isPlaceholder = (k: string) => !k || k.length < 20 || k.includes('placeholder') || k.includes('your_');

  if (requireServiceRole) {
    if (isPlaceholder(serviceRoleKey)) {
      throw new Error(
        'MISSING_SERVICE_ROLE_KEY: SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is not configured.'
      );
    }

    return createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  // Safe dry-run mode: verify station existence with serviceRoleKey if available, or publishableKey
  const activeKey = !isPlaceholder(serviceRoleKey) ? serviceRoleKey : publishableKey;
  if (isPlaceholder(activeKey)) {
    throw new Error(
      'MISSING_SERVICE_ROLE_KEY: Neither SUPABASE_SECRET_KEY nor NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is configured.'
    );
  }

  return createClient(supabaseUrl, activeKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Sanitizes diagnostic text to prevent leaking API keys, bearer tokens, or full environment values.
 */
export function sanitizeDiagnosticText(text: unknown): string | undefined {
  if (typeof text !== 'string' || !text.trim()) return undefined;
  return text
    .trim()
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(sb_publishable_|sb_secret_|apikey=|token=|secret=)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/ey[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*/g, '[REDACTED_JWT]')
    .slice(0, 500);
}

/**
 * Distinguishes a genuine PostgREST no-row result from other database/permission/network errors.
 */
export function isPostgrestNoRowError(error: any): boolean {
  if (!error) return false;
  if (error.code === 'PGRST116') {
    // If details explicitly indicates 1 or more rows returned, it is a multiple-row error rather than missing row
    if (typeof error.details === 'string' && /([1-9]\d*)\s*rows/i.test(error.details)) {
      return false;
    }
    return true;
  }
  if (typeof error.message === 'string' && /no rows|row not found/i.test(error.message)) {
    return true;
  }
  return false;
}

/**
 * Verifies that a target station exists in public.stations and validates coordinate integrity.
 */
export async function verifyStationRecord(
  supabaseClient: SupabaseClient,
  stationId: string,
  operatorCoords?: { latitude?: number; longitude?: number }
): Promise<VerifiedStationInfo> {
  if (!stationId || typeof stationId !== 'string' || !/^[a-zA-Z0-9_\-:.]{1,64}$/.test(stationId)) {
    throw new Error(
      `INVALID_STATION_ID: Station identifier '${stationId}' is invalid or contains forbidden characters.`
    );
  }

  const { data: station, error } = await supabaseClient
    .from('stations')
    .select('id, name, city, latitude, longitude, is_active')
    .eq('id', stationId)
    .single();

  if (error) {
    if (isPostgrestNoRowError(error)) {
      throw new Error(
        `STATION_NOT_FOUND: Station '${stationId}' does not exist in public.stations. Foreign key constraint requires a valid base station record.`
      );
    }

    const diag: SafeSupabaseDiagnostics = {
      code: sanitizeDiagnosticText(error.code) || (typeof error.code === 'string' ? error.code : undefined),
      message: sanitizeDiagnosticText(error.message) || (typeof error.message === 'string' ? error.message : undefined),
      details: sanitizeDiagnosticText(error.details) || (typeof error.details === 'string' ? error.details : undefined),
      hint: sanitizeDiagnosticText(error.hint) || (typeof error.hint === 'string' ? error.hint : undefined),
    };

    const parts: string[] = [];
    if (diag.code) parts.push(`code: ${diag.code}`);
    if (diag.message) parts.push(`message: ${diag.message}`);
    if (diag.details) parts.push(`details: ${diag.details}`);
    if (diag.hint) parts.push(`hint: ${diag.hint}`);
    const diagSummary = parts.length > 0 ? ` (${parts.join(', ')})` : '';

    const lookupError = new Error(
      `STATION_LOOKUP_ERROR: Failed to query public.stations for '${stationId}'${diagSummary}.`
    ) as any;
    lookupError.code = 'STATION_LOOKUP_ERROR';
    lookupError.diagnostics = diag;
    throw lookupError;
  }

  if (!station) {
    throw new Error(
      `STATION_NOT_FOUND: Station '${stationId}' does not exist in public.stations. Foreign key constraint requires a valid base station record.`
    );
  }

  if (
    typeof station.latitude !== 'number' ||
    !Number.isFinite(station.latitude) ||
    typeof station.longitude !== 'number' ||
    !Number.isFinite(station.longitude)
  ) {
    throw new Error(
      `INVALID_STATION_COORDINATES: Station '${stationId}' has invalid or missing coordinates in public.stations.`
    );
  }

  if (operatorCoords?.latitude !== undefined && operatorCoords?.longitude !== undefined) {
    const latDiff = Math.abs(operatorCoords.latitude - station.latitude);
    const lonDiff = Math.abs(operatorCoords.longitude - station.longitude);
    if (latDiff > 0.005 || lonDiff > 0.005) {
      throw new Error(
        `STATION_COORDINATE_MISMATCH: Provided coordinates (${operatorCoords.latitude}, ${operatorCoords.longitude}) differ from database record (${station.latitude}, ${station.longitude}).`
      );
    }
  }

  return {
    id: station.id,
    name: station.name || station.id,
    city: station.city || 'Delhi',
    latitude: station.latitude,
    longitude: station.longitude,
    isActive: Boolean(station.is_active),
  };
}

/**
 * Prompts the operator for explicit confirmation via interactive readline.
 */
async function promptOperatorConfirmation(station: VerifiedStationInfo, cycleAnchor: string): Promise<boolean> {
  if (!process.stdout.isTTY) {
    return false;
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    console.log('\n╔════════════════════════════════════════════════════════════════════════════════╗');
    console.log('║               OPERATOR AUTHORIZATION REQUIRED FOR PUBLICATION                  ║');
    console.log('╠════════════════════════════════════════════════════════════════════════════════╣');
    console.log(`║ Target Station : ${station.id.padEnd(61)} ║`);
    console.log(`║ Station Name   : ${station.name.slice(0, 61).padEnd(61)} ║`);
    console.log(`║ Cycle Anchor   : ${cycleAnchor.padEnd(61)} ║`);
    console.log('║ Database Mode  : ATOMIC TRANSACTIONAL RPC INVOCATION                           ║');
    console.log('╚════════════════════════════════════════════════════════════════════════════════╝');
    rl.question("\nType 'PUBLISH' to execute atomic cycle publication: ", (answer) => {
      rl.close();
      resolve(answer.trim() === 'PUBLISH');
    });
  });
}

/**
 * Core execution workflow for single-cycle forecast publication.
 */
export async function executePublicationWorkflow(
  options: PublishWorkflowOptions,
  dependencies?: {
    supabaseClient?: SupabaseClient;
    fetchImpl?: typeof fetch;
    promptConfirm?: () => Promise<boolean>;
  }
): Promise<PublishWorkflowResult> {
  const isConfirmed = Boolean(options.confirmPublish);

  try {
    // 1. Validate station ID format
    if (!options.stationId) {
      throw new Error('MISSING_STATION_ID: --station-id <id> argument is required.');
    }

    // 2. Validate cycle anchor (must be ISO 8601 UTC whole-hour ending in 'Z')
    if (!options.cycleAnchor) {
      throw new Error('MISSING_CYCLE_ANCHOR: --cycle-anchor <iso-utc-timestamp> argument is required.');
    }
    validateCycleAnchor(options.cycleAnchor);

    // 3. Initialize Supabase client (service-role strictly required only when confirmed)
    const supabase = resolveServiceRoleClient(dependencies?.supabaseClient, isConfirmed);

    // 4. Verify station exists in public.stations and match coordinates
    const station = await verifyStationRecord(supabase, options.stationId, options.operatorCoords);

    // 5. Fetch Open-Meteo CAMS forecast using trusted adapter
    const adapterResult = await fetchOpenMeteoCamsForecast({
      latitude: station.latitude,
      longitude: station.longitude,
      cycleAnchor: options.cycleAnchor,
      fetchImpl: dependencies?.fetchImpl,
      timeoutMs: options.timeoutMs ?? 15000,
    });

    // 6. Assemble publication input candidate
    const pubInput: PublishForecastInput = assembleForecastPublicationInput({
      station_id: station.id,
      adapterResult,
    });

    // Verify 120 forward steps
    if (!Array.isArray(pubInput.forwardHourly) || pubInput.forwardHourly.length !== 120) {
      throw new Error(
        `INVALID_FORWARD_STEP_COUNT: Expected exactly 120 forward steps (got ${pubInput.forwardHourly?.length ?? 0}).`
      );
    }

    // 7. If NOT confirmed, return dry-run result (ZERO database writes)
    if (!isConfirmed) {
      return {
        mode: 'dry_run',
        status: 'dry_run_completed',
        stationId: station.id,
        cycleAnchor: options.cycleAnchor,
        modelName: pubInput.model_name,
        totalSteps: pubInput.forwardHourly.length,
        publishedToDatabase: false,
        dryRunSummary: {
          stationName: station.name,
          coordinates: { latitude: station.latitude, longitude: station.longitude },
          timeRange: {
            start: pubInput.forwardHourly[0].forecast_for,
            end: pubInput.forwardHourly[pubInput.forwardHourly.length - 1].forecast_for,
          },
          disclaimer: FORECAST_DISCLAIMER_TEXT,
        },
      };
    }

    // 8. If CONFIRMED, execute operator confirmation check
    let confirmedByOperator = Boolean(options.yes);
    if (!confirmedByOperator) {
      if (dependencies?.promptConfirm) {
        confirmedByOperator = await dependencies.promptConfirm();
      } else if (process.stdout.isTTY) {
        confirmedByOperator = await promptOperatorConfirmation(station, options.cycleAnchor);
      } else {
        throw new Error(
          'OPERATOR_CONFIRMATION_REQUIRED: In non-interactive environments, --yes must be passed alongside --confirm-publish.'
        );
      }
    }

    if (!confirmedByOperator) {
      return {
        mode: 'publication',
        status: 'aborted',
        stationId: station.id,
        cycleAnchor: options.cycleAnchor,
        modelName: pubInput.model_name,
        totalSteps: pubInput.forwardHourly.length,
        publishedToDatabase: false,
      };
    }

    // 9. Execute single-cycle atomic publication RPC via Supabase service_role client
    let receipt: PublishForecastCycleReceipt;
    try {
      receipt = await publishActiveForecastCycle(supabase, pubInput);
    } catch (rpcErr: any) {
      // Mark as ambiguous failure: do NOT retry automatically
      return {
        mode: 'publication',
        status: 'failed',
        stationId: station.id,
        cycleAnchor: options.cycleAnchor,
        modelName: pubInput.model_name,
        totalSteps: pubInput.forwardHourly.length,
        publishedToDatabase: false,
        error: {
          code: 'RPC_EXECUTION_FAILURE',
          message: rpcErr.message || 'RPC invocation failed',
          isAmbiguous: true,
        },
      };
    }

    return {
      mode: 'publication',
      status: 'published',
      stationId: station.id,
      cycleAnchor: options.cycleAnchor,
      modelName: pubInput.model_name,
      totalSteps: pubInput.forwardHourly.length,
      publishedToDatabase: true,
      receipt,
    };
  } catch (err: any) {
    const msg = err.message || 'Unknown publication script error';
    const match = msg.match(/^([A-Z0-9_]{3,40}):\s*(.*)$/);
    const code = err.code || (match ? match[1] : 'PUBLICATION_ERROR');
    const message = match ? match[2] : msg;

    return {
      mode: isConfirmed ? 'publication' : 'dry_run',
      status: 'failed',
      stationId: options.stationId || 'unknown',
      cycleAnchor: options.cycleAnchor || 'unknown',
      modelName: 'ECMWF-IFS-CAMS',
      totalSteps: 0,
      publishedToDatabase: false,
      error: {
        code,
        message,
        isAmbiguous: false,
        diagnostics: err.diagnostics,
      },
    };
  }
}

/**
 * CLI Entrypoint
 */
async function main() {
  const args = parsePublishArgs(process.argv.slice(2));

  if (args.help || !args.stationId || !args.cycleAnchor) {
    console.log(`
BreatheWise — Single-Cycle Forecast Publication Tool
Usage:
  ./node_modules/.bin/jiti scripts/publish-single-cycle.ts [options]

Required Options:
  --station-id <id>            Target station ID (must exist in public.stations)
  --cycle-anchor <iso-utc>     UTC whole-hour anchor (e.g. 2026-11-27T04:00:00.000Z)

Optional Safety & Verification Options:
  --lat <number>               Operator latitude (verified against public.stations record)
  --lon <number>               Operator longitude (verified against public.stations record)
  --confirm-publish            Authorize execution of publication RPC (defaults to dry-run)
  --yes, -y                    Non-interactive confirmation bypass
  --help, -h                   Show this help message

Default Behavior:
  When --confirm-publish is omitted, the script executes a safe read-only dry run.
  Zero database writes and zero RPC calls occur without --confirm-publish.
`);
    if (args.help) {
      process.exit(0);
    } else {
      process.exit(1);
    }
  }

  console.log('================================================================');
  console.log('BreatheWise — Controlled Single-Cycle Forecast Publication Tool');
  console.log('================================================================');

  const result = await executePublicationWorkflow({
    stationId: args.stationId,
    cycleAnchor: args.cycleAnchor,
    operatorCoords: args.lat !== undefined && args.lon !== undefined ? { latitude: args.lat, longitude: args.lon } : undefined,
    confirmPublish: args.confirmPublish,
    yes: args.yes,
  });

  if (result.status === 'dry_run_completed') {
    console.log('\n[DRY-RUN COMPLETE] Successfully validated and assembled 120-hour forecast cycle.');
    console.log(`Station      : ${result.stationId} (${result.dryRunSummary?.stationName})`);
    console.log(`Coordinates  : (${result.dryRunSummary?.coordinates.latitude}, ${result.dryRunSummary?.coordinates.longitude})`);
    console.log(`Cycle Anchor : ${result.cycleAnchor}`);
    console.log(`Model        : ${result.modelName}`);
    console.log(`Total Steps  : ${result.totalSteps}`);
    console.log(`Time Range   : ${result.dryRunSummary?.timeRange.start} -> ${result.dryRunSummary?.timeRange.end}`);
    console.log(`Disclaimer   : ${result.dryRunSummary?.disclaimer}`);
    console.log('\nSAFETY GUARANTEE: Zero database writes occurred (publishedToDatabase = false).');
    console.log('To execute live publication to hosted Supabase, pass: --confirm-publish');
    process.exit(0);
  } else if (result.status === 'published') {
    console.log('\n[PUBLICATION SUCCESSFUL] Verified single cycle published to hosted Supabase.');
    console.log(`Receipt Status   : ${result.receipt?.status}`);
    console.log(`Station ID       : ${result.receipt?.station_id}`);
    console.log(`Model            : ${result.receipt?.model_name}`);
    console.log(`Cycle Anchor     : ${result.receipt?.cycle_anchor_at}`);
    console.log(`Published At     : ${result.receipt?.published_at}`);
    console.log(`Inserted Rows    : ${result.receipt?.inserted_rows}`);
    console.log(`Coverage Range   : ${result.receipt?.min_forecast_for} -> ${result.receipt?.max_forecast_for}`);
    process.exit(0);
  } else if (result.status === 'aborted') {
    console.log('\n[OPERATION ABORTED] Operator did not confirm publication. No database changes were made.');
    process.exit(0);
  } else {
    console.error(`\n[FAILURE] ${result.error?.code}: ${result.error?.message}`);
    if (result.error?.diagnostics) {
      if (result.error.diagnostics.code) console.error(`  Supabase Code   : ${result.error.diagnostics.code}`);
      if (result.error.diagnostics.message) console.error(`  Supabase Message: ${result.error.diagnostics.message}`);
      if (result.error.diagnostics.details) console.error(`  Supabase Details: ${result.error.diagnostics.details}`);
      if (result.error.diagnostics.hint) console.error(`  Supabase Hint   : ${result.error.diagnostics.hint}`);
    }
    if (result.error?.isAmbiguous) {
      console.error('\n⚠️ CRITICAL SAFETY DIRECTIVE:');
      console.error('- RPC call failed or returned an ambiguous network/database state.');
      console.error('- DO NOT automatically re-run or re-submit this cycle.');
      console.error('- Query hosted database catalogs to verify whether transaction committed:');
      console.error(`  SELECT count(*) FROM public.aqi_forecasts_active WHERE station_id = '${result.stationId}';`);
      console.error(`  SELECT count(*) FROM public.aqi_forecast_runs WHERE station_id = '${result.stationId}' AND cycle_anchor_at = '${result.cycleAnchor}';`);
    }
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('publish-single-cycle.ts')) {
  main().catch((err) => {
    console.error('Fatal unhandled error:', err.message || err);
    process.exit(1);
  });
}
