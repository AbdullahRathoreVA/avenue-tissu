// The English translation of the terms of sale, privacy and cookie texts (legal-i18n.ts; the binding text is the French
// one in legal-text.ts, section for section).
import type { LegalText } from './legal-i18n.ts';

export const EN: LegalText = {
  and: () => ' and ', sep: ', ', groups: '; ',
  names: { NL: 'the Netherlands', AE: 'the United Arab Emirates' },
  days: (a, b) => `${a} to ${b} working days`,
  service: { home: 'to your home', relay: 'to a pick-up point', home_signature: 'to your home against signature' },
  free: o => o.allFull
    ? ` Delivery${o.how} is free in ${o.where} on purchases of ${o.total} or more, if no item in the order is on promotion.`
    : ` Delivery${o.how} is free in ${o.where} from ${o.total} of items not on promotion: items on promotion do not count towards this amount.`,
  cgv: b => `<h2 id="cgv">General terms of sale</h2>
<p class="note legal-binding">This is the English translation of our general terms of sale and of our privacy and cookie texts. Only the French text is binding: if the two differ, the <a href="${b.fr}" hreflang="fr">French version</a> prevails.</p>
<p class="cgv-version">Version of ${b.version}. An order is governed by the terms online at the time it is placed.</p>
<h3 id="cgv-champ">1. Scope and seller</h3>
<p>These terms apply to sales concluded on the website ${b.site} between ${b.seller} (“we”) and any person buying for personal use (“you”). Contact: ${b.contact}.</p>
<h3 id="cgv-articles">2. Items</h3>
<p>Fabrics are sold by the metre, in whole metres, from 1 m to <span data-cgv-max>${b.max}</span> m per colour within the length available, cut to the length you choose. When an item is sold by the piece, its page says so. The essential characteristics of each item are given on its page; colours may vary slightly from one screen to another. The photos of garments are sewing ideas: only the fabric is sold.</p>
<h3 id="cgv-prix">3. Prices</h3>
<p>Prices are shown in euros, all taxes included, per metre or per piece. Delivery costs are added; they are shown before the order is confirmed. The price that applies is the one shown when the order is placed.</p>
<p id="cgv-export">For delivery outside the European Union, you pay the same price; the sale is an export, exempt from French VAT (Article 262 I of the French General Tax Code), and the invoice says so. Customs duties, VAT or import taxes and customs clearance fees that may be due in the country of destination are not included in the price or in the delivery costs: they are payable by you and may be asked of you on delivery.</p>
<h3 id="cgv-commande">4. Ordering and payment</h3>
<p>To order, you add the items you have chosen to the basket, then open the checkout page: there you enter your contact details and the delivery address, choose the delivery method and check the summary (items, delivery costs, total amount). Before sending, you can correct every piece of information: change the length or the quantity of an item, or remove it, in the basket; change your contact details or the delivery method on the checkout page. The order is sent with the final button: an order request, or online payment on Stripe’s page when it is offered; its number is then shown on screen. The contract is concluded in French.</p>
<p>When online payment is not offered, you send an order request: nothing is charged at that point. We contact you on WhatsApp or by telephone to confirm with you the items, the total amount and the means of payment. A request that has not been confirmed within 30 days is cancelled.</p>
<p>When online payment is offered, you pay on the secure payment page of our provider Stripe, by ${b.means}; we never see your card details.</p>
<p>In both cases, the sale is concluded when the payment is received, and your order is then prepared.</p>
<p id="cgv-archivage">When the total amount of the order reaches €120 including taxes, delivery included, we keep a copy of the contract (items, prices, delivery costs, total amount, contact details and delivery address, means of payment and the version of these terms that was accepted) from the conclusion of the sale until delivery, then for 10 years from delivery (Articles L213-1, D213-1 and D213-2 of the French Consumer Code). Throughout this period, you can obtain a copy of it simply by asking at ${b.mail}.</p>
<h3 id="cgv-livraison">5. Delivery</h3>
<p>We deliver by Colissimo (La Poste), to your home or to a pick-up point depending on the options offered for your country, in the countries offered when you order. The costs depend on the weight of the parcel, the country and the delivery method chosen; they are shown in the basket and before the order is confirmed.<span data-cgv-free>${b.free}</span> Indicative delivery times, shown for each delivery method before the order is confirmed: ${b.delays}.</p>
<p>Outside the European Union (${b.exports}), we deliver to your home by Colissimo International. The parcel travels with a customs declaration (CN23) and its invoice; the customs check in the country of destination may lengthen the delivery time. The import duties and taxes of that country are payable by you (Article 3).</p>
<p>Unless a date has been agreed with you, delivery takes place no later than 30 days after the conclusion of the sale (Article L216-1 of the French Consumer Code). When the parcel is handed to the carrier, we send you its tracking number by e-mail. The parcel travels at our risk until you receive it.</p>
<h3 id="cgv-retractation">6. Right of withdrawal</h3>
<p>Fabrics cut to the length you choose are made to your specifications: they are in principle excluded from the right of withdrawal (Article L221-28, 3° of the French Consumer Code).</p>
<p>For an item sold by the piece, which is not cut at your request, you have 14 days from its receipt to withdraw without giving any reason: write to us at ${b.mail}, for example with the form below, then send the item back within 14 days of your message, to the address we give you in our reply. We refund all sums paid, standard delivery costs included, no later than 14 days after your message, using the means of payment you used. We may withhold the refund until we have received the item back or until you have supplied proof of having sent it, whichever is the earliest.</p>
<h4 id="cgv-formulaire">Model withdrawal form</h4>
<div class="cgv-form"><p>(Complete and return this form only if you wish to withdraw from the contract.)</p>
<p>To ${b.name}, ${b.email}:</p>
<p>I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract of sale of the following goods (*)/for the provision of the following service (*):</p>
<p>Ordered on (*)/received on (*):</p><p>Name of consumer(s):</p><p>Address of consumer(s):</p>
<p>Signature of consumer(s) (only if this form is notified on paper):</p><p>Date:</p>
<p>(*) Delete as appropriate.</p></div>
<h3 id="cgv-garanties">7. Legal guarantees</h3>
<p>You benefit from the legal guarantee of conformity (Articles L217-3 et seq. of the French Consumer Code) and from the legal guarantee against hidden defects (Articles 1641 et seq. of the French Civil Code). Defective fabric or a mistake in your order: write to us at ${b.mail} with a photo.</p>
<div class="cgv-box" role="note"><p>The consumer has two years from the delivery of the goods to obtain the application of the legal guarantee of conformity if a lack of conformity appears. During this period, the consumer only has to prove that the lack of conformity exists, not the date on which it appeared.</p>
<p>Where the contract of sale of the goods provides for digital content or a digital service to be supplied continuously for more than two years, the legal guarantee applies to that digital content or digital service throughout the planned period of supply. During this period, the consumer only has to prove that the lack of conformity affecting the digital content or digital service exists, not the date on which it appeared.</p>
<p>The legal guarantee of conformity obliges the professional, where applicable, to supply all the updates needed to keep the goods in conformity.</p>
<p>The legal guarantee of conformity entitles the consumer to have the goods repaired or replaced within thirty days of the request, free of charge and without major inconvenience to the consumer.</p>
<p>If the goods are repaired under the legal guarantee of conformity, the consumer benefits from a six-month extension of the initial guarantee.</p>
<p>If the consumer asks for the goods to be repaired but the seller imposes their replacement, the legal guarantee of conformity starts again for a period of two years from the date on which the goods are replaced.</p>
<p>The consumer may obtain a reduction of the purchase price while keeping the goods, or end the contract and be refunded in full on returning the goods, if:</p>
<p>1° The professional refuses to repair or replace the goods;</p>
<p>2° The goods are repaired or replaced after a period of thirty days;</p>
<p>3° The repair or replacement of the goods causes the consumer major inconvenience, in particular where the consumer definitively bears the costs of taking back or removing the non-conforming goods, or bears the costs of installing the repaired or replacement goods;</p>
<p>4° The lack of conformity of the goods persists despite the seller’s unsuccessful attempt to bring them into conformity.</p>
<p>The consumer is also entitled to a reduction of the price of the goods or to the termination of the contract where the lack of conformity is so serious that it justifies an immediate price reduction or termination of the contract. The consumer then does not have to ask for the goods to be repaired or replaced first.</p>
<p>The consumer is not entitled to the termination of the sale if the lack of conformity is minor.</p>
<p>Any period during which the goods cannot be used because they are being repaired or replaced suspends the guarantee that remained to run until the repaired goods are delivered.</p>
<p>The rights mentioned above result from the application of Articles L. 217-1 to L. 217-32 of the French Consumer Code.</p>
<p>A seller who in bad faith obstructs the application of the legal guarantee of conformity is liable to a civil fine of up to 300,000 euros, which may be raised to 10% of the average annual turnover (Article L. 241-5 of the French Consumer Code).</p>
<p>The consumer also benefits from the legal guarantee against hidden defects under Articles 1641 to 1649 of the French Civil Code, for two years from the discovery of the defect. This guarantee gives the right to a price reduction if the goods are kept, or to a full refund on returning the goods.</p></div>
<h3 id="cgv-donnees">8. Personal data</h3>
<p>The data needed for your order are processed as the <a href="#privacy">Privacy</a> part of this page explains.</p>
<h3 id="cgv-litiges">9. Applicable law and disputes</h3>
<p>These terms are governed by French law. If you live in another country, you keep the protection of the mandatory provisions of the law of your country of residence. If a difficulty arises, please write to us first at ${b.mail}: we will look for a solution with you. Failing that, you may bring the matter, as you choose, before the court of the place where you lived when the contract was concluded or before one of the courts having jurisdiction under the French Code of Civil Procedure (Article R631-3 of the French Consumer Code).</p>`,
  privacy: b => `<h2 id="privacy">Privacy</h2>
<p>Data controller: ${b.name}, ${b.mail}. We sell no data and use no advertising tracker.</p>
<ul class="legal-list">
<li><b>Order request and order</b>: name, address, telephone, e-mail and items, to confirm the order, prepare it, ship it and send you the tracking number. The IP address of the connection is recorded with the request, to protect the shop against abuse. A request that is not confirmed is erased after 30 days. The address, telephone and e-mail of the parcel are erased 90 days after it is handed to the carrier (or 90 days after the order if the parcel never left); the rest of the parcel’s record is deleted after 400 days. For an order of €120 or more, the archived copy described below is kept separately.</li>
<li><b>Delivery outside the European Union</b>: to carry the parcel and clear it through customs, the recipient’s name, address and telephone, with the contents and the value of the parcel (CN23 customs declaration and invoice), are passed to La Poste, to the postal operator of the country of destination and to its customs authorities, located outside the European Union; this transfer is necessary for the performance of the contract (GDPR, Article 49(1)(b)).</li>
<li><b>Workshop</b>: the workshop screen sees only the first name, the initial of the surname, the town, the postcode, the country and the fabrics of each order, for 30 days; never the e-mail, the telephone, the street or the payment.</li>
<li><b>Invoices</b>: kept for 10 years, as accounting law requires.</li>
<li><b>Order archive</b>: for an order of €120 or more, delivery included, a copy of the contract (your name, your e-mail, your telephone, the delivery address, the items, the prices, the means of payment and the version of the terms of sale accepted) is kept from the conclusion of the sale until delivery, then for 10 years from delivery, as the French Consumer Code requires (Articles L213-1, D213-1 and D213-2); legal basis: legal obligation (GDPR, Article 6(1)(c)). Only the person in charge of the shop can consult it. A request for erasure does not delete it before the end of this period (GDPR, Article 17(3)(b)); you can obtain a copy of it on request at ${b.mail}. It is deleted at the end of this period.</li>
<li><b>Online payment</b>, when it is offered (${b.means}): on Stripe’s page, which processes the payment data; we never see them and keep only the payment’s reference at Stripe, its amount and the means used (for example “bank card (Apple Pay)”), for the invoice and the accounts. If you choose ${b.wallets}, that service also processes the payment, under its own privacy rules.</li>
<li><b>Advisor</b>: your questions and her answers are kept for 90 days. The answers are written by an artificial intelligence model (Cloudflare Workers AI; as a fallback, Groq or xAI when these services are switched on). Do not put sensitive data in them.</li>
<li><b>Order tracking</b>: the order number and the e-mail you enter are used only to find your parcel.</li>
<li><b>Newsletter and contact form</b>: your e-mail (and your message), with the consent text and its date; every e-mail contains an unsubscribe link.</li>
<li><b>Audience measurement</b>, only with your consent: pages viewed, country, town, type of device and origin, kept for 30 days; totals per town and per day, without any identifier, kept for 400 days.</li>
<li><b>Customer reviews</b>: after an order is delivered, the buyer receives by e-mail, from ${b.email}, a single invitation to review the fabrics ordered (at least one day after the delivery is recorded), then at most one reminder a week later (never after a review); the address is used for these e-mails only, then it is erased. To refuse these invitations, use the link in each e-mail or write to ${b.email}: the refusal also applies to later orders, and only a fingerprint (hash) of the address is kept to respect it. The record of each invitation (the order number, the fabrics ordered, the language of the e-mail, the masked address, its fingerprint and its dates) is kept for one year, then deleted. Published reviews are kept for 3 years.</li>
</ul>
<p>Providers: Cloudflare (website hosting, database, Workers AI), Groq and xAI (the advisor’s fallback answers), Zoho (e-mails, servers in the European Union), Stripe (online payment) and La Poste Colissimo (delivery; outside the European Union, with the postal operator of the country of destination).</p>
<p>You can ask for access to your data, their rectification, their erasure, their portability or the restriction of their processing, or object to it, by writing to ${b.mail}. You can also lodge a complaint with the CNIL, the French data protection authority (cnil.fr).</p>`,
  cookies: b => `<h2 id="cookies">Cookies and trackers</h2>
<p>Strictly necessary local storage, on your device: the basket, the language, the currency, your latest searches, the current conversation with the advisor, your privacy choice, the order form while you fill it in (erased when it is sent), the e-mail address of your last order for “${b.account}” (which you can erase from “${b.account}”) and, during an online payment, a marker of that payment (erased once the payment is confirmed). Audience measurement is active only with your consent, which you can change at any time with the “${b.link}” link at the bottom of every page. No advertising tracker is loaded.</p>`,
};
