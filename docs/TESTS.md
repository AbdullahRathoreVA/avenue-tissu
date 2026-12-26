# Test evidence and customer simulations

Run on 29 Nov 2026, Windows 11, Node 24.4.1, installed Chrome via Playwright. These are automated checks and expert
heuristics, **not** research with real customers (plan at the end).

## Automated
- `npm test` 26/26: accounting (supplier 300 → +1,200 − 100 − 900 = 500 → settled 0 with history; profit 100 m at €4, 60 m sold
  at €9 → revenue 540, COGS 240, gross profit 300, stock 160; duplicate payments refused; overpayment becomes an advance;
  reversal; later purchases don't rewrite profit; weighted average; continuous cut 8 m + 3 m ≠ 10 m unless several pieces
  accepted; server pricing; cancel restocks; refund to quarantine; closed month refuses postings, only owner reopens);
  seeded business reconciles (ledger balanced, stock = rolls, supplier balances = documents); public data has no cost;
  6-language search; language detection incl. unsupported Urdu; assistant grounded and refusing internal data in 5 languages;
  calculator; money rounding; language negotiation; ROAS 2.5 example; consent gating and event_id dedup; marketing audiences;
  every page well-formed and noindex in the demo; production indexable with 438 sitemap URLs; Product data = visible price.
- `tests/e2e.mjs` 33/33 (`tests/e2e-report.json`, screenshots in `.e2e/`): see journeys below; widths 320, 360, 390, 430, 768,
  1024, 1440 px without sideways scroll on 4 key pages; axe WCAG 2 A/AA, 2.1 AA, 2.2 AA: 0 violations on home, listing,
  product, calculator, Arabic home, help; local lab vitals on a phone profile: LCP 172 ms, CLS 0 (unthrottled, localhost:
  real-network numbers come from PageSpeed after deployment).
- Audit (production build, every page): SEO 9/10, GEO 9.5/10, international 9.5/10, 0 errors.

## Personas
| # | Persona | What was tested | Result | Friction found and fixed |
|---|---|---|---|---|
| 1 | First-time buyer | Home → "Explorer les tissus" → colour filter → product → 2.5 m → basket → guest checkout → confirmation | Pass, order in admin | Count text clashed with the red badge style (contrast): fixed |
| 2 | Summer dress | English search "flowy fabric for a summer dress"; assistant question | Pass: Printed viscose "Summer garden" first; estimate 2.6 m | — |
| 3 | Experienced sewist | Facts table: composition, width, weight, stretch, opacity, drape meter, motif size, repeat, direction, care | Pass (build test) | — |
| 4 | Budget | "Un coton floral à moins de 10 euros le mètre" | Pass: only items ≤ €10/m, Prairie €9.90 | Catalogue had no floral cotton under €10: price set honestly at €9.90 |
| 5 | Premium | "Something soft, elegant and suitable for a wedding dress" | Pass: silk, satin, lace, velvet | — |
| 6 | Curtains | Calculator: 200 cm rail × 2, 250 cm drop, 140 cm fabric → 11.20 m; add to basket | Pass | — |
| 7 | Phone only | Pixel 7 profile, product page, buy bar | Pass | Header overflowed at 375 px (language/currency moved to the menu); listing bar wrapped at 320 px |
| 8 | Low digital confidence | Heuristic: 44 px targets, plain words, guest checkout, errors next to fields, no account needed | Pass (expert review) | — |
| 9 | Accessibility needs | axe on 6 pages, skip link, focus styles, reduced motion, labels | Pass; manual screen-reader test not yet done | — |
| 10 | Instagram ad arrival | UTM link on a phone, consent refused, page usable | Pass; channel recorded only with consent | — |
| 11 | Returning customer | Name search and suggestions; "Order again" in account | Pass after fix | "Order again" was only text: now refills the basket |
| 12 | Needs quantities | Calculator ranges for garments with assumptions; assistant estimate with "check your pattern" | Pass | — |
| Intl | French, English, German, Spanish, Italian, Arabic (RTL phone), VPN-like mismatch | Root redirect by browser language (de-DE → /de/), `?country=SA` → /ar/, switching language keeps the basket, Arabic search returns 5 results | Pass | Price direction in Arabic isolated with `<bdi>` |

## Owner scenarios (real browser)
A add a fabric, publish, shop never shows its cost: pass. B multi-roll purchase raises the supplier balance (€420.92 → €703.16):
pass. C customer order appears in admin: pass. D part payment (€703.16 → €603.16): pass. E settle to €0, BALANCE CLEARED,
22 payment rows kept: pass. F month report reconciles: pass. G consented visit appears with its channel: pass.
H languages and currencies: pass. I campaign audience: 47 eligible, 96 excluded with reasons (no permission, withdrawn): pass.
J Meta page shows break-even and has no launch button: pass.

## Customer experience score (internal heuristic, /10)
Visual appeal 8 · navigation 8.5 · discovery 8.5 · mobile 8 · product confidence 8 · buying convenience 8 · accessibility 8.5 ·
performance 8.5 (lab) · trust 7 · usefulness of the assistant 7.5 · usefulness of 3D 6.5 → **7.9**.
Biggest gaps: real photographs (illustrations can't sell fabric), real company details and reviews (trust), the assistant
only understands what its vocabulary covers, 3D is illustrative.

## Plan for real customers before launch
6 to 8 home sewists (mix of beginners and experienced, 2 on phones, 1 using a screen reader), 30 minutes each, remote with
consent: (1) find a fabric for a summer dress under €15/m, (2) work out how much for curtains, (3) buy 2.5 m as a guest,
(4) ask the assistant a question. Measure task success, time, and errors; ask the System Usability Scale; note every
hesitation. Fix, then repeat with 5 new people. No payment taken; results recorded in this file.

## Shopper scroll test (live site), 30 Nov 2026
`tests/scroll.mjs` with the criteria fixed in `tests/SCROLL.md`, phone (iPhone 13 size) and laptop (1366 x 768), real GPU (Intel Iris Xe via ANGLE).
First run found: poster and consent banner stacked; consent banner covering a third of the phone screen and the buy bar; basket waiting for the
682 KB simulated back office ("..." for over a second); product name and price below the fold on phones; layout shift 0.32 / 0.41 on basket
and checkout; white fabrics invisible on cards; 11 px selvedge text. All fixed. After: no console errors, no broken images, no sideways scroll,
layout shift at most 0.017, no long task on phones, one start-up task of about 110 ms on laptops; the advisor answered a French question
with 3 real fabrics on both devices. Note: from this PC, Chrome sometimes gets connection resets to workers.dev while curl and the app's
browser do not; the test retries page loads.
After the last fixes (shaders compiled in the background, 3D started when the browser is idle) the phone start-up task fell from 193 ms to 106 ms. Phone add-to-basket through the sticky bar was checked on its own (bar shown after scrolling, one tap, basket badge 1); in the full journey the test's tap can land under the floating buttons, a test-order issue.

30 Nov 2026: 34/34 browser journeys (journey 11 checks the seasonal card: open at first paint, privacy after, once per visit, `?event=christmas` preview). Live phone check: card open at first parse, photo and typed questions answered in French with real fabrics.

30 Nov 2026 full check (`tests/fullcheck.mjs`): 489 pages, 91,935 internal links and assets, no raw keys; 132 browser page views (phone in 6 languages, laptop, 23 admin screens): no console error, failed request, broken image or sideways scroll. axe caught one real defect the full check cannot see (cream prices on cream cards in the dark band).
