/**
 * Server-Side Forecast Ingestion Dry-Run Module
 * Phase 7C.12: Server-Side Forecast Ingestion Integration & Dry-Run
 * 
 * Orchestrates a complete dry-run ingestion cycle connecting:
 * 1. Station location and cycle anchor input validation
 * 2. Official Open-Meteo CAMS adapter (ECMWF-IFS-CAMS)
 * 3. Verified local cycle assembly and CPCB rolling average engine
 * 4. Pre-publication contract validation
 * 5. Sanitized execution receipt generation
 * 
 * STRICT SAFETY BOUNDARIES:
 * - Does NOT invoke publish_active_forecast_cycle RPC.
 * - Does NOT perform any INSERT, UPDATE, DELETE on database tables.
 * - Does NOT expose public or unauthenticated API endpoints.
 * - Does NOT activate Cloudflare Cron.
 * - Returns sanitized receipt only (no secrets, raw provider payloads, or stack traces).
 */

import 'server-only';

import {
  ForecastCyclePayload,
  SupportedForecastModel,
  FORECAST_DISCLAIMER_TEXT,
} from './types';
import {
  fetchOpenMeteoCamsForecast,
  validateCycleAnchor,
} from './open-meteo-adapter';
import {
  assembleLocalForecastCycle,
  validateForecastCycle,
} from './service';

export interface ForecastDryRunLocation {
  station_id: string;
  latitude: number;
  longitude: number;
}

export interface PollutantCompletenessSummary {
  present_count: number;
  missing_count: number;
  completeness_pct: number;
}

export interface ForecastDryRunReceipt {
  status: 'success' | 'failed';
  station_id: string;
  cycle_anchor_at: string;
  provider: 'open-meteo';
  model_name: SupportedForecastModel;
  model_run_at: string | null;
  total_forecast_steps: number;
  time_range: {
    start_forecast_for: string;
    end_forecast_for: string;
  } | null;
  pollutant_completeness: Record<
    'pm25' | 'pm10' | 'no2' | 'so2' | 'co' | 'o3',
    PollutantCompletenessSummary
  > | null;
  insufficient_data: {
    has_insufficient_data_steps: boolean;
    insufficient_data_step_count: number;
    valid_step_count: number;
  } | null;
  validation_outcome: {
    valid: boolean;
    disclaimer: string;
    is_rolling_average: boolean;
    provenance_summary: {
      window_hours: number;
      valid_time_slots: number;
      forward_slots: number;
    };
  } | null;
  published_to_database: false;
  executed_at: string;
  error?: {
    code: string;
    message: string;
  };
}

export interface ForecastDryRunOptions {
  location: ForecastDryRunLocation;
  cycleAnchor: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  throwOnError?: boolean;
}

export class ForecastDryRunError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ForecastDryRunError';
    this.code = code;
  }
}

/**
 * Validates the station location input parameters.
 */
export function validateDryRunLocation(location: unknown): ForecastDryRunLocation {
  if (!location || typeof location !== 'object') {
    throw new ForecastDryRunError(
      'INVALID_LOCATION',
      'Location input must be a non-null object with station_id, latitude, and longitude.'
    );
  }

  const loc = location as Record<string, unknown>;

  if (typeof loc.station_id !== 'string' || !/^[a-zA-Z0-9_\-:.]{1,64}$/.test(loc.station_id)) {
    throw new ForecastDryRunError(
      'INVALID_STATION_ID',
      `Station identifier must be an alphanumeric string 1..64 chars (got "${loc.station_id}").`
    );
  }

  if (
    typeof loc.latitude !== 'number' ||
    !Number.isFinite(loc.latitude) ||
    loc.latitude < -90 ||
    loc.latitude > 90
  ) {
    throw new ForecastDryRunError(
      'INVALID_LATITUDE',
      `Latitude must be a finite number between -90 and 90 (got ${loc.latitude}).`
    );
  }

  if (
    typeof loc.longitude !== 'number' ||
    !Number.isFinite(loc.longitude) ||
    loc.longitude < -180 ||
    loc.longitude > 180
  ) {
    throw new ForecastDryRunError(
      'INVALID_LONGITUDE',
      `Longitude must be a finite number between -180 and 180 (got ${loc.longitude}).`
    );
  }

  return {
    station_id: loc.station_id,
    latitude: loc.latitude,
    longitude: loc.longitude,
  };
}

/**
 * Computes per-pollutant completeness summary over the 120 forward forecast steps.
 */
function computePollutantCompleteness(
  payload: ForecastCyclePayload
): Record<'pm25' | 'pm10' | 'no2' | 'so2' | 'co' | 'o3', PollutantCompletenessSummary> {
  const steps = payload.cycle;
  const total = steps.length;

  const countFor = (predicate: (step: (typeof steps)[0]) => boolean): PollutantCompletenessSummary => {
    const present = steps.filter(predicate).length;
    const missing = total - present;
    const completeness_pct = total > 0 ? Math.round((present / total) * 10000) / 100 : 0;
    return { present_count: present, missing_count: missing, completeness_pct };
  };

  return {
    pm25: countFor((s) => s.pm25 !== null && s.pm25 !== undefined),
    pm10: countFor((s) => s.pm10 !== null && s.pm10 !== undefined),
    no2: countFor((s) => s.no2 !== null && s.no2 !== undefined),
    so2: countFor((s) => s.so2 !== null && s.so2 !== undefined),
    co: countFor((s) => s.co_concentration_mg !== null && s.co_concentration_mg !== undefined),
    o3: countFor((s) => s.o3 !== null && s.o3 !== undefined),
  };
}

/**
 * Sanitizes an error into a safe code and message without exposing secrets or stacks.
 */
function sanitizeError(err: unknown): { code: string; message: string } {
  if (err instanceof ForecastDryRunError) {
    return { code: err.code, message: err.message };
  }

  if (err instanceof Error) {
    const msg = err.message || 'Unknown error during dry-run execution';
    // Match common error prefixes in the forecast pipeline
    const match = msg.match(/^([A-Z0-9_]{3,40}):\s*(.*)$/);
    if (match) {
      return {
        code: match[1],
        message: match[2].slice(0, 300),
      };
    }
    return {
      code: 'DRY_RUN_EXECUTION_ERROR',
      message: msg.slice(0, 300),
    };
  }

  return {
    code: 'UNKNOWN_ERROR',
    message: 'An unexpected non-Error exception occurred during dry run.',
  };
}

/**
 * Orchestrates a server-side dry run of atmospheric forecast ingestion.
 * Fetches Open-Meteo CAMS forecast, calculates rolling averages in memory,
 * verifies CPCB NAQI and schema compliance, and returns an execution receipt.
 * 
 * Guarantees: ZERO database writes and ZERO RPC invocations.
 */
export async function dryRunForecastIngestion(
  options: ForecastDryRunOptions
): Promise<ForecastDryRunReceipt> {
  const executedAt = new Date().toISOString();
  let validatedLoc: ForecastDryRunLocation | null = null;
  let validatedAnchor: string = '';

  try {
    // 1. Validate station location input
    validatedLoc = validateDryRunLocation(options?.location);

    // 2. Validate cycle anchor (must be ISO 8601 UTC whole hour ending in 'Z')
    if (!options?.cycleAnchor || typeof options.cycleAnchor !== 'string') {
      throw new ForecastDryRunError(
        'INVALID_CYCLE_ANCHOR',
        'cycleAnchor must be a non-empty ISO 8601 UTC timestamp string.'
      );
    }
    validateCycleAnchor(options.cycleAnchor);
    validatedAnchor = options.cycleAnchor;

    // 3. Invoke Open-Meteo CAMS adapter with enforced trusted endpoint and internal model binding
    const adapterResult = await fetchOpenMeteoCamsForecast({
      latitude: validatedLoc.latitude,
      longitude: validatedLoc.longitude,
      cycleAnchor: validatedAnchor,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs ?? 10000,
    });

    // 4. Assemble and compute 120-hour forecast cycle via internal rolling average engine
    const payload = assembleLocalForecastCycle({
      station_id: validatedLoc.station_id,
      adapterResult,
    });

    // 5. Pre-validate assembled cycle against all contract constraints
    const validation = validateForecastCycle(payload);
    if (!validation.valid) {
      throw new ForecastDryRunError(
        'VALIDATION_FAILED',
        `Assembled forecast cycle failed contract validation: ${validation.errors.join('; ')}`
      );
    }

    // 6. Compute completeness and insufficient data metrics
    const completeness = computePollutantCompleteness(payload);
    const insufficientSteps = payload.cycle.filter(
      (s) => s.aqi_category === 'insufficient-data'
    );
    const pm25Provenance = (payload.cycle[0]?.averaging_provenance as any)?.pm25;

    // 7. Produce sanitized success dry-run receipt
    return {
      status: 'success',
      station_id: payload.station_id,
      cycle_anchor_at: payload.cycle_anchor_at,
      provider: 'open-meteo',
      model_name: payload.model_name as SupportedForecastModel,
      model_run_at: payload.model_run_at ?? null, // transparently null for Open-Meteo, never fabricated
      total_forecast_steps: payload.cycle.length,
      time_range: {
        start_forecast_for: payload.cycle[0].forecast_for,
        end_forecast_for: payload.cycle[payload.cycle.length - 1].forecast_for,
      },
      pollutant_completeness: completeness,
      insufficient_data: {
        has_insufficient_data_steps: insufficientSteps.length > 0,
        insufficient_data_step_count: insufficientSteps.length,
        valid_step_count: payload.cycle.length - insufficientSteps.length,
      },
      validation_outcome: {
        valid: true,
        disclaimer: FORECAST_DISCLAIMER_TEXT,
        is_rolling_average: payload.cycle.every((s) => s.is_rolling_average === true),
        provenance_summary: {
          window_hours: pm25Provenance?.window_hours ?? 24,
          valid_time_slots: pm25Provenance?.valid_time_slots ?? 24,
          forward_slots: payload.cycle.length,
        },
      },
      published_to_database: false,
      executed_at: executedAt,
    };
  } catch (err: unknown) {
    const sanitized = sanitizeError(err);

    if (options?.throwOnError) {
      throw new ForecastDryRunError(sanitized.code, sanitized.message);
    }

    return {
      status: 'failed',
      station_id: validatedLoc?.station_id ?? (options?.location?.station_id || 'unknown'),
      cycle_anchor_at: validatedAnchor || (options?.cycleAnchor || 'unknown'),
      provider: 'open-meteo',
      model_name: 'ECMWF-IFS-CAMS',
      model_run_at: null,
      total_forecast_steps: 0,
      time_range: null,
      pollutant_completeness: null,
      insufficient_data: null,
      validation_outcome: null,
      published_to_database: false,
      executed_at: executedAt,
      error: sanitized,
    };
  }
}
