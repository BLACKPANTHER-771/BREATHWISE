-- ==============================================================================
-- BreatheWise Migration 3: Automated Triggers and Development Seed Data
-- File: supabase/migrations/20261123000003_triggers_and_seed.sql
-- Description: Trigger for safe profile creation on signup, timestamp updates,
--              and seed reference evidence/stations.
-- ==============================================================================

-- 1. Automatic Profile Provisioning on User Signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    display_name,
    primary_city,
    onboarding_completed,
    created_at,
    updated_at
  ) VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''), NULLIF(TRIM(split_part(NEW.email, '@', 1)), ''), 'BreatheWise User'),
    'Delhi',
    false,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  -- Also initialize default user preferences
  INSERT INTO public.user_preferences (
    user_id,
    theme,
    aqi_alert_threshold,
    notify_email,
    notify_push
  ) VALUES (
    NEW.id,
    'dark',
    200,
    false,
    true
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Revoke public execution to prevent RPC invocation from browser; trigger executes as internal
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO postgres, service_role;

-- Bind trigger to auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Timestamp Updater Function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_updated_at_column() TO postgres, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at BEFORE UPDATE ON public.user_preferences FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_rooms_updated_at ON public.rooms;
CREATE TRIGGER trg_rooms_updated_at BEFORE UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Seed Reference Evidence Sources (Scientific Citations)
INSERT INTO public.evidence_sources (code, title, institution, url, summary)
VALUES
  (
    'WHO-AQG-2021',
    'WHO Global Air Quality Guidelines: Particulate Matter (PM2.5 and PM10)',
    'World Health Organization',
    'https://www.who.int/publications/i/item/9789240034228',
    'Recommends annual PM2.5 mean of 5 µg/m³ and 24-hour mean of 15 µg/m³. Emphasizes cardiovascular and pulmonary health risks during prolonged exposure.'
  ),
  (
    'ICMR-RESP-2022',
    'India State-Level Disease Burden: Air Pollution and Respiratory Health',
    'Indian Council of Medical Research (ICMR)',
    'https://www.icmr.gov.in',
    'Documents prevalence of acute lower respiratory infections and chronic obstructive lung disease attributable to ambient PM2.5 in Indian urban centers.'
  ),
  (
    'TERI-COMMUTE-2023',
    'Commuter Exposure Assessment across Urban Transit Modes in Delhi NCR',
    'The Energy and Resources Institute (TERI)',
    'https://www.teriin.org',
    'Demonstrates that air-conditioned metro commuting lowers in-transit PM2.5 exposure by 35–45% compared to two-wheeler or open three-wheeler travel.'
  ),
  (
    'CPCB-AQI-BULLETIN',
    'National Air Quality Index: Computation, Methodology and Health Advisories',
    'Central Pollution Control Board (CPCB), MoEFCC',
    'https://cpcb.nic.in',
    'Defines the 6-tier Indian AQI categorization (Good, Satisfactory, Moderate, Poor, Very Poor, Severe) and recommended cautionary statements.'
  )
ON CONFLICT (code) DO NOTHING;

-- 4. Seed Reference Monitoring Stations (Delhi NCR)
INSERT INTO public.stations (id, name, city, provider, latitude, longitude, is_active)
VALUES
  ('anand-vihar-dpcc', 'Anand Vihar, Delhi - DPCC', 'Delhi', 'OpenAQ v3', 28.6469, 77.3164, true),
  ('ito-cpcb', 'ITO, New Delhi - CPCB', 'Delhi', 'OpenAQ v3', 28.6318, 77.2480, true),
  ('rk-puram-dpcc', 'R K Puram, New Delhi - DPCC', 'Delhi', 'OpenAQ v3', 28.5632, 77.1869, true),
  ('punjabi-bagh-dpcc', 'Punjabi Bagh, Delhi - DPCC', 'Delhi', 'OpenAQ v3', 28.6720, 77.1245, true),
  ('rohini-dpcc', 'Rohini, Delhi - DPCC', 'Delhi', 'OpenAQ v3', 28.7325, 77.1199, true),
  ('dwarka-sec8-dpcc', 'Dwarka-Sector 8, Delhi - DPCC', 'Delhi', 'OpenAQ v3', 28.5710, 77.0699, true)
ON CONFLICT (id) DO NOTHING;

-- 5. Safe Idempotent Backfill for Pre-existing Auth Users
-- Ensures any users created before triggers were installed receive a profile and preference row
INSERT INTO public.profiles (id, display_name, primary_city, onboarding_completed, created_at, updated_at)
SELECT
  id,
  COALESCE(NULLIF(TRIM(raw_user_meta_data->>'display_name'), ''), NULLIF(TRIM(split_part(email, '@', 1)), ''), 'BreatheWise User'),
  'Delhi',
  false,
  NOW(),
  NOW()
FROM auth.users
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_preferences (user_id, theme, aqi_alert_threshold, notify_email, notify_push)
SELECT
  id,
  'dark',
  200,
  false,
  true
FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

