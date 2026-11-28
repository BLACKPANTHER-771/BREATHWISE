-- ==============================================================================
-- BreatheWise Migration 1: Normalized Database Schema
-- File: supabase/migrations/20261123000001_initial_schema.sql
-- Description: Creates core enums, all 18 tables, constraints, foreign keys, and indexes.
-- ==============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Profiles Table (Extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT,
    avatar_url TEXT,
    age_group TEXT CHECK (age_group IN ('child', 'teen', 'adult', 'senior')),
    primary_city TEXT DEFAULT 'Delhi',
    health_vulnerabilities TEXT[] DEFAULT '{}',
    allergies TEXT[] DEFAULT '{}',
    commute_mode TEXT DEFAULT 'public_transit',
    typical_schedule TEXT,
    budget_tier TEXT CHECK (budget_tier IN ('low', 'medium', 'high')) DEFAULT 'medium',
    onboarding_completed BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. User Preferences
CREATE TABLE IF NOT EXISTS public.user_preferences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    theme TEXT CHECK (theme IN ('light', 'dark', 'system')) DEFAULT 'dark',
    aqi_alert_threshold INTEGER DEFAULT 200,
    notify_email BOOLEAN DEFAULT false,
    notify_push BOOLEAN DEFAULT true,
    notify_morning_briefing BOOLEAN DEFAULT true,
    morning_briefing_time TIME DEFAULT '07:30:00',
    learned_weights JSONB DEFAULT '{"cost_sensitivity": 0.5, "outdoor_preference": 0.5}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_user_preferences UNIQUE (user_id)
);

-- 3. Saved Locations
CREATE TABLE IF NOT EXISTS public.locations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    label TEXT NOT NULL, -- 'Home', 'Office', 'School', 'Gym'
    address TEXT,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    is_primary BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Household Members
CREATE TABLE IF NOT EXISTS public.household_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    relationship TEXT,
    age_group TEXT CHECK (age_group IN ('child', 'teen', 'adult', 'senior')),
    health_vulnerabilities TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Rooms (Indoor Audit)
CREATE TABLE IF NOT EXISTS public.rooms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL, -- 'Master Bedroom', 'Living Room', 'Study'
    area_sqm NUMERIC(6, 2) NOT NULL DEFAULT 15.0,
    floor_number INTEGER DEFAULT 1,
    ventilation_rating TEXT CHECK (ventilation_rating IN ('poor', 'moderate', 'good')) DEFAULT 'moderate',
    air_purifier_model TEXT,
    has_hepa BOOLEAN DEFAULT false,
    has_ac BOOLEAN DEFAULT false,
    has_plants BOOLEAN DEFAULT false,
    filter_last_replaced TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Monitoring Stations
CREATE TABLE IF NOT EXISTS public.stations (
    id TEXT PRIMARY KEY, -- e.g. 'anand-vihar-dpcc'
    name TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT 'Delhi',
    provider TEXT NOT NULL DEFAULT 'OpenAQ v3', -- 'CPCB', 'DPCC', 'OpenAQ v3'
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    is_active BOOLEAN DEFAULT true,
    last_reported_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. AQI Observations (Observed sensor readings)
CREATE TABLE IF NOT EXISTS public.aqi_observations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    station_id TEXT NOT NULL REFERENCES public.stations(id) ON DELETE CASCADE,
    aqi INTEGER NOT NULL,
    aqi_category TEXT NOT NULL CHECK (aqi_category IN ('good', 'satisfactory', 'moderate', 'poor', 'very-poor', 'severe')),
    pm25 NUMERIC(6, 2),
    pm10 NUMERIC(6, 2),
    no2 NUMERIC(6, 2),
    o3 NUMERIC(6, 2),
    co NUMERIC(6, 2),
    so2 NUMERIC(6, 2),
    observed_at TIMESTAMPTZ NOT NULL,
    fetched_at TIMESTAMPTZ DEFAULT NOW(),
    source_attribution TEXT NOT NULL DEFAULT 'OpenAQ v3',
    CONSTRAINT uq_station_observation UNIQUE (station_id, observed_at)
);

-- 8. AQI Forecasts (Forecast context)
CREATE TABLE IF NOT EXISTS public.aqi_forecasts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    station_id TEXT REFERENCES public.stations(id) ON DELETE SET NULL,
    city TEXT NOT NULL DEFAULT 'Delhi',
    forecast_for TIMESTAMPTZ NOT NULL,
    forecast_aqi INTEGER NOT NULL,
    forecast_category TEXT NOT NULL CHECK (forecast_category IN ('good', 'satisfactory', 'moderate', 'poor', 'very-poor', 'severe')),
    forecast_pm25 NUMERIC(6, 2),
    model_name TEXT NOT NULL DEFAULT 'CAMS / Open-Meteo',
    generated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. Evidence Sources (Authoritative citations)
CREATE TABLE IF NOT EXISTS public.evidence_sources (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code TEXT UNIQUE NOT NULL, -- 'WHO-AQG-2021', 'ICMR-RESP-2022'
    title TEXT NOT NULL,
    institution TEXT NOT NULL,
    url TEXT,
    summary TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Recommendations
CREATE TABLE IF NOT EXISTS public.recommendations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT CHECK (category IN (
        'exercise', 'commute', 'indoor', 'masking', 'routine', 'alert',
        'outdoor-activity', 'indoor-air', 'health', 'sustainable'
    )) NOT NULL,
    priority TEXT CHECK (priority IN (
        'critical-safety', 'high', 'general', 'medium', 'low'
    )) NOT NULL,
    evidence_citation TEXT NOT NULL,
    caveats TEXT,
    eligible_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. Recommendation Feedback
CREATE TABLE IF NOT EXISTS public.recommendation_feedback (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    recommendation_id UUID NOT NULL REFERENCES public.recommendations(id) ON DELETE CASCADE,
    status TEXT CHECK (status IN ('helpful', 'not-helpful', 'followed', 'modified', 'skipped')),
    rejection_reason TEXT,
    alternative_selected TEXT,
    user_note TEXT,
    satisfaction_rating INTEGER CHECK (satisfaction_rating BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. Indoor Assessments
CREATE TABLE IF NOT EXISTS public.indoor_assessments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    room_id UUID REFERENCES public.rooms(id) ON DELETE SET NULL,
    indoor_pm25 NUMERIC(6, 2),
    estimated_cadr_needed INTEGER,
    status_label TEXT CHECK (status_label IN ('good', 'satisfactory', 'moderate', 'poor', 'very-poor', 'severe')),
    recommendation_action TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. Impact Ledger
CREATE TABLE IF NOT EXISTS public.impact_ledger (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL,
    category TEXT NOT NULL, -- 'exposure_reduction', 'emission_avoidance'
    estimated_exposure_reduction_pct NUMERIC(5, 2),
    estimated_co2_kg_avoided NUMERIC(6, 2),
    documented_assumptions TEXT NOT NULL,
    action_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 14. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT CHECK (type IN ('alert', 'advisory', 'filter_reminder', 'community')) NOT NULL,
    is_read BOOLEAN DEFAULT false,
    link_href TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 15. Community Reports
CREATE TABLE IF NOT EXISTS public.community_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    neighborhood TEXT NOT NULL,
    report_type TEXT NOT NULL, -- 'smoke', 'dust', 'industrial', 'traffic'
    description TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    status TEXT CHECK (status IN ('submitted', 'verified', 'dismissed')) DEFAULT 'submitted',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 16. Community Challenges
CREATE TABLE IF NOT EXISTS public.community_challenges (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    target_metric TEXT NOT NULL,
    target_value INTEGER NOT NULL,
    current_value INTEGER DEFAULT 0,
    participant_count INTEGER DEFAULT 0,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 17. AI Audit Log (Telemetry only — strictly NO PII / sensitive health)
CREATE TABLE IF NOT EXISTS public.ai_audit_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    prompt_id TEXT NOT NULL,
    model_name TEXT NOT NULL,
    input_tokens INTEGER,
    output_tokens INTEGER,
    latency_ms INTEGER,
    validation_status TEXT CHECK (validation_status IN ('passed', 'failed', 'fallback_used')) NOT NULL,
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 18. Admin Roles (Protected RBAC)
CREATE TABLE IF NOT EXISTS public.admin_roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT CHECK (role IN ('super_admin', 'auditor', 'moderator')) NOT NULL,
    assigned_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_user_admin_role UNIQUE (user_id, role)
);

-- Indexes for Query Performance
CREATE INDEX IF NOT EXISTS idx_locations_user ON public.locations(user_id);
CREATE INDEX IF NOT EXISTS idx_rooms_user ON public.rooms(user_id);
CREATE INDEX IF NOT EXISTS idx_obs_station_time ON public.aqi_observations(station_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_recs_user_date ON public.recommendations(user_id, eligible_date);
CREATE INDEX IF NOT EXISTS idx_feedback_user ON public.recommendation_feedback(user_id);
CREATE INDEX IF NOT EXISTS idx_impact_user_date ON public.impact_ledger(user_id, action_date);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id) WHERE is_read = false;
