# BreatheWise — Clean-Air Intelligence for Delhi NCR

[![Live Deployment](https://img.shields.io/badge/Live_Deployment-Cloudflare_Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://breathwise1.manasvibhati2527.workers.dev)
[![Delhi NCR Scope](https://img.shields.io/badge/Coverage-Delhi_NCR_(6_Regions)-38BDF8?style=for-the-badge)](https://breathwise1.manasvibhati2527.workers.dev)

> 🌐 **Live Web Application:** [https://breathwise1.manasvibhati2527.workers.dev](https://breathwise1.manasvibhati2527.workers.dev)

> **"Clean air is not a luxury. It is a daily practice."**  
> BreatheWise is a GenAI-powered, location-aware environmental wellness intelligence platform engineered specifically for the National Capital Region (Delhi NCR). 

Traditional air quality apps only display passive numbers and color codes. BreatheWise transforms statutory pollution measurements into continuous, proactive protection — calculating your personal inhaled dose, predicting indoor microclimate infiltration, finding the cleanest travel corridors, and compiling an auditable ledger of your health defenses.

---

## 💡 What Makes BreatheWise Better Than Existing Solutions?

Most air quality applications (such as IQAir, AQICN, or native weather apps) were built as static monitoring dashboards. BreatheWise was engineered from first principles to solve the real-world operational challenges of living in Delhi NCR:

| Feature / Dimension | Traditional Air Quality Apps | BreatheWise |
| :--- | :--- | :--- |
| **Philosophy** | **Passive awareness**: Shows high numbers and generic warnings ("Wear a mask"). | **Active mitigation**: Quantifies personal exposure risk, avoided inhaled dose, and verifiable daily interventions. |
| **Indoor Reality** | **Assumes indoor equals outdoor**: Ignores that people spend 85%+ of their day indoors. | **Physics-based indoor modeling**: Implements the **Nazaroff (2004) mass-balance equation** to calculate indoor PM2.5 based on building draftiness, window status, and room CADR. |
| **Commute & Travel** | **Shortest/fastest road route only**: Navigates through heavy smog hotspots without air quality awareness. | **Exposure-aware routing**: Compares road, metro transit, and active travel corridors, calculating avoided inhaled dose ($\mu\text{g}$) and N95/FFP2 respirator protection. |
| **AI Guidance** | **Hardcoded generic strings**: Static bullet points repeated regardless of context. | **Contextual GenAI intelligence**: Google Gemini-powered engine that factors in user health conditions (asthma, cardiac, elderly, children), live room microclimates, and hourly trends. |
| **Data Integrity** | **Opaque interpolation**: Smooths over sensor outages with synthetic, fabricated numbers. | **Strict statutory transparency**: Ingests real-time **CPCB NAQI / OpenAQ v3** feeds across 65+ NCR stations. Discloses genuine sensor gaps honestly rather than inventing fake data. |
| **Impact & Accountability** | **Zero proof or continuity**: No record of whether your actions improved your health or home. | **Auditable Clean-Air Ledger**: Tamper-evident ledger tracking logged adaptations, avoided particulate mass, and exportable clean-air compliance summaries. |

---

## 🎯 Core System Capabilities

### 1. 📍 Hyper-Local Delhi NCR Scope
- Engineered strictly for the 6 core NCR zones: **New Delhi, Faridabad, Ghaziabad, Noida, Gurugram, and Greater Noida**.
- Dynamic viewport synchronization that connects interactive map exploration directly with live station readings without artificial city lock-in.

### 2. 🏠 Physics-Engineered Room Microclimates
- Room-by-room analysis (Living Room, Master Bedroom, Kid's Room, Home Office).
- Models particulate penetration factor ($P$), natural surface deposition rate ($k$), and air exchange rate ($a$) under open vs. closed window conditions.
- Real-world Clean Air Delivery Rate (CADR) purifier sizing to prevent under- or over-filtering.

### 3. 🚗 Multi-Modal Commute & Route Optimizer
- Identifies lower-exposure travel corridors across Delhi NCR.
- Calculates inhaled particulate mass based on transport mode (sealed metro with filtered ventilation vs. auto-rickshaw / open road transit).
- BIS IS 9473:2002 / NIOSH N95 Total Inward Leakage (TIL) protection adjustments.

### 4. 🔮 Mathematical "What-If" Routine Simulator
- Real-time lifestyle scenario modeling:
  - Shifting outdoor exercise from morning smog peaks to afternoon trough windows.
  - Installing targeted bedroom HEPA filtration during sleeping hours.
  - Transitioning daily road commutes to Delhi Metro rail corridors.

### 5. 📜 Verifiable Clean-Air Impact Ledger
- Immutable activity stream recording daily health actions.
- Automatically calculates cumulative avoided PM2.5 deposition into lung alveoli.
- Generates downloadable, auditable Clean Air Summary reports for personal health records.

---

## 🛠️ Architecture & Tech Stack

BreatheWise is built on a modern, reactive stack designed for sub-millisecond edge response times and enterprise data integrity:

```
┌─────────────────────────────────────────────────────────────┐
│                      Client Layer                           │
│  Next.js 16 (App Router) • React 19 • Tailwind CSS • Framer  │
│  MapLibre GL Vector Basemaps • Lucide Icons • KaTeX Math    │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│                    Edge Delivery Layer                      │
│     Cloudflare Workers Runtime (via OpenNext Edge Engine)   │
│     Global CDN Asset Caching • WAF Route Rate Limiting      │
└───────────────┬──────────────────────────────┬──────────────┘
                │                              │
┌───────────────▼──────────────┐ ┌─────────────▼──────────────┐
│       Data & Auth Layer      │ │       AI & Ingestion       │
│  Supabase PostgreSQL Engine  │ │  Google Gemini GenAI Model │
│  Row-Level Security (RLS)    │ │  OpenAQ API v3 Pipeline    │
│  Postgres Triggers & Seed    │ │  CPCB NAQI Statutory Feed  │
└──────────────────────────────┘ └────────────────────────────┘
```

- **Frontend & App Framework**: **Next.js 16** with React 19 and App Router, utilizing Turbopack for compilation.
- **Styling & Aesthetics**: **Tailwind CSS** implementing the signature BreatheWise dark visual language: Midnight Black (`#030407`), Electric Cobalt (`#1558C9`), and restrained Acid Lime (`#D4FF24`).
- **Edge Architecture**: **Cloudflare Workers** powered by `@opennextjs/cloudflare` for zero-cold-start edge compute.
- **Database & Identity**: **Supabase** (PostgreSQL) with strict Row-Level Security (RLS) policies protecting personal health profiles and exposure ledgers.
- **Generative AI Engine**: **Google Gemini API** for evidence-based passport generation, health vulnerability risk weighting, and interactive wellness guidance.
- **Real-Time Air Quality Pipeline**: **OpenAQ API v3** combined with official Central Pollution Control Board (CPCB) National Air Quality Index (NAQI) telemetry.
- **Spatial Vector Mapping**: **MapLibre GL JS** paired with MapTiler cartographic vector tiles for fluid, hardware-accelerated NCR geospatial visualization.
