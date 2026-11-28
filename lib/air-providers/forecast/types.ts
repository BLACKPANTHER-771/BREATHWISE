/**
 * BreatheWise 120-Hour Air Quality Forecast Types & Interfaces
 * Aligned with Migration 5 (20261124000005_forecast_schema.sql)
 * 
 * Strict separation: This module defines types for numerical atmospheric model
 * forecasts (CAMS / Open-Meteo), distinct from live ground observation pipelines (OpenAQ / CPCB).
 * Phase 7B.4: Added temporal rolling window interfaces, provenance tracking, and strict calendar types.
 */

export type ForecastCategory =
  | 'good'
  | 'satisfactory'
  | 'moderate'
  | 'poor'
  | 'very-poor'
  | 'severe'
  | 'insufficient-data';

export type ForecastDominantPollutant =
  | 'pm25'
  | 'pm10'
  | 'no2'
  | 'so2'
  | 'co'
  | 'o3'
  | 'none';

export const FORECAST_DISCLAIMER_TEXT =
  'CPCB-breakpoint-equivalent forecast indicator — model-derived, not an official CPCB monitoring AQI.' as const;

/**
 * Raw discrete hourly model output from atmospheric composition models (e.g. CAMS Global).
 * Un-averaged point concentrations representing 1-hour time intervals.
 */
export interface RawHourlyModelReading {
  forecast_for: string; // ISO 8601 UTC timestamp
  lead_hour?: number; // Optional relative lead hour (1..120, or <= 0 for past history)
  pm25: number | null; // µg/m³
  pm10: number | null; // µg/m³
  no2: number | null; // µg/m³
  so2: number | null; // µg/m³
  co_ug: number | null; // Raw µg/m³
  o3: number | null; // µg/m³
}

/**
 * CPCB Averaging Window Configuration Specification
 */
export interface AveragingWindowConfig {
  windowHours: number; // 24 for PM2.5, PM10, NO2, SO2; 8 for CO, O3
  minRequiredHours: number; // 16 for 24h (>=66.7%); 6 for 8h (>=75%)
}

export const CPCB_AVERAGING_CONFIGS: Record<string, AveragingWindowConfig> = {
  pm25: { windowHours: 24, minRequiredHours: 16 },
  pm10: { windowHours: 24, minRequiredHours: 16 },
  no2: { windowHours: 24, minRequiredHours: 16 },
  so2: { windowHours: 24, minRequiredHours: 16 },
  co: { windowHours: 8, minRequiredHours: 6 },
  o3: { windowHours: 8, minRequiredHours: 6 },
};

/**
 * Supported atmospheric composition forecast models.
 * Phase 7B.6: Strict server-side registry. Arbitrary caller-supplied model names or cadences are rejected.
 */
export type SupportedForecastModel =
  | 'ECMWF-IFS-CAMS'
  | 'CAMS-GLOBAL'
  | 'GFS-AEROSOL';

export type SupportedSourceCadence = 'native_hourly' | 'interpolated_hourly';

/**
 * Server-controlled provider cadence profile.
 * Precludes external callers from forging sampling cadences or claiming interpolated data as native observations.
 */
export interface ProviderCadenceConfig {
  model_name: SupportedForecastModel;
  source_cadence: SupportedSourceCadence;
  native_time_step_hours: number;
  is_interpolated: boolean;
  aggregation_method: 'cpcb_trailing_rolling_average';
  methodology_version: 'CPCB-NAQI-2014-proxy-v1.0';
}

export const TRUSTED_PROVIDER_CADENCE_REGISTRY: Record<string, ProviderCadenceConfig> = {
  'ECMWF-IFS-CAMS': {
    model_name: 'ECMWF-IFS-CAMS',
    source_cadence: 'interpolated_hourly',
    native_time_step_hours: 3,
    is_interpolated: true,
    aggregation_method: 'cpcb_trailing_rolling_average',
    methodology_version: 'CPCB-NAQI-2014-proxy-v1.0',
  },
  'CAMS-GLOBAL': {
    model_name: 'CAMS-GLOBAL',
    source_cadence: 'interpolated_hourly',
    native_time_step_hours: 3,
    is_interpolated: true,
    aggregation_method: 'cpcb_trailing_rolling_average',
    methodology_version: 'CPCB-NAQI-2014-proxy-v1.0',
  },
  'GFS-AEROSOL': {
    model_name: 'GFS-AEROSOL',
    source_cadence: 'interpolated_hourly',
    native_time_step_hours: 3,
    is_interpolated: true,
    aggregation_method: 'cpcb_trailing_rolling_average',
    methodology_version: 'CPCB-NAQI-2014-proxy-v1.0',
  },
};

/**
 * Provenance metadata documenting the temporal rolling window used to compute a pollutant average.
 * Phase 7B.6: Hardened schema replacing ambiguous valid_hours with precise slot counts,
 * distinguishing native observations from interpolated hourly steps, and requiring explicit methodology identifiers.
 */
export interface AveragingProvenance {
  window_hours: number; // Duration of trailing window in hours (24 for PM/NO2/SO2, 8 for CO/O3)
  valid_time_slots: number; // Number of distinct valid hourly time slots with data in window
  native_observation_count: number; // Estimated native model observations in window (ceil(valid_time_slots / native_time_step_hours))
  interpolated_slot_count: number; // Number of hourly slots derived via interpolation in window
  completeness_ratio: number; // valid_time_slots / window_hours (0.000 .. 1.000)
  window_start: string; // ISO 8601 UTC timestamp of window start
  window_end: string; // ISO 8601 UTC timestamp of window end (step forecast_for)
  source_cadence: SupportedSourceCadence; // 'native_hourly' | 'interpolated_hourly'
  is_interpolated: boolean; // true if any hourly slots in window were interpolated
  missing_slots_detected: number; // window_hours - valid_time_slots
  aggregation_method: 'cpcb_trailing_rolling_average'; // Explicit aggregation method
  methodology_version: 'CPCB-NAQI-2014-proxy-v1.0'; // Versioned methodology identifier
  is_native_count_estimated?: boolean; // Phase 7C.4: Explicit disclosure that native observation count is an estimate
}

/**
 * Single hourly step in the 120-hour forecast cycle.
 * Contains both raw CO (µg/m³) and CPCB-aligned CO (mg/m³) with conversion metadata.
 * Pollutant concentrations are rolling averages (24h for PM2.5, PM10, NO2, SO2; 8h for CO, O3).
 * Phase 7B.5: is_rolling_average and averaging_provenance are strictly mandatory properties.
 */
export interface ForecastHourlyStep {
  lead_hour: number; // 1 .. 120
  forecast_for: string; // ISO 8601 UTC timestamp
  aqi: number; // 0 .. 500
  aqi_category: ForecastCategory;
  dominant_pollutant: ForecastDominantPollutant | null;
  pm25: number | null; // µg/m³ (24h rolling average, 0 .. 1500)
  pm10: number | null; // µg/m³ (24h rolling average, 0 .. 2500)
  no2: number | null; // µg/m³ (24h rolling average, 0 .. 2000)
  so2: number | null; // µg/m³ (24h rolling average, 0 .. 2000)
  co_concentration_ug: number | null; // Raw µg/m³ (8h rolling average, 0 .. 60000)
  co_concentration_mg: number | null; // Converted mg/m³ (8h rolling average, 0 .. 60.0)
  co_unit: 'mg/m3';
  co_conversion_factor: 0.001;
  o3: number | null; // µg/m³ (8h rolling average, 0 .. 1000)
  disclaimer: string;
  is_rolling_average: true; // Phase 7B.5: Mandatory true. Non-averaged steps are forbidden.
  averaging_provenance: Record<string, AveragingProvenance>; // Phase 7B.5: Mandatory provenance metadata.
}

/**
 * Complete, verified 120-hour forecast cycle payload ready for atomic RPC publication.
 */
export interface ForecastCyclePayload {
  station_id: string;
  model_name: string; // e.g., 'ECMWF-IFS-CAMS'
  cycle_anchor_at: string; // Canonical BreatheWise UTC forecast-cycle continuity anchor timestamp
  model_run_at?: string | null; // Physical model initialization timestamp only if verified; null otherwise
  cycle: ForecastHourlyStep[]; // Exactly 120 sequential steps
}

/**
 * Branded type proving that a cycle was created by the verified averaging pipeline.
 */
export interface VerifiedAveragedForecastCycle extends ForecastCyclePayload {
  readonly _brand: 'VerifiedAveragedForecastCycle';
}

/**
 * Database record in public.aqi_forecast_runs (immutable raw archive).
 */
export interface AqiForecastRunRecord {
  id: string; // UUID
  station_id: string;
  model_name: string;
  cycle_anchor_at: string;
  model_run_at: string | null;
  forecast_for: string;
  lead_hour: number;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co_ug: number | null;
  co_mg: number | null;
  o3: number | null;
  raw_payload?: Record<string, unknown> | null;
  created_at: string;
}

/**
 * Database record in public.aqi_forecasts_active (active delivery table).
 */
export interface AqiForecastActiveRecord {
  station_id: string;
  forecast_for: string;
  lead_hour: number;
  aqi: number;
  aqi_category: ForecastCategory;
  dominant_pollutant: ForecastDominantPollutant | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co_mg: number | null;
  o3: number | null;
  model_name: string;
  cycle_anchor_at: string;
  model_run_at: string | null;
  published_at: string;
  disclaimer: string;
  is_rolling_average: boolean;
  averaging_provenance: Record<string, AveragingProvenance>; // Phase 7B.6: Mandatory NOT NULL
}

/**
 * Single-path publication input contract.
 * Phase 7B.6: Caller-supplied pre-constructed cycle payloads, authorization booleans,
 * and caller-declared cadences are completely removed. Only raw model readings are accepted.
 */
export interface PublishForecastInput {
  station_id: string;
  model_name: SupportedForecastModel | string;
  cycle_anchor_at: string; // Canonical BreatheWise UTC forecast-cycle continuity anchor timestamp
  model_run_at?: string | null; // Physical model initialization timestamp only if verified; null otherwise
  forwardHourly: RawHourlyModelReading[];
  historicalHourly?: RawHourlyModelReading[];
}

/**
 * Receipt returned by public.publish_active_forecast_cycle RPC upon successful transaction commit.
 */
export interface PublishForecastCycleReceipt {
  status: 'success';
  station_id: string;
  model_name: string;
  cycle_anchor_at: string;
  model_run_at: string | null;
  published_at: string;
  inserted_rows: number; // exactly 120
  min_forecast_for: string;
  max_forecast_for: string;
}

/**
 * Ingestion schedule configuration accounting for verified CAMS model latency.
 */
export interface CamsScheduleConfig {
  model_run_utc: '00:00' | '12:00';
  assimilation_latency_hours_min: number; // 8
  assimilation_latency_hours_max: number; // 10
  cron_trigger_utc: string; // '00 10 * * *' (10:00 UTC) or '00 22 * * *' (22:00 UTC)
  cron_trigger_ist: string; // '15:30 IST' or '03:30 IST (+1)'
}

/**
 * Open-Meteo Air Quality API Raw Response Structure
 * Endpoint: https://air-quality-api.open-meteo.com/v1/air-quality
 */
export interface OpenMeteoHourlyUnits {
  time: string;
  pm10: string;
  pm2_5: string;
  carbon_monoxide: string;
  nitrogen_dioxide: string;
  sulphur_dioxide: string;
  ozone: string;
  [key: string]: string;
}

export interface OpenMeteoHourlyData {
  time: string[];
  pm10: (number | null)[];
  pm2_5: (number | null)[];
  carbon_monoxide: (number | null)[];
  nitrogen_dioxide: (number | null)[];
  sulphur_dioxide: (number | null)[];
  ozone: (number | null)[];
  [key: string]: unknown;
}

export interface OpenMeteoAirQualityResponse {
  latitude: number;
  longitude: number;
  generationtime_ms: number;
  utc_offset_seconds: number;
  timezone: string;
  timezone_abbreviation: string;
  hourly_units: OpenMeteoHourlyUnits;
  hourly: OpenMeteoHourlyData;
}

/**
 * Explicit metadata status disclosing what Open-Meteo provides vs what is unavailable.
 * Phase 7C.1: Transparent reporting. Model-run and native run IDs are never fabricated.
 */
export interface OpenMeteoCamsMetadataStatus {
  model_run_at_available: false; // Open-Meteo Air Quality API does not report CAMS model initialization cycle
  provider_run_id_available: false; // No run ID is provided by the API
  exact_native_timestamps_available: false; // API distributes hourly interpolated data without per-hour native tags
  cadence_note: string; // Explaining hourly output vs 3-hourly native CAMS runs
}

/**
 * Result of parsing and validating an Open-Meteo CAMS Global API response.
 * Compatible with the Phase 7B.6 raw-input publication contract.
 */
export interface OpenMeteoCamsParsedResult {
  provider: 'open-meteo';
  domain: 'cams_global';
  model_name: 'ECMWF-IFS-CAMS';
  cycleAnchor: string; // Explicit UTC whole-hour anchor (e.g. '2026-11-24T07:00:00.000Z')
  coordinates: {
    latitude: number;
    longitude: number;
  };
  utc_offset_seconds: number;
  generationtime_ms: number;
  historicalHourly: RawHourlyModelReading[]; // Exactly 24 consecutive hourly readings in [T_anchor - 24h, T_anchor - 1h]
  forwardHourly: RawHourlyModelReading[]; // Exactly 120 consecutive hourly readings in [T_anchor + 1h, T_anchor + 120h]
  timelineCoverage: {
    total_hours_received: number;
    historical_hours_count: number;
    forward_hours_count: number;
    earliest_timestamp: string;
    latest_timestamp: string;
  };
  anchorWindowCoverage: {
    historical_start: string; // T_anchor - 24h
    historical_end: string; // T_anchor - 1h
    forecast_start: string; // T_anchor + 1h
    forecast_end: string; // T_anchor + 120h
  };
  metadataStatus: OpenMeteoCamsMetadataStatus;
}

/**
 * Fetch options for Open-Meteo CAMS adapter.
 */
export interface OpenMeteoCamsFetchOptions {
  latitude: number;
  longitude: number;
  cycleAnchor?: string; // Explicit UTC whole-hour anchor (defaults to current UTC whole hour)
  pastDays?: number; // Defaults to 2 (ensures 24h history for any anchor hour)
  forecastDays?: number; // Defaults to 6 (ensures 120h forecast for any anchor hour)
  pastHours?: number; // Optional hour-relative parameter (e.g. 36)
  forecastHours?: number; // Optional hour-relative parameter (e.g. 132)
  timeoutMs?: number; // Defaults to 10000ms
  fetchImpl?: typeof fetch; // Custom fetch for testing / isolate environments
}
