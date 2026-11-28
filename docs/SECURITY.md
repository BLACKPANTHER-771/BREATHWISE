# BreatheWise — Security & Data Isolation Architecture

## 1. Zero Trust Principles
- **No Secret Leakage**: `SUPABASE_SECRET_KEY`, `OPENAQ_API_KEY`, and `GEMINI_API_KEY` are only ever accessed in server-side route handlers or background functions.
- **Client Key Boundaries**: Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are included in client bundles.
- **Strict Row Level Security**: Even with valid Supabase tokens, queries cannot access foreign rows across all user-owned tables.

---

## 2. Row Level Security Policies

Every application table enforces PostgreSQL RLS:
1. **User Ownership**:
   - `profiles`, `user_preferences`, `locations`, `household_members`, `rooms`, `recommendations`, `recommendation_feedback`, `indoor_assessments`, `impact_ledger`, `notifications` enforce `auth.uid() = user_id`.
2. **Public Data Protection**:
   - `stations`, `aqi_observations`, `aqi_forecasts`, `evidence_sources` allow public `SELECT`, but writes are restricted to `is_admin()` or Service Role.
3. **Audit Log Privacy**:
   - `ai_audit_log` records model telemetry, latency, token consumption, and prompt IDs.
   - **Sensitive health attributes, personal schedules, and unredacted prompts are strictly banned from audit tables.**
4. **RBAC Isolation**:
   - `admin_roles` requires `super_admin` privilege to assign roles. Regular users cannot escalate privileges.
