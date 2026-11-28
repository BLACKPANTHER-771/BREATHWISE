# BreatheWise — Cloudflare Deployment & Architecture Guide

## 1. Cloudflare Platform Architecture

BreatheWise is designed and optimized for **Cloudflare Workers** using `@opennextjs/cloudflare`.

```mermaid
flowchart TD
    Client["Browser / Mobile Client"] --> CF_EDGE["Cloudflare Edge Network"]
    
    subgraph Cloudflare["Cloudflare Platform"]
        CF_EDGE --> ASSETS["Static Assets (.open-next/assets)"]
        CF_EDGE --> WORKER["BreatheWise Worker (.open-next/worker.js)"]
        WORKER --> SERVER_ROUTES["Next.js Route Handlers & Server Actions"]
    end
    
    subgraph External["External Services"]
        WORKER --> SB["Supabase (Auth + PostgreSQL + RLS)"]
        WORKER --> O_AQ["OpenAQ v3 API"]
        WORKER --> GEMINI["Google Gemini API"]
    end
```

---

## 2. Approach Evaluation: `@opennextjs/cloudflare` vs `vinext`

### Assessment of `npx vinext check`:
- Compatibility score: **88%** (9 supported, 3 partial).
- `vinext` is a Vite-based re-implementation of the Next.js API. While promising for brand-new Greenfield apps, adopting it requires replacing the Next.js build system with Vite, converting modules (`"type": "module"`), and working around partial support for Next.js image optimization, Turbopack, and SSR cache mechanics.

### Selection: `@opennextjs/cloudflare`
- **Why chosen:**
  1. Non-destructive: preserves native Next.js tooling, TypeScript rules, and Turbopack compiler.
  2. 100% fidelity with App Router, server-side Route Handlers, and React Server Components.
  3. Bundles standard Next.js output directly to a single `worker.js` and `assets` directory.
  4. Local Next.js development (`npm run dev`) remains standard and uninterrupted.

---

## 3. Environment Variables & Secret Configuration

### Environment Variable Matrix

| Variable | Visibility | Scope | Cloudflare Mechanism |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Public | Client + Server | `[vars]` in `wrangler.toml` or dashboard |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Client + Server | `[vars]` in `wrangler.toml` or dashboard |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Client + Server | `[vars]` in `wrangler.toml` or dashboard |
| `GEMINI_API_KEY` | **Secret** | Server Route Handlers only | `wrangler secret put GEMINI_API_KEY` |
| `OPENAQ_API_KEY` | **Secret** | Server Route Handlers only | `wrangler secret put OPENAQ_API_KEY` |
| `SUPABASE_SECRET_KEY` | **Secret** | Server Route Handlers only | `wrangler secret put SUPABASE_SECRET_KEY` |

### Security Boundaries:
- `wrangler.toml` contains only public / non-sensitive variables.
- `.env.local` contains development secrets and is **strictly gitignored**.
- `.open-next/` and `.wrangler/` build artifacts are **strictly gitignored**.
- Production secrets are encrypted on Cloudflare's platform via `wrangler secret put`.

---

## 4. Local Development & Preview Workflow

### A. Local Next.js Development (standard)
```bash
npm run dev
```
Runs at `http://localhost:3000` using Next.js development server.

### B. Standard Production Build Check
```bash
npm run build
```

### C. Cloudflare Worker Build
```bash
npm run build:cloudflare
```
Compiles Next.js and transforms it into `.open-next/worker.js` and `.open-next/assets`.

### D. Cloudflare Local Worker Preview (Wrangler emulation)
```bash
npm run preview:cloudflare
```
Runs the actual Cloudflare Worker runtime (`workerd`) locally via Wrangler to test edge execution before deploying.

### E. Production Deployment
```bash
# 1. Set required secrets on Cloudflare:
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put OPENAQ_API_KEY
npx wrangler secret put SUPABASE_SECRET_KEY

# 2. Deploy to Cloudflare Workers:
npm run deploy:cloudflare
```

