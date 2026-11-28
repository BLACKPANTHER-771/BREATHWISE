/**
 * Open-Meteo CAMS Global Forecast Provider Adapter
 * Server-only adapter establishing a trusted provider boundary for atmospheric model forecasts.
 * 
 * Phase 7C.2 Requirements:
 * 1. Fixed official endpoint: https://air-quality-api.open-meteo.com/v1/air-quality
 * 2. Explicit CAMS Global domain selection: domains=cams_global
 * 3. Required criteria pollutants: PM2.5, PM10, CO, NO2, SO2, O3
 * 4. Explicit whole-hour UTC cycle anchor (T_anchor).
 * 5. Exact timestamp selection (not array slicing):
 *    - Historical window: exactly 24 consecutive hourly timestamps in [T_anchor - 24h, T_anchor - 1h]
 *    - Forecast window: exactly 120 consecutive hourly timestamps in [T_anchor + 1h, T_anchor + 120h]
 * 6. Lead hours assigned strictly from validated timestamps:
 *    - Historical lead hours: -24 .. -1
 *    - Forecast lead hours: strictly 1 .. 120 (NO lead hour 0 or 121 in forecast output)
 * 7. Binds model identity internally to 'ECMWF-IFS-CAMS' (client cannot declare model_name)
 * 8. Discloses metadata availability transparently (does not fabricate model_run_at or native tags)
 * 9. Server-only execution; rejects endpoint overrides, malformed JSON, and out-of-bounds readings
 */

import 'server-only';

import {
  OpenMeteoAirQualityResponse,
  OpenMeteoCamsFetchOptions,
  OpenMeteoCamsParsedResult,
  RawHourlyModelReading,
} from './types';
import { parseStrictIsoTimestamp } from './service';

export const OPEN_METEO_AIR_QUALITY_ENDPOINT =
  'https://air-quality-api.open-meteo.com/v1/air-quality' as const;
export const TRUSTED_OPEN_METEO_HOSTNAME = 'air-quality-api.open-meteo.com' as const;

export const EXPECTED_CRITERIA_POLLUTANTS = [
  'pm10',
  'pm2_5',
  'carbon_monoxide',
  'nitrogen_dioxide',
  'sulphur_dioxide',
  'ozone',
] as const;

// Scientific concentration bounds (matching CPCB sub-index calculation bounds)
export const POLLUTANT_CONCENTRATION_BOUNDS = {
  pm25: { min: 0, max: 1500, field: 'pm2_5' },
  pm10: { min: 0, max: 2500, field: 'pm10' },
  no2: { min: 0, max: 2000, field: 'nitrogen_dioxide' },
  so2: { min: 0, max: 2000, field: 'sulphur_dioxide' },
  co_ug: { min: 0, max: 60000, field: 'carbon_monoxide' },
  o3: { min: 0, max: 1000, field: 'ozone' },
} as const;

// Allowed unit representations for mass concentration (µg/m³)
const VALID_MASS_CONCENTRATION_UNITS = new Set([
  'μg/m³', // Greek small letter mu (U+03BC)
  'µg/m³', // Micro sign (U+00B5)
  'ug/m3',
  'ug/m³',
]);

/**
 * Truncates a given date, timestamp string, or number to the UTC whole-hour boundary (minute 0, second 0, ms 0).
 */
export function truncateToUtcWholeHour(input?: string | Date | number): string {
  const date = input !== undefined ? new Date(input) : new Date();
  if (isNaN(date.getTime())) {
    throw new Error(`INVALID_ANCHOR: "${input}" is not a valid date or timestamp`);
  }
  date.setUTCMinutes(0, 0, 0);
  return date.toISOString();
}

/**
 * Strictly validates that a cycle anchor string is a valid ISO 8601 UTC whole-hour timestamp.
 * Returns the parsed epoch in milliseconds.
 */
export function validateCycleAnchor(anchor: string): number {
  if (typeof anchor !== 'string' || anchor.length < 16) {
    throw new Error(`INVALID_CYCLE_ANCHOR: cycleAnchor must be a valid ISO 8601 UTC timestamp (got "${anchor}")`);
  }

  // Must denote UTC timezone explicitly ('Z')
  if (!anchor.endsWith('Z')) {
    throw new Error(`INVALID_CYCLE_ANCHOR: cycleAnchor must be in UTC timezone ending in 'Z' (got "${anchor}")`);
  }

  const epoch = parseStrictIsoTimestamp(anchor);
  if (epoch === null) {
    throw new Error(`INVALID_CYCLE_ANCHOR: "${anchor}" does not resolve to a valid calendar date`);
  }

  // Must be strictly aligned to a whole-hour boundary (minute=0, second=0, ms=0)
  if (epoch % (3600 * 1000) !== 0) {
    throw new Error(
      `NON_HOURLY_CYCLE_ANCHOR: cycleAnchor "${anchor}" must be aligned to a whole-hour boundary (minute=0, second=0, ms=0)`
    );
  }

  return epoch;
}

/**
 * Builds the official Open-Meteo CAMS Global air quality query URL.
 * Strictly locks hostname, domain, pollutants, and timezone.
 * Defaults to past_days=2 and forecast_days=6 to guarantee full coverage around any cycle anchor hour.
 */
export function buildOpenMeteoCamsUrl(options: {
  latitude: number;
  longitude: number;
  pastDays?: number;
  forecastDays?: number;
  pastHours?: number;
  forecastHours?: number;
}): string {
  const { latitude, longitude, pastDays, forecastDays, pastHours, forecastHours } = options;

  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new Error(`INVALID_COORDINATES: Latitude must be a finite number between -90 and 90 (got ${latitude})`);
  }
  if (typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error(`INVALID_COORDINATES: Longitude must be a finite number between -180 and 180 (got ${longitude})`);
  }

  const url = new URL(OPEN_METEO_AIR_QUALITY_ENDPOINT);
  url.searchParams.set('latitude', latitude.toString());
  url.searchParams.set('longitude', longitude.toString());
  url.searchParams.set('hourly', EXPECTED_CRITERIA_POLLUTANTS.join(','));
  url.searchParams.set('domains', 'cams_global');
  url.searchParams.set('timezone', 'UTC');

  // Hour-relative parameters (preferred when specified)
  if (pastHours !== undefined) {
    if (!Number.isInteger(pastHours) || pastHours < 1 || pastHours > 168) {
      throw new Error(`INVALID_TIME_HORIZON: pastHours must be an integer between 1 and 168 (got ${pastHours})`);
    }
    url.searchParams.set('past_hours', pastHours.toString());
  } else {
    // Default to 2 past days to ensure 24h history regardless of anchor time-of-day
    const pDays = pastDays ?? 2;
    if (!Number.isInteger(pDays) || pDays < 1 || pDays > 7) {
      throw new Error(`INVALID_TIME_HORIZON: pastDays must be an integer between 1 and 7 (got ${pDays})`);
    }
    url.searchParams.set('past_days', pDays.toString());
  }

  if (forecastHours !== undefined) {
    if (!Number.isInteger(forecastHours) || forecastHours < 1 || forecastHours > 168) {
      throw new Error(`INVALID_TIME_HORIZON: forecastHours must be an integer between 1 and 168 (got ${forecastHours})`);
    }
    url.searchParams.set('forecast_hours', forecastHours.toString());
  } else {
    // Default to 6 forecast days to ensure 120h forecast regardless of anchor time-of-day
    const fDays = forecastDays ?? 6;
    if (!Number.isInteger(fDays) || fDays < 1 || fDays > 7) {
      throw new Error(`INVALID_TIME_HORIZON: forecastDays must be an integer between 1 and 7 (got ${fDays})`);
    }
    url.searchParams.set('forecast_days', fDays.toString());
  }

  return url.toString();
}

/**
 * Validates that a target URL targets the fixed official Open-Meteo endpoint.
 * Rejects port overrides, path modifications, scheme downgrade, or unauthorized domains.
 */
export function validateOpenMeteoEndpoint(urlString: string): void {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new Error('INVALID_ENDPOINT: Endpoint is not a valid URL');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`INSECURE_ENDPOINT: Only HTTPS is permitted (got ${parsed.protocol})`);
  }
  if (parsed.hostname !== TRUSTED_OPEN_METEO_HOSTNAME) {
    throw new Error(`UNAUTHORIZED_HOST: Endpoint must target ${TRUSTED_OPEN_METEO_HOSTNAME} (got ${parsed.hostname})`);
  }
  if (parsed.pathname !== '/v1/air-quality') {
    throw new Error(`UNEXPECTED_ENDPOINT_PATH: Expected /v1/air-quality (got ${parsed.pathname})`);
  }
}

/**
 * Normalizes Open-Meteo time strings into strict ISO 8601 UTC timestamps.
 * Open-Meteo with timezone=UTC formats time as "YYYY-MM-DDTHH:00".
 * Strictly requires whole-hour boundaries (minute=0, second=0).
 */
export function normalizeOpenMeteoTimestamp(rawTime: string): string {
  if (typeof rawTime !== 'string' || rawTime.length < 16) {
    throw new Error(`INVALID_TIMESTAMP: "${rawTime}" is not a valid time string`);
  }

  // Ensure format YYYY-MM-DDTHH:mm(:ss)?
  let normalized = rawTime;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawTime)) {
    normalized = `${rawTime}:00Z`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(rawTime)) {
    normalized = `${rawTime}Z`;
  } else if (!rawTime.endsWith('Z')) {
    throw new Error(`INVALID_TIMESTAMP_TIMEZONE: Timestamp "${rawTime}" must be UTC`);
  }

  const epoch = parseStrictIsoTimestamp(normalized);
  if (epoch === null) {
    throw new Error(`INVALID_TIMESTAMP: "${rawTime}" does not resolve to a valid calendar date`);
  }

  // Enforce whole-hour alignment
  if (epoch % (3600 * 1000) !== 0) {
    throw new Error(`NON_HOURLY_TIMESTAMP: Timestamp "${rawTime}" is not aligned to a whole-hour boundary`);
  }

  return new Date(epoch).toISOString();
}

/**
 * Options for parsing an Open-Meteo CAMS Global response.
 */
export interface ParseOpenMeteoCamsOptions {
  cycleAnchor?: string; // Explicit UTC whole-hour anchor (defaults to current UTC whole hour)
  expectedHistoricalHours?: number; // Defaults to 24
  expectedForecastHours?: number; // Defaults to 120
}

/**
 * Parses and strictly validates an Open-Meteo CAMS Global response payload.
 * Pure transformation from provider JSON to verified RawHourlyModelReading[] series.
 * 
 * Enforces exact timestamp selection relative to cycleAnchor:
 * - Historical window: exactly 24 consecutive hourly timestamps in [T_anchor - 24h, T_anchor - 1h]
 * - Forecast window: exactly 120 consecutive hourly timestamps in [T_anchor + 1h, T_anchor + 120h]
 * - Assigns lead hours strictly from validated timestamps:
 *   - Historical: -24 .. -1
 *   - Forecast: strictly 1 .. 120 (NO lead hour 0 or 121 in forecast output)
 */
export function parseOpenMeteoCamsResponse(
  payload: unknown,
  options?: ParseOpenMeteoCamsOptions
): OpenMeteoCamsParsedResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('MALFORMED_PROVIDER_PAYLOAD: Response must be a JSON object');
  }

  const res = payload as Partial<OpenMeteoAirQualityResponse>;

  // 1. Top-level metadata validation
  if (typeof res.latitude !== 'number' || !Number.isFinite(res.latitude)) {
    throw new Error('INVALID_PROVIDER_METADATA: Missing or non-numeric latitude');
  }
  if (typeof res.longitude !== 'number' || !Number.isFinite(res.longitude)) {
    throw new Error('INVALID_PROVIDER_METADATA: Missing or non-numeric longitude');
  }
  if (res.utc_offset_seconds !== 0 || (res.timezone !== 'UTC' && res.timezone !== 'GMT')) {
    throw new Error(`INVALID_PROVIDER_TIMEZONE: Expected UTC with 0 offset (got timezone=${res.timezone}, offset=${res.utc_offset_seconds})`);
  }

  // 2. Hourly Units Validation
  if (!res.hourly_units || typeof res.hourly_units !== 'object') {
    throw new Error('MISSING_HOURLY_UNITS: Response is missing hourly_units metadata');
  }

  const units = res.hourly_units;
  for (const pol of EXPECTED_CRITERIA_POLLUTANTS) {
    const unitVal = units[pol];
    if (typeof unitVal !== 'string' || !VALID_MASS_CONCENTRATION_UNITS.has(unitVal)) {
      throw new Error(`UNSUPPORTED_POLLUTANT_UNIT: Expected mass concentration (ug/m3) for ${pol}, received "${unitVal}"`);
    }
  }

  if (units.time !== 'iso8601') {
    throw new Error(`UNSUPPORTED_TIME_UNIT: Expected iso8601 time unit (got "${units.time}")`);
  }

  // 3. Hourly Arrays Structure & Length Parity Validation
  if (!res.hourly || typeof res.hourly !== 'object') {
    throw new Error('MISSING_HOURLY_DATA: Response is missing hourly measurements object');
  }

  const hourly = res.hourly;
  if (!Array.isArray(hourly.time)) {
    throw new Error('MISSING_TIME_SERIES: hourly.time must be an array of timestamps');
  }

  const totalPoints = hourly.time.length;
  if (totalPoints === 0) {
    throw new Error('EMPTY_TIME_SERIES: hourly.time contains 0 entries');
  }

  for (const pol of EXPECTED_CRITERIA_POLLUTANTS) {
    const arr = hourly[pol];
    if (!Array.isArray(arr)) {
      throw new Error(`MISSING_POLLUTANT_SERIES: hourly.${pol} array is missing`);
    }
    if (arr.length !== totalPoints) {
      throw new Error(
        `MISMATCHED_ARRAY_LENGTHS: hourly.${pol} length (${arr.length}) does not match hourly.time length (${totalPoints})`
      );
    }
  }

  // 4. Consecutive Hourly Sequence, Non-Chronological / Duplicate Checks & Concentration Bounds
  const readingMap = new Map<number, RawHourlyModelReading>();
  const seenEpochs = new Set<number>();
  let previousEpoch: number | null = null;
  let earliestEpoch: number | null = null;
  let latestEpoch: number | null = null;

  for (let i = 0; i < totalPoints; i++) {
    const rawTime = hourly.time[i];
    const isoTime = normalizeOpenMeteoTimestamp(rawTime);
    const epoch = parseStrictIsoTimestamp(isoTime)!;

    if (seenEpochs.has(epoch)) {
      throw new Error(`DUPLICATE_TIMESTAMP: Duplicate time slot detected at ${isoTime}`);
    }
    seenEpochs.add(epoch);

    if (previousEpoch !== null) {
      const stepIntervalMs = epoch - previousEpoch;
      if (stepIntervalMs <= 0) {
        throw new Error(
          `NON_CHRONOLOGICAL_TIMESTAMPS: Timestamps must be in strictly ascending chronological order (step interval is ${stepIntervalMs / 1000}s)`
        );
      }
      if (stepIntervalMs !== 3600 * 1000) {
        throw new Error(
          `NON_CONSECUTIVE_TIMESTAMPS: Step interval between ${hourly.time[i - 1]} and ${rawTime} is ${stepIntervalMs / 1000}s (expected 3600s)`
        );
      }
    }
    previousEpoch = epoch;

    if (earliestEpoch === null || epoch < earliestEpoch) {
      earliestEpoch = epoch;
    }
    if (latestEpoch === null || epoch > latestEpoch) {
      latestEpoch = epoch;
    }

    // Validate pollutant concentration values
    const parseVal = (rawVal: unknown, name: keyof typeof POLLUTANT_CONCENTRATION_BOUNDS): number | null => {
      if (rawVal === null || rawVal === undefined) {
        return null;
      }
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
        throw new Error(`INVALID_NUMERIC_VALUE: ${name} at index ${i} is not a finite number (${rawVal})`);
      }
      const bounds = POLLUTANT_CONCENTRATION_BOUNDS[name];
      if (rawVal < bounds.min || rawVal > bounds.max) {
        throw new Error(`CONCENTRATION_OUT_OF_BOUNDS: ${name} at index ${i} is ${rawVal} (valid range: ${bounds.min}..${bounds.max})`);
      }
      return rawVal;
    };

    readingMap.set(epoch, {
      forecast_for: isoTime,
      pm25: parseVal(hourly.pm2_5[i], 'pm25'),
      pm10: parseVal(hourly.pm10[i], 'pm10'),
      no2: parseVal(hourly.nitrogen_dioxide[i], 'no2'),
      so2: parseVal(hourly.sulphur_dioxide[i], 'so2'),
      co_ug: parseVal(hourly.carbon_monoxide[i], 'co_ug'),
      o3: parseVal(hourly.ozone[i], 'o3'),
    });
  }

  // 5. Establish Verified Cycle Anchor
  const rawAnchor = options?.cycleAnchor !== undefined ? options.cycleAnchor : truncateToUtcWholeHour(new Date());
  const anchorEpoch = validateCycleAnchor(rawAnchor);
  const canonicalAnchor = new Date(anchorEpoch).toISOString();

  // 6. Exact Timestamp Selection (relative to cycle anchor)
  const expectedHistory = options?.expectedHistoricalHours ?? 24;
  const expectedForward = options?.expectedForecastHours ?? 120;

  if (expectedHistory !== 24) {
    throw new Error(`INVALID_WINDOW_SPECIFICATION: expectedHistoricalHours must be 24 (got ${expectedHistory})`);
  }
  if (expectedForward !== 120) {
    throw new Error(`INVALID_WINDOW_SPECIFICATION: expectedForecastHours must be 120 (got ${expectedForward})`);
  }

  // Extract exactly 24 historical hours in [T_anchor - 24h, T_anchor - 1h]
  const historicalSlice: RawHourlyModelReading[] = [];
  for (let k = expectedHistory; k >= 1; k--) {
    const targetEpoch = anchorEpoch - k * 3600 * 1000;
    const reading = readingMap.get(targetEpoch);
    if (!reading) {
      const targetIso = new Date(targetEpoch).toISOString();
      throw new Error(
        `MISSING_HISTORICAL_HOUR: Required historical hour ${targetIso} (-${k}h relative to cycle anchor ${canonicalAnchor}) is missing from provider response`
      );
    }
    const derivedLeadHour = Math.round((targetEpoch - anchorEpoch) / (3600 * 1000));
    historicalSlice.push({
      ...reading,
      lead_hour: derivedLeadHour, // -24 .. -1
    });
  }

  // Extract exactly 120 forecast hours in [T_anchor + 1h, T_anchor + 120h]
  const forwardSlice: RawHourlyModelReading[] = [];
  for (let j = 1; j <= expectedForward; j++) {
    const targetEpoch = anchorEpoch + j * 3600 * 1000;
    const reading = readingMap.get(targetEpoch);
    if (!reading) {
      const targetIso = new Date(targetEpoch).toISOString();
      throw new Error(
        `MISSING_FORECAST_HOUR: Required forecast hour ${targetIso} (+${j}h relative to cycle anchor ${canonicalAnchor}) is missing from provider response`
      );
    }
    const derivedLeadHour = Math.round((targetEpoch - anchorEpoch) / (3600 * 1000));
    forwardSlice.push({
      ...reading,
      lead_hour: derivedLeadHour, // strictly 1 .. 120
    });
  }

  // 7. Rigorous Invariant Assertions
  if (historicalSlice.length !== 24) {
    throw new Error(`INTEGRITY_VIOLATION: Historical window must contain exactly 24 readings (got ${historicalSlice.length})`);
  }
  if (forwardSlice.length !== 120) {
    throw new Error(`INTEGRITY_VIOLATION: Forecast window must contain exactly 120 readings (got ${forwardSlice.length})`);
  }

  // Assert forward lead hours strictly 1..120 (NO 0, NO 121)
  const hasZeroLead = forwardSlice.some((f) => f.lead_hour === 0);
  const hasInvalidLead = forwardSlice.some((f) => (f.lead_hour ?? 0) < 1 || (f.lead_hour ?? 0) > 120);
  if (hasZeroLead || hasInvalidLead) {
    throw new Error('INTEGRITY_VIOLATION: Forward forecast steps must strictly possess lead_hour in range 1..120');
  }

  return {
    provider: 'open-meteo',
    domain: 'cams_global',
    model_name: 'ECMWF-IFS-CAMS', // Locked server-side identity
    cycleAnchor: canonicalAnchor,
    coordinates: {
      latitude: res.latitude,
      longitude: res.longitude,
    },
    utc_offset_seconds: res.utc_offset_seconds ?? 0,
    generationtime_ms: res.generationtime_ms ?? 0,
    historicalHourly: historicalSlice,
    forwardHourly: forwardSlice,
    timelineCoverage: {
      total_hours_received: totalPoints,
      historical_hours_count: historicalSlice.length,
      forward_hours_count: forwardSlice.length,
      earliest_timestamp: new Date(earliestEpoch!).toISOString(),
      latest_timestamp: new Date(latestEpoch!).toISOString(),
    },
    anchorWindowCoverage: {
      historical_start: historicalSlice[0].forecast_for,
      historical_end: historicalSlice[historicalSlice.length - 1].forecast_for,
      forecast_start: forwardSlice[0].forecast_for,
      forecast_end: forwardSlice[forwardSlice.length - 1].forecast_for,
    },
    metadataStatus: {
      model_run_at_available: false,
      provider_run_id_available: false,
      exact_native_timestamps_available: false,
      cadence_note:
        'Open-Meteo Air Quality API distributes hourly interpolated steps derived from 3-hourly ECMWF CAMS Global runs. The API response does not provide model initialization timestamps (model_run_at) or per-hour native vs. interpolated provenance markers.',
    },
  };
}

/**
 * Server-only fetch function for Open-Meteo CAMS Global forecast data.
 * Executes request, validates endpoint and content-type, and parses into verified RawHourlyModelReading[] series.
 */
export async function fetchOpenMeteoCamsForecast(
  options: OpenMeteoCamsFetchOptions
): Promise<OpenMeteoCamsParsedResult> {
  const url = buildOpenMeteoCamsUrl(options);
  validateOpenMeteoEndpoint(url);

  const fetcher = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10000;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      throw new Error(`OPEN_METEO_TIMEOUT: Request exceeded timeout of ${timeoutMs}ms`);
    }
    throw new Error(`OPEN_METEO_NETWORK_ERROR: Failed to connect to Open-Meteo API (${err.message})`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`OPEN_METEO_HTTP_ERROR: Provider returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`INVALID_CONTENT_TYPE: Expected application/json (got "${contentType}")`);
  }

  let jsonPayload: unknown;
  try {
    jsonPayload = await response.json();
  } catch (err: any) {
    throw new Error(`MALFORMED_JSON_RESPONSE: Failed to parse provider response as JSON (${err.message})`);
  }

  return parseOpenMeteoCamsResponse(jsonPayload, {
    cycleAnchor: options.cycleAnchor,
    expectedHistoricalHours: 24,
    expectedForecastHours: 120,
  });
}
