# Shopper scroll test: criteria fixed before running

`tests/scroll.mjs` scrolls the live site on a phone (iPhone 13 size, touch) and a laptop (1366 × 768) like a visitor:
home (first screen, seasonal poster, full scroll), the sale collection, a product, the advisor, basket, checkout.
Each criterion scores 0 (missing), 1 (partly) or 2 (met), on each device. The rules do not change between runs,
so a better score means a better site, not a kinder rubric.

| # | Criterion | 2 means |
|---|---|---|
| 1 | First screen sells | Brand, what we sell, one clear action and a real product with its price, without scrolling |
| 2 | Alive, not heavy | Something moves within 2 s (3D fabric, moving line) and scrolling stays smooth: no long task over 200 ms, layout shift under 0.05 |
| 3 | Products fast | Products with prices within two scrolls of the home page |
| 4 | Honest pull | Sale and its real percentage, delivery cost and time, returns stance: visible on home or product without hunting |
| 5 | Product page decides | Price, colours, length, add to basket on the first screen (phone: sticky buy bar while scrolling) and a 3D view |
| 6 | Help in words | The advisor answers a real question in the visitor's language with real products and prices |
| 7 | Path to pay | Basket and checkout show the total and delivery cost before payment, with few fields |
| 8 | Readable, tappable | No text under 12 px, tap targets at least 32 px (44 px preferred) |
| 9 | Nothing broken | No console errors, broken images or sideways scroll |
