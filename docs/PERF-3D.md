# What the 3D may cost on a phone, and how it is measured

The shop's 3D (the bolt on product pages and the home panel, the dress form, the close view) is paid for by phones. This page
holds the budgets, the method and the script, so a later round can repeat the measurement. First measured on 26 December
2026 (the notes of that run were in a temp folder; this file replaces them).

## Budgets

Against the same build with WebGL refused (the pictures show instead), on a slowed phone profile:

| What | Most the 3D may add |
|---|---|
| Long tasks in the 8 s after the page's load | +150 ms |
| First contentful paint, largest contentful paint | +50 ms each |
| Scroll frames over 20 ms | +3 points |
| A tap (slowest event of the interaction) | +50 ms |
| Processor at rest | +0.1 core |

A change in CSS or DOM (the home panel's turn, the colour swatches, the lines under « Ajouter ») costs the same with and
without WebGL, so that A/B cannot see it. Such a step is measured as the commit before against the new build, same profile.

## The script

`scripts/perf-ab.mjs` serves one or two builds from this computer with `scripts/serve.ts` and drives the installed Chrome
through Playwright (borrowed: `PW_MODULE=D:/projects/gridline-sports/node_modules/playwright/index.mjs`).

```
node scripts/build.ts --out=D:/.tmp/perf/new          # the build to measure (reads .real)
node scripts/perf-ab.mjs --dir=D:/.tmp/perf/new --pages=/fr/,/fr/tissu/<slug>/ --arms=blocked,gl,savedata --pairs=12
node scripts/perf-ab.mjs --dir=D:/.tmp/perf/new --base=D:/.tmp/perf/base --pages=/fr/ --turns --pairs=12
```

- **Arms.** `blocked`: an init script makes `getContext('webgl…')` return null, so every caller keeps its picture. `gl`:
  the shop as built, with `sessionStorage linore.tier = 'gl'` (the test override of `src/client/tier.ts`: headless Chrome
  may run software graphics and would otherwise be demoted to pictures). `savedata`: `navigator.connection.saveData` true.
  The script stops if a `gl` load has no live canvas or another arm has one: an arm that measures nothing is worse than none.
- **Profile.** Playwright's iPhone 14 Pro (393 x 660 CSS px, DPR 3, touch), processor slowed four times through CDP before
  each navigation, a new browser context per load (a first visit), cookies `linore_lang` and `linore_noev=1`, the privacy
  choice preset to declined so no banner covers the panel.
- **Order.** Interleaved A B B A, pages alternating, one warm-up load per arm discarded, at least 12 pairs per page.
- **Windows.** Idle until load + 8.3 s (long tasks split before and after the load event); frames and processor time at
  rest (4 s, or 24 s on the home page so one whole cycle of the panel is inside); two touch flings of 300 px down and back
  at 600 px/s; three taps scored as the slowest Event Timing entry each (home: the panel's next button; product: colours 2
  to 4). Each target is brought to the middle of the screen, the point under the finger must be inside it and the tap must
  change the panel's fabric or the chosen colour, or the run stops (until 28 Dec the home taps hit the fixed tab bar under
  « next » at this height and scored 0 ms). `--turns` adds eight presses of « next » on the home panel: the longest animation frame in the 1.3 s after each,
  and the share of frames over 20 ms while it turns.
- **Statistics.** Median of the paired differences with a seeded bootstrap 90 % interval. PASS when the interval's top end
  is inside the budget, FAIL when its bottom end is outside, otherwise INCONCLUSIVE.
- **Priority.** Every Chrome process and the runner are raised to High on each load, so another job on the PC disturbs
  both arms alike. The script prints how busy the machine was; say so in the report.

## What the rig cannot see

1. CDP slows only the page's main thread. Shader compiles, texture uploads and compositing run at the PC's graphics speed;
   a phone's are slower. A shader step needs one real mid-range Android (Mali or Adreno) and one iPhone before it ships.
2. The graphics program cache is warm after the warm-up; a real first visit pays the cold shader link.
3. On Windows the throttler keeps a core busy in both arms: only the difference means something.
4. Frame times are main-thread intervals; compositor-only smoothness is not measured.
5. One or two pages, localhost, no network throttling.

## House rules

- Never two measurements at once on this PC. Before a build, a full test run, a browser or a timing, look for
  `D:\.tmp\linore-quiet.txt` and wait while it exists; while timing, write it (who, what, start) and delete it after.
- Temp files on D: only (`TEMP`, `TMP` = `D:\.tmp`), deleted after the run.
- Nothing here deploys, writes D1 or reads `.dev.vars`.

## History

- 26 Dec 2026, build 0d0f2e0: long tasks +248 ms on the home page and +246 ms on a product page (budget 150), scroll frames
  over 20 ms 13.9 % against 2.6 %, processor at rest about +0.2 core. Cause: the bolt's start in one task and the first
  texture upload.
- 27 Dec 2026, commit e0a1a2d: the start split into short tasks, the link asked about without waiting, at most 30 frames a
  second at rest, nothing drawn while the page scrolls.
- Round 1 of 27 Dec 2026: see the round's report (`docs/AI_HANDOVER.md`, « 3D »).
- Round 1, commit cf581c7 (iPhone 14 Pro profile, CPU x4, 12 ABBA pairs a run, machine 18-30 % busy): processor at rest
  +0.07 core on the home page (0.05 to 0.09) and +0.06 on a product page, PASS (the endless home sway had cost +0.12, at
  rest draws, so the home roll's sway is now timed); long tasks 0-8 s +50 ms home (0 to 57) and +4 ms product page (-22 to
  69) over 24 pooled pairs, PASS; scroll frames and taps PASS in every run. FCP and LCP: no run failed, but single runs left
  one or the other INCONCLUSIVE (intervals up to +84 ms on a busy machine). Both come before the 3D starts (it waits for the
  load event and an idle moment, and a canvas is never an LCP candidate), so the spread is the machine's.
- Fix round, commit a2e42d6, 28 Dec 2026 (iPhone 14 Pro profile, CPU x4, three arms blocked, gl and Save-Data, 16 ABBA
  pairs on /fr/ and /fr/tissu/fraises/, machine 17 % busy at the median, every tap hit-tested and seen to change the panel
  or the colour). gl against blocked, all PASS: FCP -8 ms home (-30 to 14) and -26 ms product page (-48 to 6); LCP -30 ms
  (-44 to -6) and -42 ms (-66 to -8); long tasks 0-8 s 0 ms on both (0 to 0); scroll frames over 20 ms 0 points; taps
  +8 ms home (0 to 36) and 0 ms product page (-8 to 8); processor at rest +0.06 core home (0.06 to 0.07) and +0.05 product
  page (0.05 to 0.06). Save-Data against blocked: the same within noise (processor at rest 0.00, taps -16 ms, LCP 0 ms on
  the product page); its product-page FCP +20 ms (-34 to 52) is two arms without any 3D, so that width is the rig's noise
  floor for first paint. Not measured: a real Android (Mali or Adreno) and a real iPhone for the shaders.
