-- ==============================================================================
-- BreatheWise Migration 5: 120-Hour AQI Forecast Foundation & Atomic Publication RPC
-- File: supabase/migrations/20261124000005_forecast_schema.sql
-- Description: Establishes the immutable forecast archive (aqi_forecast_runs),
--              the active 120-hour forecast delivery table (aqi_forecasts_active),
--              indexes, immutability trigger, row-level security policies,
--              pure CPCB sub-index calculator (calculate_cpcb_subindex),
--              and the hardened, fail-closed, atomic cycle publication RPC
--              public.publish_active_forecast_cycle.
-- Phase:       7B.6 Single-Path Publication & Provenance Hardening
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- Database Role, Ownership & Privilege Governance Model
-- ------------------------------------------------------------------------------
-- 1. Migration Runner Role:
--    This migration script is executed in Supabase migrations by the default
--    administrative superuser role ('postgres').
-- 2. Table Ownership:
--    - public.aqi_forecast_runs is owned by 'postgres'.
--    - public.aqi_forecasts_active is owned by 'postgres'.
-- 3. Execution & Least Privilege:
--    - Direct INSERT, UPDATE, DELETE, and TRUNCATE on aqi_forecasts_active are
--      explicitly REVOKED from ALL roles, including service_role, authenticated, and anon.
--    - The atomic publication RPC public.publish_active_forecast_cycle is created
--      as SECURITY DEFINER with search_path = ''. Because it is owned by 'postgres',
--      it executes with table owner privileges, authorizing atomic DELETE and INSERT
--      strictly within the transactional publication function.
--    - Execution of publish_active_forecast_cycle is REVOKED from PUBLIC, anon,
--      and authenticated, and GRANTED strictly to service_role.
-- 4. Hosted Supabase Assumptions & Constraints:
--    - Assumption: The migration runner in hosted Supabase is 'postgres' or a role
--      possessing table ownership.
--    - If applied via an external management role (e.g. 'supabase_admin'), ownership
--      of the tables and stored functions must align to prevent permission failures.
--    - Notice: This migration is maintained as a local specification and has NOT
--      been executed against hosted Supabase in accordance with Phase 7B execution boundaries.
-- ------------------------------------------------------------------------------

-- ------------------------------------------------------------------------------
-- Transaction Boundary: Explicit BEGIN; ... COMMIT;
-- Encloses all Migration 5 DDL within a single transactional block to guarantee
-- atomic execution in the Supabase Dashboard SQL Editor or any PostgreSQL client.
-- If any statement or constraint fails, the entire transaction rolls back
-- automatically, preventing partial schema commits.
-- ------------------------------------------------------------------------------
BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Immutable Raw Forecast Run Archive Table
-- ------------------------------------------------------------------------------
-- Note: Foreign key uses ON DELETE RESTRICT to protect archival integrity against
-- accidental cascade deletions if a station record is deleted or modified.
CREATE TABLE IF NOT EXISTS public.aqi_forecast_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    station_id TEXT NOT NULL REFERENCES public.stations(id) ON DELETE RESTRICT,
    model_name TEXT NOT NULL,
    cycle_anchor_at TIMESTAMPTZ NOT NULL,
    model_run_at TIMESTAMPTZ,
    forecast_for TIMESTAMPTZ NOT NULL,
    lead_hour INTEGER NOT NULL CHECK (lead_hour >= 1 AND lead_hour <= 120),
    pm25 NUMERIC(7, 2) CHECK (pm25 IS NULL OR (pm25 >= 0 AND pm25 <= 1500)),
    pm10 NUMERIC(7, 2) CHECK (pm10 IS NULL OR (pm10 >= 0 AND pm10 <= 2500)),
    no2 NUMERIC(7, 2) CHECK (no2 IS NULL OR (no2 >= 0 AND no2 <= 2000)),
    so2 NUMERIC(7, 2) CHECK (so2 IS NULL OR (so2 >= 0 AND so2 <= 2000)),
    co_ug NUMERIC(9, 2) CHECK (co_ug IS NULL OR (co_ug >= 0 AND co_ug <= 60000)),
    co_mg NUMERIC(7, 4) CHECK (co_mg IS NULL OR (co_mg >= 0 AND co_mg <= 60.0)),
    o3 NUMERIC(7, 2) CHECK (o3 IS NULL OR (o3 >= 0 AND o3 <= 1000)),
    raw_payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_forecast_runs_cycle UNIQUE (station_id, model_name, cycle_anchor_at, forecast_for)
);

-- Comments on public.aqi_forecast_runs
COMMENT ON TABLE public.aqi_forecast_runs IS 'Immutable raw archive of ingested numerical air quality model forecast runs. Restricted to trusted server-side processes.';
COMMENT ON COLUMN public.aqi_forecast_runs.cycle_anchor_at IS 'BreatheWise forecast-cycle anchor timestamp (validated UTC whole-hour reference for lead-hour continuity).';
COMMENT ON COLUMN public.aqi_forecast_runs.model_run_at IS 'Provider atmospheric model initialization/run timestamp if reported and verified; NULL if unavailable from provider.';
COMMENT ON COLUMN public.aqi_forecast_runs.co_ug IS 'Raw CO concentration as reported by model in µg/m³';
COMMENT ON COLUMN public.aqi_forecast_runs.co_mg IS 'Derived CO concentration in mg/m³ for CPCB standard breakpoint alignment (co_ug * 0.001)';

-- Indexes on public.aqi_forecast_runs
CREATE INDEX IF NOT EXISTS idx_forecast_runs_station_run 
    ON public.aqi_forecast_runs (station_id, cycle_anchor_at DESC, lead_hour ASC);

CREATE INDEX IF NOT EXISTS idx_forecast_runs_forecast_for 
    ON public.aqi_forecast_runs (forecast_for);

-- ------------------------------------------------------------------------------
-- 2. Immutability Trigger on Raw Archive
-- ------------------------------------------------------------------------------
-- Note: Trigger blocks SQL UPDATE and DELETE operations from standard database roles.
-- Database superusers or direct table owners may still alter triggers in maintenance.
CREATE OR REPLACE FUNCTION public.prevent_forecast_run_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'aqi_forecast_runs is an immutable append-only archive; UPDATE and DELETE operations are forbidden.'
        USING ERRCODE = '55000'; -- object_not_in_prerequisite_state / operation forbidden
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_forecast_runs_immutability ON public.aqi_forecast_runs;
CREATE TRIGGER trg_protect_forecast_runs_immutability
    BEFORE UPDATE OR DELETE ON public.aqi_forecast_runs
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_forecast_run_mutation();

-- ------------------------------------------------------------------------------
-- 3. Active 120-Hour Forecast Delivery Table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.aqi_forecasts_active (
    station_id TEXT NOT NULL REFERENCES public.stations(id) ON DELETE CASCADE,
    forecast_for TIMESTAMPTZ NOT NULL,
    lead_hour INTEGER NOT NULL CHECK (lead_hour >= 1 AND lead_hour <= 120),
    aqi INTEGER NOT NULL CHECK (aqi >= 0 AND aqi <= 500),
    aqi_category TEXT NOT NULL CHECK (aqi_category IN ('good', 'satisfactory', 'moderate', 'poor', 'very-poor', 'severe', 'insufficient-data')),
    dominant_pollutant TEXT CHECK (dominant_pollutant IS NULL OR dominant_pollutant IN ('pm25', 'pm10', 'no2', 'so2', 'co', 'o3', 'none')),
    pm25 NUMERIC(7, 2) CHECK (pm25 IS NULL OR (pm25 >= 0 AND pm25 <= 1500)),
    pm10 NUMERIC(7, 2) CHECK (pm10 IS NULL OR (pm10 >= 0 AND pm10 <= 2500)),
    no2 NUMERIC(7, 2) CHECK (no2 IS NULL OR (no2 >= 0 AND no2 <= 2000)),
    so2 NUMERIC(7, 2) CHECK (so2 IS NULL OR (so2 >= 0 AND so2 <= 2000)),
    co_mg NUMERIC(7, 4) CHECK (co_mg IS NULL OR (co_mg >= 0 AND co_mg <= 60.0)),
    o3 NUMERIC(7, 2) CHECK (o3 IS NULL OR (o3 >= 0 AND o3 <= 1000)),
    model_name TEXT NOT NULL,
    cycle_anchor_at TIMESTAMPTZ NOT NULL,
    model_run_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    disclaimer TEXT NOT NULL DEFAULT 'CPCB-breakpoint-equivalent forecast indicator — model-derived, not an official CPCB monitoring AQI.',
    is_rolling_average BOOLEAN NOT NULL CHECK (is_rolling_average = true),
    averaging_provenance JSONB NOT NULL,
    PRIMARY KEY (station_id, forecast_for)
);

-- Comments on public.aqi_forecasts_active
COMMENT ON TABLE public.aqi_forecasts_active IS 'Active 120-hour air quality forecast delivery table. Exactly 120 sequential hourly rows per station. Writable only via publish_active_forecast_cycle.';
COMMENT ON COLUMN public.aqi_forecasts_active.cycle_anchor_at IS 'BreatheWise forecast-cycle anchor timestamp (validated UTC whole-hour reference for lead-hour continuity).';
COMMENT ON COLUMN public.aqi_forecasts_active.model_run_at IS 'Provider atmospheric model initialization/run timestamp if reported and verified; NULL if unavailable from provider.';
COMMENT ON COLUMN public.aqi_forecasts_active.disclaimer IS 'Mandatory CPCB equivalent indicator notice distinguishing model forecast from official regulatory AQI.';

-- Indexes on public.aqi_forecasts_active
CREATE INDEX IF NOT EXISTS idx_forecasts_active_station_lead 
    ON public.aqi_forecasts_active (station_id, lead_hour ASC);

CREATE INDEX IF NOT EXISTS idx_forecasts_active_station_anchor 
    ON public.aqi_forecasts_active (station_id, cycle_anchor_at DESC);

CREATE INDEX IF NOT EXISTS idx_forecasts_active_forecast_for 
    ON public.aqi_forecasts_active (forecast_for);

-- ------------------------------------------------------------------------------
-- 4. Row Level Security (RLS) & Role Privileges (Least Privilege Governance)
-- ------------------------------------------------------------------------------
ALTER TABLE public.aqi_forecast_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aqi_forecasts_active ENABLE ROW LEVEL SECURITY;

-- 4A. Archive Policies & Grants (Strict Server-Side Isolation)
-- Raw payload and raw runs are accessible ONLY to trusted backend processes (service_role).
-- Neither anon nor authenticated may select or mutate the archive.
DROP POLICY IF EXISTS "Allow public read access to forecast runs" ON public.aqi_forecast_runs;
DROP POLICY IF EXISTS "Allow service_role insert to forecast runs" ON public.aqi_forecast_runs;
DROP POLICY IF EXISTS "Allow service_role select to forecast runs" ON public.aqi_forecast_runs;

CREATE POLICY "Allow service_role select to forecast runs" 
    ON public.aqi_forecast_runs 
    FOR SELECT 
    TO service_role 
    USING (true);

CREATE POLICY "Allow service_role insert to forecast runs" 
    ON public.aqi_forecast_runs 
    FOR INSERT 
    TO service_role 
    WITH CHECK (true);

-- Revoke all direct privileges on raw archive from public roles
REVOKE ALL ON public.aqi_forecast_runs FROM PUBLIC, anon, authenticated;
-- Grant only SELECT and INSERT to service_role (UPDATE, DELETE, TRUNCATE are blocked)
REVOKE UPDATE, DELETE, TRUNCATE ON public.aqi_forecast_runs FROM service_role;
GRANT SELECT, INSERT ON public.aqi_forecast_runs TO service_role;

-- 4B. Active Delivery Table Policies & Grants (Protected Publication Pathway)
-- Read-only for anon, authenticated, and service_role.
-- Direct INSERT, UPDATE, DELETE, and TRUNCATE are strictly REVOKED from ALL roles,
-- including service_role. The SECURITY DEFINER RPC is the sole authorized write pathway.
DROP POLICY IF EXISTS "Allow public read access to active forecasts" ON public.aqi_forecasts_active;
DROP POLICY IF EXISTS "Allow service_role full access to active forecasts" ON public.aqi_forecasts_active;

CREATE POLICY "Allow read access to active forecasts" 
    ON public.aqi_forecasts_active 
    FOR SELECT 
    TO anon, authenticated, service_role 
    USING (true);

-- Table Grants: Only SELECT is granted. Direct writes are completely revoked from everyone.
REVOKE ALL ON public.aqi_forecasts_active FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.aqi_forecasts_active TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Pure CPCB Sub-Index Calculator Function
-- ------------------------------------------------------------------------------
-- Implements exact CPCB linear interpolation formula with official concentration rounding:
-- - PM2.5, PM10, NO2, SO2, O3: rounded off to nearest integer (ROUND(p_conc, 0)).
-- - CO (mg/m³): rounded off to 1 decimal place (ROUND(p_conc, 1)).
-- - Continuous breakpoint evaluation eliminating unsupported decimal gaps.
CREATE OR REPLACE FUNCTION public.calculate_cpcb_subindex(
    p_pollutant TEXT,
    p_conc NUMERIC
)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
    v_norm NUMERIC;
BEGIN
    IF p_pollutant IS NULL OR p_conc IS NULL THEN
        RETURN NULL;
    END IF;

    IF p_conc < 0 THEN
        RETURN NULL;
    END IF;

    -- Apply CPCB NAQI official rounding normalization:
    -- CO is rounded to 1 decimal place; particulates and other gases to nearest integer.
    IF p_pollutant = 'co' THEN
        v_norm := pg_catalog.round(p_conc, 1);
    ELSE
        v_norm := pg_catalog.round(p_conc, 0);
    END IF;

    IF p_pollutant = 'pm25' THEN
        IF v_norm <= 30 THEN
            RETURN pg_catalog.round(((50.0 - 0.0) / (30.0 - 0.0)) * (v_norm - 0.0) + 0.0)::INTEGER;
        ELSIF v_norm <= 60 THEN
            RETURN pg_catalog.round(((100.0 - 51.0) / (60.0 - 31.0)) * (v_norm - 31.0) + 51.0)::INTEGER;
        ELSIF v_norm <= 90 THEN
            RETURN pg_catalog.round(((200.0 - 101.0) / (90.0 - 61.0)) * (v_norm - 61.0) + 101.0)::INTEGER;
        ELSIF v_norm <= 120 THEN
            RETURN pg_catalog.round(((300.0 - 201.0) / (120.0 - 91.0)) * (v_norm - 91.0) + 201.0)::INTEGER;
        ELSIF v_norm <= 250 THEN
            RETURN pg_catalog.round(((400.0 - 301.0) / (250.0 - 121.0)) * (v_norm - 121.0) + 301.0)::INTEGER;
        ELSIF v_norm <= 350 THEN
            RETURN pg_catalog.round(((500.0 - 401.0) / (350.0 - 251.0)) * (v_norm - 251.0) + 401.0)::INTEGER;
        ELSE
            RETURN 500;
        END IF;

    ELSIF p_pollutant = 'pm10' THEN
        IF v_norm <= 50 THEN
            RETURN pg_catalog.round(((50.0 - 0.0) / (50.0 - 0.0)) * (v_norm - 0.0) + 0.0)::INTEGER;
        ELSIF v_norm <= 100 THEN
            RETURN pg_catalog.round(((100.0 - 51.0) / (100.0 - 51.0)) * (v_norm - 51.0) + 51.0)::INTEGER;
        ELSIF v_norm <= 250 THEN
            RETURN pg_catalog.round(((200.0 - 101.0) / (250.0 - 101.0)) * (v_norm - 101.0) + 101.0)::INTEGER;
        ELSIF v_norm <= 350 THEN
            RETURN pg_catalog.round(((300.0 - 201.0) / (350.0 - 251.0)) * (v_norm - 251.0) + 201.0)::INTEGER;
        ELSIF v_norm <= 430 THEN
            RETURN pg_catalog.round(((400.0 - 301.0) / (430.0 - 351.0)) * (v_norm - 351.0) + 301.0)::INTEGER;
        ELSIF v_norm <= 500 THEN
            RETURN pg_catalog.round(((500.0 - 401.0) / (500.0 - 431.0)) * (v_norm - 431.0) + 401.0)::INTEGER;
        ELSE
            RETURN 500;
        END IF;

    ELSIF p_pollutant = 'no2' THEN
        IF v_norm <= 40 THEN
            RETURN pg_catalog.round(((50.0 - 0.0) / (40.0 - 0.0)) * (v_norm - 0.0) + 0.0)::INTEGER;
        ELSIF v_norm <= 80 THEN
            RETURN pg_catalog.round(((100.0 - 51.0) / (80.0 - 41.0)) * (v_norm - 41.0) + 51.0)::INTEGER;
        ELSIF v_norm <= 180 THEN
            RETURN pg_catalog.round(((200.0 - 101.0) / (180.0 - 81.0)) * (v_norm - 81.0) + 101.0)::INTEGER;
        ELSIF v_norm <= 280 THEN
            RETURN pg_catalog.round(((300.0 - 201.0) / (280.0 - 181.0)) * (v_norm - 181.0) + 201.0)::INTEGER;
        ELSIF v_norm <= 400 THEN
            RETURN pg_catalog.round(((400.0 - 301.0) / (400.0 - 281.0)) * (v_norm - 281.0) + 301.0)::INTEGER;
        ELSIF v_norm <= 500 THEN
            RETURN pg_catalog.round(((500.0 - 401.0) / (500.0 - 401.0)) * (v_norm - 401.0) + 401.0)::INTEGER;
        ELSE
            RETURN 500;
        END IF;

    ELSIF p_pollutant = 'so2' THEN
        IF v_norm <= 40 THEN
            RETURN pg_catalog.round(((50.0 - 0.0) / (40.0 - 0.0)) * (v_norm - 0.0) + 0.0)::INTEGER;
        ELSIF v_norm <= 80 THEN
            RETURN pg_catalog.round(((100.0 - 51.0) / (80.0 - 41.0)) * (v_norm - 41.0) + 51.0)::INTEGER;
        ELSIF v_norm <= 380 THEN
            RETURN pg_catalog.round(((200.0 - 101.0) / (380.0 - 81.0)) * (v_norm - 81.0) + 101.0)::INTEGER;
        ELSIF v_norm <= 800 THEN
            RETURN pg_catalog.round(((300.0 - 201.0) / (800.0 - 381.0)) * (v_norm - 381.0) + 201.0)::INTEGER;
        ELSIF v_norm <= 1600 THEN
            RETURN pg_catalog.round(((400.0 - 301.0) / (1600.0 - 801.0)) * (v_norm - 801.0) + 301.0)::INTEGER;
        ELSIF v_norm <= 2000 THEN
            RETURN pg_catalog.round(((500.0 - 401.0) / (2000.0 - 1601.0)) * (v_norm - 1601.0) + 401.0)::INTEGER;
        ELSE
            RETURN 500;
        END IF;

    ELSIF p_pollutant = 'co' THEN
        IF v_norm <= 1.0 THEN
            RETURN pg_catalog.round(((50.0 - 0.0) / (1.0 - 0.0)) * (v_norm - 0.0) + 0.0)::INTEGER;
        ELSIF v_norm <= 2.0 THEN
            RETURN pg_catalog.round(((100.0 - 51.0) / (2.0 - 1.1)) * (v_norm - 1.1) + 51.0)::INTEGER;
        ELSIF v_norm <= 10.0 THEN
            RETURN pg_catalog.round(((200.0 - 101.0) / (10.0 - 2.1)) * (v_norm - 2.1) + 101.0)::INTEGER;
        ELSIF v_norm <= 17.0 THEN
            RETURN pg_catalog.round(((300.0 - 201.0) / (17.0 - 10.1)) * (v_norm - 10.1) + 201.0)::INTEGER;
        ELSIF v_norm <= 34.0 THEN
            RETURN pg_catalog.round(((400.0 - 301.0) / (34.0 - 17.1)) * (v_norm - 17.1) + 301.0)::INTEGER;
        ELSIF v_norm <= 40.0 THEN
            RETURN pg_catalog.round(((500.0 - 401.0) / (40.0 - 34.1)) * (v_norm - 34.1) + 401.0)::INTEGER;
        ELSE
            RETURN 500;
        END IF;

    ELSIF p_pollutant = 'o3' THEN
        IF v_norm <= 50 THEN
            RETURN pg_catalog.round(((50.0 - 0.0) / (50.0 - 0.0)) * (v_norm - 0.0) + 0.0)::INTEGER;
        ELSIF v_norm <= 100 THEN
            RETURN pg_catalog.round(((100.0 - 51.0) / (100.0 - 51.0)) * (v_norm - 51.0) + 51.0)::INTEGER;
        ELSIF v_norm <= 168 THEN
            RETURN pg_catalog.round(((200.0 - 101.0) / (168.0 - 101.0)) * (v_norm - 101.0) + 101.0)::INTEGER;
        ELSIF v_norm <= 208 THEN
            RETURN pg_catalog.round(((300.0 - 201.0) / (208.0 - 169.0)) * (v_norm - 169.0) + 201.0)::INTEGER;
        ELSIF v_norm <= 748 THEN
            RETURN pg_catalog.round(((400.0 - 301.0) / (748.0 - 209.0)) * (v_norm - 209.0) + 301.0)::INTEGER;
        ELSIF v_norm <= 1000 THEN
            RETURN pg_catalog.round(((500.0 - 401.0) / (1000.0 - 749.0)) * (v_norm - 749.0) + 401.0)::INTEGER;
        ELSE
            RETURN 500;
        END IF;

    ELSE
        RETURN NULL;
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.calculate_cpcb_subindex(TEXT, NUMERIC) TO anon, authenticated, service_role;
COMMENT ON FUNCTION public.calculate_cpcb_subindex(TEXT, NUMERIC)
IS 'Pure immutable linear interpolation sub-index calculator following Indian CPCB NAQI guidelines with continuous breakpoint evaluation and standard rounding normalization.';

-- ------------------------------------------------------------------------------
-- 6. Stored Procedure RPC: public.publish_active_forecast_cycle
-- ------------------------------------------------------------------------------
-- Function Privilege & Ownership Model:
-- - Executed as SECURITY DEFINER with search_path = '' to prevent search_path spoofing.
-- - Executed by default migration role ('postgres' in Supabase), which maintains table
--   ownership privileges on public.aqi_forecasts_active, enabling atomic DELETE and INSERT.
-- - Execution privileges revoked from PUBLIC, anon, and authenticated.
-- - Granted strictly to service_role.

-- Pre-creation cleanup: In PostgreSQL, changing the parameter signature (adding a 5th
-- parameter with DEFAULT NULL) does NOT replace an existing 4-parameter function via
-- CREATE OR REPLACE FUNCTION; it creates an overload. Because the 5th parameter has a
-- default, this causes ambiguous function call errors. We explicitly drop any legacy
-- 4-argument signature without CASCADE to ensure idempotency and prevent catalog ambiguity.
DROP FUNCTION IF EXISTS public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB);

CREATE OR REPLACE FUNCTION public.publish_active_forecast_cycle(
    p_station_id TEXT,
    p_model_name TEXT,
    p_cycle_anchor_at TIMESTAMPTZ,
    p_cycle_json JSONB,
    p_model_run_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c_lock_namespace CONSTANT INTEGER := 1128353107; -- 'BWFC' in ASCII big-endian
    c_mandatory_disclaimer CONSTANT TEXT := 'CPCB-breakpoint-equivalent forecast indicator — model-derived, not an official CPCB monitoring AQI.';
    v_lock_acquired BOOLEAN;
    v_current_cycle_anchor_at TIMESTAMPTZ;
    v_station_exists BOOLEAN;
    v_inserted_count INTEGER;
    v_type_stats RECORD;
    v_stats RECORD;
    v_inv_prov_count INTEGER := 0;
BEGIN
    -- ── 1. Acquire Station-Level Transaction Advisory Lock ───────────────────
    -- Locks are released automatically at transaction completion (COMMIT or ROLLBACK).
    v_lock_acquired := pg_catalog.pg_try_advisory_xact_lock(
        c_lock_namespace,
        pg_catalog.hashtext(p_station_id)
    );

    IF NOT v_lock_acquired THEN
        RAISE EXCEPTION 'LOCK_TIMEOUT: Concurrent forecast publication in progress for station %', p_station_id
            USING ERRCODE = '55P03'; -- lock_not_available
    END IF;

    -- ── 2. Top-Level Argument Validation ────────────────────────────────────
    IF p_station_id IS NULL OR pg_catalog.length(pg_catalog.trim(p_station_id)) = 0 THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: p_station_id must be a non-empty string'
            USING ERRCODE = '22023'; -- invalid_parameter_value
    END IF;

    IF p_model_name IS NULL OR pg_catalog.length(pg_catalog.trim(p_model_name)) = 0 THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: p_model_name must be a non-empty string'
            USING ERRCODE = '22023';
    END IF;

    IF p_cycle_anchor_at IS NULL THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: p_cycle_anchor_at cannot be NULL'
            USING ERRCODE = '22023';
    END IF;

    IF p_cycle_json IS NULL OR pg_catalog.jsonb_typeof(p_cycle_json) <> 'array' THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: p_cycle_json must be a JSON array'
            USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.jsonb_array_length(p_cycle_json) <> 120 THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD_SIZE: p_cycle_json must contain exactly 120 elements, received %',
            pg_catalog.jsonb_array_length(p_cycle_json)
            USING ERRCODE = '22023';
    END IF;

    -- ── 3. Station Existence Verification ───────────────────────────────────
    SELECT EXISTS (
        SELECT 1 FROM public.stations WHERE id = p_station_id
    ) INTO v_station_exists;

    IF NOT v_station_exists THEN
        RAISE EXCEPTION 'STATION_NOT_FOUND: Station id % does not exist in public.stations', p_station_id
            USING ERRCODE = '23503'; -- foreign_key_violation
    END IF;

    -- ── 4. Strict Cycle-Anchor Monotonicity Verification ───────────────────
    -- Must reject older OR EQUAL anchors (strict inequality required).
    SELECT pg_catalog.max(cycle_anchor_at)
    INTO v_current_cycle_anchor_at
    FROM public.aqi_forecasts_active
    WHERE station_id = p_station_id;

    IF v_current_cycle_anchor_at IS NOT NULL AND p_cycle_anchor_at <= v_current_cycle_anchor_at THEN
        RAISE EXCEPTION 'STALE_OR_DUPLICATE_CYCLE_ANCHOR: Incoming cycle_anchor_at % is older than or equal to active cycle %',
            p_cycle_anchor_at, v_current_cycle_anchor_at
            USING ERRCODE = '22000';
    END IF;

    -- ── 5A. Strict JSON Structural & Type Pre-Validation (Fail-Closed) ──────
    -- Validates JSON types before any casts to prevent PL/pgSQL cast exceptions
    -- or silent numeric truncation/rounding on malformed inputs.
    -- Explicitly checks all 16 required properties using JSONB key existence (elem ? 'key')
    -- to distinguish missing keys from JSON nulls.
    SELECT
        pg_catalog.count(*) FILTER (WHERE pg_catalog.jsonb_typeof(elem) <> 'object') AS non_objects,
        -- All 16 required keys must exist in each cycle object
        pg_catalog.count(*) FILTER (
            WHERE NOT (
                elem ? 'lead_hour' AND
                elem ? 'forecast_for' AND
                elem ? 'aqi' AND
                elem ? 'aqi_category' AND
                elem ? 'dominant_pollutant' AND
                elem ? 'pm25' AND
                elem ? 'pm10' AND
                elem ? 'no2' AND
                elem ? 'so2' AND
                elem ? 'co_concentration_ug' AND
                elem ? 'co_concentration_mg' AND
                elem ? 'co_unit' AND
                elem ? 'co_conversion_factor' AND
                elem ? 'o3' AND
                elem ? 'is_rolling_average' AND
                elem ? 'averaging_provenance'
            )
        ) AS missing_keys,
        -- is_rolling_average must be boolean and strictly true
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'is_rolling_average') <> 'boolean'
               OR (elem->>'is_rolling_average')::BOOLEAN IS NOT TRUE
        ) AS inv_rolling_types,
        -- averaging_provenance must be JSON object and not empty
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'averaging_provenance') <> 'object'
               OR elem->'averaging_provenance' = '{}'::jsonb
        ) AS inv_prov_types,
        -- lead_hour must be JSON number and mathematically integral (^[0-9]+$)
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'lead_hour') <> 'number'
               OR NOT (elem->>'lead_hour' ~ '^[0-9]+$')
        ) AS inv_lead_types,
        -- aqi must be JSON number and mathematically integral (^[0-9]+$)
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'aqi') <> 'number'
               OR NOT (elem->>'aqi' ~ '^[0-9]+$')
        ) AS inv_aqi_types,
        -- forecast_for must be JSON string matching strict ISO-8601 with explicit timezone (Z or offset)
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'forecast_for') <> 'string'
               OR NOT (elem->>'forecast_for' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$')
        ) AS inv_time_types,
        -- aqi_category must be JSON string
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'aqi_category') <> 'string'
        ) AS inv_cat_types,
        -- dominant_pollutant must be JSON string or JSON null
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'dominant_pollutant') NOT IN ('string', 'null')
        ) AS inv_dom_types,
        -- Criteria pollutants must be JSON number or JSON null (rejects strings, booleans)
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'pm25') NOT IN ('number', 'null')
        ) AS inv_pm25_types,
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'pm10') NOT IN ('number', 'null')
        ) AS inv_pm10_types,
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'no2') NOT IN ('number', 'null')
        ) AS inv_no2_types,
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'so2') NOT IN ('number', 'null')
        ) AS inv_so2_types,
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'o3') NOT IN ('number', 'null')
        ) AS inv_o3_types,
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'co_concentration_ug') NOT IN ('number', 'null')
        ) AS inv_co_ug_types,
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'co_concentration_mg') NOT IN ('number', 'null')
        ) AS inv_co_mg_types,
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'co_unit') NOT IN ('string', 'null')
        ) AS inv_co_unit_types,
        pg_catalog.count(*) FILTER (
            WHERE pg_catalog.jsonb_typeof(elem->'co_conversion_factor') NOT IN ('number', 'null')
        ) AS inv_co_fac_types
    INTO v_type_stats
    FROM pg_catalog.jsonb_array_elements(p_cycle_json) AS t(elem);

    IF v_type_stats.non_objects > 0 THEN
        RAISE EXCEPTION 'MALFORMED_JSON_PAYLOAD: % cycle elements are not JSON objects', v_type_stats.non_objects
            USING ERRCODE = '22023';
    END IF;

    IF v_type_stats.missing_keys > 0 THEN
        RAISE EXCEPTION 'MISSING_JSON_KEY: % cycle elements are missing one or more required keys (all 16 fields required, including is_rolling_average and averaging_provenance)', v_type_stats.missing_keys
            USING ERRCODE = '22023';
    END IF;

    IF v_type_stats.inv_rolling_types > 0 THEN
        RAISE EXCEPTION 'UNAVERAGED_PAYLOAD_REJECTED: % cycle elements have invalid or false is_rolling_average (strictly true required)', v_type_stats.inv_rolling_types
            USING ERRCODE = '22023';
    END IF;

    IF v_type_stats.inv_prov_types > 0 THEN
        RAISE EXCEPTION 'INVALID_JSON_TYPE: % cycle elements have invalid averaging_provenance (non-empty JSON object required)', v_type_stats.inv_prov_types
            USING ERRCODE = '22023';
    END IF;

    -- ── 5A.1 Strict Provenance Structural & Metadata Verification ──────────────
    -- Inspects every pollutant provenance object inside averaging_provenance.
    -- Validates all 12 required keys, positive window duration, slot count bounds,
    -- observation vs interpolation balance, completeness ratio bounds, cadence consistency,
    -- and versioned methodology identifier.
    SELECT pg_catalog.count(*)
    INTO v_inv_prov_count
    FROM (
        SELECT
            p.key AS pollutant_key,
            p.value AS prov
        FROM pg_catalog.jsonb_array_elements(p_cycle_json) AS t(elem)
        CROSS JOIN LATERAL pg_catalog.jsonb_each(elem->'averaging_provenance') AS p(key, value)
    ) sub
    WHERE NOT (
        -- 1. Must be JSON object
        pg_catalog.jsonb_typeof(prov) = 'object' AND
        -- 2. Required 12 keys must exist
        prov ? 'window_hours' AND
        prov ? 'valid_time_slots' AND
        prov ? 'native_observation_count' AND
        prov ? 'interpolated_slot_count' AND
        prov ? 'completeness_ratio' AND
        prov ? 'window_start' AND
        prov ? 'window_end' AND
        prov ? 'source_cadence' AND
        prov ? 'is_interpolated' AND
        prov ? 'missing_slots_detected' AND
        prov ? 'aggregation_method' AND
        prov ? 'methodology_version' AND
        -- 3. Window hours must be 8 or 24
        pg_catalog.jsonb_typeof(prov->'window_hours') = 'number' AND
        (prov->>'window_hours') ~ '^[0-9]+$' AND
        (prov->>'window_hours')::INTEGER IN (8, 24) AND
        -- 4. Valid time slots count
        pg_catalog.jsonb_typeof(prov->'valid_time_slots') = 'number' AND
        (prov->>'valid_time_slots') ~ '^[0-9]+$' AND
        (prov->>'valid_time_slots')::INTEGER >= 0 AND
        (prov->>'valid_time_slots')::INTEGER <= (prov->>'window_hours')::INTEGER AND
        -- 5. Native observation count
        pg_catalog.jsonb_typeof(prov->'native_observation_count') = 'number' AND
        (prov->>'native_observation_count') ~ '^[0-9]+$' AND
        (prov->>'native_observation_count')::INTEGER >= 0 AND
        (prov->>'native_observation_count')::INTEGER <= (prov->>'valid_time_slots')::INTEGER AND
        -- 6. Interpolated slot count
        pg_catalog.jsonb_typeof(prov->'interpolated_slot_count') = 'number' AND
        (prov->>'interpolated_slot_count') ~ '^[0-9]+$' AND
        (prov->>'interpolated_slot_count')::INTEGER >= 0 AND
        -- 7. Missing slots detected
        pg_catalog.jsonb_typeof(prov->'missing_slots_detected') = 'number' AND
        (prov->>'missing_slots_detected') ~ '^[0-9]+$' AND
        (prov->>'missing_slots_detected')::INTEGER >= 0 AND
        -- 8. Exact slot balances
        ((prov->>'valid_time_slots')::INTEGER + (prov->>'missing_slots_detected')::INTEGER) = (prov->>'window_hours')::INTEGER AND
        ((prov->>'native_observation_count')::INTEGER + (prov->>'interpolated_slot_count')::INTEGER) = (prov->>'valid_time_slots')::INTEGER AND
        -- 9. Completeness ratio
        pg_catalog.jsonb_typeof(prov->'completeness_ratio') = 'number' AND
        (prov->>'completeness_ratio')::NUMERIC >= 0 AND
        (prov->>'completeness_ratio')::NUMERIC <= 1.0 AND
        -- 10. Source cadence and interpolation consistency
        pg_catalog.jsonb_typeof(prov->'source_cadence') = 'string' AND
        (prov->>'source_cadence') IN ('native_hourly', 'interpolated_hourly') AND
        pg_catalog.jsonb_typeof(prov->'is_interpolated') = 'boolean' AND
        (
            ((prov->>'is_interpolated')::BOOLEAN IS TRUE AND (prov->>'source_cadence') = 'interpolated_hourly') OR
            ((prov->>'is_interpolated')::BOOLEAN IS FALSE AND (prov->>'source_cadence') = 'native_hourly' AND (prov->>'interpolated_slot_count')::INTEGER = 0)
        ) AND
        -- 11. Methodology citations
        (prov->>'aggregation_method') = 'cpcb_trailing_rolling_average' AND
        (prov->>'methodology_version') = 'CPCB-NAQI-2014-proxy-v1.0' AND
        -- 12. Valid ISO timestamp strings with explicit timezone
        pg_catalog.jsonb_typeof(prov->'window_start') = 'string' AND
        (prov->>'window_start') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$' AND
        pg_catalog.jsonb_typeof(prov->'window_end') = 'string' AND
        (prov->>'window_end') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
    );

    IF v_inv_prov_count > 0 THEN
        RAISE EXCEPTION 'MALFORMED_PROVENANCE: % averaging_provenance entries contain missing keys, invalid types, or inconsistent parameters', v_inv_prov_count
            USING ERRCODE = '22023';
    END IF;

    IF v_type_stats.inv_lead_types > 0 THEN
        RAISE EXCEPTION 'INVALID_JSON_TYPE: % lead_hour values are not integral JSON numbers (decimals, strings, booleans, nulls rejected)', v_type_stats.inv_lead_types
            USING ERRCODE = '22023';
    END IF;

    IF v_type_stats.inv_aqi_types > 0 THEN
        RAISE EXCEPTION 'INVALID_JSON_TYPE: % aqi values are not integral JSON numbers (decimals, strings, booleans, nulls rejected)', v_type_stats.inv_aqi_types
            USING ERRCODE = '22023';
    END IF;

    IF v_type_stats.inv_time_types > 0 THEN
        RAISE EXCEPTION 'INVALID_JSON_TYPE: % forecast_for values are not valid ISO timestamp strings with explicit UTC timezone', v_type_stats.inv_time_types
            USING ERRCODE = '22023';
    END IF;

    IF v_type_stats.inv_cat_types > 0 THEN
        RAISE EXCEPTION 'INVALID_JSON_TYPE: % aqi_category values are not JSON strings', v_type_stats.inv_cat_types
            USING ERRCODE = '22023';
    END IF;

    IF v_type_stats.inv_dom_types > 0 THEN
        RAISE EXCEPTION 'INVALID_JSON_TYPE: % dominant_pollutant values are not JSON string or null', v_type_stats.inv_dom_types
            USING ERRCODE = '22023';
    END IF;

    IF (v_type_stats.inv_pm25_types + v_type_stats.inv_pm10_types + v_type_stats.inv_no2_types +
        v_type_stats.inv_so2_types + v_type_stats.inv_o3_types + v_type_stats.inv_co_ug_types +
        v_type_stats.inv_co_mg_types + v_type_stats.inv_co_unit_types + v_type_stats.inv_co_fac_types) > 0 THEN
        RAISE EXCEPTION 'INVALID_JSON_TYPE: Pollutant fields contain invalid JSON types (numeric strings, booleans rejected)'
            USING ERRCODE = '22023';
    END IF;

    -- ── 5B. Semantic, Bounds, Continuity, and CPCB Deterministic Recalculation ──
    WITH parsed AS (
        SELECT
            (elem->>'lead_hour')::INTEGER AS lead_hour,
            (elem->>'forecast_for')::TIMESTAMPTZ AS forecast_for,
            (elem->>'aqi')::INTEGER AS aqi,
            elem->>'aqi_category' AS aqi_category,
            elem->>'dominant_pollutant' AS dominant_pollutant,
            (elem->>'pm25')::NUMERIC AS pm25,
            (elem->>'pm10')::NUMERIC AS pm10,
            (elem->>'no2')::NUMERIC AS no2,
            (elem->>'so2')::NUMERIC AS so2,
            (elem->>'co_concentration_ug')::NUMERIC AS co_ug,
            (elem->>'co_concentration_mg')::NUMERIC AS co_mg,
            elem->>'co_unit' AS co_unit,
            (elem->>'co_conversion_factor')::NUMERIC AS co_fac,
            (elem->>'o3')::NUMERIC AS o3
        FROM pg_catalog.jsonb_array_elements(p_cycle_json) AS t(elem)
    ),
    recalculated AS (
        SELECT
            parsed.*,
            -- Calculate individual pollutant sub-indices via pure CPCB function
            (CASE WHEN pm25 >= 0 AND pm25 <= 1500 THEN public.calculate_cpcb_subindex('pm25', pm25) ELSE NULL END) AS pm25_sub,
            (CASE WHEN pm10 >= 0 AND pm10 <= 2500 THEN public.calculate_cpcb_subindex('pm10', pm10) ELSE NULL END) AS pm10_sub,
            (CASE WHEN no2 >= 0 AND no2 <= 2000 THEN public.calculate_cpcb_subindex('no2', no2) ELSE NULL END) AS no2_sub,
            (CASE WHEN so2 >= 0 AND so2 <= 2000 THEN public.calculate_cpcb_subindex('so2', so2) ELSE NULL END) AS so2_sub,
            (CASE WHEN co_mg >= 0 AND co_mg <= 60.0 AND co_ug >= 0 AND co_ug <= 60000 
                       AND co_unit = 'mg/m3' AND co_fac = 0.001 
                       AND pg_catalog.abs(co_mg - (co_ug * 0.001)) < 0.0001 
                  THEN public.calculate_cpcb_subindex('co', co_mg) ELSE NULL END) AS co_sub,
            (CASE WHEN o3 >= 0 AND o3 <= 1000 THEN public.calculate_cpcb_subindex('o3', o3) ELSE NULL END) AS o3_sub
        FROM parsed
    ),
    evaluated AS (
        SELECT
            recalculated.*,
            -- Valid Criteria Pollutants Count (PM2.5, PM10, NO2, SO2, CO, O3)
            (
                (CASE WHEN pm25_sub IS NOT NULL THEN 1 ELSE 0 END) +
                (CASE WHEN pm10_sub IS NOT NULL THEN 1 ELSE 0 END) +
                (CASE WHEN no2_sub IS NOT NULL THEN 1 ELSE 0 END) +
                (CASE WHEN so2_sub IS NOT NULL THEN 1 ELSE 0 END) +
                (CASE WHEN co_sub IS NOT NULL THEN 1 ELSE 0 END) +
                (CASE WHEN o3_sub IS NOT NULL THEN 1 ELSE 0 END)
            ) AS valid_criteria_count,
            -- At least one particulate pollutant (PM2.5 or PM10)
            (pm25_sub IS NOT NULL OR pm10_sub IS NOT NULL) AS has_particulate,
            -- Max Sub-Index across valid criteria pollutants
            pg_catalog.greatest(
                pg_catalog.coalesce(pm25_sub, -1),
                pg_catalog.coalesce(pm10_sub, -1),
                pg_catalog.coalesce(no2_sub, -1),
                pg_catalog.coalesce(so2_sub, -1),
                pg_catalog.coalesce(co_sub, -1),
                pg_catalog.coalesce(o3_sub, -1)
            ) AS max_sub
        FROM recalculated
    ),
    deterministic_expected AS (
        SELECT
            evaluated.*,
            -- Expected AQI: If criteria < 3 or no particulate -> 0, else max_sub
            (CASE WHEN valid_criteria_count >= 3 AND has_particulate THEN max_sub ELSE 0 END) AS expected_aqi,
            -- Expected Category:
            (CASE
                WHEN NOT (valid_criteria_count >= 3 AND has_particulate) THEN 'insufficient-data'
                WHEN max_sub <= 50 THEN 'good'
                WHEN max_sub <= 100 THEN 'satisfactory'
                WHEN max_sub <= 200 THEN 'moderate'
                WHEN max_sub <= 300 THEN 'poor'
                WHEN max_sub <= 400 THEN 'very-poor'
                ELSE 'severe'
            END) AS expected_cat,
            -- Expected Dominant Pollutant (CPCB Tie-Break Order: PM2.5 > PM10 > NO2 > SO2 > CO > O3; 'none' if insufficient-data)
            (CASE
                WHEN NOT (valid_criteria_count >= 3 AND has_particulate) THEN 'none'
                WHEN pm25_sub IS NOT NULL AND pm25_sub = max_sub THEN 'pm25'
                WHEN pm10_sub IS NOT NULL AND pm10_sub = max_sub THEN 'pm10'
                WHEN no2_sub IS NOT NULL AND no2_sub = max_sub THEN 'no2'
                WHEN so2_sub IS NOT NULL AND so2_sub = max_sub THEN 'so2'
                WHEN co_sub IS NOT NULL AND co_sub = max_sub THEN 'co'
                WHEN o3_sub IS NOT NULL AND o3_sub = max_sub THEN 'o3'
                ELSE 'none'
            END) AS expected_dominant
        FROM evaluated
    )
    SELECT
        pg_catalog.count(*) AS total_rows,
        pg_catalog.count(DISTINCT lead_hour) AS distinct_leads,
        pg_catalog.count(DISTINCT forecast_for) AS distinct_times,
        pg_catalog.min(lead_hour) AS min_lead,
        pg_catalog.max(lead_hour) AS max_lead,
        pg_catalog.min(forecast_for) AS min_time,
        pg_catalog.max(forecast_for) AS max_time,
        -- Fail-closed counts of invalid records (must all be 0)
        pg_catalog.count(*) FILTER (WHERE lead_hour IS NULL OR lead_hour < 1 OR lead_hour > 120) AS inv_lead,
        pg_catalog.count(*) FILTER (WHERE forecast_for IS NULL) AS null_time,
        pg_catalog.count(*) FILTER (WHERE aqi IS NULL OR aqi < 0 OR aqi > 500) AS inv_aqi,
        pg_catalog.count(*) FILTER (
            WHERE aqi_category IS NULL 
               OR aqi_category NOT IN ('good', 'satisfactory', 'moderate', 'poor', 'very-poor', 'severe', 'insufficient-data')
        ) AS inv_cat,
        pg_catalog.count(*) FILTER (
            WHERE dominant_pollutant IS NOT NULL 
              AND dominant_pollutant NOT IN ('pm25', 'pm10', 'no2', 'so2', 'co', 'o3', 'none')
        ) AS inv_dom,
        pg_catalog.count(*) FILTER (WHERE pm25 IS NOT NULL AND (pm25 < 0 OR pm25 > 1500)) AS inv_pm25,
        pg_catalog.count(*) FILTER (WHERE pm10 IS NOT NULL AND (pm10 < 0 OR pm10 > 2500)) AS inv_pm10,
        pg_catalog.count(*) FILTER (WHERE no2 IS NOT NULL AND (no2 < 0 OR no2 > 2000)) AS inv_no2,
        pg_catalog.count(*) FILTER (WHERE so2 IS NOT NULL AND (so2 < 0 OR so2 > 2000)) AS inv_so2,
        pg_catalog.count(*) FILTER (WHERE o3 IS NOT NULL AND (o3 < 0 OR o3 > 1000)) AS inv_o3,
        -- CO provenance, bounds, and contract checks
        pg_catalog.count(*) FILTER (
            WHERE (co_ug IS NOT NULL AND (co_ug < 0 OR co_ug > 60000))
               OR (co_mg IS NOT NULL AND (co_mg < 0 OR co_mg > 60.0))
               OR (co_mg IS NOT NULL AND co_ug IS NULL)
               OR (co_ug IS NOT NULL AND co_mg IS NULL)
               OR (co_unit IS DISTINCT FROM 'mg/m3')
               OR (co_fac IS DISTINCT FROM 0.001)
               OR (co_mg IS NOT NULL AND pg_catalog.abs(co_mg - (co_ug * 0.001)) >= 0.0001)
        ) AS inv_co,
        -- Strict relationship to cycle_anchor_at: forecast_for must equal p_cycle_anchor_at + (lead_hour * INTERVAL '1 hour')
        pg_catalog.count(*) FILTER (
            WHERE forecast_for IS DISTINCT FROM (p_cycle_anchor_at + (lead_hour * INTERVAL '1 hour'))
        ) AS misaligned_hours,
        -- Deterministic Database AQI Recalculation Assertion:
        -- Assert that supplied aqi, aqi_category, and dominant_pollutant match database recalculation exactly.
        pg_catalog.count(*) FILTER (
            WHERE aqi IS DISTINCT FROM expected_aqi
               OR aqi_category IS DISTINCT FROM expected_cat
               OR dominant_pollutant IS DISTINCT FROM expected_dominant
        ) AS inv_aqi_calc_match
    INTO v_stats
    FROM deterministic_expected;

    -- Continuity and completeness assertions
    IF v_stats.total_rows <> 120 THEN
        RAISE EXCEPTION 'PAYLOAD_ROW_COUNT_ERROR: Expected 120 parsed rows, got %', v_stats.total_rows
            USING ERRCODE = '22023';
    END IF;

    IF v_stats.distinct_leads <> 120 OR v_stats.min_lead <> 1 OR v_stats.max_lead <> 120 THEN
        RAISE EXCEPTION 'INVALID_LEAD_HOURS: Cycle must contain distinct lead hours 1..120 (distinct=%, min=%, max=%)',
            v_stats.distinct_leads, v_stats.min_lead, v_stats.max_lead
            USING ERRCODE = '22023';
    END IF;

    IF v_stats.distinct_times <> 120 THEN
        RAISE EXCEPTION 'DUPLICATE_FORECAST_TIMESTAMPS: Cycle contains non-distinct forecast_for timestamps (distinct=%)',
            v_stats.distinct_times
            USING ERRCODE = '22023';
    END IF;

    -- Verify first forecast_for is exactly p_cycle_anchor_at + 1 hour
    IF v_stats.min_time IS DISTINCT FROM (p_cycle_anchor_at + INTERVAL '1 hour') THEN
        RAISE EXCEPTION 'TIMESTAMP_ORIGIN_ERROR: First forecast_for must be exactly cycle_anchor_at + 1 hour (expected %, got %)',
            (p_cycle_anchor_at + INTERVAL '1 hour'), v_stats.min_time
            USING ERRCODE = '22023';
    END IF;

    IF (v_stats.max_time - v_stats.min_time) <> INTERVAL '119 hours' THEN
        RAISE EXCEPTION 'TIMESTAMP_SPAN_ERROR: Forecast span must be exactly 119 hours, got %',
            (v_stats.max_time - v_stats.min_time)
            USING ERRCODE = '22023';
    END IF;

    IF v_stats.misaligned_hours > 0 THEN
        RAISE EXCEPTION 'TIMESTAMP_SEQUENCE_GAP: % timestamps are not strictly p_cycle_anchor_at + (lead_hour * 1 hour)',
            v_stats.misaligned_hours
            USING ERRCODE = '22023';
    END IF;

    -- Numerical boundaries assertions (fail-closed)
    IF v_stats.inv_lead > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid or null lead_hour', v_stats.inv_lead
            USING ERRCODE = '22003'; -- numeric_value_out_of_range
    END IF;

    IF v_stats.null_time > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have null forecast_for', v_stats.null_time
            USING ERRCODE = '22004'; -- null_value_not_allowed
    END IF;

    IF v_stats.inv_aqi > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid AQI (must be 0..500)', v_stats.inv_aqi
            USING ERRCODE = '22003';
    END IF;

    IF v_stats.inv_cat > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid aqi_category', v_stats.inv_cat
            USING ERRCODE = '22023';
    END IF;

    IF v_stats.inv_dom > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid dominant_pollutant', v_stats.inv_dom
            USING ERRCODE = '22023';
    END IF;

    IF v_stats.inv_pm25 > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid PM2.5 (must be 0..1500)', v_stats.inv_pm25
            USING ERRCODE = '22003';
    END IF;

    IF v_stats.inv_pm10 > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid PM10 (must be 0..2500)', v_stats.inv_pm10
            USING ERRCODE = '22003';
    END IF;

    IF v_stats.inv_no2 > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid NO2 (must be 0..2000)', v_stats.inv_no2
            USING ERRCODE = '22003';
    END IF;

    IF v_stats.inv_so2 > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid SO2 (must be 0..2000)', v_stats.inv_so2
            USING ERRCODE = '22003';
    END IF;

    IF v_stats.inv_o3 > 0 THEN
        RAISE EXCEPTION 'BOUNDS_VIOLATION: % rows have invalid O3 (must be 0..1000)', v_stats.inv_o3
            USING ERRCODE = '22003';
    END IF;

    IF v_stats.inv_co > 0 THEN
        RAISE EXCEPTION 'CO_CONVERSION_VIOLATION: % rows failed CO provenance, bounds, or conversion checks (co_mg must equal co_ug * 0.001)',
            v_stats.inv_co
            USING ERRCODE = '22023';
    END IF;

    IF v_stats.inv_aqi_calc_match > 0 THEN
        RAISE EXCEPTION 'AQI_CALCULATION_MISMATCH: % rows disagree with deterministic database CPCB recalculation (AQI, category, or dominant pollutant mismatch)',
            v_stats.inv_aqi_calc_match
            USING ERRCODE = '22023';
    END IF;

    -- ── 6. Atomic Cycle Replacement ─────────────────────────────────────────
    -- Remove previous active cycle for station within the current transaction
    DELETE FROM public.aqi_forecasts_active
    WHERE station_id = p_station_id;

    -- Insert exactly 120 new validated rows with server-controlled disclaimer
    INSERT INTO public.aqi_forecasts_active (
        station_id,
        forecast_for,
        lead_hour,
        aqi,
        aqi_category,
        dominant_pollutant,
        pm25,
        pm10,
        no2,
        so2,
        co_mg,
        o3,
        model_name,
        cycle_anchor_at,
        model_run_at,
        published_at,
        disclaimer,
        is_rolling_average,
        averaging_provenance
    )
    SELECT
        p_station_id,
        (elem->>'forecast_for')::TIMESTAMPTZ,
        (elem->>'lead_hour')::INTEGER,
        (elem->>'aqi')::INTEGER,
        elem->>'aqi_category',
        elem->>'dominant_pollutant',
        (elem->>'pm25')::NUMERIC,
        (elem->>'pm10')::NUMERIC,
        (elem->>'no2')::NUMERIC,
        (elem->>'so2')::NUMERIC,
        (elem->>'co_concentration_mg')::NUMERIC,
        (elem->>'o3')::NUMERIC,
        p_model_name,
        p_cycle_anchor_at,
        p_model_run_at,
        pg_catalog.now(),
        c_mandatory_disclaimer, -- Server-controlled disclaimer: ignores caller input
        (elem->>'is_rolling_average')::BOOLEAN,
        elem->'averaging_provenance'
    FROM pg_catalog.jsonb_array_elements(p_cycle_json) AS t(elem);

    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;

    IF v_inserted_count <> 120 THEN
        RAISE EXCEPTION 'ROW_COUNT_MISMATCH: Expected 120 rows inserted into aqi_forecasts_active, got %', v_inserted_count
            USING ERRCODE = '22023';
    END IF;

    -- ── 7. Return Execution Receipt ─────────────────────────────────────────
    RETURN pg_catalog.jsonb_build_object(
        'status', 'success',
        'station_id', p_station_id,
        'model_name', p_model_name,
        'cycle_anchor_at', p_cycle_anchor_at,
        'model_run_at', p_model_run_at,
        'published_at', pg_catalog.now(),
        'inserted_rows', v_inserted_count,
        'min_forecast_for', v_stats.min_time,
        'max_forecast_for', v_stats.max_time
    );
END;
$$;

-- Security Hardening: Revoke execution from PUBLIC, anon, and authenticated
REVOKE ALL ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) FROM anon;
REVOKE ALL ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) FROM authenticated;

-- Grant execution strictly to service_role
GRANT EXECUTE ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) TO service_role;

COMMENT ON FUNCTION public.publish_active_forecast_cycle(TEXT, TEXT, TIMESTAMPTZ, JSONB, TIMESTAMPTZ) 
IS 'Atomically validates and publishes a complete 120-hour forecast cycle under a station transaction advisory lock using cycle_anchor_at for continuity. Restricted to service_role.';

COMMIT;

