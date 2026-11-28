# BreatheWise — Clean-Air Intelligence for Delhi NCR

> **"Clean air is not a luxury. It is a daily practice."**  
> BreatheWise is a GenAI-powered, location-aware environmental wellness system engineered specifically for the National Capital Region (Delhi NCR). Rather than merely displaying pollution indices, BreatheWise translates statutory air data into personalized exposure mitigation, indoor microclimate defense, clean commute routing, and an auditable impact ledger.

---

## 🌟 Key Capabilities

### 1. 📍 Realtime Delhi NCR Air Quality Pipeline
- **6-Region Scope**: Continuous statutory coverage focused strictly on **New Delhi, Faridabad, Ghaziabad, Noida, Gurugram, and Greater Noida**.
- **OpenAQ v3 & CPCB NAQI**: Aggregates continuous ambient monitoring data (PM2.5, PM10, NO₂, SO₂, CO, Ozone) with truthful status reporting and fallback resilience.
- **Interactive Map**: Built on MapLibre GL with synchronized viewport tracking, satellite/dark presets, and real-time station exposure profiles.

### 2. 🏠 Physics-Based Indoor Infiltration Modeling
- Implements the **Nazaroff (2004) steady-state mass-balance equation** to compute real indoor PM2.5 infiltration based on building draftiness, window status, and CADR mechanical filtration.
- Dynamic room microclimates (living room, bedroom, home office) with tailored HEPA purifier recommendations and door-draft adjustments.

### 3. 🚗 Clean Commute & Work Area Exposure Routing
- Generates low-pollution transit corridors comparing driving, metro transit, and active travel against live ambient station readings.
- Quantifies avoided inhaled PM2.5 dose ($\mu\text{g}$) and total inward leakage protection for BIS IS 9473 / N95 respirators.

### 4. 🔮 What-If Routine Simulator
- Mathematical scenario modeling for lifestyle adaptations (e.g., shifting workout timing, installing bedroom HEPA filtration, shifting commute modes).
- Truthful data policies that prevent synthetic baseline hallucinations and honestly disclose missing intervals.

### 5. 📜 Auditable Clean-Air Impact Ledger
- Tamper-evident log tracking every verified user protective action.
- One-click export for authenticated clean-air compliance summaries and health audit reports.

---

## 🛠️ Architecture & Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | [Next.js 16](https://nextjs.org/) (App Router, Turbopack, React 19) |
| **Edge Deployment** | [Cloudflare Workers](https://workers.cloudflare.com/) via [@opennextjs/cloudflare](https://opennext.js.org/cloudflare) |
| **Database & Auth** | [Supabase](https://supabase.com/) (PostgreSQL, Row-Level Security, Auth) |
| **Generative AI** | [Google Gemini API](https://ai.google.dev/) (Structured JSON environmental recommendations) |
| **Air Quality Feed** | [OpenAQ API v3](https://openaq.org/) (Continuous CAAQMS ingestion) |
| **Mapping Engine** | [MapLibre GL JS](https://maplibre.org/) + [MapTiler Vector Tiles](https://www.maptiler.com/) |
| **Styling** | [Tailwind CSS](https://tailwindcss.com/) — Midnight Black (`#030407`), Cobalt Blue (`#1558C9`), Acid Lime (`#D4FF24`) |

---

## 🚀 Getting Started

### Prerequisites
- Node.js 20+ (LTS recommended)
- Cloudflare Wrangler CLI (`npm i -g wrangler`)
- Active accounts with Supabase, OpenAQ, and Google AI Studio

### Local Development Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/<your-username>/breathewise.git
   cd breathewise
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   Copy the sample environment file:
   ```bash
   cp .env.example .env.local
   ```
   Fill in your API keys in `.env.local`:
   ```ini
   # Server-side secrets
   GEMINI_API_KEY="your_gemini_api_key"
   OPENAQ_API_KEY="your_openaq_api_key"
   SUPABASE_SECRET_KEY="your_supabase_service_role_key"

   # Client-side variables
   NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="your_supabase_anon_key"
   NEXT_PUBLIC_MAPTILER_API_KEY="your_maptiler_key"
   NEXT_PUBLIC_APP_URL="http://localhost:3000"
   ```

4. **Run the local development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) to view the application.

---

## 🧪 Verification & Test Suites

BreatheWise maintains rigorous verification suites for type safety, data integrity, and Cloudflare Edge boundaries:

```bash
# Type check
npx tsc --noEmit

# UX & Data Integrity verification
node --experimental-strip-types scripts/test-phase7c26-corrections.ts

# Delhi NCR scope verification
node --experimental-strip-types scripts/test-delhi-ncr-repair.ts

# Cloudflare preflight & runtime safety check
node --experimental-strip-types scripts/test-phase7c25-preflight.ts
```

---

## 🌐 Cloudflare Edge Deployment

Build and bundle with OpenNext:

```bash
# 1. Build the Cloudflare Worker bundle
npm run build:cloudflare

# 2. Deploy to Preview / Staging
npx wrangler deploy --env preview

# 3. Deploy to Production
npx wrangler deploy --env production
```

---

## 🔒 Security & Data Integrity Policy
- **No Synthetic Baseline Curves**: Sensor outages and missing observations are conveyed truthfully with explicit missing metadata rather than synthetic interpolation.
- **Strict Edge Sandbox**: Route handlers are built free of native Node filesystem (`fs`) or subprocess (`child_process`) dependencies for 100% Cloudflare Workers runtime compliance.
- **Secrets Isolation**: Real credentials exist only in `.env.local` or Cloudflare Encrypted Secrets vaults and are strictly excluded from source control.

---

## 📄 License
This project is proprietary and developed for BreatheWise environmental intelligence.
