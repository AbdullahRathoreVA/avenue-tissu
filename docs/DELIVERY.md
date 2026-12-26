# Delivery, printing and hand-over

How a website order becomes four printed papers, a packed parcel and a scan at the post office, what each person can
do, and what the owner must provide before real carrier labels can be printed. Research behind the choices: the
private shipping research note of 1 December 2026 (platforms, silent printing, barcodes, La Poste prices).

## 1. From the website to the workshop

1. **Checkout.** The shop reads the owner's delivery table and free-delivery rule (`GET /api/delivery/config`,
   cached a minute; La Poste's public prices built into the shop when the server cannot be reached). It weighs the
   basket (g/m² × width when both are known, otherwise the owner's estimate per metre, plus packaging), offers the
   services the destination has, cheapest first, and shows the free-delivery rule in force. Code:
   `src/client/delivery-quote.ts`, `src/core/shipping.ts` (`basketDelivery`, shared with the server).
2. **Order.** The shop sends the order to `POST /api/orders` with the parcel details (full name, first name and surname
   apart, street, phone, e-mail for the carrier's delivery notices), a random key (a repeated request is one order) and
   the totals it showed.
3. **Server.** In one D1 transaction (`src/worker/workshop.ts` + `src/worker/delivery.ts`): the workshop order (first
   name and initial only, for the TV), the parcel (address, weight, delivery price recomputed from the table, bill
   lines with item numbers), its four papers in the print queue, and an alert for the team. The browser's figure is
   never used for the bill: if it differs, the parcel is flagged; if the table has no row for the service and
   destination, the bill keeps the price the customer saw (when plausible) and the parcel is flagged.
4. **Print station** (back office › Print station, the workshop computer): the new order appears within 10 seconds
   (a chime if switched on). One click prints the 10 × 15 papers, another the A4 bill; each paper is then marked
   printed with the name of the person signed in.
5. **Cut and pack** with the cutting ticket; stick the address label and the box sticker on the parcel.
6. **Colissimo label** (operations or owner, print station › Colissimo labels: La Poste Expéditions Pro): download
   the import file of the parcels waiting for their label, import it on Expéditions Pro, pay there, print the labels
   (section 5).
7. **Hand-over** (back office › Hand-over to the carrier, on a phone): scan our label (camera or USB scanner), then
   the Colissimo label bought for it. The parcel is handed over, the workshop order becomes shipped (the TV and every
   screen follow), the tracking number joins the order, and the team gets an alert. A wrong scan can be undone for 2
   hours by staff, at any time by the owner: the order goes back to ready (also when marked delivered by mistake).
   **Shipping e-mail** (`src/worker/ship-notice.ts`): a real order marked shipped gets one e-mail from support@ with its
   tracking number once those 2 hours are over (Undo withdraws it), waiting up to 24 hours for a number; never for a
   demo or test order, and it waits while the mail secret is missing. Each parcel shows its state in one line.

## 2. The papers (PDF, made without any library: `src/core/pdf.ts`, `src/core/documents.ts`)

| Paper | Size | Printer | What it carries |
|---|---|---|---|
| Cutting ticket (fiche de coupe) | 10 × 15 cm (more pages for long orders) | label printer | order number, ship-by time, service, first name and town; per line: item number (LSV-000123-01), supplier roll references, colour swatch, **length to cut** with scissors mark, one/several pieces, roll, direction warning, folding advice, and a stub to cut off and pin on the fabric |
| Address label | 10 × 15 cm | label printer | sender (from Delivery and prices), recipient, **Code 128 of the order number**, date, weight, service, "Colis 1/1"; says plainly it is not postage |
| Box sticker (étiquette colis) | 10 × 15 cm thermal (black), or A4 sheets: 8 × 99.1 × 67.7 mm (Avery L7165 / J8165 and compatibles) or 4 × A6 | label printer, or office printer for sheets | the brand frame (rounded border, pinked edge, selvedge band with the five colour dots and « Tout est écrit sur la lisière »), the logo, **order number with its Code 128**, item numbers and lengths, the brand's thank-you when there is room |
| Bill (facture) | A4 | office printer | seller (from Delivery and prices, with the legal line), buyer, lines with colour and item number, delivery, VAT, total, "paid" stamp; marked as a demonstration while the shop is a demo |

Print at **actual size (100 %)**, never "fit to page": the barcodes and sticker positions depend on it. Set the label
printer's paper size once to 100 × 150 mm (4 × 6 in) in its Windows preferences: the browser's print dialog uses the
printer's own paper size, not the PDF's. On a sticker sheet, choose the first free position; the next batch continues
after it. Use Chrome or Edge on the workshop computer (checked in Chrome: the print preview opens on the PDF itself).
"Open as PDF" opens the file in a new tab instead.

## 3. Silent printing: the print agent (optional)

A web page can never print without its print dialog. To print each new paper by itself on the right printer, the
workshop computer runs `tools/print-agent/print-agent.ps1` (Windows PowerShell 5.1, part of Windows) with
[SumatraPDF](https://www.sumatrapdfreader.org) (free), both installed by the owner:

1. Install SumatraPDF. Copy `print-agent.ps1` to `D:\Atelier\`.
2. In PowerShell: `powershell -ExecutionPolicy Bypass -File D:\Atelier\print-agent.ps1`. It shows a 6-digit code;
   type it in back office › Delivery and prices › Silent printing (or create a key there and start the agent with
   `-Key <key>`). The key is stored for that Windows user only (DPAPI), never in clear text; the server keeps only its
   hash. Removing the agent in the back office stops it at once.
3. Pick its label printer and office printer in the same place; "Test 10 × 15" and "Test A4" print a test page with
   an 8 cm ruler and a test barcode.
4. Start it at logon:
   `schtasks /Create /TN "Atelier print agent" /SC ONLOGON /RL LIMITED /TR "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File D:\Atelier\print-agent.ps1"`

Every 10 seconds it asks `GET /api/print/next`; a paper is leased for 2 minutes, printed with
`SumatraPDF -print-to <printer> -print-settings noscale` (A4 for the office printer), then reported done or failed;
a failure goes back in the queue, at most 6 tries, then shows as failed on the print station. `-DryRun` saves the
PDFs without printing, `-Once` prints what is waiting and stops. The PDFs it saves (they hold addresses) are deleted
after 14 days; its log is `D:\Atelier\print\agent.log`.

**Demonstration orders are never printed by the agent** unless the owner ticks "Let a print agent print
demonstration orders by itself": a visitor's test order on the demo shop must not use the shop's labels. Every
parcel is a demonstration parcel until real payment is connected.

## 4. Who can do what

| | Staff (personal code) | Operations | Owner |
|---|---|---|---|
| Print station: list, print, reprint, send papers to the print agent | ✓ | ✓ | ✓ |
| Hand-over scan, undo within 2 hours | ✓ | ✓ | ✓ (undo any time) |
| Type a tracking number by hand on a parcel (a label bought at the counter) | | ✓ | ✓ |
| Download the Expéditions Pro import file (it holds every waiting address) | | ✓ | ✓ |
| Erase a customer's address on request (print station) | | | ✓ |
| Delivery and prices (sender, free delivery, price table, print agents, test order) | | | ✓ |

The street, phone and e-mail are only ever sent to the print station when it prints, in the Expéditions Pro file
(operations and owner), and to the owner; the TV and the lists staff see carry the first name, surname initial, town
and postcode only. Addresses are erased 90 days after the
hand-over (90 days after the order if it never left; 30 days for demonstration orders). Alerts are kept 14 days.

## 5. Carrier labels: what the owner must provide

Nothing in the back office buys a label or calls a paid service. Our address label carries our order barcode only; the
Colissimo label with postage is bought by the team and stuck next to ours, and both are scanned at hand-over so the
tracking number joins the order.

### Today: La Poste Expéditions Pro, by file (the shop's account, seen 2 December 2026)

The shop has an Expéditions Pro account (La Poste's platform for professionals, departure from the shop's address). A
custom shop connects to it by file: the platform's "connect my shop" list only covers the big marketplaces.

1. **Print station › Colissimo labels: La Poste Expéditions Pro › Download the file of new parcels** (operations or
   owner). The file is the platform's own template (`src/core/expeditions.ts`): UTF-8, comma-separated, every field in
   quotes, 20 columns in its order (names, address, country code, phone, e-mail, content description and category,
   weight in kg, package size in cm, goods value in euros, our order number as the external reference). Each parcel is
   in one file only; "Every parcel waiting for its label, again" downloads them all again. A parcel already handed
   over, with a tracking number or with its address erased never goes in. At most 90 parcels per file: download again
   for the rest.
2. On **app.expeditions-pro.laposte.fr › Envoi par fichier › Importer**: drop the file, check it (the platform
   validates every row), choose the Colissimo offer (home, home with signature, or relay: an empty pickup point lets
   the platform choose the point nearest the address), **pay there**, print the labels on the 10 × 15 printer.
3. Stick each label next to ours; scan ours, then theirs, at hand-over.

What the owner sets once:

- **Content category code** (Delivery and prices › Carriers › La Poste Expéditions Pro): the platform's code for
  fabric/textiles, from its list of content categories. Until it is set, the file leaves it empty and the import page
  asks for it (or set a default category in the platform's import settings).
- **Package sizes**: folded fabric travels flat in a padded bag of 30 × 25 × 3 cm up to 1 kg, in a 30 × 25 × 10 cm box
  above (editable). Never roll fabric in a tube: the platform bills odd shapes as non-mechanisable, about 6.50 € more.
- **Demonstration orders** are left out of the file unless "Include demonstration orders" is ticked to try the import:
  never pay for their labels (their descriptions start with « DÉMO »). Every order is a demonstration until real
  payment is connected.
- Orders placed before 2 December 2026 have no e-mail and one full-name field: the file splits the name at the last
  word and the print station lists what the import page will ask for (phone, e-mail, names).

The account's own rate grid (excluding VAT) is in the private shipping research note. The checkout's price table is
the owner's choice (section 6): to charge customers the account's rates, enter them there with VAT (× 1.2), using
the top of each band so the shop never charges less than the label costs.

### Later: Colissimo's web service (labels printed straight from the print queue)

1. **A Colissimo business contract** ("Facilité", no volume commitment, or "Privilège"), opened with the shop's
   **SIRET**. It gives a contract number and access to the Colissimo Box.
2. **The web-service password** from the Colissimo Box (Mes outils › Web services).
3. Both as Worker secrets (`npx.cmd --yes wrangler@4 secret put COLISSIMO_CONTRACT`, then `COLISSIMO_PASSWORD`).
   Delivery and prices › Carriers then shows what is still missing.
4. **The owner's written go-ahead** before the first paid label. Test labels are free until a label is scanned in
   production, so the whole flow can be tried first.
5. The development that follows (not built yet): a Colissimo adapter in `src/worker/carriers/` (`generateLabel`,
   10 × 15 PDF or ZPL into the same print queue, our order code printed as an extra barcode with
   `PRINT_CUSTOMER_BARCODE`), the relay-point search at checkout (Colissimo's point-de-retrait service), and tracking
   by Cron Trigger (Colissimo has no webhook). The price table stays the source of what the customer pays.

Without a SIRET, a platform (Sendcloud or Boxtal) can sell labels per shipment; see the research note for the
trade-offs. Until a relay-point search exists at checkout, a customer who picks "Point relais" cannot choose the point
(Expéditions Pro then picks the one nearest the address): untick the service in Delivery and prices if parcels should
only go to homes.

## 6. Prices and free delivery

The table is service × zone (France incl. Corsica and Monaco, overseas, EU and Switzerland) × maximum weight, each
row valid from a date (the newest row that has started wins). It is seeded with La Poste's public "Colissimo en
ligne" prices for 2026, and 2027 from 1 January; the owner edits it, and can put La Poste's rows back. Several rows go in at once with « Paste several rows » (one row per line: service, zone, up to in grams,
price in euros, from, note; columns separated by tabs, as copied from a spreadsheet, or semicolons): every line must
be understood or nothing is added, so a carrier's grid never goes in half-entered. Free delivery
(default: France, home and relay, from 80 €) counts **full-price articles only**; the owner can switch to "the whole
basket, only when no article is on sale". Overseas has no row yet: the checkout offers no service there until the
owner adds one.

## 7. Free-plan budget

The print station polls every 10 seconds while open and visible, the team's alerts every 15 seconds on any back-office
page, the print agent every 10 seconds: about 3,600 + 2,400 requests for a 10-hour day of an open print station, and
8,640 a day for an agent running round the clock, within the 100,000 requests a day of the Workers Free plan. Each
request makes at most a few D1 queries; the PDFs are made in the browser (the agent's copy on the server, a few
milliseconds each). The shipping e-mails' Cron Trigger adds 48 Worker runs a day, a few D1 queries each.

## 8. Tests

- `tests/delivery.test.ts`, `tests/delivery-print.test.ts`: prices, weight, free-delivery rule, PDF structure, Code 128
  patterns and check symbol, the documents, the camera reader.
- `tests/delivery-checkout.test.ts`: the checkout and the server price the same way; the order's parcel payload.
- `tests/delivery-worker.test.ts`: the routes and permissions on an in-memory D1, the Expéditions Pro file included.
- `tests/expeditions.test.ts`: the import file against the platform's template header, quoting, units, names.
- `tests/ship-notice.test.ts`: the shipping e-mail: one per order, Undo, demo orders, the missing secret, the wait for
  the tracking number, six languages, no address in the logs or the notices table, retries, the Cron Trigger.
- `tests/svg-pdf.test.ts`: the logo drawn from its own SVG on the papers (the papers follow the brand file and the
  logo module: a renamed shop or a new logo changes every paper with no change to the documents).
- `tests/live-delivery.mjs`: the whole flow in a real browser against `wrangler dev` (throwaway key), with screenshots
  and the PDFs the browser made; `AGENT=1` also runs the print agent in dry-run mode.
