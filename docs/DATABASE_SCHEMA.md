# BreatheWise — Database Schema Documentation

## 1. Overview
The BreatheWise PostgreSQL database is normalized into 18 tables organized around user identity, environmental observations, recommendations, household/indoor context, and public community engagement.

Row Level Security (RLS) is enabled on **all 18 tables**, ensuring strict user isolation.

---

## 2. Table Catalog

### A. User Identity & Household
- **`profiles`**: Extends `auth.users`. Contains display name, city, vulnerability flags, commute mode, and onboarding status.
- **`user_preferences`**: Learned weights, alert thresholds, and notification toggles.
- **`locations`**: Saved geolocations (Home, Work, School) with coordinate pairs.
- **`household_members`**: Vulnerable family members (children, seniors, asthma sufferers).
- **`rooms`**: Indoor spaces audited for area ($m^2$), ventilation status, and HEPA purifiers.

### B. Environmental Intelligence
- **`stations`**: Official air monitoring station directory (CPCB, DPCC, OpenAQ).
- **`aqi_observations`**: Verified hourly observations with pollutants (PM2.5, PM10, NO2, O3, CO, SO2) and source attribution.
- **`aqi_forecasts`**: Model projections (CAMS / Open-Meteo) explicitly separated from observed data.
- **`evidence_sources`**: Scientific citations (WHO, ICMR, CPCB, TERI) backing recommendation rules.

### C. Personal Adaptation & Impact
- **`recommendations`**: Generated routine modifications (commute, exercise, window management).
- **`recommendation_feedback`**: Feedback signals (helpful, followed, modified, rejected) feeding the adaptive learning engine.
- **`indoor_assessments`**: CADR sizing computations and room-level risk ratings.
- **`impact_ledger`**: Personal exposure reductions and documented emissions avoided.
- **`notifications`**: User alerts and filter maintenance reminders.

### D. Community & Governance
- **`community_reports`**: Neighborhood pollution hazard reports.
- **`community_challenges`**: Collective clean-air initiatives.
- **`ai_audit_log`**: Anonymized Gemini execution telemetry (tokens, latency, prompt ID — NO health data).
- **`admin_roles`**: Protected role-based access control (RBAC).
