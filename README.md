# AutoGod AI

> The world's most intelligent automotive brain.
> SCAN · DETECT · EXPLAIN · FIX

AutoGod is an automotive intelligence platform that helps vehicle owners, technicians, and workshops diagnose problems, understand their vehicles, and make informed repair decisions — without fabricating OEM specifications.

## Status

**Independently operated.** This repository is the primary source of truth for AutoGod, maintained in GLM/ZCode. It is no longer dependent on Lovable.dev at runtime or build time.

- ✅ Frontend: TanStack Start + React 19 + Tailwind 4 + shadcn/ui
- ✅ Backend: TanStack server functions (Nitro / Cloudflare-module build target)
- ✅ Database: Supabase Postgres (RLS on every table)
- ✅ Auth: Supabase Auth (email/password + Google OAuth direct, no Lovable Cloud)
- ✅ Storage: Supabase Storage (`avatars`, `maintenance_docs` buckets)
- ✅ AI: Provider-neutral abstraction layer (`src/lib/ai/`)
- ✅ Build: `bun run build` produces a Cloudflare Workers bundle

## Quick Start

```bash
# 1. Install dependencies
bun install

# 2. Copy environment template and fill in real values
cp .env.example .env
# Edit .env with your Supabase + AI provider credentials

# 3. Apply the database migration to your Supabase project
#    (Supabase Dashboard → SQL Editor → paste → Run)
#    File: supabase/migrations/SAFE_RECONCILE_existing_project.sql

# 4. Configure Google OAuth in Supabase
#    (Dashboard → Authentication → Providers → Google → enable)

# 5. Run dev server
bun dev

# 6. Production build
bun run build
```

## Environment Variables

See `.env.example` for the full reference. Required for production:

| Variable | Scope | Purpose |
|---|---|---|
| `SUPABASE_URL` | public (client-safe) | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | public (client-safe) | Supabase anon/publishable key (RLS-protected) |
| `AI_PROVIDER` | server-only | One of: `openai`, `openrouter`, `together`, `groq`, `glm`, `anthropic`, `ollama`, `custom` |
| `AI_API_KEY` | server-only | Your AI provider's API key |

Never put server-only secrets in `import.meta.env.VITE_*` — those ship to the client bundle.

## Architecture

```
Frontend (browser)
  TanStack Start + React 19 + Tailwind 4 + shadcn/ui
  AutoGod branding, futuristic dark OKLCH theme
  ↓
TanStack server functions (Nitro → Cloudflare-module)
  requireSupabaseAuth middleware verifies JWT vs Supabase JWKS
  Per-request RLS-bound Supabase client
  ↓
AutoGod AI Service Layer (src/lib/ai/)
  Provider-neutral interface
  ↓
AI Provider Adapter (selectable via AI_PROVIDER env var)
  OpenAI · OpenRouter · Together · Groq · GLM · Anthropic · Ollama
  ↓
Supabase Postgres + Auth + Storage
  RLS on every table · JWT-verified auth · per-user storage scoping
```

## Modules

AutoGod ships with 10 modules across two tiers:

### Core modules (original Lovable-built, preserved)

| Route | Purpose |
|---|---|
| `/analyze` | Ask AutoGod — fault codes, photos, scan reports → 13-layer diagnosis |
| `/vision` | AutoGod Vision™ — snap a component, get OCR + connector intelligence + damage detection |
| `/studio` | Engineering Studio™ — generate interactive wiring/installation illustrations |
| `/tests` | Test Result Interpreter — voltage/pressure/scan reading → honest interpretation + next best test |
| `/warning-lights` | Decode dashboard lights from a cluster photo |
| `/brain` | Multi-turn AI chat with streaming responses |

### Advanced modules (#8, #10, #13, #16, #19 — added during GLM/ZCode takeover)

| Route | Module | Purpose |
|---|---|---|
| `/freeze-frame` | #8 Freeze-Frame Detective™ | Analyse freeze-frame data the user supplies |
| `/electrical-coach` | #10 Electrical System Coach™ | Guided electrical diagnosis with probe mode |
| `/parts-cannon` | #13 Parts Cannon Protection™ | "Prove the part, don't replace it" — evidence engine |
| `/translator` | #16 Mechanic ↔ Customer Translator™ | Bilingual automotive communication with SWITCH button |
| `/maintenance` | #19 Maintenance Intelligence™ | Vehicle passport · service history · OCR · predictive maintenance |

## Anti-fabrication principle

AutoGod never invents OEM specifications, pinouts, wire colours, torque values, fluid capacities, fuse locations, service intervals, part numbers, or diagnostic thresholds. When exact information cannot be verified, the system returns:

> **NOT VERIFIED** — *Exact specification not verified for this exact vehicle configuration.*

This is enforced in the shared `CORE` prompt block in `src/lib/fabric/prompt.ts` and `src/lib/fabric/module-prompts-2.ts`, and is provider-independent.

## Database

The complete schema is in `supabase/migrations/`. Two paths:

1. **New Supabase project** — apply the combined 9-migration history in chronological order (filenames start with `YYYYMMDDHHMMSS_`).
2. **Existing Supabase project** — apply `supabase/migrations/SAFE_RECONCILE_existing_project.sql` once. It is fully idempotent and additive — safe to re-run, never drops tables or data.

### Verification

After applying the migration, run the verification queries at the bottom of the SQL file to confirm 25 tables, 2 storage buckets, 13 triggers, 2 functions, ~25 indexes, and ~31 RLS policies are in place.

## License

Proprietary. © AutoGod AI. All rights reserved.

## Handoff Notes

This repository was originally built with Lovable.dev. The Lovable dependency was removed during the GLM/ZCode takeover:

- `@lovable.dev/cloud-auth-js` → replaced with native Supabase OAuth
- `@lovable.dev/vite-tanstack-config` → replaced with explicit Vite plugins
- `LOVABLE_API_KEY` → replaced with `AI_API_KEY` + provider-neutral `AIProvider` interface
- `https://ai.gateway.lovable.dev/v1` → replaced with configurable `AI_GATEWAY_BASE_URL`
- `src/integrations/lovable/` → deleted
- `src/lib/lovable-error-reporting.ts` → deleted
- `src/lib/ai-gateway.server.ts` → deleted

The original Lovable project can remain as a temporary fallback until the independent version is verified end-to-end in production.
