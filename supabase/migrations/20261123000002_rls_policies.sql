-- ==============================================================================
-- BreatheWise Migration 2: Row Level Security (RLS) Policies
-- File: supabase/migrations/20261123000002_rls_policies.sql
-- Description: Enables RLS on all 18 tables and establishes access boundaries.
-- ==============================================================================

-- Helper function to check if current user is an admin
-- SECURITY DEFINER with explicit search_path prevents search_path hijacking
CREATE OR REPLACE FUNCTION public.is_admin(required_role TEXT DEFAULT NULL)
RETURNS BOOLEAN AS $$
BEGIN
  IF required_role IS NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.admin_roles
      WHERE user_id = auth.uid()
    );
  ELSE
    RETURN EXISTS (
      SELECT 1 FROM public.admin_roles
      WHERE user_id = auth.uid() AND (role = required_role OR role = 'super_admin')
    );
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Revoke default public execution; explicitly grant to authenticated, anon and service_role
REVOKE EXECUTE ON FUNCTION public.is_admin(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin(TEXT) TO anon, authenticated, service_role;

-- Grant standard PostgREST API role access to public schema tables
-- Row Level Security (RLS) policies below strictly govern which rows can be accessed/modified
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 1. Profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Users can delete own profile" ON public.profiles FOR DELETE USING (auth.uid() = id);

-- 2. User Preferences
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own preferences" ON public.user_preferences FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own preferences" ON public.user_preferences FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own preferences" ON public.user_preferences FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own preferences" ON public.user_preferences FOR DELETE USING (auth.uid() = user_id);

-- 3. Locations
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own locations" ON public.locations FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own locations" ON public.locations FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own locations" ON public.locations FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own locations" ON public.locations FOR DELETE USING (auth.uid() = user_id);

-- 4. Household Members
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own household" ON public.household_members FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own household" ON public.household_members FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own household" ON public.household_members FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own household" ON public.household_members FOR DELETE USING (auth.uid() = user_id);

-- 5. Rooms
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own rooms" ON public.rooms FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own rooms" ON public.rooms FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own rooms" ON public.rooms FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own rooms" ON public.rooms FOR DELETE USING (auth.uid() = user_id);

-- 6. Stations (Public Read)
ALTER TABLE public.stations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can view stations" ON public.stations FOR SELECT USING (true);
CREATE POLICY "Admins can manage stations" ON public.stations FOR ALL USING (public.is_admin());

-- 7. AQI Observations (Public Read)
ALTER TABLE public.aqi_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can view aqi observations" ON public.aqi_observations FOR SELECT USING (true);

-- 8. AQI Forecasts (Public Read)
ALTER TABLE public.aqi_forecasts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can view aqi forecasts" ON public.aqi_forecasts FOR SELECT USING (true);

-- 9. Evidence Sources (Public Read)
ALTER TABLE public.evidence_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can view evidence sources" ON public.evidence_sources FOR SELECT USING (true);
CREATE POLICY "Admins can manage evidence sources" ON public.evidence_sources FOR ALL USING (public.is_admin());

-- 10. Recommendations
ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own recommendations" ON public.recommendations FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own recommendations" ON public.recommendations FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own recommendations" ON public.recommendations FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own recommendations" ON public.recommendations FOR DELETE USING (auth.uid() = user_id);

-- 11. Recommendation Feedback
ALTER TABLE public.recommendation_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own feedback" ON public.recommendation_feedback FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own feedback" ON public.recommendation_feedback FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own feedback" ON public.recommendation_feedback FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own feedback" ON public.recommendation_feedback FOR DELETE USING (auth.uid() = user_id);

-- 12. Indoor Assessments
ALTER TABLE public.indoor_assessments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own assessments" ON public.indoor_assessments FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own assessments" ON public.indoor_assessments FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own assessments" ON public.indoor_assessments FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own assessments" ON public.indoor_assessments FOR DELETE USING (auth.uid() = user_id);

-- 13. Impact Ledger
ALTER TABLE public.impact_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own impact" ON public.impact_ledger FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own impact" ON public.impact_ledger FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own impact" ON public.impact_ledger FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own impact" ON public.impact_ledger FOR DELETE USING (auth.uid() = user_id);

-- 14. Notifications
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own notifications" ON public.notifications FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can update own notifications" ON public.notifications FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own notifications" ON public.notifications FOR DELETE USING (auth.uid() = user_id);

-- 15. Community Reports
ALTER TABLE public.community_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can view reports" ON public.community_reports FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can insert own report" ON public.community_reports FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own report" ON public.community_reports FOR UPDATE USING (auth.uid() = user_id);

-- 16. Community Challenges
ALTER TABLE public.community_challenges ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can view challenges" ON public.community_challenges FOR SELECT USING (true);
CREATE POLICY "Admins can manage challenges" ON public.community_challenges FOR ALL USING (public.is_admin());

-- 17. AI Audit Log (Strict Admin Read Only — Trusted Server-Side Telemetry Only)
ALTER TABLE public.ai_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can view ai audit logs" ON public.ai_audit_log FOR SELECT USING (public.is_admin('auditor'));
CREATE POLICY "Allow server-side audit insertion" ON public.ai_audit_log FOR INSERT WITH CHECK (
  auth.role() = 'service_role'
);

-- 18. Admin Roles (Protected RBAC)
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can view admin roles" ON public.admin_roles FOR SELECT USING (public.is_admin());
CREATE POLICY "Super admin can manage admin roles" ON public.admin_roles FOR ALL USING (public.is_admin('super_admin'));
