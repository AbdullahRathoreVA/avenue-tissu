# Avenue Tissu

**Fabric by the metre, sold in whole metres.** A multilingual fabric shop with its full back office, live at
**[avenuetissu.com](https://avenuetissu.com)** with the shop's real fabrics. Online card payment is not switched on yet:
orders are recorded without charging until the seller's legal identity and Stripe are in place.

## What it does

**For customers**
- A real piece of fabric hanging in 3D on every product page and in the 3D Studio (WebGL, no library): pleats, a slow
  breeze, light and sheen that follow the folds (satin shines, linen stays matte, velvet glows at the edges), a ripple
  where you touch it, and the colour you pick.
- An AI fabric advisor that answers any question, small talk included, in the customer's own language. Shop facts come
  only from the public catalogue; code refuses any answer with a price or a product that is not in it, then tries the
  next model, and a rules-based advisor answers if no model can.
- Six languages (French, English, Spanish, German, Italian, Arabic right-to-left); the first page follows the visitor's
  country, and any choice they make wins after that. Prices in euros or US dollars.
- Search that understands typos, accents, all six languages and phrases such as "flowy fabric under €15 for a summer
  dress"; search by photo, on the device; a 3D drape studio, where the length is chosen in whole metres.
- Moving announcement line, seasonal 3D poster (Black Friday, Christmas, winter sales, spring) computed from the calendar,
  cards that tilt towards the pointer and sections that rise into place, all on the compositor.
- Basket, guest checkout (orders are recorded; card payment is not switched on yet), customer account, consent banner.

**For the owners** (`/admin`)
- Products, roll-by-roll stock with continuous-cut allocation, orders, returns, customers and leads.
- Suppliers, purchases, partial payments and settlement to zero with history, double-entry books on the French chart of
  accounts, month close, reconciliation and reports. Purchase prices never leave the back office.
- Visitor analytics with consent, AI chat transcripts, e-mail campaigns only to people who agreed, Meta Ads preparation,
  approvals, audit log, and a daily SEO / AI-search audit with evidence.

## How it is built
- TypeScript on Node 24 with **zero runtime dependencies**: every page is built ahead of time, the browser code compiled
  by Node's own type stripping.
- Cloudflare Workers (free plan): static assets served directly; a small Worker handles the language at `/`, the AI
  advisor (Workers AI with a fallback chain) and the chat log in D1.
- Money in integer cents, lengths in centimetres; immutable journal with reversals instead of edits.
- 510 unit and build tests and more than 40 real-browser journeys (phones from 320 px to desktop, Arabic right-to-left,
  accessibility with axe, no sideways scroll).

```
npm test            # unit and build tests
npm run dev         # build and serve on http://localhost:4173
npm run build:prod  # indexable production build
```

`src/core` business logic · `src/client` browser code · `src/worker` Cloudflare Worker · `src/views` page templates ·
`src/i18n` dictionaries · `scripts` build, audit and deploy · `tests` unit, build and browser tests · `docs` architecture,
research, brand and tests.

© Avenue Tissu. All rights reserved.
