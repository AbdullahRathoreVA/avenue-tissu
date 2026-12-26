# Architecture

## Real-only public catalogue

The existing Worker deploys a `--catalogue=real` build with an empty legacy sandbox and a closed order endpoint. Shared product photos and release revisions come from D1, not a build-time private data file. An owner can publish released photos separately from a commercial product listing. Original group images and source metadata remain private. Apparel uploads are batched into bounded D1 chunks and use atomic publication snapshots. The local demo still covers the original checkout and accounting fixtures for regressions.

Owner and staff authentication are separate. The owner's eight-hour cookie references a hashed D1 session, and a server-side rate limit protects sign-in. Staff retain scoped personal codes and the workshop board uses revocable pairings. The daily audit can still exercise the test fixtures. Its publication step builds the real-only site.

## Choice
| Option | Cost | Why / why not |
|---|---|---|
| **Static build + browser-side simulated server (chosen for the demo)** | €0 on Cloudflare Pages | Pages are pre-rendered for SEO (438 indexable pages in 6 languages, ~2 s build); each visitor gets a private sandbox of the synthetic business, so demo actions never touch anyone else; no server to keep alive |
| Next.js + Prisma + Supabase (Alrobel stack) | €0 to start, Vercel Hobby is non-commercial, Supabase free pauses when idle | Heavier, more moving parts than a demo needs |
| Node server + SQLite (Roomglow pattern) | ~€2/month on Fly | Real server state, but not free and the per-visitor demo isolation is harder |
| **Production target** | €0 to low € on Cloudflare Workers + D1 | Same `src/core` modules behind an HTTP API; D1 is SQLite; cron for the audit; free plan allows commercial use |

Zero runtime dependencies. TypeScript is erasable-only so Node 24 runs it directly and the build strips types for the browser.

## Layers
- `src/core/` business rules, pure and tested (no DOM, no storage): accounting (`books.ts`), stock (`inventory.ts`), money
  and units (`money.ts`), public boundary (`catalog.ts`), search (`search.ts`, `lexicon.ts`), assistant (`concierge.ts`),
  calculator, i18n negotiation, tracking (consent, Meta event shapes), ad economics (`roas.ts`), CRM/analytics (`insights.ts`),
  audit, procedural swatches, logo.
- `src/views/site.ts` templates, used by the static build and by the browser for back-office-created products.
- `src/client/` browser code: `site.ts` (always), feature modules loaded on demand (listing, pdp, pages, calc, studio, visual,
  concierge-ui), `backend.ts` (the simulated server; production replaces it with `fetch('/api/...')`), `admin*.ts`.
- `scripts/` build, serve, audit, brand. `tests/` unit, build, real-browser journeys.

## Data model (see `src/core/types.ts`)
Products (public fields + private cost/supplier), variants (SKU per colourway), **rolls** (each received length with its
own cost, dye lot and status: available, remnant, quarantine, damaged, returned), suppliers, purchases (multi-line, landed
cost spread over lines), payments (idempotency key, allocation to invoices, reversible), credits, customers (consent record:
status, date, source, wording), orders (lines with the rolls they were cut from and their cost), expenses, an immutable
**journal** (PCG accounts: 512 bank, 37 stock, 401 suppliers, 44566/44571 VAT, 707 sales, 7085 shipping, 709 discounts,
7091 refunds, 607 cost of goods, 6242/6026/627/6231/651/628/658 costs), periods (open/closed with snapshot), campaigns,
content, tickets, approvals, audit log, analytics days, live events, ad months, collections, site settings.

## Key rules
- Prices and stock are re-checked "server side" at checkout (`priceLines`), never trusted from the browser.
- A cut is one continuous piece unless the customer accepts several pieces; best-fit roll by default, oldest roll under FIFO.
- Cost of goods is fixed when the sale happens; later purchases never rewrite past profit. Weighted average revalues on receipt.
- Supplier closing = opening + purchases − credits − payments; settling records a payment of exactly the balance; nothing is deleted.
- Closed months refuse postings; only the owner reopens, with a reason; everything is in the audit log.

## Security model
- Public boundary: `toPublic()` allowlist feeds pages, JSON, search, sitemaps, structured data and the assistant. A test scans
  every public file for private fields. The assistant has no access to costs and refuses such questions in 5 languages.
- Headers: CSP (self + Bunny Fonts), frame-ancestors none, nosniff, referrer policy, permissions policy, HSTS; demo noindex.
- Demo admin: PIN shown on the sign-in page, 30-minute session, 5-try limit, roles enforced in the UI only (demo).
  Production: server sessions (HttpOnly, Secure, SameSite=Lax), passkeys or hashed passwords, rate limits, role checks in
  every API handler, D1 with least-privilege bindings, secrets in Cloudflare (never in the repo), daily backups.

## Languages
Registry in `src/core/i18n.ts` (BCP 47). Order of choice: explicit choice, saved choice, URL, browser languages, country
hint (host header in production, `?country=` in tests), French. Root `/` is the x-default and the only redirect; every
language URL stays reachable. Arabic uses `dir="rtl"`, logical CSS properties and Noto Naskh Arabic loaded only on Arabic pages.

## Reuse audit (my GitHub and local projects, 29 Nov 2026)
Accessible: 21 public and 13 private repos via `gh`. Inspected locally or through the API: gridline-sports (Alrobel),
trendify-admin, project-titan-omega, aether-engine, roomglow; others known from PORTFOLIO.md only.

| Source | Taken | Not taken |
|---|---|---|
| Alrobel (`journey.ts`, admin standard) | Channel taxonomy incl. "AI assistant" visits; admin must-haves (leads, chats, reviews, help) as the checklist for the production admin | Next.js/Prisma stack, lead finder (not needed for retail now) |
| Trendify admin (`db/visits.sql`) | Visitor/event model (first/last seen, source, campaign, landing, event kinds) and the "team device" exclusion | Shopify coupling |
| Titan Omega (`core/approvals.py`) | Approval queue where risk = blast radius; safe deterministic fixes auto-applied, everything public or costly waits for a person | 102-agent architecture |
| Aether Engine | Scheduled, deterministic audit producing JSON consumed by a dashboard; no spam pages | Content generation at scale |
| Roomglow | Zero-dependency Node 24 TypeScript, `node:test` through real flows, "refuse to boot unsafe" mindset (demo noindex check fails CI) | Fly hosting |
| Trendify theme lessons | Phone-first buy bar only while the main button is off screen; 3D never blocks shopping; procedural visuals | Shopify Liquid |
