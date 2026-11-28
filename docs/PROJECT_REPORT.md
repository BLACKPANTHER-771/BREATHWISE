# BreatheWise — Project Report

> Phase 1 Complete · Last updated: 2026-11-22

## Overview

BreatheWise is a GenAI-powered, location-aware and health-aware personal clean-air intelligence system.
Core philosophy: **SENSE → ADAPT → IMPROVE**.

## Phase 1 Deliverables

### Completed
- [x] Next.js 15 + TypeScript + Tailwind CSS scaffold
- [x] Design system: CSS custom properties, AQI color scale, typography tokens
- [x] Dark mode (charcoal/black) + Light mode with theme persistence
- [x] Floating mega-menu navigation (5 categories)
- [x] Mobile bottom navigation
- [x] TODAY dashboard skeleton with 9 UI cards
- [x] AQI SVG gauge (custom, no external chart lib)
- [x] 7-day AQI trend chart (Recharts)
- [x] Recommendation card with feedback controls
- [x] Floating AI assistant (Phase 1 preview mode)
- [x] Source attribution on all data cards
- [x] Data freshness indicators (Live / Forecast / Stale labels)
- [x] Mock data clearly labelled — no fabricated live readings

### Not Yet Implemented (Planned)
- Supabase auth and database (Phase 2)
- OpenAQ v3 live integration (Phase 3)
- Gemini AI pipeline (Phase 5)
- Full interactive map (Phase 3)

## Human vs AI Contribution

| Task | Method | AI Role | Human Review |
|---|---|---|---|
| Architecture design | Human-led planning | Reviewed by AI | Approved by user |
| Component code | AI-generated | With typed specs | Requires human testing |
| Design tokens | Human-specified values | Implemented by AI | Reviewed |
| Mock data | Clearly labelled, schema-driven | — | — |
| Documentation | AI-drafted | Based on human specs | Needs human review |
