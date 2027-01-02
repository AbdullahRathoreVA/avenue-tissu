// The back-office guide, as data: one source for the Help page and the Help AI (the AI answers only from these
// topics, so the words on screen and the words it quotes are the same). Pattern from the Alrobel admin (help.ts).
// RULE for every workstream: when a screen, button, role or limit changes, update its topic in the same commit, and
// add the French of every new sentence to src/client/admin-fr.ts (tests/help.test.ts checks both).
// Plain words, real button names, and what does not work said as plainly as what does.

export const HELP_SECTIONS = ['Start here', 'Fabrics and stock', 'Orders and workshop', 'Team', 'Customers and leads', 'Visitors and numbers', 'Help and limits'] as const;
export type HelpTopic = {
  id: string;
  section: typeof HELP_SECTIONS[number];
  title: string;
  summary: string;
  body?: string[];
  steps?: string[];
  notes?: string[];
  /** Extra search words, in English, French and the way the team types (Roman Urdu). */
  keywords: string[];
};

export const HELP: HelpTopic[] = [
  // ---------- Start here ----------
  {
    id: 'what-is-admin', section: 'Start here', title: 'What the back office is',
    summary: 'The private side of the shop: fabrics, stock, orders, the workshop, chats, leads, reviews, visitors and money.',
    body: [
      'The shop is what customers see. The back office is where the team works: you add and publish fabrics, follow orders in the workshop, read what visitors asked Lina, answer leads and reviews, and see visitor numbers.',
      'The menu is on the left (on a phone, behind the Menu button). You only see the parts your role allows.',
    ],
    keywords: ['menu', 'dashboard', 'start', 'admin', 'back office', 'accueil', 'tableau', 'kya hai', 'shuru'],
  },
  {
    id: 'signing-in', section: 'Start here', title: 'Signing in, signing out and Sign in again',
    summary: 'The owner signs in once with the private owner code; staff sign in with their own 6-digit code.',
    body: [
      'Open the website address followed by /admin and type your code. The owner code opens everything for 8 hours, including AI chats, leads, staff codes and the live panel. No other key is ever asked inside the pages.',
      'A staff code (6 digits) shows the person’s name at the top and opens only what their role allows. It lasts 12 hours in the back office, and 30 days in the staff app on their own phone.',
      'When a session ends, the page shows one button: Sign in again. Press it and type your code.',
      'On a shared computer, press Sign out at the top when you leave.',
    ],
    keywords: ['login', 'log in', 'sign in', 'code', 'pin', 'password', 'key', 'sign out', 'logout', 'expired', 'session', 'connexion', 'connecter', 'mot de passe', 'clé', 'déconnexion', 'login kaise'],
  },
  {
    id: 'daily-routine', section: 'Start here', title: 'A good daily routine (10 minutes)',
    summary: 'Look at the live panel, prepare the workshop orders, read new chats, answer leads and check reviews.',
    steps: [
      'Overview: read the live panel (visitors now, new chats, new orders, new leads).',
      'Workshop (live): start with the orders that must leave first and print their tickets.',
      'AI chats: read what visitors asked Lina. If someone left an e-mail or a phone number, press Save as lead.',
      'Leads and quotes: answer every new lead the same day and move it to Contacted.',
      'Client reviews: publish genuine new reviews and reply when it helps.',
    ],
    keywords: ['routine', 'every day', 'daily', 'what to do', 'chaque jour', 'quotidien', 'faire', 'roz', 'kaam'],
  },
  {
    id: 'overview-live', section: 'Start here', title: 'The Overview page and the live panel',
    summary: 'The live panel refreshes every 30 seconds: visitors in the last 30 minutes with their pages and cities, new chats, workshop orders and leads.',
    body: [
      'Visitors are counted only when they accepted audience measurement in the shop, so the real number of visitors is higher. Nobody is named.',
      'The panel pauses while the browser tab is hidden and starts again when you come back. When there is nothing new it says so: numbers are never made up.',
    ],
    keywords: ['overview', 'live', 'now', 'real time', 'refresh', 'visitors now', 'en direct', 'vue', 'maintenant', 'abhi'],
  },
  // ---------- Fabrics and stock ----------
  {
    id: 'add-fabric', section: 'Fabrics and stock', title: 'Add a fabric: family first, then material, price, width, colours and stock',
    summary: 'Catalogue → Add product: choose the family (or add one), then the material and composition, the price per metre, the width (1,10 m, 1,50 m or other), the colours from photos, and the stock of each colour.',
    steps: [
      'Open Add product in the Catalogue menu.',
      '1. Family: choose it in the list (Fibrane peach, Coton dra, Velour, Viscose, Poplin, Satin, Valentino, Johara). If it is not there, choose Add a family… and type its name. The shop shows a family under its public name (Products page, Fabric families: public names), once it has a product; Fibrane peach shows as « Peach ». Coton dra, Valentino and Johara have no public name yet, so they stay off the shop while their fabrics still sell under their own names. « Valentino » and « Johara » are registered fabric marks: never a public name or quality.',
      '2. Material: type the material as the supplier states it, and the composition only when the fibre percentages are confirmed.',
      '3. Price per metre: the selling price of one metre, in euros, with Per metre as the selling unit.',
      '4. Width: tick 1,10 m or 1,50 m, or Other and type the width in centimetres.',
      '5. Colours: press Add many photos at once and select every photo, one photo per colour (60 to 70 photos at once work, up to 80 colours per product). Each photo becomes a colourway: give each one its colour name. A photo of several rolls still works with Upload fabric photographs and Find the rolls and crop them.',
      'Description on the shop: press Write with AI for a short word on the material in six languages, then read each text and change what you like. It never gives an origin, a label, a weight or a figure you did not type; a language it could not write stays empty for you to fill.',
      'Press Save private draft. Nothing shows in the shop yet.',
      '6. Sold out: every colour sells until you mark it « Sold out » in the product (one colour, or « Mark all sold out » for the whole product). The shop shows it at once, without publishing again or a deploy, and refuses it at checkout. « Available again » puts it back. The shop never shows how many metres you have.',
    ],
    notes: ['Never guess a fact from a photo: leave a field empty rather than invent a composition, a weight or care advice.', 'The fabric type fills itself with the family name when you leave it empty.'],
    keywords: ['add', 'add product', 'new fabric', 'photo', 'photos', 'whatsapp', 'upload', 'colourway', 'colour', 'crop', 'family', 'width', 'many photos', 'ajouter', 'nouveau', 'tissu', 'famille', 'laize', 'coloris', 'recadrer', 'naya', 'kapra', 'sold out', 'out of stock', 'épuisé', 'epuise', 'rupture', 'khatam'],
  },
  {
    id: 'lengths', section: 'Fabrics and stock', title: 'How lengths work: whole metres from 1 m to 30 m',
    summary: 'Fabric is sold in whole metres only: from 1 m to 30 m of one colour in one order line, and never more than the stock.',
    body: [
      'On the product page the customer chooses 1 m, 2 m, 3 m… A typed half is rounded up to the next whole metre (1,5 m becomes 2 m).',
      'In the 3D Studio, under My length, the customer picks a garment and a size (S to XXL); the Studio shows the metres needed, rounded up to whole metres, and adds them to the basket in one tap.',
      'A basket from before the rule holding 1,80 m is rounded up to 2 m, and the customer sees a notice.',
      '30 m is the shop’s longest cut. To lower it, open Products, then Longest cut of one fabric, and choose 1 to 30 metres. The server checks the same rule on every order.',
    ],
    keywords: ['length', 'metre', 'metres', 'whole metres', '30 m', 'cut', 'half metre', 'longueur', 'mètre', 'mètres entiers', 'coupe', 'métrage', 'gaz'],
  },
  {
    id: 'publish', section: 'Fabrics and stock', title: 'Publish or unpublish a fabric',
    summary: 'Open the fabric and press Publish product. Unpublish takes it off the shop; past orders keep it.',
    body: [
      'Publish product works when every colourway has a genuine photo and the required details are filled in. Preview store shows the page before customers see it.',
      'Publish photo collection only shows the photos and colour names, without a price or ordering.',
      'On the Products list, Out of stock, coming back keeps a fabric visible but not orderable, and Finished, remove takes it off the shop. Back on sale undoes both.',
    ],
    keywords: ['publish', 'unpublish', 'preview', 'online', 'visible', 'live', 'out of stock', 'publier', 'retirer', 'en ligne', 'aperçu', 'rupture'],
  },
  {
    id: 'references', section: 'Fabrics and stock', title: 'References, design numbers and colour numbers',
    summary: 'Each fabric and colourway keeps a stable reference. Supplier design and colour numbers stay private and print on the preparation ticket.',
    body: [
      'The supplier’s design number (on the roll label) and colour number are typed in the product and never shown in the shop.',
      'The workshop sees them on every preparation ticket, in large print, so the right roll is cut.',
    ],
    keywords: ['reference', 'sku', 'design number', 'colour number', 'roll label', 'référence', 'numéro', 'dessin', 'étiquette', 'rouleau'],
  },
  {
    id: 'item-numbers', section: 'Fabrics and stock', title: 'Item numbers (AT-000001)',
    summary: 'Every product has one item number, AT- and six digits, and every colour adds two digits: AT-000001-01. A number is given once and never changes.',
    body: [
      'The Item numbers page, next to the catalogue in the menu, lists every product and colour with its picture, number, name, colour, metres in stock and price.',
      'Search by number, name or colour. Typing 12 finds AT-000012, and a scanned roll label opens its colour at once.',
      'The same number is printed on the cutting ticket, the invoice and the roll label, and customers can quote it to the shop or to Lina.',
      'A new product takes the next free number when it is first saved. A product removed from the shop keeps its number, and that number is never given to another product.',
    ],
    steps: [
      'Open Item numbers.',
      'Type a number, a name or a colour, or press Scan with the camera and show the roll label.',
      'Press Copy next to a number to paste it into a message or an order.',
    ],
    keywords: ['item number', 'item numbers', 'article number', 'at-', 'number', 'find product', 'numéro d’article', 'numéros d’article', 'article', 'chercher', 'item ka number', 'number kya hai'],
  },
  {
    id: 'studio-pictures', section: 'Fabrics and stock', title: "Make the studio pictures: the bolt and the garments of a colour",
    summary: "Under a colour, the back office makes its shop pictures itself, to the same standard as the PC studio: the rolled bolt from your photo of the cloth and, for a printed fabric, the two garments it wears (the cold-season one first). A plain (dyed) fabric gets its bolt only.",
    steps: [
      "Open the product in the Catalogue and go down to its pictures.",
      "Under a colour, press Make the studio pictures. Its photo opens; to use a better one, press Use another photo of the cloth.",
      "Drag on the photo to frame a square of flat cloth, without a fold, a reflection or the edge of the roll, with at least two repeats of the print.",
      "Give the width of that square on the cloth in cm (measure it on the fabric) and check the width of the fabric.",
      "Press Make the pictures. They are checked against the cloth's colour; compare them with the fabric yourself, then press Save these pictures, or Cancel.",
      "Publish the product again: the shop then shows the bolt and each garment.",
    ],
    notes: ["A picture that is not good enough is never saved: the panel says why (light too uneven, a reflection, a blurred photo, a joint that shows, cloth too small) and which photo would work: the cloth out of its plastic and laid flat, in daylight, without flash, the phone parallel to the cloth, at least one full repeat of the print in the photo.", "When the photo is refused, the colour is marked « to do by the studio » and keeps waiting for its product picture; a picture already on the shop is never hidden.", "The pictures never change the cloth's colour, print or scale, and nothing on the shop says how they were made."],
    keywords: ['studio', 'studio pictures', 'make the pictures', 'bolt', 'roll', 'model', 'model picture', 'garment', 'blouse', 'skirt', 'dress', 'tile', 'photo', 'picture', 'créer les photos', 'photos du studio', 'rouleau', 'vignette', 'chemisier', 'jupe', 'robe', 'à faire par le studio', 'tasveer banao', 'studio ki tasveer'],
  },
  {
    id: 'barcodes', section: 'Fabrics and stock', title: 'Barcodes: what each one is and when to scan it',
    summary: 'All our barcodes are Code 128, the type on parcel labels. One carries an order number, the other an item number. A phone camera or a USB scanner reads both.',
    body: [
      'Order barcode: printed on our address label and on the box sticker. It is the order number, so one scan finds the parcel.',
      'Cutting ticket: it shows the item number of each fabric to cut in large print, with the colour and the length. Compare it with the roll label before cutting.',
      'Item barcode: printed on roll and shelf labels from the Item numbers page. Scanning it opens that colour, with its stock and price.',
      'Hand-over to the carrier takes two scans for each parcel: our order label first, then the Colissimo label. The parcel is then marked as handed over with its tracking number.',
      'A USB scanner types the number and presses Enter by itself: click the search box first. If a code will not scan, type the number printed under the bars.',
    ],
    steps: [
      'In Item numbers, tick the products or colours that need a label.',
      'Choose Roll label, 100 × 50 mm, or Shelf labels, A4 sheet of 24.',
      'Press Print the labels, then stick each label on its roll or shelf.',
    ],
    notes: [
      'Print at 100 %, without Fit to page: a shrunk barcode may not scan.',
    ],
    keywords: ['barcode', 'barcodes', 'code 128', 'scan', 'scanner', 'roll label', 'shelf label', 'print labels', 'hand-over', 'code-barres', 'codes-barres', 'scanner', 'douchette', 'étiquette rouleau', 'remise', 'barcode kaise', 'scan kaise'],
  },
  {
    id: 'product-pictures', section: 'Fabrics and stock', title: 'Roll photos and product pictures',
    summary: 'The photo you take of a roll stays private. The shop shows only the clean product picture, labelled « Le tissu ».',
    body: [
      'In the fabric editor each colour has one photo field, Roll photo (stays private). A roll photo, with its plastic and reflections, is the source and is never published.',
      'A colour that has only its roll photo shows Product picture in preparation. It can be saved and published: the shop then shows that colour without a fabric picture until the product picture is added.',
      'Several rolls in one photo (lying or standing, phone or computer): add the photo under Upload fabric photographs, type how many rolls it shows and press Find the rolls and crop them. The admin puts one box on each roll. Drag a box to move it, drag its round corner to resize it, Delete box under the photo removes one, Add a box adds one; the button Rolls lying / Rolls standing turns the boxes if the rolls lie the other way. Under the photo, say for each box which colour it is, an existing one or New colourway, then press Use these crops and Save. A new colour gets its item number when saved.',
      'The product picture is drawn from the roll’s real print and colours by the person who maintains the site, who adds it to the colour: send them the roll photo. The colour then reads Product picture ready.',
      'Model pictures are sewing ideas and carry the Sewing idea label on the shop. A picture made by the image model in the editor stays in the admin and is never published.',
    ],
    keywords: ['photo', 'photos', 'roll photo', 'split', 'several rolls', 'crop', 'box', 'boxes', 'plusieurs rouleaux', 'recadrer', 'cadre', 'en préparation', 'product picture', 'picture', 'waiting', 'private', 'image', 'photo du rouleau', 'image produit', 'en attente', 'privée', 'tasveer', 'photo kahan'],
  },
  {
    id: 'product-facts', section: 'Fabrics and stock', title: 'Weight per metre, purchase price and Ideal for',
    summary: 'Three facts in the fabric editor: the weighed weight of one metre, the private purchase price, and the garments the fabric suits.',
    body: [
      'Weight per metre (g), weighed: weigh one metre on a scale and type the grams. The delivery price is worked out from it. Leave it empty while unknown; a standard weight is used and the parcel is marked as estimated.',
      'Purchase price (€), private: what the fabric cost you. It is never sent to the shop or to a customer; it feeds the margin in the owner’s account.',
      'Ideal for: tick the garments this fabric really suits. The shop offers See it as only for the garments ticked here.',
      'Composition and care are shown only when you have typed the confirmed values. An empty field stays empty on the shop: nothing is guessed.',
    ],
    keywords: ['weight', 'grams', 'gsm', 'purchase price', 'cost', 'ideal for', 'garment', 'composition', 'care', 'poids', 'grammes', 'prix d’achat', 'coût', 'idéal pour', 'vêtement', 'entretien', 'wazan', 'qeemat'],
  },
  {
    id: 'inventory', section: 'Fabrics and stock', title: 'Inventory: rolls, remnants, counts and damage',
    summary: 'Every real colour, with its picture, its item number and its stock. A colour whose stock has not been counted says “stock not counted yet” instead of showing a number.',
    body: [
      'Inventory shows one line per colourway: its own photo, its item number, and its stock in metres or pieces, or its state (in stock, low, out of stock, back soon).',
    ],
    keywords: ['inventory', 'stock', 'roll', 'rolls', 'remnant', 'count', 'damage', 'low stock', 'picture', 'inventaire', 'rouleau', 'coupon', 'comptage', 'abîmé', 'maal'],
  },
  {
    id: 'offers', section: 'Fabrics and stock', title: 'Prices and sales: the price you enter is the price you receive',
    summary: 'Products → Prices and sales: the price you enter on a fabric is what the shop receives in a sale; the shop sells at that price + 25 %; every sale is −20 %.',
    body: [
      "Enter the price per metre you want to receive (for example 3,00 €). The shop shows 3,75 €/m (+25 %, to the cent). In a sale of −20 % the customer pays 3,00 €: you receive exactly the price you entered.",
      "The 25 % and the 20 % are settings on the Products page (Prices and sales). A new markup shows on the shop at the next update of the site.",
      "The law: a crossed-out price must be the lowest price really charged in the 30 days before the sale. The shop keeps a history of real selling prices; days without real payment do not count. Each fabric shows its first allowed sale day; the server refuses a sale that starts earlier, a fabric whose cost per metre is not confirmed from the supplier invoice (the « Confirmé par la facture » tick, VAT and transport included) or is above the sale price, a sale longer than 30 days, and the word « soldes » outside the legal sales periods or without your confirmation that the fabrics were offered for sale and paid at least one month before the period began (Code de commerce L310-3).",
      "A sale runs from its first to its last day (Paris time) and then stops by itself. Once it has started it cannot be changed or removed. The basket, the checkout, the orders, the invoices and Lina all use the same prices.",
      "Christmas 2026 (the owner’s choice of 4 December): there is no Christmas price. Every real fabric sells at its normal price, 3,75 €/m, everywhere, and the square timer counts to Christmas Day, 25 December 00:00 Paris time. Lina never offers a Christmas price. No crossed-out price is possible before real payment has run 30 days at the normal price.",
      "The Christmas price (Prices and sales → Christmas price) is off for Christmas 2026. In a later year, turning it on needs two things: the « Prix de Noël actif » box, AND each fabric’s cost per metre confirmed from the supplier invoice (the « Confirmé par la facture » tick in the fabrics table, VAT and transport included) at most its Christmas price. Only those fabrics get it; the others keep their normal price, and with none, nothing shows. It is a plain price, with no crossed-out price, no percentage and no label; the normal price comes back by itself after its last day, and the price history records the Christmas days, so the next crossed-out sale comes 30 days later.",
      "The planned −20 % (Prices and sales → Start automatically on the first allowed day): saved now, it starts by itself, with no update of the site, on the first Paris day on which at least one of its fabrics has had 30 days in a row of real payment at the normal price (no promotion, no lower price) and a cost confirmed from the invoice at most the sale price (3,00 €). So it needs two things from you: real online payment, then 30 days at 3,75 €; and each fabric’s cost « Confirmé par la facture ». It runs for its length (14 days until Owner decides, at most 30), only on those fabrics (the others keep their normal price and the panel says why), shows « 3,75 € » crossed out, « −20 % » and 3,00 € everywhere, with the card and the timer to its last day, then every price returns to 3,75 € by itself. Nothing announces it before it starts, and Lina never promises it. Until it starts you can change or delete it.",
    ],
    keywords: ['offer', 'offers', 'sale', 'discount', 'promotion', 'black friday', 'christmas', 'soldes', 'promo', 'remise', 'réduction', 'noël', 'price', 'prix', 'markup', 'majoration', '25', '20', 'prix barré', 'crossed-out', 'prix de noël', 'christmas price', 'coût', 'cost', 'january', 'janvier', 'automatic', 'automatique', 'planned', 'prévue', 'qeemat', 'kitne ka'],
  },
  {
    id: 'seasons', section: 'Fabrics and stock', title: "Seasons: the shop dresses itself for the season",
    summary: "Products → Seasons: fourteen seasons a year chosen by the calendar, one at a time; switch one off or only its logo ornament or its particles, give it your own dates, confirm the Ramadan and Eid days, preview any season.",
    body: [
      "The season shows in these places: the line in the top strip (it comes first), the line above the home page title, the band under the home photo with the season’s prints, the logo’s ornament (Santa’s hat on the A at Christmas, two hearts at Valentine’s Day and Mother’s Day, a crescent and a lantern in Ramadan, a crescent and a star at the Eids, a gold sparkle at the New Year), the falling particles (light snow at Christmas, petals and small hearts in the 14 days before Valentine’s Day, stars and small lanterns in Ramadan, gold sparkles at the Eids), the opening card, the square timer in the corner and the advisor’s advice.",
      "Automatic (Shop settings → Season) follows the calendar. When two seasons overlap, the smaller priority number wins (for example Ramadan before Valentine’s Day). Choosing one season shows it whatever the date; None turns everything off.",
      "Each season with an ornament or particles has its own two switches in the Seasons table (« Logo ornament », « Falling particles »). Particles never take a tap, stay under the cookie banner and every window, are fewer on phones (about 30), rest while the tab is hidden, and do not fall at all for a visitor who asked for less motion or to save data, or on the checkout. There is no pause button, by the owner’s choice.",
      "Black Friday, the winter « soldes » and the summer « soldes » show only while a real sale runs (Prices and sales). The « soldes » can be chosen only during the legal periods (6 January to 2 February and 23 June to 20 July 2027): the server refuses otherwise.",
      "The opening card opens by itself only on the home page, once per visit: about 1.7 seconds after the home page loads, as a window in the middle of the screen over a soft shadow, on phones and computers alike. A reload or a return to the home page in the same visit does not show it again; a new visit shows it again. On every other page (the fabric lists, the fabric pages, the Blog and the rest) it never opens by itself: there it opens only when the visitor taps the corner timer. It waits until the cookie banner is answered and never opens over the advisor or another window, never on the basket, checkout, account or legal pages, and never for a visitor who came from a search engine. It closes with ✕, « Plus tard », Escape or a tap beside it. It shows three of the season’s prints with their real pictures and never shows a price. While a sale of yours runs, the card is the sale’s card: its name, its percentage, its last day and a button to its fabrics.",
      "The square timer in the corner shows days, hours, minutes and seconds, and counts only to a real end: the last day of a running sale, else the last day to order once real payment is live, else the season’s own day (Christmas Day at midnight in Paris, Valentine’s Day, Mother’s Day, New Year’s Day). A tap opens the card: at once on the home page and in the fabric lists, and from any other page it takes the visitor to the season’s fabric list, where the card opens. A tap on the home page counts as the visit’s one card; a tap anywhere else does not. ✕ hides the timer for the visit. It never covers what the visitor uses: it stays out of sight while it would sit over a price, a buy button, « Choisir ma longueur », a fabric’s name and price in the lists, the lists’ filters or the model panel’s arrows and dots, and comes back once they have scrolled away (in the fabric lists and the 3D Studio, often only after a little scrolling); it keeps clear of the advisor and the bottom bar. On a phone’s home page it sits in the panel’s top-left corner, on a Blog article in the top strip, and on a phone’s fabric page it does not show.",
      "Ramadan and the two Eids are announced days, each ± 1 day: confirm or correct them in the table when they are announced. The shop greets (« Ramadan Moubarak », « Aïd Moubarak »), never shows a countdown to them, and never says « soldes du Ramadan ».",
      "Changes in the Seasons table show on the shop at the next update of the site. « Preview » opens the season on its first day without changing anything (Valentine’s Day: the first day its petals fall), so you can see the ornament, the particles, the card and the timer of any season.",
    ],
    keywords: ['season', 'seasons', 'saison', 'saisons', 'christmas', 'noël', 'ramadan', 'eid', 'aïd', 'valentine', 'saint-valentin', 'card', 'carte', 'chip', 'pastille', 'timer', 'countdown', 'compte à rebours', 'theme', 'thème', 'snow', 'neige', 'hat', 'bonnet', 'ornament', 'décor', 'particles', 'particules', 'minuteur', 'soldes', 'black friday', 'fête des mères', 'mausam', 'eid ki'],
  },
  {
    id: 'shop-settings', section: 'Fabrics and stock', title: 'The model panel, the star and the shop switches',
    summary: 'On the Products page: choose which fabrics the home page’s model panel shows, how fast it turns, and which fabrics get the star.',
    body: [
      'On the model panel: tick a fabric and the home page shows it within a minute. With nothing ticked, the fabrics of the season are shown.',
      'Change the model every N seconds: from 3 to 12, and 3 when nothing was saved. Visitors can still swipe or use the arrows (there is no pause button: owner, 4 Dec 2026), and the panel stays still for people who asked their device for less motion.',
      'The star puts a fabric in the shop’s main places. Use it for a few fabrics only.',
      'Last day to order for this season: the date the shop shows for seasonal orders. Leave it empty when there is none.',
    ],
    keywords: ['model panel', 'panel', 'seconds', 'timing', 'star', 'highlight', 'season', 'panneau', 'modèle', 'secondes', 'étoile', 'saison', 'model kitne second'],
  },
  // ---------- Orders and workshop ----------
  {
    id: 'workshop', section: 'Orders and workshop', title: 'Workshop (live): preparing orders',
    summary: 'Every shop order appears here within seconds, the same as on the TV. Move it along: To cut → Cutting → Ready to ship → Shipped → Delivered.',
    steps: [
      'Open Workshop (live). The orders that must leave first are at the top; late ones are outlined in red.',
      'Press Start cutting, then Cut and packed: ready, then Handed to the carrier.',
      'A real order handed to the carrier gets one shipping e-mail from the support mailbox, in the buyer’s language, with its tracking number and La Poste’s tracking link. It goes at once when you scan or type the tracking number of a parcel handed over (or press « Handed to the carrier » once the number is in), and only once, even if you confirm twice; without a tracking number it waits for one up to 24 hours, then goes without it. Stripe test orders never get one. Under each parcel, one line shows where that e-mail is.',
      'When the carrier shows the parcel as delivered, press Delivered to the buyer (under On the way) and confirm. Only a shipped parcel can be marked delivered. A real order then gets its review invite by e-mail a day later; until then Undo withdraws it. If nobody presses Delivered, the invite goes by itself a few days after Shipped.',
      'Undo moves an order one step back. The name of the person who moved it is shown.',
    ],
    body: ['The workshop only sees what cutting and packing need: first name and initial, town, postcode, country, delivery method and the fabrics. Never the e-mail, phone, street or payment.'],
    keywords: ['workshop', 'cutting', 'cut', 'prepare', 'ship', 'status', 'late', 'delivered', 'atelier', 'découpe', 'couper', 'préparer', 'expédier', 'commande', 'livrée', 'livraison', 'shipping e-mail', 'tracking e-mail', 'e-mail d’expédition'],
  },
  {
    id: 'tickets', section: 'Orders and workshop', title: 'Preparation tickets and parcel labels',
    summary: 'Print a 10×15 ticket per order with the design and colour numbers, the length to cut and packing advice.',
    body: [
      'In Workshop (live): Ticket on one order, Print the tickets to cut, or Print every open ticket.',
      'Invoices and ledgers makes the invoice (PDF) of an order, and the Print station prints its parcel label 10×15.',
      'The cutting ticket shows each fabric’s item number in large print, with the colour and the length to cut. The box sticker goes on the parcel with the order number as a barcode, and the address label carries the same barcode for the hand-over scan.',
    ],
    keywords: ['cutting ticket', 'box sticker', 'fiche de coupe', 'étiquette colis', 'ticket', 'tickets', 'print', 'printer', 'label', 'étiquette', 'imprimer', 'imprimante', 'bon'],
  },
  {
    id: 'tv-screen', section: 'Orders and workshop', title: 'Link the workshop TV',
    // the owner's way first (5 Dec 2026): the TV opened at /display shows a code, and the code is typed in the box at the top
    summary: 'On the TV, open the shop’s address followed by /display: it shows a 6-digit code. Type that code in the back office, in the box “Link a TV with its code”, and the orders then show by themselves.',
    steps: [
      'On the TV, open the web browser and type the shop’s address followed by /display. The TV shows a 6-digit code; a new one comes by itself every 10 minutes.',
      'In the back office, open Staff, PINs and TV screen. At the top, in the box “Link a TV with its code”, type the code and press Link the TV.',
      'Nothing else to do: within a few seconds the TV shows the orders, and the list under Your TV links says on air. The TV updates every 10 seconds, uses its own time and language, and reloads itself every night at about 4:00.',
      'Or create a TV link: under the code box, give the screen a name, press Create a TV link and type that address once into the TV’s browser (it ends with /display/ and 8 letters and digits, for example K7Q4-M2XP). On a tablet you can scan the QR code instead.',
    ],
    body: [
      'The TV shows the order boxes only, never an e-mail, phone, street or payment. A remote key or a mouse shows its buttons (sound, full screen, language) for 5 seconds; the chime plays once a key has been pressed.',
      'Show the link brings a TV link back when you need it again. Revoke stops a screen at its next refresh and its link stops working.',
      'If the connection drops, the TV says so at the top and tries again by itself.',
    ],
    keywords: ['tv', 'television', 'screen', 'display', 'atelier', 'link', 'pair', 'qr', 'télé', 'télévision', 'écran', 'associer', 'relier', 'lien', 'tv link', 'code', 'tv code', 'code télé', '6-digit code', 'pairing code', 'code à 6 chiffres'],
  },
  {
    id: 'orders', section: 'Orders and workshop', title: 'Orders',
    summary: 'Workshop (live) lists every order with its status, its ticket and its label; Invoices and ledgers makes its invoice.',
    body: [
      'An order paid with a Stripe test key is marked « test Stripe »: no money was taken, it gets no real invoice number and it never enters the ledgers.',
      'Mark as shipped asks for an optional tracking number. Refunds and cancellations put the fabric back for inspection.',
    ],
    keywords: ['orders', 'order', 'refund', 'cancel', 'tracking', 'payment', 'commandes', 'remboursement', 'annuler', 'suivi'],
  },
  {
    id: 'order-archive', section: 'Orders and workshop', title: 'Order archive: orders of 120 € or more kept 10 years',
    summary: 'Every order of 120 € or more, delivery included, is archived when it is concluded and kept until 10 years after delivery, as French law requires (L213-1). Order archive, in Money, finds it and opens a copy to print or send.',
    body: [
      'An order paid online is archived when Stripe confirms the payment. An order request is archived when you press Payment received on the Payments page: choose beside it how the shopper paid.',
      'The copy holds the order number, the dates, the buyer’s name, e-mail and phone, the delivery address, each fabric with its colour, item number, quantity and price, the delivery price, the total, the payment and the terms of sale the shopper accepted: their version, and the fingerprint of their exact text as the shopper’s page showed it, kept beside the archive.',
      'The 10 years count from delivery: pressing Delivered to the buyer on the Workshop (live) page sets that date, and you can record the day a parcel arrived beside its order in Order archive at any time. Until then the copy is kept 10 years and 90 days after the last step recorded: the payment, then each scan of the parcel at the hand-over to the carrier.',
      'The PDF prints with standard fonts: a name or an address in another alphabet shows as « ? » there, and the PDF says so. The text copy keeps every character as the buyer typed it.',
      'No purge and no erase request removes an archived order before its end. When a shopper asks to be erased, the reply tells them the archived order stays; send them a copy if they ask. At the end it is deleted by itself.',
      'Orders paid with a Stripe test key, and orders under 120 €, are not archived.',
    ],
    steps: [
      'Open Order archive in the Money group.',
      'Type the order number (or a part of it) or the buyer’s whole e-mail address, then press Search.',
      'Press Open the copy (PDF): it opens in a new tab, ready to print or to attach to your reply.',
      'Press Text copy for the same copy as a text file, or Terms accepted for the terms of sale exactly as the buyer’s page showed them.',
      'When you know the day a parcel arrived, choose it under Day it arrived beside the order and press Record delivery.',
    ],
    notes: ['Only the owner sees this page; a staff or operations code never does.'],
    keywords: ['archive', 'order archive', 'archived', 'archived order', '10 years', 'copy', 'copy of the order', 'text copy', 'terms accepted', 'delivery day', 'l213-1', 'archivage', 'archive des commandes', 'commande archivée', 'copie', 'copie de commande', 'copie texte', 'cgv acceptées', 'jour de livraison', 'conservation', '10 ans'],
  },
  {
    id: 'order-emails', section: 'Orders and workshop', title: 'Order e-mails: confirmation, receipt and Sent e-mails',
    summary: 'Each real order gets its e-mail by itself from the support mailbox, in the buyer’s language: a card order its confirmation with its receipt and the terms of sale (PDF); an order request a note that it was received, then its receipt once you press Payment received. Sent e-mails, in Money, lists every e-mail the shop sent or holds.',
    body: [
      'The confirmation goes once, right after Stripe confirms the payment: the order number and date, each fabric with its colour, length and price, the delivery and its price, the total paid and how it was paid, the delivery address, the terms of sale with the withdrawal form, and two PDFs: the receipt (the parcel’s Bill, the same PDF the back office prints) and the terms of sale accepted.',
      'An order request gets a short note at once: it was received, and what happens next, as the shop’s page says it. It is not a confirmation and carries no receipt. When you press Payment received, the receipt e-mail goes by itself, once, with the same two PDFs.',
      'Until the mail password is set on the server, the e-mails wait (Waiting for the mail password). Once it is set, the 30-minute run sends those of the last 14 days, one at a time (a request’s note only within 2 days). An older one is never sent by itself: it shows Not sent, with a Send button.',
      'Why 14 days: it is the withdrawal period. Later, a sudden confirmation would surprise the buyer more than it helps, so you decide.',
      'An order refunded or disputed in Stripe gets no e-mail by itself, because it would say the order is paid and confirmed. Its e-mail shows Not sent with the reason; press Send only if it still applies.',
      'Sent e-mails also lists each order’s shipping e-mail and review invite. View shows the text as sent and opens its attachments; a review invite shows only its facts, because its text holds the buyer’s own review links.',
      'No e-mail goes for a Stripe test order. The buyer’s name and address and the text sent are erased with the parcel’s address (after 90 days at most); a request’s after 30 days, or as soon as it is closed.',
    ],
    steps: [
      'Open Payments: the E-mail column shows each order’s e-mail and its state.',
      'Press Send for an e-mail that waits, failed or was not sent, or Resend for one more copy, then confirm.',
      'Open Sent e-mails in the Money group, type an order number, a name or an e-mail address, press Search, then View.',
    ],
    notes: [
      'Only the owner sees Sent e-mails and the Send buttons; a staff or operations code never does.',
      'An e-mail marked Zoho did not confirm may well have gone: look in the Sent folder of the support mailbox before you press Resend.',
      'Sending needs the app password of the support mailbox (Zoho Mail), set once on the server as the secret ZOHO_SMTP_PASSWORD; until then every order e-mail waits.',
    ],
    keywords: ['e-mail', 'email', 'mail', 'order e-mail', 'confirmation', 'order confirmation', 'receipt', 'sent e-mails', 'resend', 'mail password', 'zoho', 'e-mails envoyés', 'confirmation de commande', 'reçu', 'renvoyer', 'mot de passe de messagerie', 'rasid', 'email bhejo'],
  },
  {
    id: 'delivery-prices', section: 'Orders and workshop', title: 'Delivery prices by parcel weight',
    summary: 'The delivery price follows the weight of the parcel: the metres ordered, the fabric’s weight per metre and the packaging. France, eight EU countries and nine countries outside the EU are served.',
    body: [
      'Delivery and prices holds the Delivery price table: one price per weight band, carrier and country. A price changed there is the one the shop’s basket uses.',
      'Outside the EU (Switzerland, Saudi Arabia, the United Arab Emirates, Qatar, Oman, Jordan, Lebanon, Morocco and Tunisia) parcels go to the home by Colissimo International, at La Poste’s public prices: zone B for Morocco and Tunisia, zone C for the others, read on laposte.fr/tarif-colissimo on 22 December 2026; Switzerland uses the EU and Switzerland prices. These sales carry no French VAT (export, art. 262 I du CGI): the buyer pays any customs duties and local taxes on delivery, and the checkout says so.',
      'A parcel for a country outside the EU travels with the CN23 customs declaration and the bill. On Expéditions Pro, fill in each item’s description, HS code, quantity, weight, value and country of origin, with the category Sale of goods; for Saudi Arabia, print 4 copies of the CN23 and 2 commercial invoices. The parcel’s print card reminds you.',
      'Free delivery sets the basket amount from which delivery in France is free. Fabrics on offer do not count towards it.',
      'Until you tick Delivery prices confirmed, the shop calls every delivery price an estimate. Tick it once the prices match your carrier contract.',
      'A fabric without a weighed weight uses a standard weight, and its parcel is marked as estimated on the print station.',
    ],
    keywords: ['delivery', 'shipping', 'delivery price', 'weight', 'parcel', 'free delivery', 'colissimo', 'livraison', 'prix de livraison', 'frais de port', 'poids', 'colis', 'livraison gratuite', 'delivery kitni', 'export', 'customs', 'cn23', 'outside the eu', 'saudi arabia', 'douane', 'hors ue', 'arabie saoudite'],
  },
  // ---------- Team ----------
  {
    id: 'staff-codes', section: 'Team', title: 'Add a staff member and their code',
    summary: 'Overview → Add a staff member (or Staff, PINs and TV screen): type the name, choose the role and press Create the code. The 6-digit code is shown once.',
    steps: [
      'Type the person’s name and choose their role.',
      'Press Create the code. Copy the code or write it down and give it to that person: it is not shown again.',
      'Press Copy the sign-in card and paste it into WhatsApp for that person: it holds the staff app address and their code.',
      'Lost code: press New code next to the name, and the old code stops at once. Someone leaves: press Remove.',
    ],
    body: ['After 8 wrong codes in 15 minutes, that connection has to wait. Codes are stored scrambled: nobody can read them back. A new code or Remove also signs that person’s phone out and stops its alerts.'],
    keywords: ['staff', 'employee', 'worker', 'team', 'pin', 'code', 'add staff', 'new code', 'remove', 'register', 'personnel', 'équipe', 'employé', 'ajouter', 'nouveau code', 'banda'],
  },
  {
    id: 'staff-app', section: 'Team', title: 'The staff app and phone alerts',
    summary: 'Staff open the shop address followed by /equipe/ on their phone, sign in with their code, add it to the Home Screen and turn on alerts.',
    steps: [
      'On the phone, open the address from the sign-in card (it ends with /equipe/) and type the 6-digit code. The phone stays signed in for 30 days.',
      'Add it to the Home Screen: in Chrome, the ⋮ menu then Add to Home screen; on an iPhone, the Share button then Add to Home Screen.',
      'In the app, open the ☰ menu and press Turn on alerts, then Send a test alert to check.',
    ],
    body: [
      'Alerts come for new website orders and when someone else moves an order along. An alert says only the length and the fabric, never a customer’s name or address.',
      'iPhone: alerts need iOS 16.4 or later and the app opened from the Home Screen.',
      'Alerts need two keys on the server, added once by the owner. Until then the app says that alerts are not set up yet.',
    ],
    keywords: ['phone', 'mobile', 'app', 'alert', 'alerts', 'notification', 'push', 'home screen', 'iphone', 'android', 'téléphone', 'appli', 'alerte', 'notifications', 'équipe', 'mobile app'],
  },
  {
    id: 'owner-alerts', section: 'Team', title: 'Alerts on the owner’s phone',
    summary: 'Overview → Notifications on this phone: new orders, order requests, every visit, every chat with Lina, chats asking for a person, a visitor looking at a fabric for 30 seconds, and visit milestones.',
    body: [
      'Turn it on once per phone or computer (Overview → Notifications on this phone). A device already on gets every kind of alert without being asked again.',
      'New paid order and order request: the number, the total and the number of articles. A chat asking for a person: a tap opens that chat.',
      'Every visit to the shop: the town, region and country of the connection (so approximate), the device, the first page opened and where the visit came from. Robots, hosting companies, the team’s own devices and browsers that ask not to be tracked are left out. At most 20 an hour.',
      'Every conversation with Lina: the chat itself, newest message on top, with e-mail addresses and phone numbers hidden because a lock screen can be read by anyone nearby. The first message rings; the next ones update the same notification quietly. A tap opens the full chat.',
      'Too many? On each phone, switch visits or conversations off under the main switch. Order alerts keep coming.',
      'A visitor who keeps one fabric in view for 30 seconds: the fabric, its colour and the visitor’s country, never a city or anything about the person. At most 6 an hour; the live panel still shows every visitor.',
      'Milestones: 1,000, 10,000, 100,000 visits and page views, and every ten times more. They count visitors who accepted audience measurement, so the real numbers are higher. The live panel shows the totals and the next milestone.',
    ],
    keywords: ['notification', 'notifications', 'alert', 'alerts', 'visit', 'every visit', 'city', 'town', 'ville', 'lina', 'conversation', 'phone', 'iphone', 'push', 'milestone', '1000', 'views', 'visitors', '30 seconds', 'looking', 'palier', 'visites', 'téléphone'],
  },
  {
    id: 'roles', section: 'Team', title: 'What each role can see',
    summary: 'Owner: everything. Operations: stock, suppliers, purchases and accounts. Workshop staff: live orders, tickets and stock.',
    body: [
      'Owner (owner code): every page, including AI chats, Leads and quotes, Client reviews, Visitors and analytics, and Staff, PINs and TV screen.',
      'Operations (staff code): the workshop, products, stock, orders, suppliers, purchases, monthly accounts and reports. Not the chats, leads or staff codes.',
      'Workshop staff (staff code): Workshop (live), orders, inventory and Help.',
      'TV screen: the order boxes only, with no e-mail, phone, street or payment.',
    ],
    keywords: ['role', 'roles', 'permission', 'access', 'who sees', 'operations', 'owner', 'rôle', 'droits', 'accès', 'qui voit'],
  },
  // ---------- Customers and leads ----------
  {
    id: 'ai-chats', section: 'Customers and leads', title: 'AI chats with Lina',
    summary: 'Every question visitors asked Lina, with her answers, kept 90 days. A visitor who writes an e-mail or a phone number in the chat becomes a lead by itself.',
    body: [
      'AI chats opens directly with your owner session. Each conversation shows its time, country and language and, when the visitor accepted audience measurement, the pages of that visit (Visit journey).',
      'When a visitor writes their e-mail or phone number in the chat, or presses Send to the team, the conversation becomes a lead in Leads and quotes by itself, linked to that visit. Save as lead does the same by hand.',
      'Needs a person shows the conversations Lina could not settle: a delivery or order problem, a complaint, or a visitor asking for someone, in any language. Open and answer shows the whole conversation.',
      'Type your answer and press Send to the visitor: it appears in their open chat, and Lina stays quiet for 15 minutes so you can talk. Give the conversation back to Lina now ends that early.',
      'A label above the box says which language to answer in, for example Reply in English. Translate into turns the visitor’s messages, or your answer, into the language you choose.',
      'Mark as handled takes the conversation off the Needs a person list.',
    ],
    keywords: ['needs a person', 'reply', 'answer visitor', 'translate', 'besoin d’une personne', 'répondre', 'traduire', 'jawab', 'chat', 'chats', 'lina', 'ai', 'conversation', 'transcript', 'save as lead', 'discussion', 'ia', 'prospect', 'baat'],
  },
  {
    id: 'leads', section: 'Customers and leads', title: 'Leads and quotes',
    summary: 'Every person or business that may buy, in one list: from the shop’s contact form and newsletter, chats with Lina, the Lead finder, or added by you. Statuses: New, Contacted, Interested, Customer, Not interested.',
    steps: [
      'Open Leads and quotes. The line at the top says how many follow-ups are due and how many new leads wait for an answer: press it to see them.',
      'Add a lead: press Add a lead, type a name and a phone number (an e-mail is optional), choose how they reached you (WhatsApp, phone call, shop visit, fair or market, referral) and press Save lead. The same phone or e-mail is never added twice.',
      'Change the status straight from the list, or press Open to see everything: contact details, notes, the follow-up date, the history and the visit journey.',
      'Press WhatsApp, Call or E-mail to contact them from your phone or computer. Nothing is sent from the back office.',
      'Delete a lead only when they ask you to forget them, or for a duplicate. An unsubscribed address stays on the unsubscribe list.',
    ],
    body: ['A lead receives the newsletter only after their own “yes”, kept with the date and the words they accepted. Tick They agreed to receive our e-mails only when they really said yes, and write how and when.'],
    keywords: ['lead', 'leads', 'prospect', 'quote', 'crm', 'tailor', 'customer', 'client', 'devis', 'prospects', 'couturier', 'whatsapp', 'follow-up', 'relance', 'statut', 'status', 'note', 'contact'],
  },
  {
    id: 'lead-finder', section: 'Customers and leads', title: 'Lead finder: dressmakers, workshops and shops near a city',
    summary: 'Finds real businesses that may buy fabric (dressmakers, alteration shops, sewing workshops, fashion schools, theatres, small brands, haberdasheries, quilting clubs) on OpenStreetMap. You check each one; nothing is sent.',
    steps: [
      'Open Lead finder, type a city (for example Lyon), choose the distance and the kinds of business, and press Find businesses. It can take up to half a minute.',
      'Check each result: Save as lead keeps it in Leads and quotes; Not relevant hides it for good.',
      'Tick Look again every morning to keep the search: every morning the finder looks again and puts only new businesses under Waiting for your review.',
      'Open a saved lead to see its ready first message in French or English. Copy it, or open it in your e-mail or WhatsApp, and press send yourself.',
    ],
    notes: [
      'France: you may write to a business about fabric for its trade, saying where you found it and how to say stop. Belgium: only general company addresses. Germany, Austria and Denmark: no e-mail or WhatsApp without their consent; call or visit.',
      'Write once to each business, about 20 a day at most. The map data comes from OpenStreetMap contributors (ODbL).',
    ],
    keywords: ['finder', 'lead finder', 'find', 'map', 'openstreetmap', 'dressmaker', 'tailor', 'workshop', 'school', 'haberdashery', 'business', 'businesses', 'recherche', 'prospects', 'couturière', 'retouche', 'mercerie', 'atelier', 'carte', 'dhoondo', 'dukan', 'darzi'],
  },
  {
    id: 'reviews', section: 'Customers and leads', title: 'Client reviews',
    summary: 'Customers write reviews on fabric pages, or through the invite e-mailed after a real delivery. Nothing appears until you publish it. Never publish a review that is not genuine.',
    steps: [
      'Open Client reviews. New reviews wait under Waiting.',
      'Press Publish to show a review, Hide to take it down, Feature to show it first and Reply to answer under it. Decide on every review within 7 days: one waiting longer is flagged. A review is never hidden for being negative: answer it instead. Hide only spam, a review that is not about the fabric, or one that gives personal details.',
      'Every published review also shows on the Reviews page (in the menu and at the bottom of every page), where any visitor can write one about a fabric or about the shop. Readers of another language see it translated automatically, labelled as a machine translation, with the original one tap away. A review by a relative or friend of the team: press Mark close to the team, and the review shows Close to the team.',
      'A real order marked Delivered in the workshop gets one review invite by e-mail, in the buyer\'s language, from the shop\'s support mailbox, a day after Delivered was pressed (until then Undo withdraws it): it asks how the fabric arrived and how they like it, with the order\'s invoice attached, a link for each fabric of the order, valid 60 days, at most one reminder 7 days later, and a link to refuse in every e-mail. An order nobody marks Delivered gets its invite by itself 4 days after Shipped in France, 8 days in the rest of the EU and 12 days elsewhere; that e-mail says the parcel should have arrived and to reply if it has not. Stripe test orders never get one. A review sent through it shows Invited review and Verified buyer.',
      'Review invites after delivery lists every invite with its state, its links and when it goes out. Until the mail password is set, invites wait there and go out by themselves once it is set. Send waiting invites now sends those whose day of waiting is over; Send now on one invite sends it at once; Stop the e-mails for this order stops one.',
      'A buyer told you by e-mail, by WhatsApp, by phone or in the shop that they want no review invitation? Press The buyer refused review invitations on their invite, or type their address under Record a refusal. Only a fingerprint of the address is kept, and no invite goes to it again.',
      'To ask a customer for a review yourself, choose the order under Ask for a review and send them the link (WhatsApp or e-mail).',
      'A customer sent a review by WhatsApp or e-mail, or said it in the shop or by phone? Use Add a review a customer sent you: copy their own words, and tick that they agreed before you publish it. The shop then says how the review reached you and that you copied it with their agreement.',
    ],
    // THANK-YOU RULE (Abdullah's order of 11 Dec 2026): written here for the owner and the Help AI
    body: ['Verified buyer appears only on a review sent from a link made for a real order. Reviews are never invented, bought or rewritten.', 'No discount or gift is offered for a review. If a thank-you is ever offered, it goes with every honest review, good or bad, is never tied to the rating, and is shown on the review.', 'On the shop each review shows the date it was published and, when known, the month of the experience (for an invited review, the month of delivery). A review stays on the shop three years after it is published. Anyone may ask why their review was refused by writing to the support mailbox: answer with the reason.'],
    notes: ['Sending needs the app password of the shop\'s support mailbox (Zoho Mail), set once on the server as the secret ZOHO_SMTP_PASSWORD. Without it nothing is sent and the invites wait.', 'An invite marked Zoho did not confirm this e-mail may well have reached the buyer, so it is never sent again. Look in the Sent folder of the support mailbox to be sure.'],
    keywords: ['review', 'reviews', 'rating', 'stars', 'feedback', 'testimonial', 'verified', 'invite', 'invitation', 'reminder', 'avis', 'translation', 'traduction', 'close to the team', 'proche', 'reviews page', 'étoiles', 'note', 'témoignage', 'vérifié', 'rappel', 'zoho', 'refusal', 'refused', 'opt-out', 'unsubscribe', 'refus', 'désinscription', 'publication'],
  },
  {
    id: 'campaigns', section: 'Customers and leads', title: 'E-mail campaigns',
    summary: 'Write a campaign, see it as people will receive it, check who may receive it and export the list for Zoho Campaigns. Sending stays off until an e-mail service is connected.',
    steps: [
      'Open E-mail campaigns and press New campaign. Give it a name, choose Newsletter or Professional offer, write the French subject and message (other languages are optional) and press Save draft.',
      'Preview shows the e-mail in each language, ending with why the person receives it, your sender identity and a one-click unsubscribe link.',
      'Who will receive it counts the people who may receive it and says why the others may not (no permission, unsubscribed, country rules).',
      'Press Export for Zoho Campaigns (CSV), import the file in Zoho Campaigns (Contacts, then Import contacts) and send from there after checking it.',
    ],
    body: [
      'Newsletter: only people who signed up themselves, with the proof kept. Professional offer: businesses in France, about fabric for their work; Zoho Campaigns does not accept them, so write to them one at a time from your own mailbox.',
      'Fill in Sender identity (company name, postal address, e-mail) before any campaign: the law requires it in every e-mail. Addresses that unsubscribed elsewhere can be added under Unsubscribes.',
    ],
    keywords: ['email', 'e-mail', 'campaign', 'newsletter', 'marketing', 'send', 'campagne', 'envoyer', 'lettre', 'zoho', 'export', 'csv', 'unsubscribe', 'désinscription', 'expéditeur', 'sender'],
  },
  // ---------- Visitors and numbers ----------
  {
    id: 'analytics', section: 'Visitors and numbers', title: 'Visitors and analytics',
    summary: 'Where visitors come from and what they do: countries, devices, sources and cities. Counted only with their consent.',
    body: [
      'Cities shows the visits per city for the dates you choose, grouped by country, with France, Belgium, Denmark and Germany first. Small numbers are shown too.',
      'Only visitors who accepted audience measurement are counted. The city comes from the visitor’s network, so it is approximate. Counts are kept per day and city, without any IP address or visitor id.',
    ],
    keywords: ['analytics', 'visitors', 'visits', 'traffic', 'cities', 'city', 'country', 'device', 'source', 'statistics', 'visiteurs', 'villes', 'ville', 'pays', 'audience', 'statistiques', 'shehar'],
  },
  {
    id: 'interested', section: 'Visitors and numbers', title: 'Interested visitors and visit journeys',
    summary: 'Anonymous visits ranked by what they did: fabrics viewed, basket, checkout and a chat with Lina.',
    body: [
      'Each visit has a random number that the browser forgets when the tab closes. You see its steps (pages, fabrics, basket), city, device and where it came from; never a name, an e-mail or an address.',
      'A visitor becomes a person only when they write their contact themselves, in a chat, an order or a review.',
      'Interested visitors is also in the CRM menu. When one of them writes to you, they appear in Leads and quotes with this journey.',
    ],
    keywords: ['interested', 'hot', 'visitor', 'journey', 'path', 'anonymous', 'intéressés', 'parcours', 'visite', 'anonyme'],
  },
  {
    id: 'money', section: 'Visitors and numbers', title: 'Money: purchases, expenses and the monthly result',
    summary: 'Invoices and ledgers, Owner’s account tab: record each fabric purchase and expense, and who paid; the result and VAT of each month follow.',
    body: [
      'An entry is never edited or deleted: a mistake is corrected by a reversal, and both stay visible.',
      'A closed month refuses new entries. Close a month once it is checked.',
    ],
    keywords: ['money', 'accounts', 'supplier', 'suppliers', 'purchase', 'payment', 'vat', 'profit', 'comptabilité', 'comptes', 'fournisseur', 'achat', 'paiement', 'tva', 'marge', 'paisa', 'hisaab'],
  },
  {
    id: 'invoices', section: 'Visitors and numbers', title: 'Invoices',
    summary: 'One numbered invoice per order, AT- then the year and a number with no gap. An invoice is kept as issued and can be reprinted, never changed.',
    body: [
      'Invoices and ledgers, Invoices tab: Orders without an invoice lists the orders still waiting. Make the invoice gives the next number and opens the PDF.',
      'Each line carries the item number, the metres and the price; the invoice shows the total without VAT, the VAT and the total paid, in French or in English.',
      'An order paid with a Stripe test key gets a number starting with DEMO- and « TEST STRIPE - NON VALABLE » on the page. It never takes a real number and never enters the ledgers.',
      'An invoice needs the order’s payment method. The seller is named by the shop’s name and e-mail; the legal identity rows (SIREN, VAT number…) are left out, never invented (owner’s decision, 20 Dec 2026).',
    ],
    notes: [
      'A mistake on an issued invoice is corrected with a credit note from your accountant, not by editing the invoice.',
    ],
    keywords: ['invoice', 'invoices', 'bill', 'invoice number', 'pdf', 'facture', 'factures', 'numéro de facture', 'avoir', 'invoice kaise', 'bill banana'],
  },
  {
    id: 'ledgers', section: 'Visitors and numbers', title: 'Owner’s account, sales and VAT ledger, Excel',
    summary: 'Invoices and ledgers shows what the owner put in and took out, the owner’s balance, the sales and VAT of each month, and one Excel workbook with everything.',
    body: [
      'Owner’s account: record a fabric purchase or an expense, and who paid it (the owner out of pocket, or the shop), or a withdrawal (money the owner takes out of the shop). The page shows the result and the owner’s balance: what the shop owes the owner, or what the owner owes the shop when it is negative.',
      'The account is for one owner: there are no names to give and the whole result is the owner’s. The Settings tab holds the VAT rate of new invoices and the closing of a month.',
      'Sales and VAT: one line per invoice, with the totals of each month to give to the accountant.',
      'An entry is never edited or deleted. To correct one, reverse it and enter the right figure: both stay visible.',
      'Close a month once it is checked: a closed month refuses new entries.',
      'Download everything (Excel) gives one workbook: orders, invoices, the owner’s account and balance, and the result and VAT of each month, with real formulas.',
    ],
    keywords: ['ledger', 'ledgers', 'owner account', 'owner’s account', 'owner balance', 'balance', 'withdrawal', 'vat', 'excel', 'close month', 'reversal', 'journal', 'compte du propriétaire', 'solde du propriétaire', 'retrait', 'tva', 'clôture', 'classeur', 'khata', 'hisaab kitab'],
  },
  // ---------- Help and limits ----------
  {
    id: 'help-ai', section: 'Help and limits', title: 'Using Help and the Help AI',
    summary: 'Type a question in any language. The answer comes only from this guide, in the language and the alphabet of your question.',
    body: [
      'When the guide does not cover something, the AI says so instead of guessing. Without a connection to the AI, the matching guide topics are shown.',
      'The FR | EN switch at the top shows the whole back office in French or English.',
    ],
    keywords: ['help', 'question', 'ask', 'ai', 'language', 'french', 'english', 'aide', 'langue', 'français', 'anglais', 'madad', 'sawal'],
  },
  {
    id: 'example-papers', section: 'Help and limits', title: 'Example papers',
    summary: 'Example invoice, Example cutting ticket, Example box sticker and Example chat transcript show a new colleague what each one looks like, filled with made-up details and marked EXEMPLE.',
    body: [
      'Find them in Help and in Item numbers. They are made in the browser from a sample kept in the code: nothing is saved, no number is taken and no customer is reached.',
      'Everything else the back office lists is real: orders, customers, chats and stock come from the shop’s server.',
    ],
    notes: [
      'An example paper never takes a real number and never enters the ledgers.',
    ],
    keywords: ['example', 'examples', 'example invoice', 'example ticket', 'example sticker', 'example transcript', 'sample', 'training', 'new colleague', 'exemple', 'exemples', 'facture d’exemple', 'formation', 'misaal', 'namoona'],
  },
  {
    id: 'cannot', section: 'Help and limits', title: 'What the back office cannot do',
    summary: 'It never identifies visitors, never sends e-mails or campaigns by itself, takes no real payment and buys no carrier labels.',
    body: [
      'Visitors stay anonymous unless they write their contact themselves. Collecting it secretly is illegal in Europe.',
      'Sending e-mails, live payments, carrier labels, paid AI and advertising need the owner’s explicit approval and their own accounts.',
    ],
    keywords: ['cannot', 'limits', 'identify', 'email not sent', 'payment', 'carrier', 'impossible', 'limites', 'identifier', 'transporteur', 'nahi'],
  },
];

// Words the team may type in Urdu or Arabic script. The Help AI answers in that script; when the AI cannot be reached
// (no connection, or the day's free AI allowance is used up) these still find the right guide topics.
const OTHER_SCRIPTS: Record<string, string[]> = {
  'signing-in': ['لاگ ان', 'سائن ان', 'پاس ورڈ', 'کوڈ', 'تسجيل الدخول', 'كلمة المرور', 'رمز', 'دخول', 'خروج'],
  'daily-routine': ['روزانہ', 'روز کا کام', 'يومي', 'كل يوم'],
  'overview-live': ['لائیو', 'ابھی', 'مباشر', 'الآن'],
  'add-fabric': ['کپڑا', 'کپڑے', 'تصویر', 'تصویریں', 'واٹس ایپ', 'قماش', 'أقمشة', 'صورة', 'صور', 'واتساب'],
  'publish': ['شائع', 'دکان', 'نشر', 'متجر'],
  'inventory': ['اسٹاک', 'رول', 'تھان', 'مخزون', 'لفة'],
  'offers': ['سیل', 'رعایت', 'ڈسکاؤنٹ', 'تخفيض', 'عرض'],
  'workshop': ['آرڈر', 'کٹنگ', 'کاٹنا', 'پیکنگ', 'ورکشاپ', 'طلب', 'طلبات', 'قص', 'تغليف', 'ورشة'],
  'tickets': ['ٹکٹ', 'لیبل', 'پرنٹ', 'بطاقة', 'ملصق', 'طباعة'],
  'tv-screen': ['ٹی وی', 'ٹیلی ویژن', 'اسکرین', 'لنک', 'جوڑنا', 'تلفاز', 'تلفزيون', 'شاشة', 'رابط'],
  'orders': ['آرڈر', 'طلب', 'طلبات'],
  'staff-codes': ['اسٹاف', 'عملہ', 'ملازم', 'کوڈ', 'موظف', 'موظفين', 'رمز', 'إضافة'],
  'staff-app': ['فون', 'موبائل', 'الرٹ', 'اطلاع', 'نوٹیفکیشن', 'ایپ', 'آئی فون', 'هاتف', 'جوال', 'تنبيه', 'إشعار', 'تطبيق', 'آيفون'],
  'roles': ['کردار', 'اجازت', 'دور', 'صلاحيات'],
  'ai-chats': ['چیٹ', 'بات چیت', 'لینا', 'محادثة', 'دردشة'],
  'leads': ['گاہک', 'کسٹمر', 'لیڈ', 'عميل', 'زبون', 'عرض سعر'],
  'lead-finder': ['درزی', 'دکانیں', 'نقشہ', 'تلاش', 'خياطين', 'محلات', 'خريطة'],
  'campaigns': ['ای میل', 'مہم', 'نیوز لیٹر', 'حملة', 'بريد', 'نشرة'],
  'reviews': ['ریویو', 'رائے', 'تبصرہ', 'تقييم', 'مراجعة', 'آراء'],
  'analytics': ['وزیٹر', 'شہر', 'ملک', 'زوار', 'مدينة', 'دولة'],
  'interested': ['دلچسپی', 'وزیٹر', 'مهتم', 'زائر'],
  'money': ['پیسہ', 'حساب', 'سپلائر', 'خریداری', 'حسابات', 'مورد', 'شراء'],
  'item-numbers': ['آئٹم نمبر', 'نمبر', 'رقم الصنف', 'رقم المنتج'],
  'barcodes': ['بارکوڈ', 'بار کوڈ', 'اسکین', 'لیبل', 'باركود', 'مسح'],
  'product-pictures': ['تصویر', 'فوٹو', 'صورة المنتج', 'صورة اللفة'],
  'product-facts': ['وزن', 'قیمت خرید', 'الوزن', 'سعر الشراء'],
  'shop-settings': ['ماڈل', 'سیکنڈ', 'ستارہ', 'عارضة', 'ثواني', 'نجمة'],
  'delivery-prices': ['ڈیلیوری', 'ترسیل', 'کرایہ', 'التوصيل', 'الشحن'],
  'invoices': ['انوائس', 'بل', 'رسید', 'فاتورة', 'فواتير'],
  'ledgers': ['کھاتہ', 'ایکسل', 'دفتر', 'إكسل'],
  'example-papers': ['مثال', 'نمونہ', 'تربیت', 'تدريب'],
  'help-ai': ['مدد', 'سوال', 'مساعدة', 'سؤال'],
};
/** Lower case without accents or other marks; Arabic letters written as their Urdu forms, so both scripts match. */
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[هة]/g, 'ہ');
const STOP = new Set(['the', 'and', 'how', 'what', 'can', 'you', 'for', 'with', 'this', 'that', 'are', 'does', 'where', 'who', 'les', 'des', 'une', 'pour', 'comment', 'est', 'que', 'qui', 'dans', 'sur', 'avec', 'kya', 'kaise', 'hai', 'mein', 'aur', 'karna', 'karo',
  'کا', 'کی', 'کے', 'کو', 'سے', 'نے', 'پر', 'میں', 'ہے', 'ہیں', 'ہو', 'اور', 'کیا', 'کیسے', 'کروں', 'کریں', 'کرنا', 'یہ', 'وہ', 'تو', 'جو', 'اب', 'گا', 'گی',
  'في', 'من', 'على', 'إلى', 'عن', 'ما', 'هل', 'كيف', 'أن', 'لا', 'ماذا', 'أين'].map(fold));
const isLatin = (w: string) => /^[\p{Script=Latin}\d]+$/u.test(w);
// Latin words of 3 letters or more (and TV and QR, which people ask about); in other scripts 2 are enough ("ٹی وی" is TV)
const SHORT = new Set(['tv', 'qr']);
const words = (s: string) => fold(s).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => (isLatin(w) ? w.length > 2 || SHORT.has(w) : w.length > 1) && !STOP.has(w));
const index = HELP.map(t => {
  const head = fold(`${t.title} ${t.summary} ${t.keywords.join(' ')} ${(OTHER_SCRIPTS[t.id] || []).join(' ')}`), tokens = new Set(words(head));
  return { t, head, tokens, rest: fold([...(t.body || []), ...(t.steps || []), ...(t.notes || [])].join(' ')), stems: [...tokens].filter(w => !isLatin(w) && w.length > 2) };
});
/** How well one question word fits a topic's title, summary and keywords. */
function fit(w: string, { head, tokens, stems }: (typeof index)[number]) {
  if (isLatin(w)) return head.includes(w) ? 3 : 0;
  if (tokens.has(w)) return 3;
  // a short Urdu or Arabic word counts only whole (ارى must not match inside خریداری); longer ones carry prefixes and
  // endings (الموظفين, موظفا), so a guide word inside the question's word counts too
  if (w.length <= 3) return 0;
  return head.includes(w) ? 3 : stems.some(s => w.includes(s)) ? 2 : 0;
}

/** Keyword search over the guide (the Help page filter, the AI's best topics and the answer when no AI is reachable). */
export function searchHelp(question: string, limit = 4): HelpTopic[] {
  const q = words(question);
  if (!q.length) return [];
  return index.map(x => ({ t: x.t, score: q.reduce((n, w) => n + fit(w, x) + (x.rest.includes(w) ? 1 : 0), 0) }))
    .filter(s => s.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map(s => s.t);
}

/** One topic as plain text, for the AI; `tr` gives it in the language the back office is shown in. */
export const topicText = (t: HelpTopic, tr = (s: string) => s) => [`# ${tr(t.title)}`, tr(t.summary), ...(t.body || []).map(tr), ...(t.steps || []).map((s, i) => `${i + 1}. ${tr(s)}`), ...(t.notes || []).map(n => `Note: ${tr(n)}`)].join('\n');

/** Every English sentence the Help page shows (the French dictionary must have each one). */
export const helpStrings = () => [...HELP_SECTIONS, ...HELP.flatMap(t => [t.title, t.summary, ...(t.body || []), ...(t.steps || []), ...(t.notes || [])])];
