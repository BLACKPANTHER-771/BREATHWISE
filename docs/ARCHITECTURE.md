# BreatheWise — Architecture

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS v4, CSS Custom Properties |
| Animation | Framer Motion |
| Icons | Lucide React |
| Charts | Recharts |
| State | Zustand / React State (client), Supabase (persistent) |
| Theme | next-themes (Persistent Dark & Light modes) |
| Database | Supabase PostgreSQL + RLS |
| Auth | Supabase Auth (Cookie-based SSR + PKCE) |
| AI | Google Gemini API (server-side only via Route Handlers) |
| AQI Data | OpenAQ v3 (Primary), Open-Meteo / CAMS (Forecast) |
| Edge Runtime | Cloudflare Workers (`@opennextjs/cloudflare` + `workerd`) |

## Deployment Pipeline (Cloudflare Workers)

```
Next.js App Router (app/)
         │
         ▼
next build (Turbopack)
         │
         ▼
opennextjs-cloudflare build
   ├── Static assets ──> .open-next/assets (Cloudflare Assets)
   └── Server logic  ──> .open-next/worker.js (Cloudflare Worker)
         │
         ▼
wrangler deploy ──> Cloudflare Global Edge Network
```

## Security & Secrets

- **Server-Side Only**: `GEMINI_API_KEY`, `OPENAQ_API_KEY`, and `SUPABASE_SECRET_KEY` are encrypted using `wrangler secret put` on Cloudflare and loaded via `.env.local` locally.
- **Client Safe**: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are safe for the client bundle.
- **Row Level Security (RLS)**: Strictly enforced on Supabase so clients only query data they own.
