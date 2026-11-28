/**
 * BreatheWise Air Quality Forecast Service
 * Handles server-side forecast data transformation, pre-validation, and database publication.
 * Phase 7B.4: Strict calendar date validation, decimal-safe CPCB calculations,
 * pollutant-specific trailing rolling averaging (24h/8h), and anti-fabrication gates.
 */

import 'server-only';

import {
  ForecastCyclePayload,
  ForecastHourlyStep,
  PublishForecastCycleReceipt,
  PublishForecastInput,
  AqiForecastActiveRecord,
  FORECAST_DISCLAIMER_TEXT,
  ForecastCategory,
  ForecastDominantPollutant,
  RawHourlyModelReading,
  AveragingProvenance,
  CPCB_AVERAGING_CONFIGS,
  SupportedForecastModel,
  SupportedSourceCadence,
  TRUSTED_PROVIDER_CADENCE_REGISTRY,
  OpenMeteoCamsParsedResult,
} from './types';
import {
  calculateSubIndex,
  getCategoryFromSubIndex,
  normalizeConcentration,
  roundToDecimal,
  CPCB_TIE_BREAK_ORDER,
} from '../cpcb-aqi';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

// Strict ISO 8601 timestamp regex with mandatory UTC 'Z' or numeric offset
export const ISO_8601_TZ_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Strict ISO 8601 calendar date and timestamp validator.
 * Validates:
 * 1. Strict syntax: YYYY-MM-DDTHH:mm:ss(.sss)?(Z|[+-]HH:mm)
 * 2. Range: Month 1..12, Day 1..daysInMonth(year, month), Hour 0..23, Minute 0..59, Second 0..59
 * 3. Leap years: Feb 29 allowed ONLY in leap years (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))
 * 4. Timezone offset: range -14:00 to +14:00, minute offset <= 59
 * 5. Returns parsed absolute epoch ms if valid, or null if invalid (rejecting calendar rollover).
 */
export function parseStrictIsoTimestamp(timestamp: string): number | null {
  if (typeof timestamp !== 'string') return null;

  const match = timestamp.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|([+-])(\d{2}):(\d{2}))$/
  );
  if (!match) return null;

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = parseInt(match[6], 10);
  const tzDesignator = match[8];

  // Calendar validation
  if (month < 1 || month > 12) return null;
  if (hour < 0 || hour > 23) return null;
  if (minute < 0 || minute > 59) return null;
  if (second < 0 || second > 59) return null;

  // Days in month validation accounting for Gregorian leap years
  const isLeap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > daysInMonth[month]) return null;

  // Timezone offset validation: -14:00 to +14:00
  let offsetMinutes = 0;
  if (tzDesignator !== 'Z') {
    const tzSign = match[9] === '-' ? -1 : 1;
    const tzHours = parseInt(match[10], 10);
    const tzMinutes = parseInt(match[11], 10);

    if (tzHours > 14 || (tzHours === 14 && tzMinutes !== 0) || tzMinutes > 59) {
      return null;
    }
    offsetMinutes = tzSign * (tzHours * 60 + tzMinutes);
  }

  // Calculate exact UTC epoch ms without silent calendar rollovers
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60 * 1000;
  if (match[7]) {
    const fracStr = match[7].slice(0, 3).padEnd(3, '0');
    return utcMs + parseInt(fracStr, 10);
  }

  return utcMs;
}

/**
 * Server-side trusted CO unit conversion.
 * Converts raw atmospheric model CO concentration (µg/m³) to CPCB standard (mg/m³).
 * Formula: co_mg = roundToDecimal(co_ug * 0.001, 4)
 * Retains 4-decimal precision, enforces 0..60.0 mg/m³ bounds, and attaches provenance metadata.
 */
export function convertCoToMg(coUg: number | null): {
  co_concentration_ug: number | null;
  co_concentration_mg: number | null;
  co_unit: 'mg/m3';
  co_conversion_factor: 0.001;
} {
  if (coUg === null) {
    return {
      co_concentration_ug: null,
      co_concentration_mg: null,
      co_unit: 'mg/m3',
      co_conversion_factor: 0.001,
    };
  }

  if (typeof coUg !== 'number' || !Number.isFinite(coUg) || coUg < 0 || coUg > 60000) {
    throw new Error(`Invalid co_ug value: ${coUg}. Must be finite number in range 0..60000.`);
  }

  const coMg = roundToDecimal(coUg * 0.001, 4);
  if (coMg > 60.0) {
    throw new Error(`Converted co_mg exceeds physical ceiling of 60.0 mg/m³: ${coMg}`);
  }

  return {
    co_concentration_ug: coUg,
    co_concentration_mg: coMg,
    co_unit: 'mg/m3',
    co_conversion_factor: 0.001,
  };
}

export interface ComputeRollingOptions {
  historicalHourly?: RawHourlyModelReading[];
  modelName?: SupportedForecastModel | string;
}

/**
 * Computes trailing rolling averages per CPCB NAQI guidelines:
 * - PM2.5, PM10, NO2, SO2: 24-hour trailing rolling average (>= 16 valid hours required)
 * - CO, O3: 8-hour trailing rolling average (>= 6 valid hours required)
 *
 * Phase 7B.5 Hardening:
 * 1. Strictly trailing: For step at T_valid, window includes points in [T_valid - (W-1)h, T_valid].
 * 2. No lookahead: Observations with timestamp > T_valid are strictly excluded.
 * 3. Never treats missing data as zero: Excluded from mean.
 * 4. Incomplete windows (N < minRequired) result in null for that pollutant.
 * 5. Decimal normalization uses roundToDecimal() matching PostgreSQL round(numeric, scale).
 * 6. Idempotent across ALL steps: If every step is already marked is_rolling_average with valid provenance,
 *    returns directly without double averaging. Rejects mixed states.
 * 7. Deduplication by distinct UTC time slot: Duplicate records at the same timestamp never inflate completeness.
 * 8. Conflicting duplicate values at the same timestamp are strictly rejected (fail-closed).
 * 9. Invalid historical timestamps are strictly rejected (never converted to epoch zero).
 * 10. Documents source_cadence ('native_hourly' vs 'interpolated_hourly') and is_interpolated flag.
 */
export function computeRollingForecastCycle(
  forwardHourly: Array<{
    lead_hour?: number;
    forecast_for: string;
    pm25: number | null;
    pm10: number | null;
    no2: number | null;
    so2: number | null;
    co_ug?: number | null;
    co_concentration_ug?: number | null;
    o3: number | null;
    is_rolling_average?: boolean;
    averaging_provenance?: Record<string, AveragingProvenance>;
  }>,
  options?: ComputeRollingOptions
): ForecastHourlyStep[] {
  if (!Array.isArray(forwardHourly) || forwardHourly.length === 0) {
    throw new Error('forwardHourly must be a non-empty array');
  }

  // 1. Double-Averaging & Idempotency Check across EVERY element
  const allAlreadyAveraged = forwardHourly.every(
    (f: any) =>
      f.is_rolling_average === true &&
      f.averaging_provenance &&
      typeof f.averaging_provenance === 'object'
  );

  const someAlreadyAveraged = forwardHourly.some((f: any) => f.is_rolling_average === true);

  if (someAlreadyAveraged && !allAlreadyAveraged) {
    throw new Error(
      'INCONSISTENT_CYCLE: Mixed rolling-average and instantaneous steps detected. Every step must be uniform.'
    );
  }

  if (allAlreadyAveraged) {
    // Return verified cycle directly to prevent double averaging
    return forwardHourly as ForecastHourlyStep[];
  }

  // 2. Strict Historical & Forward Timestamp Validation (Fail-closed: No epoch 0 conversion)
  if (options?.historicalHourly) {
    for (const h of options.historicalHourly) {
      const ep = parseStrictIsoTimestamp(h.forecast_for);
      if (ep === null) {
        throw new Error(
          `INVALID_HISTORICAL_TIMESTAMP: "${h.forecast_for}" is not a valid ISO 8601 calendar date. Historical entries cannot be converted to epoch zero.`
        );
      }
    }
  }

  for (const f of forwardHourly) {
    const ep = parseStrictIsoTimestamp(f.forecast_for);
    if (ep === null) {
      throw new Error(`INVALID_FORWARD_TIMESTAMP: "${f.forecast_for}" is not a valid ISO 8601 calendar date.`);
    }
  }

  // 3. Deduplication by Distinct UTC Time Slot & Conflicting Duplicate Detection
  interface SlotReading {
    epoch: number;
    iso: string;
    pm25: number | null;
    pm10: number | null;
    no2: number | null;
    so2: number | null;
    co_ug: number | null;
    o3: number | null;
  }

  const slotMap = new Map<number, SlotReading>();

  const rawPoints: SlotReading[] = [
    ...(options?.historicalHourly || []).map((h) => ({
      epoch: parseStrictIsoTimestamp(h.forecast_for)!,
      iso: h.forecast_for,
      pm25: h.pm25 ?? null,
      pm10: h.pm10 ?? null,
      no2: h.no2 ?? null,
      so2: h.so2 ?? null,
      co_ug: h.co_ug ?? (h as any).co_concentration_ug ?? null,
      o3: h.o3 ?? null,
    })),
    ...forwardHourly.map((f) => ({
      epoch: parseStrictIsoTimestamp(f.forecast_for)!,
      iso: f.forecast_for,
      pm25: f.pm25 ?? null,
      pm10: f.pm10 ?? null,
      no2: f.no2 ?? null,
      so2: f.so2 ?? null,
      co_ug: (f as any).co_ug ?? (f as any).co_concentration_ug ?? null,
      o3: f.o3 ?? null,
    })),
  ];

  for (const pt of rawPoints) {
    const slotKey = pt.epoch;
    const existing = slotMap.get(slotKey);
    if (!existing) {
      slotMap.set(slotKey, pt);
    } else {
      // Check for conflicting duplicate values at the same timestamp
      const hasConflict =
        (existing.pm25 !== null && pt.pm25 !== null && existing.pm25 !== pt.pm25) ||
        (existing.pm10 !== null && pt.pm10 !== null && existing.pm10 !== pt.pm10) ||
        (existing.no2 !== null && pt.no2 !== null && existing.no2 !== pt.no2) ||
        (existing.so2 !== null && pt.so2 !== null && existing.so2 !== pt.so2) ||
        (existing.co_ug !== null && pt.co_ug !== null && existing.co_ug !== pt.co_ug) ||
        (existing.o3 !== null && pt.o3 !== null && existing.o3 !== pt.o3);

      if (hasConflict) {
        throw new Error(
          `CONFLICTING_DUPLICATE_READINGS: Conflicting pollutant measurements detected at timestamp ${pt.iso}. Duplicate values must be identical.`
        );
      }
      // If identical, deduplicate cleanly without inflating sample count
    }
  }

  const deduplicatedPoints = Array.from(slotMap.values()).sort((a, b) => a.epoch - b.epoch);
  const modelName = options?.modelName ?? 'ECMWF-IFS-CAMS';
  const cadenceConfig = TRUSTED_PROVIDER_CADENCE_REGISTRY[modelName];
  if (!cadenceConfig) {
    throw new Error(
      `UNSUPPORTED_FORECAST_MODEL: Model '${modelName}' is not registered in the trusted provider cadence registry.`
    );
  }

  const steps: ForecastHourlyStep[] = [];

  for (let idx = 0; idx < forwardHourly.length; idx++) {
    const step = forwardHourly[idx];
    const targetEpoch = parseStrictIsoTimestamp(step.forecast_for)!;
    const provenance: Record<string, AveragingProvenance> = {};
    const leadHour = step.lead_hour ?? (idx + 1);

    // Helper to calculate trailing rolling average using distinct hourly slots
    const getAvg = (
      pollutant: 'pm25' | 'pm10' | 'no2' | 'so2' | 'co' | 'o3',
      windowHours: number,
      minRequiredHours: number
    ): number | null => {
      const windowStartEpoch = targetEpoch - (windowHours - 1) * 3600 * 1000;

      // Select points strictly within [windowStartEpoch, targetEpoch] - NO FUTURE LOOKAHEAD
      // All points in deduplicatedPoints represent distinct UTC time slots
      const windowPoints = deduplicatedPoints.filter(
        (p) => p.epoch >= windowStartEpoch && p.epoch <= targetEpoch
      );

      const validValues: number[] = [];
      for (const p of windowPoints) {
        let val: number | null = null;
        if (pollutant === 'co') {
          val = p.co_ug;
        } else {
          val = p[pollutant];
        }

        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          validValues.push(val);
        }
      }

      const distinctValidSlots = validValues.length;
      const missingSlots = windowHours - distinctValidSlots;
      const completenessRatio = roundToDecimal(distinctValidSlots / windowHours, 3);
      const nativeObservationCount = cadenceConfig.is_interpolated
        ? Math.ceil(distinctValidSlots / cadenceConfig.native_time_step_hours)
        : distinctValidSlots;
      const interpolatedSlotCount = cadenceConfig.is_interpolated
        ? distinctValidSlots - nativeObservationCount
        : 0;

      provenance[pollutant] = {
        window_hours: windowHours,
        valid_time_slots: distinctValidSlots,
        native_observation_count: nativeObservationCount,
        interpolated_slot_count: interpolatedSlotCount,
        completeness_ratio: completenessRatio,
        window_start: new Date(windowStartEpoch).toISOString(),
        window_end: new Date(targetEpoch).toISOString(),
        source_cadence: cadenceConfig.source_cadence,
        is_interpolated: cadenceConfig.is_interpolated,
        missing_slots_detected: missingSlots,
        aggregation_method: cadenceConfig.aggregation_method,
        methodology_version: cadenceConfig.methodology_version,
        is_native_count_estimated: cadenceConfig.is_interpolated,
      };

      if (distinctValidSlots < minRequiredHours) {
        return null;
      }

      const sum = validValues.reduce((acc, v) => acc + v, 0);
      const rawAvg = sum / distinctValidSlots;
      return roundToDecimal(rawAvg, 2);
    };

    // 24h rolling averages for PM2.5, PM10, NO2, SO2
    const avgPm25 = getAvg('pm25', 24, 16);
    const avgPm10 = getAvg('pm10', 24, 16);
    const avgNo2 = getAvg('no2', 24, 16);
    const avgSo2 = getAvg('so2', 24, 16);

    // 8h rolling averages for CO and O3
    const avgCoUg = getAvg('co', 8, 6);
    const avgO3 = getAvg('o3', 8, 6);

    // CO unit conversion on the 8h rolling average
    const coData = convertCoToMg(avgCoUg);

    // Calculate deterministic AQI from rolling averaged concentrations
    const aqiCalc = calculateDeterministicForecastAqi({
      pm25: avgPm25,
      pm10: avgPm10,
      no2: avgNo2,
      so2: avgSo2,
      co_mg: coData.co_concentration_mg,
      o3: avgO3,
    });

    steps.push({
      lead_hour: leadHour,
      forecast_for: step.forecast_for,
      aqi: aqiCalc.aqi,
      aqi_category: aqiCalc.aqi_category,
      dominant_pollutant: aqiCalc.dominant_pollutant,
      pm25: avgPm25,
      pm10: avgPm10,
      no2: avgNo2,
      so2: avgSo2,
      co_concentration_ug: coData.co_concentration_ug,
      co_concentration_mg: coData.co_concentration_mg,
      co_unit: coData.co_unit,
      co_conversion_factor: coData.co_conversion_factor,
      o3: avgO3,
      disclaimer: FORECAST_DISCLAIMER_TEXT,
      is_rolling_average: true,
      averaging_provenance: provenance,
    });
  }

  return steps;
}

/**
 * Deterministically computes the CPCB-breakpoint-equivalent forecast indicator
 * from criteria pollutant concentrations using CPCB NAQI guidelines.
 *
 * Rules:
 * - PM2.5, PM10, NO2, SO2, O3 normalized by rounding to nearest integer.
 * - CO normalized by rounding to 1 decimal place (mg/m³).
 * - Minimum completeness: at least 3 valid criteria pollutants AND at least 1 particulate (PM2.5 or PM10).
 * - If criteria fail: returns aqi = 0, category = 'insufficient-data', dominant = 'none'.
 * - If criteria pass: returns max(sub-indices) with category 0–50: 'good', etc.
 * - Applies deterministic tie-breaking: ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3'].
 */
export function calculateDeterministicForecastAqi(step: {
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co_mg: number | null;
  o3: number | null;
}): {
  aqi: number;
  aqi_category: ForecastCategory;
  dominant_pollutant: ForecastDominantPollutant;
  validCriteriaCount: number;
  hasParticulate: boolean;
} {
  const subIndices: Array<{ pollutant: ForecastDominantPollutant; subIndex: number }> = [];

  // PM2.5
  if (step.pm25 !== null && Number.isFinite(step.pm25) && step.pm25 >= 0 && step.pm25 <= 1500) {
    const res = calculateSubIndex('pm25', step.pm25, 'µg/m³');
    if (res) subIndices.push({ pollutant: 'pm25', subIndex: res.subIndex });
  }

  // PM10
  if (step.pm10 !== null && Number.isFinite(step.pm10) && step.pm10 >= 0 && step.pm10 <= 2500) {
    const res = calculateSubIndex('pm10', step.pm10, 'µg/m³');
    if (res) subIndices.push({ pollutant: 'pm10', subIndex: res.subIndex });
  }

  // NO2
  if (step.no2 !== null && Number.isFinite(step.no2) && step.no2 >= 0 && step.no2 <= 2000) {
    const res = calculateSubIndex('no2', step.no2, 'µg/m³');
    if (res) subIndices.push({ pollutant: 'no2', subIndex: res.subIndex });
  }

  // SO2
  if (step.so2 !== null && Number.isFinite(step.so2) && step.so2 >= 0 && step.so2 <= 2000) {
    const res = calculateSubIndex('so2', step.so2, 'µg/m³');
    if (res) subIndices.push({ pollutant: 'so2', subIndex: res.subIndex });
  }

  // CO (in mg/m³)
  if (step.co_mg !== null && Number.isFinite(step.co_mg) && step.co_mg >= 0 && step.co_mg <= 60.0) {
    const res = calculateSubIndex('co', step.co_mg, 'mg/m³');
    if (res) subIndices.push({ pollutant: 'co', subIndex: res.subIndex });
  }

  // O3
  if (step.o3 !== null && Number.isFinite(step.o3) && step.o3 >= 0 && step.o3 <= 1000) {
    const res = calculateSubIndex('o3', step.o3, 'µg/m³');
    if (res) subIndices.push({ pollutant: 'o3', subIndex: res.subIndex });
  }

  const hasParticulate = subIndices.some((s) => s.pollutant === 'pm25' || s.pollutant === 'pm10');
  const validCriteriaCount = subIndices.length;

  if (validCriteriaCount < 3 || !hasParticulate) {
    return {
      aqi: 0,
      aqi_category: 'insufficient-data',
      dominant_pollutant: 'none',
      validCriteriaCount,
      hasParticulate,
    };
  }

  let maxSub = -1;
  for (const s of subIndices) {
    if (s.subIndex > maxSub) {
      maxSub = s.subIndex;
    }
  }

  // Deterministic tie-breaking priority
  let dominant: ForecastDominantPollutant = 'pm25';
  for (const key of CPCB_TIE_BREAK_ORDER) {
    const match = subIndices.find((s) => s.pollutant === key && s.subIndex === maxSub);
    if (match) {
      dominant = match.pollutant;
      break;
    }
  }

  const category = getCategoryFromSubIndex(maxSub) as ForecastCategory;

  return {
    aqi: maxSub,
    aqi_category: category,
    dominant_pollutant: dominant,
    validCriteriaCount,
    hasParticulate,
  };
}

/**
 * Pre-validator ensuring payloads strictly conform to the Migration 5 RPC specification.
 * Enforces JSON types, missing key detection, Number.isInteger(), Number.isFinite(),
 * strict calendar ISO-8601 validation (no Date.parse rollover), CPCB AQI/category mapping (including valid 0/good),
 * pollutant completeness, and exact sequence alignment.
 */
export function validateForecastCycle(payload: ForecastCyclePayload): ValidationResult {
  const errors: string[] = [];

  if (!payload.station_id || typeof payload.station_id !== 'string' || payload.station_id.trim().length === 0) {
    errors.push('station_id must be a non-empty string');
  }

  if (!payload.model_name || typeof payload.model_name !== 'string' || payload.model_name.trim().length === 0) {
    errors.push('model_name must be a non-empty string');
  }

  const hasExplicitCycleAnchor = Boolean(payload.cycle_anchor_at);
  const anchorTime = payload.cycle_anchor_at || (payload as any).model_run_at;
  const cycleAnchorEpoch = parseStrictIsoTimestamp(anchorTime);
  if (cycleAnchorEpoch === null) {
    const fieldName = hasExplicitCycleAnchor ? 'cycle_anchor_at' : 'model_run_at';
    errors.push(`${fieldName} must be a valid ISO 8601 calendar date string with explicit UTC timezone (Z or offset)`);
    return { valid: false, errors };
  }

  if (hasExplicitCycleAnchor && payload.model_run_at !== null && payload.model_run_at !== undefined) {
    const mrEpoch = parseStrictIsoTimestamp(payload.model_run_at);
    if (mrEpoch === null) {
      errors.push('model_run_at must be null or a valid ISO 8601 calendar date string with explicit UTC timezone (Z or offset)');
      return { valid: false, errors };
    }
  }

  if (!Array.isArray(payload.cycle)) {
    errors.push('cycle must be an array');
    return { valid: false, errors };
  }

  if (payload.cycle.length !== 120) {
    errors.push(`cycle must contain exactly 120 elements, received ${payload.cycle.length}`);
    return { valid: false, errors };
  }

  const seenLeadHours = new Set<number>();
  const seenTimestamps = new Set<number>();

  const requiredKeys = [
    'lead_hour',
    'forecast_for',
    'aqi',
    'aqi_category',
    'dominant_pollutant',
    'pm25',
    'pm10',
    'no2',
    'so2',
    'co_concentration_ug',
    'co_concentration_mg',
    'co_unit',
    'co_conversion_factor',
    'o3',
    'is_rolling_average',
    'averaging_provenance',
  ];

  for (let i = 0; i < payload.cycle.length; i++) {
    const step = payload.cycle[i];
    const prefix = `Step[${i}] (lead_hour ${step?.lead_hour}):`;

    if (!step || typeof step !== 'object') {
      errors.push(`Step[${i}] is not a JSON object`);
      continue;
    }

    // Verify all required JSON keys exist (including rolling average flag and provenance)
    for (const key of requiredKeys) {
      if (!(key in step)) {
        errors.push(`${prefix} missing required property '${key}'`);
      }
    }

    // Verify rolling average flag is strictly true on EVERY step (fail-closed)
    if ((step as any).is_rolling_average !== true) {
      errors.push(
        `${prefix} is_rolling_average must be strictly true. Instantaneous concentrations are forbidden.`
      );
    }

    // Verify averaging_provenance object on EVERY step
    if (!step.averaging_provenance || typeof step.averaging_provenance !== 'object' || Object.keys(step.averaging_provenance).length === 0) {
      errors.push(`${prefix} averaging_provenance must be a non-empty object documenting window parameters`);
    } else {
      // Must contain provenance for all criteria pollutants (pm25, pm10, no2, so2, co, o3)
      for (const pol of ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3']) {
        const prov = (step.averaging_provenance as any)[pol];
        if (!prov || typeof prov !== 'object') {
          errors.push(`${prefix} missing averaging_provenance for '${pol}'`);
        } else {
          const expectedWindow = pol === 'co' || pol === 'o3' ? 8 : 24;
          if (prov.window_hours !== expectedWindow) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid window_hours ${prov.window_hours} (expected ${expectedWindow})`);
          }
          if (
            typeof prov.valid_time_slots !== 'number' ||
            !Number.isInteger(prov.valid_time_slots) ||
            prov.valid_time_slots < 0 ||
            prov.valid_time_slots > expectedWindow
          ) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid valid_time_slots (${prov.valid_time_slots})`);
          }
          if (
            typeof prov.native_observation_count !== 'number' ||
            !Number.isInteger(prov.native_observation_count) ||
            prov.native_observation_count < 0 ||
            prov.native_observation_count > (prov.valid_time_slots ?? expectedWindow)
          ) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid native_observation_count (${prov.native_observation_count})`);
          }
          if (
            typeof prov.interpolated_slot_count !== 'number' ||
            !Number.isInteger(prov.interpolated_slot_count) ||
            prov.interpolated_slot_count < 0 ||
            prov.native_observation_count + prov.interpolated_slot_count !== prov.valid_time_slots
          ) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid interpolated_slot_count (${prov.interpolated_slot_count})`);
          }
          if (
            typeof prov.missing_slots_detected !== 'number' ||
            !Number.isInteger(prov.missing_slots_detected) ||
            prov.missing_slots_detected < 0 ||
            prov.valid_time_slots + prov.missing_slots_detected !== expectedWindow
          ) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid missing_slots_detected (${prov.missing_slots_detected})`);
          }
          if (
            typeof prov.completeness_ratio !== 'number' ||
            !Number.isFinite(prov.completeness_ratio) ||
            prov.completeness_ratio < 0 ||
            prov.completeness_ratio > 1.0
          ) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid completeness_ratio (${prov.completeness_ratio})`);
          }
          if (!['native_hourly', 'interpolated_hourly'].includes(prov.source_cadence)) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid source_cadence (${prov.source_cadence})`);
          }
          if (typeof prov.is_interpolated !== 'boolean') {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid is_interpolated boolean`);
          } else {
            if (prov.is_interpolated && prov.source_cadence !== 'interpolated_hourly') {
              errors.push(`${prefix} averaging_provenance for '${pol}' is_interpolated=true requires source_cadence='interpolated_hourly'`);
            }
            if (!prov.is_interpolated && (prov.source_cadence !== 'native_hourly' || prov.interpolated_slot_count !== 0)) {
              errors.push(`${prefix} averaging_provenance for '${pol}' is_interpolated=false requires source_cadence='native_hourly' and interpolated_slot_count=0`);
            }
          }
          if (prov.aggregation_method !== 'cpcb_trailing_rolling_average') {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid aggregation_method '${prov.aggregation_method}'`);
          }
          if (prov.methodology_version !== 'CPCB-NAQI-2014-proxy-v1.0') {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid methodology_version '${prov.methodology_version}'`);
          }
          if (typeof prov.window_start !== 'string' || parseStrictIsoTimestamp(prov.window_start) === null) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid window_start timestamp`);
          }
          if (typeof prov.window_end !== 'string' || parseStrictIsoTimestamp(prov.window_end) === null) {
            errors.push(`${prefix} averaging_provenance for '${pol}' has invalid window_end timestamp`);
          }
        }
      }
    }

    // Lead hour checks: Must be integer 1..120
    if (typeof step.lead_hour !== 'number' || !Number.isInteger(step.lead_hour) || step.lead_hour < 1 || step.lead_hour > 120) {
      errors.push(`${prefix} lead_hour must be an integer between 1 and 120`);
    } else {
      seenLeadHours.add(step.lead_hour);
    }

    // Timestamp checks: Must be strict valid calendar date with explicit UTC timezone
    const stepEpoch = parseStrictIsoTimestamp(step.forecast_for);
    if (stepEpoch === null) {
      errors.push(`${prefix} forecast_for must be a valid ISO timestamp with explicit UTC timezone (Z or offset) and valid calendar date`);
    } else {
      seenTimestamps.add(stepEpoch);

      // Verify timestamp relationship by exact absolute epoch instant:
      // forecast_for must be exactly model_run_at + (lead_hour * 1 hour)
      if (typeof step.lead_hour === 'number' && Number.isInteger(step.lead_hour)) {
        const expectedEpoch = cycleAnchorEpoch + step.lead_hour * 3600 * 1000;
        if (stepEpoch !== expectedEpoch) {
          errors.push(
            `${prefix} forecast_for timestamp (${step.forecast_for}) does not match expected cycle_anchor_at + ${step.lead_hour}h (${new Date(expectedEpoch).toISOString()})`
          );
        }
      }
    }

    // AQI checks: Must be integer 0..500
    if (typeof step.aqi !== 'number' || !Number.isInteger(step.aqi) || step.aqi < 0 || step.aqi > 500) {
      errors.push(`${prefix} aqi must be an integer between 0 and 500`);
    }

    // Category checks
    const validCategories: ForecastCategory[] = [
      'good',
      'satisfactory',
      'moderate',
      'poor',
      'very-poor',
      'severe',
      'insufficient-data',
    ];
    if (!validCategories.includes(step.aqi_category)) {
      errors.push(`${prefix} invalid aqi_category '${step.aqi_category}'`);
    }

    // AQI / Category Consistency
    // Valid 0–50 maps to 'good'. AQI 0 with 'insufficient-data' is valid ONLY when completeness fails.
    if (typeof step.aqi === 'number' && Number.isInteger(step.aqi)) {
      if (step.aqi_category === 'insufficient-data' && step.aqi !== 0) {
        errors.push(`${prefix} 'insufficient-data' requires AQI 0, got ${step.aqi}`);
      } else if (step.aqi >= 0 && step.aqi <= 50 && step.aqi_category !== 'good' && step.aqi_category !== 'insufficient-data') {
        errors.push(`${prefix} AQI ${step.aqi} requires category 'good', got '${step.aqi_category}'`);
      } else if (step.aqi >= 51 && step.aqi <= 100 && step.aqi_category !== 'satisfactory') {
        errors.push(`${prefix} AQI ${step.aqi} requires category 'satisfactory', got '${step.aqi_category}'`);
      } else if (step.aqi >= 101 && step.aqi <= 200 && step.aqi_category !== 'moderate') {
        errors.push(`${prefix} AQI ${step.aqi} requires category 'moderate', got '${step.aqi_category}'`);
      } else if (step.aqi >= 201 && step.aqi <= 300 && step.aqi_category !== 'poor') {
        errors.push(`${prefix} AQI ${step.aqi} requires category 'poor', got '${step.aqi_category}'`);
      } else if (step.aqi >= 301 && step.aqi <= 400 && step.aqi_category !== 'very-poor') {
        errors.push(`${prefix} AQI ${step.aqi} requires category 'very-poor', got '${step.aqi_category}'`);
      } else if (step.aqi >= 401 && step.aqi <= 500 && step.aqi_category !== 'severe') {
        errors.push(`${prefix} AQI ${step.aqi} requires category 'severe', got '${step.aqi_category}'`);
      }
    }

    // Dominant pollutant checks
    const validDominants = ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3', 'none'];
    if (step.dominant_pollutant !== null && !validDominants.includes(step.dominant_pollutant)) {
      errors.push(`${prefix} invalid dominant_pollutant '${step.dominant_pollutant}'`);
    }

    // Finite numeric pollutant bounds checks
    if (step.pm25 !== null && (typeof step.pm25 !== 'number' || !Number.isFinite(step.pm25) || step.pm25 < 0 || step.pm25 > 1500)) {
      errors.push(`${prefix} pm25 must be a finite number between 0 and 1500 (${step.pm25})`);
    }
    if (step.pm10 !== null && (typeof step.pm10 !== 'number' || !Number.isFinite(step.pm10) || step.pm10 < 0 || step.pm10 > 2500)) {
      errors.push(`${prefix} pm10 must be a finite number between 0 and 2500 (${step.pm10})`);
    }
    if (step.no2 !== null && (typeof step.no2 !== 'number' || !Number.isFinite(step.no2) || step.no2 < 0 || step.no2 > 2000)) {
      errors.push(`${prefix} no2 must be a finite number between 0 and 2000 (${step.no2})`);
    }
    if (step.so2 !== null && (typeof step.so2 !== 'number' || !Number.isFinite(step.so2) || step.so2 < 0 || step.so2 > 2000)) {
      errors.push(`${prefix} so2 must be a finite number between 0 and 2000 (${step.so2})`);
    }
    if (step.o3 !== null && (typeof step.o3 !== 'number' || !Number.isFinite(step.o3) || step.o3 < 0 || step.o3 > 1000)) {
      errors.push(`${prefix} o3 must be a finite number between 0 and 1000 (${step.o3})`);
    }

    // CO unit & conversion checks
    if (step.co_concentration_ug !== null || step.co_concentration_mg !== null) {
      if (step.co_concentration_ug === null || step.co_concentration_mg === null) {
        errors.push(`${prefix} both co_concentration_ug and co_concentration_mg must be provided together`);
      } else {
        if (
          typeof step.co_concentration_ug !== 'number' ||
          !Number.isFinite(step.co_concentration_ug) ||
          step.co_concentration_ug < 0 ||
          step.co_concentration_ug > 60000
        ) {
          errors.push(`${prefix} co_concentration_ug must be finite in range 0..60000 (${step.co_concentration_ug})`);
        }
        if (
          typeof step.co_concentration_mg !== 'number' ||
          !Number.isFinite(step.co_concentration_mg) ||
          step.co_concentration_mg < 0 ||
          step.co_concentration_mg > 60.0
        ) {
          errors.push(`${prefix} co_concentration_mg must be finite in range 0..60.0 (${step.co_concentration_mg})`);
        }
        if (step.co_unit !== 'mg/m3') {
          errors.push(`${prefix} co_unit must be 'mg/m3'`);
        }
        if (step.co_conversion_factor !== 0.001) {
          errors.push(`${prefix} co_conversion_factor must be 0.001`);
        }

        if (
          typeof step.co_concentration_ug === 'number' &&
          typeof step.co_concentration_mg === 'number' &&
          Number.isFinite(step.co_concentration_ug) &&
          Number.isFinite(step.co_concentration_mg)
        ) {
          const expectedMg = roundToDecimal(step.co_concentration_ug * 0.001, 4);
          if (Math.abs(step.co_concentration_mg - expectedMg) >= 0.0001) {
            errors.push(
              `${prefix} CO conversion mismatch: co_mg (${step.co_concentration_mg}) does not equal co_ug * 0.001 (${expectedMg})`
            );
          }
        }
      }
    }

    // Deterministic CPCB Calculation Integrity Check
    const calculated = calculateDeterministicForecastAqi({
      pm25: step.pm25,
      pm10: step.pm10,
      no2: step.no2,
      so2: step.so2,
      co_mg: step.co_concentration_mg,
      o3: step.o3,
    });

    if (calculated.aqi !== step.aqi) {
      errors.push(
        `${prefix} AQI calculation mismatch: provided ${step.aqi}, but pollutant concentrations evaluate to deterministic AQI ${calculated.aqi}`
      );
    }

    if (calculated.aqi_category !== step.aqi_category) {
      errors.push(
        `${prefix} Category calculation mismatch: provided '${step.aqi_category}', expected '${calculated.aqi_category}'`
      );
    }

    if (calculated.dominant_pollutant !== step.dominant_pollutant) {
      errors.push(
        `${prefix} Dominant pollutant mismatch: provided '${step.dominant_pollutant}', expected '${calculated.dominant_pollutant}'`
      );
    }
  }

  // Distinctness assertions
  if (seenLeadHours.size !== 120) {
    errors.push(`cycle must contain exactly 120 distinct lead hours (1..120), found ${seenLeadHours.size}`);
  }

  if (seenTimestamps.size !== 120) {
    errors.push(`cycle must contain exactly 120 distinct timestamps, found ${seenTimestamps.size}`);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export type { PublishForecastInput };

/**
 * Runtime validation of raw model inputs.
 * Strictly verifies schema, ranges, calendar dates, 1-hour timelines, and model registration.
 * Explicitly rejects pre-constructed cycles, caller-supplied authorization booleans, and caller-declared cadences.
 */
export function validateRawModelInputs(input: unknown): PublishForecastInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('MALFORMED_INPUT: Input must be a valid JSON object');
  }
  const raw = input as Record<string, unknown>;

  // 1. Rejection of caller-supplied bypass / authorization payloads
  if ('cycle' in raw) {
    throw new Error(
      'FORBIDDEN_CALLER_PAYLOAD: Pre-constructed cycle payloads are strictly forbidden. Publication accepts raw model readings only.'
    );
  }
  if ('is_rolling_average' in raw || 'averaging_provenance' in raw || 'aqi' in raw || 'aqi_category' in raw) {
    throw new Error(
      'FORBIDDEN_CALLER_PAYLOAD: Caller-supplied authorization booleans, provenance, and AQI indices are strictly forbidden.'
    );
  }
  if ('sourceCadence' in raw || 'isInterpolated' in raw) {
    throw new Error(
      'UNAUTHORIZED_CADENCE_DECLARATION: Caller-declared source cadence or interpolation flags are forbidden. Cadence is governed strictly by the server-side provider registry.'
    );
  }

  // 2. Station ID validation
  if (typeof raw.station_id !== 'string' || !/^[a-zA-Z0-9_\-:.]{1,64}$/.test(raw.station_id)) {
    throw new Error(
      `INVALID_STATION_ID: Station identifier '${raw.station_id}' is invalid or contains forbidden characters.`
    );
  }

  // 3. Model Name & Trusted Cadence Registry Validation
  if (typeof raw.model_name !== 'string' || !raw.model_name) {
    throw new Error('MISSING_MODEL_NAME: model_name must be a non-empty string.');
  }
  if (!TRUSTED_PROVIDER_CADENCE_REGISTRY[raw.model_name]) {
    throw new Error(
      `UNSUPPORTED_FORECAST_MODEL: Model '${raw.model_name}' is not registered in the trusted provider cadence registry.`
    );
  }

  // 4. Forecast Cycle Anchor Validation
  const anchorString = raw.cycle_anchor_at ?? (raw as any).model_run_at;
  if (typeof anchorString !== 'string' || !ISO_8601_TZ_REGEX.test(anchorString)) {
    throw new Error(`INVALID_CYCLE_ANCHOR_AT: cycle_anchor_at must be an explicit UTC ISO 8601 timestamp string.`);
  }
  const anchorEpoch = parseStrictIsoTimestamp(anchorString);
  if (anchorEpoch === null) {
    throw new Error(`INVALID_CYCLE_ANCHOR_AT: cycle_anchor_at '${anchorString}' is not a valid calendar date.`);
  }

  let modelRunAtVal: string | null = null;
  if (raw.model_run_at !== undefined && raw.model_run_at !== null) {
    if (typeof raw.model_run_at !== 'string' || !ISO_8601_TZ_REGEX.test(raw.model_run_at) || parseStrictIsoTimestamp(raw.model_run_at) === null) {
      throw new Error(`INVALID_MODEL_RUN_AT: model_run_at must be null or an explicit UTC ISO 8601 timestamp string.`);
    }
    modelRunAtVal = raw.model_run_at;
  }

  // 5. forwardHourly validation (must be exactly 120 steps)
  if (!Array.isArray(raw.forwardHourly)) {
    throw new Error('INVALID_TIMELINE: forwardHourly must be an array of exactly 120 hourly steps.');
  }
  if (raw.forwardHourly.length !== 120) {
    throw new Error(
      `INVALID_TIMELINE: forwardHourly must contain exactly 120 hourly steps (got ${raw.forwardHourly.length}).`
    );
  }

  for (let i = 0; i < raw.forwardHourly.length; i++) {
    const step = raw.forwardHourly[i] as any;
    if (!step || typeof step !== 'object') {
      throw new Error(`MALFORMED_STEP: forwardHourly[${i}] is not a valid object.`);
    }
    if (typeof step.forecast_for !== 'string' || !ISO_8601_TZ_REGEX.test(step.forecast_for)) {
      throw new Error(`INVALID_FORWARD_TIMESTAMP: forwardHourly[${i}] has invalid forecast_for timestamp.`);
    }
    const stepEpoch = parseStrictIsoTimestamp(step.forecast_for);
    if (stepEpoch === null) {
      throw new Error(`INVALID_FORWARD_TIMESTAMP: forwardHourly[${i}] date '${step.forecast_for}' is invalid.`);
    }

    // Strict hourly sequence check from cycle_anchor_at
    const expectedEpoch = anchorEpoch + (i + 1) * 3600 * 1000;
    if (stepEpoch !== expectedEpoch) {
      throw new Error(
        `UNEXPECTED_SAMPLING_INTERVAL: forwardHourly step[${i}] timestamp '${step.forecast_for}' does not follow strict 1-hour interval from cycle_anchor_at.`
      );
    }

    // Pollutant numeric ranges / null checks
    const checkPollutant = (val: unknown, name: string, max: number) => {
      if (val !== null && val !== undefined) {
        if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > max) {
          throw new Error(
            `INVALID_POLLUTANT_VALUE: forwardHourly[${i}].${name} must be null or finite number 0..${max} (got ${val}).`
          );
        }
      }
    };

    checkPollutant(step.pm25, 'pm25', 1500);
    checkPollutant(step.pm10, 'pm10', 2500);
    checkPollutant(step.no2, 'no2', 2000);
    checkPollutant(step.so2, 'so2', 2000);
    checkPollutant(step.co_ug ?? step.co_concentration_ug, 'co_ug', 60000);
    checkPollutant(step.o3, 'o3', 1000);

    if ('co_unit' in step && step.co_unit !== 'ug/m3') {
      throw new Error(`UNSUPPORTED_UNIT: Raw model CO must be in ug/m3.`);
    }
  }

  // 6. historicalHourly validation (if present)
  if (raw.historicalHourly !== undefined && raw.historicalHourly !== null) {
    if (!Array.isArray(raw.historicalHourly)) {
      throw new Error('MALFORMED_HISTORY: historicalHourly must be an array.');
    }
    for (let i = 0; i < raw.historicalHourly.length; i++) {
      const h = raw.historicalHourly[i] as any;
      if (!h || typeof h !== 'object') {
        throw new Error(`MALFORMED_HISTORY: historicalHourly[${i}] is not a valid object.`);
      }
      if (typeof h.forecast_for !== 'string' || !ISO_8601_TZ_REGEX.test(h.forecast_for)) {
        throw new Error(`INVALID_HISTORICAL_TIMESTAMP: historicalHourly[${i}] has invalid forecast_for timestamp.`);
      }
      const hEpoch = parseStrictIsoTimestamp(h.forecast_for);
      if (hEpoch === null) {
        throw new Error(`INVALID_HISTORICAL_TIMESTAMP: historicalHourly[${i}] date '${h.forecast_for}' is invalid.`);
      }
      if (hEpoch > anchorEpoch) {
        throw new Error(
          `INVALID_HISTORICAL_TIMELINE: historicalHourly[${i}] timestamp '${h.forecast_for}' cannot be after cycle_anchor_at.`
        );
      }
    }
  }

  return {
    station_id: raw.station_id as string,
    model_name: raw.model_name as SupportedForecastModel,
    cycle_anchor_at: anchorString,
    model_run_at: modelRunAtVal,
    forwardHourly: raw.forwardHourly as RawHourlyModelReading[],
    historicalHourly: raw.historicalHourly as RawHourlyModelReading[] | undefined,
  };
}

/**
 * Assembles and validates a PublishForecastInput candidate from an authentic OpenMeteoCamsParsedResult.
 * Bridges the provider adapter output into the validated publication input structure:
 * - Binds station_id
 * - Preserves cycleAnchor as model_run_at
 * - Locks model_name to adapterResult.model_name ('ECMWF-IFS-CAMS')
 * - Maps forwardHourly (120 steps) and historicalHourly (24 steps)
 * - Verifies input through validateRawModelInputs()
 */
export function assembleForecastPublicationInput(options: {
  station_id: string;
  adapterResult: OpenMeteoCamsParsedResult;
}): PublishForecastInput {
  if (!options || typeof options !== 'object') {
    throw new Error('INVALID_OPTIONS: Options must be an object');
  }

  const { station_id, adapterResult } = options;

  if (typeof station_id !== 'string' || !/^[a-zA-Z0-9_\-:.]{1,64}$/.test(station_id)) {
    throw new Error(`INVALID_STATION_ID: Station identifier '${station_id}' is invalid`);
  }

  if (!adapterResult || typeof adapterResult !== 'object') {
    throw new Error('MALFORMED_ADAPTER_RESULT: adapterResult must be a valid OpenMeteoCamsParsedResult object');
  }

  if (adapterResult.provider !== 'open-meteo' || adapterResult.model_name !== 'ECMWF-IFS-CAMS') {
    throw new Error(
      `UNSUPPORTED_ADAPTER_RESULT: Expected ECMWF-IFS-CAMS from open-meteo (got provider=${(adapterResult as any).provider}, model=${(adapterResult as any).model_name})`
    );
  }

  if (typeof adapterResult.cycleAnchor !== 'string') {
    throw new Error('MISSING_CYCLE_ANCHOR: adapterResult must contain an explicit cycleAnchor timestamp string');
  }

  // Construct raw input candidate
  const candidate: PublishForecastInput = {
    station_id,
    model_name: adapterResult.model_name,
    cycle_anchor_at: adapterResult.cycleAnchor, // Explicit BreatheWise cycle anchor
    model_run_at: null, // Open-Meteo does not report CAMS model initialization cycle
    forwardHourly: adapterResult.forwardHourly,
    historicalHourly: adapterResult.historicalHourly,
  };

  // Runtime contract verification
  return validateRawModelInputs(candidate);
}

/**
 * Assembles and validates a local 120-hour forecast cycle from an authentic OpenMeteoCamsParsedResult.
 * Executes the internal rolling-average and CPCB AQI calculation engine in memory without publishing to Supabase.
 * - Does NOT invoke publishActiveForecastCycle()
 * - Does NOT invoke Supabase RPC
 * - Does NOT require database connection
 */
export function assembleLocalForecastCycle(options: {
  station_id: string;
  adapterResult: OpenMeteoCamsParsedResult;
}): ForecastCyclePayload {
  const validatedInput = assembleForecastPublicationInput(options);

  // Execute internal rolling-average engine
  const averagedSteps = computeRollingForecastCycle(validatedInput.forwardHourly, {
    historicalHourly: validatedInput.historicalHourly,
    modelName: validatedInput.model_name,
  });

  const targetPayload: ForecastCyclePayload = {
    station_id: validatedInput.station_id,
    model_name: validatedInput.model_name,
    cycle_anchor_at: validatedInput.cycle_anchor_at,
    model_run_at: validatedInput.model_run_at ?? null,
    cycle: averagedSteps,
  };

  // Validate the completed payload against all CPCB and schema constraints
  const validation = validateForecastCycle(targetPayload);
  if (!validation.valid) {
    throw new Error(`ASSEMBLED_CYCLE_VALIDATION_FAILED: ${validation.errors.join('; ')}`);
  }

  return targetPayload;
}

/**
 * Invokes the atomic public.publish_active_forecast_cycle RPC via Supabase service_role client.
 * Server-only single publication pathway:
 * 1. Validates raw model inputs and rejects any caller-supplied pre-constructed cycle or authorization metadata.
 * 2. Computes verified rolling averages internally via computeRollingForecastCycle().
 * 3. Derives CO mg/m³ from raw co_ug using convertCoToMg().
 * 4. Derives deterministic AQI, category, and dominant pollutant from criteria pollutants.
 * 5. Enforces server-controlled mandatory disclaimer.
 * 6. Pre-validates the complete payload prior to RPC dispatch.
 */
export async function publishActiveForecastCycle(
  supabaseClient: SupabaseClient,
  input: PublishForecastInput
): Promise<PublishForecastCycleReceipt> {
  // 1. Runtime validation of raw inputs (rejects pre-constructed cycles, forged flags, unverified cadences)
  const validatedInput = validateRawModelInputs(input);

  // 2. Verified single-path internal rolling average engine execution
  const averagedSteps = computeRollingForecastCycle(validatedInput.forwardHourly, {
    historicalHourly: validatedInput.historicalHourly,
    modelName: validatedInput.model_name,
  });

  const targetPayload: ForecastCyclePayload = {
    station_id: validatedInput.station_id,
    model_name: validatedInput.model_name,
    cycle_anchor_at: validatedInput.cycle_anchor_at,
    model_run_at: validatedInput.model_run_at ?? null,
    cycle: averagedSteps,
  };

  // 3. Pre-validate complete sanitized cycle before RPC dispatch
  const validation = validateForecastCycle(targetPayload);
  if (!validation.valid) {
    throw new Error(`Pre-validation failed: ${validation.errors.join('; ')}`);
  }

  // 4. Invoke atomic publication RPC via service_role client
  const { data, error } = await supabaseClient.rpc('publish_active_forecast_cycle', {
    p_station_id: targetPayload.station_id,
    p_model_name: targetPayload.model_name,
    p_cycle_anchor_at: targetPayload.cycle_anchor_at,
    p_cycle_json: targetPayload.cycle,
    p_model_run_at: targetPayload.model_run_at ?? null,
  });

  if (error) {
    throw new Error(`RPC publish_active_forecast_cycle failed: [${error.code}] ${error.message}`);
  }

  return data as PublishForecastCycleReceipt;
}

/**
 * Retrieves the currently active 120-hour forecast cycle for a given station.
 */
export async function getActiveForecastsByStation(
  supabaseClient: SupabaseClient,
  stationId: string
): Promise<AqiForecastActiveRecord[]> {
  const { data, error } = await supabaseClient
    .from('aqi_forecasts_active')
    .select('*')
    .eq('station_id', stationId)
    .order('lead_hour', { ascending: true });

  if (error) {
    throw new Error(`Failed to fetch active forecasts for station ${stationId}: ${error.message}`);
  }

  return (data || []) as AqiForecastActiveRecord[];
}
