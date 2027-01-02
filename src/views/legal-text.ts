// The real terms of sale, privacy and cookie texts of the legal page (make-it-real, 18 Dec 2026), in place of the draft and
// its « brouillon » badge. French is the binding text; the other five languages show a translation of it (legal-i18n.ts,
// terms v4 of 22 Dec 2026), which says at its top, in its own language, that only this French text is binding.
// Every fact here is one the shop already states or the code enforces, never a new one:
// - whole metres, 1 m to the owners' longest cut (core/cut.ts), pieces as their page says; prices in euros TTC;
// - an order request with nothing charged, confirmed on WhatsApp or by phone, expired after 30 days (worker/stripe.ts
//   REQUEST_DAYS); online payment on Stripe's page, by the means config/payment-means.ts lists (exactly those Stripe's
//   page offers), when the checkout offers it; no PayPal (Owner, 22 Dec 2026), no currency note (owner, 20 Dec 2026);
// - delivery outside the EU (owner, 20-22 Dec 2026; config/markets.ts `export`): Colissimo International to the home, an
//   export without French VAT (art. 262 I du CGI), customs papers with the parcel, duties and local taxes paid by the
//   buyer on delivery (the checkout says so, co.duties);
// - Colissimo, the delivery countries and their delays (config/markets.ts, as the checkout shows them), the free-delivery
//   rule as the basket applies it (the delivery settings baked into this build, rewritten by the Worker from the live
//   settings when the owner changes them in Admin › Delivery: worker/live-page.ts), the tracking e-mail (ship-notice.ts);
// - the steps of an order and how to correct an input error before sending it (the basket and the checkout as they work),
//   the contract's language (Code civil art. 1127-1);
// - withdrawal: cut fabric « en principe exclu » (L221-28, 3°), as the fabric pages and the help page already say; pieces
//   keep their 14 days, with the official model form (annex to R221-1), addressed to the shop's e-mail;
// - the legal guarantees, with the box the law requires (annex to D211-2, part A, word for word from Légifrance);
// - retention periods as the code applies them (workshop.ts ORDER_DAYS, delivery.ts purge, visits.ts, reviews.ts, chat.ts,
//   order-archive.ts: orders of 120 € or more are archived until 10 years after delivery, L213-1, D213-1 and D213-2).
// Left out until the owners decide, never filled with a placeholder: the consumer mediator (L612-1), who pays the return
// postage of a piece, the seller's identity rows (owner, 18 Dec 2026: contact details only), the geographic address the
// model withdrawal form asks for (it names the shop and its e-mail until then) and how long newsletter and contact-form
// leads are kept; and the means of payment of an order request (L111-1).
import type { Lang } from '../core/types.ts';
import type { ShopDelivery } from '../core/atelier.ts';
import { BRAND } from '../config/brand.ts';
import { seller } from '../config/legal.ts';
import { MARKETS } from '../config/markets.ts';
import { payMeans, payWallets } from '../config/payment-means.ts';
import { maxCutCm } from '../core/cut.ts';
import { DEFAULT_DELIVERY } from '../core/shipping.ts';

/** The version of the terms below: change it with the text (tests/terms-version.test.ts pins each version to its text). */
export const CGV_VERSION = '22 décembre 2026 (v4)';
/** The day of that version (YYYY-MM-DD), which the translations write in their own language (legal-i18n.ts). */
export const CGV_DATE = '2026-12-22';
/** The sections the terms must always have (tests/make-it-real.test.ts checks each one). */
export const CGV_SECTIONS = ['cgv-champ', 'cgv-articles', 'cgv-prix', 'cgv-commande', 'cgv-livraison', 'cgv-retractation', 'cgv-formulaire', 'cgv-garanties', 'cgv-donnees', 'cgv-litiges'] as const;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const mail = () => `<a href="mailto:${esc(BRAND.email)}">${esc(BRAND.email)}</a>`;
const contact = () => `${mail()}${BRAND.phone ? `, ${esc(BRAND.phone)}` : ''}`;
const euros = (minor: number) => `${(minor / 100).toFixed(minor % 100 ? 2 : 0).replace('.', ',')} €`;
const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs[xs.length - 1]}`;

/** The delivery countries and their delays in working days, grouped as the checkout shows them (config/markets.ts). */
function delays(): string {
  const groups = new Map<string, string[]>();
  for (const m of MARKETS.filter(x => x.active)) {
    const d = (m.methods.find(x => x.id === 'home') || m.methods[0])?.days;
    if (!d) continue;
    const k = `${d[0]} à ${d[1]}`;
    groups.set(k, [...(groups.get(k) || []), m.name.fr]);
  }
  return [...groups].map(([k, names]) => `${list(names)} : ${k} jours ouvrés`).join(' ; ');
}
/** The countries outside the EU we deliver to (config/markets.ts `export`), in French. */
export const exportCountries = (l: 'fr' | 'en' | 'es' = 'fr') => MARKETS.filter(m => m.active && m.export).map(m => m.name[l]);
/** The free-delivery rule exactly as the basket applies it (core/shipping.ts FreeRule), or nothing when it is off. */
export function freeLine(d: ShopDelivery | undefined): string {
  const f = (d || DEFAULT_DELIVERY).settings.free;
  if (!f?.on || !(f.thresholdMinor > 0) || !f.countries?.length) return '';
  const where = list(f.countries.map(c => MARKETS.find(m => m.country === c)?.name.fr || c));
  const how = f.services?.length && f.services.length < 3 ? ` (${list(f.services.map(s => s === 'relay' ? 'en point relais' : s === 'home' ? 'à domicile' : 'à domicile contre signature'))})` : '';
  // never « prix normal » here: while a fabric sells at the Christmas price no text may call another price normal
  // (CHRISTMAS_PRICE.md §3), and these terms are built before the season is known
  return f.rule === 'all-full-price'
    ? ` La livraison${how} est offerte en ${where} dès ${euros(f.thresholdMinor)} d’achat, si aucun article de la commande n’est en promotion.`
    : ` La livraison${how} est offerte en ${where} dès ${euros(f.thresholdMinor)} d’articles hors promotion : les articles en promotion ne comptent pas dans ce montant.`;
}

export type LegalCtx = { lang: Lang; shop?: { maxMetres?: number }; delivery?: ShopDelivery };

/** The longest cut per colour in metres, as the shop's settings set it (core/cut.ts): written in the terms (art. 2,
 * <span data-cgv-max>), baked at each deploy and rewritten from the owner's live settings by worker/live-page.ts. */
export const maxMetresText = (maxMetres?: number) => String(maxCutCm(maxMetres) / 100);
/** Conditions générales de vente, in French (the binding text). */
export function cgvHtml(c: LegalCtx): string {
  return `<h2 id="cgv">Conditions générales de vente</h2>
<p class="cgv-version">Version du ${CGV_VERSION}. Une commande est régie par les conditions en ligne au moment où elle est passée.</p>
<h3 id="cgv-champ">1. Champ d’application et vendeur</h3>
<p>Ces conditions s’appliquent aux ventes conclues sur le site ${esc(BRAND.siteUrl.replace(/^https?:\/\//, ''))} entre ${esc(seller('fr'))} (« nous ») et toute personne qui achète pour un usage personnel (« vous »). Contact : ${contact()}.</p>
<h3 id="cgv-articles">2. Articles</h3>
<p>Les tissus sont vendus au mètre, par mètres entiers, de 1 m à <span data-cgv-max>${maxMetresText(c.shop?.maxMetres)}</span> m par coloris dans la limite de la longueur disponible, coupés à la longueur que vous choisissez. Lorsqu’un article est vendu à la pièce, sa fiche l’indique. Les caractéristiques essentielles de chaque article figurent sur sa fiche ; les couleurs peuvent légèrement varier d’un écran à l’autre. Les photos de vêtements sont des idées de couture : seul le tissu est vendu.</p>
<h3 id="cgv-prix">3. Prix</h3>
<p>Les prix sont indiqués en euros, toutes taxes comprises, au mètre ou à la pièce. Les frais de livraison s’ajoutent ; ils sont affichés avant la validation de la commande. Le prix applicable est celui affiché au moment de la commande.</p>
<p id="cgv-export">Pour une livraison hors de l’Union européenne, vous payez le même prix ; la vente est une exportation, exonérée de TVA française (article 262 I du Code général des impôts), et la facture l’indique. Les droits de douane, la TVA ou les taxes d’importation et les frais de dédouanement éventuellement dus dans le pays de destination ne sont pas compris dans le prix ni dans les frais de livraison : ils sont à votre charge et peuvent vous être demandés à la livraison.</p>
<h3 id="cgv-commande">4. Commande et paiement</h3>
<p>Pour commander, vous ajoutez au panier les articles choisis, puis vous ouvrez la page de commande : vous y indiquez vos coordonnées et l’adresse de livraison, vous choisissez le mode de livraison et vous vérifiez le récapitulatif (articles, frais de livraison, montant total). Avant l’envoi, vous pouvez corriger chaque information : modifier la longueur ou la quantité d’un article, ou le retirer, dans le panier ; changer vos coordonnées ou le mode de livraison sur la page de commande. La commande est envoyée par le bouton final : demande de commande, ou paiement en ligne sur la page de Stripe lorsqu’il est proposé ; son numéro s’affiche ensuite à l’écran. Le contrat est conclu en français.</p>
<p>Lorsque le paiement en ligne n’est pas proposé, vous envoyez une demande de commande : rien n’est débité à ce moment. Nous vous contactons sur WhatsApp ou par téléphone pour confirmer avec vous les articles, le montant total et le moyen de paiement. Une demande qui n’a pas été confirmée dans les 30 jours est annulée.</p>
<p>Lorsque le paiement en ligne est proposé, vous payez sur la page de paiement sécurisée de notre prestataire Stripe, par ${payMeans('fr')} ; nous ne voyons jamais les données de votre carte.</p>
<p>Dans les deux cas, la vente est conclue à la réception du paiement, et votre commande est alors préparée.</p>
<p id="cgv-archivage">Lorsque le montant total de la commande atteint 120 € TTC, frais de livraison compris, nous conservons un exemplaire du contrat (articles, prix, frais de livraison, montant total, coordonnées et adresse de livraison, moyen de paiement et version des présentes conditions acceptée) de la conclusion de la vente jusqu’à la livraison, puis pendant 10 ans à compter de la livraison (articles L213-1, D213-1 et D213-2 du Code de la consommation). Pendant toute cette durée, vous pouvez en obtenir une copie sur simple demande à ${mail()}.</p>
<h3 id="cgv-livraison">5. Livraison</h3>
<p>Nous livrons par Colissimo (La Poste), à domicile ou en point relais selon les options proposées pour votre pays, dans les pays proposés lors de la commande. Les frais dépendent du poids du colis, du pays et du mode de livraison choisi ; ils sont affichés dans le panier et avant la validation de la commande.<span data-cgv-free>${freeLine(c.delivery)}</span> Délais indicatifs, affichés pour chaque mode de livraison avant la validation : ${delays()}.</p>
<p>Hors de l’Union européenne (${list(exportCountries())}), nous livrons à domicile par Colissimo International. Le colis voyage avec une déclaration en douane (CN23) et sa facture ; le contrôle douanier du pays de destination peut allonger le délai. Les droits et taxes d’importation de ce pays sont à votre charge (article 3).</p>
<p>Sauf date convenue avec vous, la livraison a lieu au plus tard 30 jours après la conclusion de la vente (article L216-1 du Code de la consommation). Quand le colis est remis au transporteur, nous vous envoyons par e-mail son numéro de suivi. Le colis voyage à nos risques jusqu’à sa réception.</p>
<h3 id="cgv-retractation">6. Droit de rétractation</h3>
<p>Les tissus coupés à la longueur que vous choisissez sont confectionnés selon vos spécifications : ils sont en principe exclus du droit de rétractation (article L221-28, 3° du Code de la consommation).</p>
<p>Pour un article vendu à la pièce, qui n’est pas coupé à votre demande, vous disposez de 14 jours à compter de sa réception pour vous rétracter sans avoir à vous justifier : écrivez-nous à ${mail()}, par exemple avec le formulaire ci-dessous, puis renvoyez l’article dans les 14 jours suivant votre message, à l’adresse que nous vous indiquons en réponse. Nous vous remboursons toutes les sommes versées, frais de livraison standard compris, au plus tard 14 jours après votre message, par le moyen de paiement que vous avez utilisé. Nous pouvons différer le remboursement jusqu’à la récupération de l’article ou jusqu’à ce que vous nous ayez fourni une preuve de son expédition, la date retenue étant celle du premier de ces faits.</p>
<h4 id="cgv-formulaire">Modèle de formulaire de rétractation</h4>
<div class="cgv-form"><p>(Veuillez compléter et renvoyer le présent formulaire uniquement si vous souhaitez vous rétracter du contrat.)</p>
<p>A l'attention de ${esc(BRAND.tradeName)}, ${esc(BRAND.email)} :</p>
<p>Je/nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien (*)/pour la prestation de services (*) ci-dessous :</p>
<p>Commandé le (*)/reçu le (*) :</p><p>Nom du (des) consommateur(s) :</p><p>Adresse du (des) consommateur(s) :</p>
<p>Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur papier) :</p><p>Date :</p>
<p>(*) Rayez la mention inutile.</p></div>
<h3 id="cgv-garanties">7. Garanties légales</h3>
<p>Vous bénéficiez de la garantie légale de conformité (articles L217-3 et suivants du Code de la consommation) et de la garantie légale des vices cachés (articles 1641 et suivants du Code civil). Tissu défectueux ou erreur de commande : écrivez-nous à ${mail()} avec une photo.</p>
<div class="cgv-box" role="note"><p>Le consommateur dispose d'un délai de deux ans à compter de la délivrance du bien pour obtenir la mise en œuvre de la garantie légale de conformité en cas d'apparition d'un défaut de conformité. Durant ce délai, le consommateur n'est tenu d'établir que l'existence du défaut de conformité et non la date d'apparition de celui-ci.</p>
<p>Lorsque le contrat de vente du bien prévoit la fourniture d'un contenu numérique ou d'un service numérique de manière continue pendant une durée supérieure à deux ans, la garantie légale est applicable à ce contenu numérique ou ce service numérique tout au long de la période de fourniture prévue. Durant ce délai, le consommateur n'est tenu d'établir que l'existence du défaut de conformité affectant le contenu numérique ou le service numérique et non la date d'apparition de celui-ci.</p>
<p>La garantie légale de conformité emporte obligation pour le professionnel, le cas échéant, de fournir toutes les mises à jour nécessaires au maintien de la conformité du bien.</p>
<p>La garantie légale de conformité donne au consommateur droit à la réparation ou au remplacement du bien dans un délai de trente jours suivant sa demande, sans frais et sans inconvénient majeur pour lui.</p>
<p>Si le bien est réparé dans le cadre de la garantie légale de conformité, le consommateur bénéficie d'une extension de six mois de la garantie initiale.</p>
<p>Si le consommateur demande la réparation du bien, mais que le vendeur impose le remplacement, la garantie légale de conformité est renouvelée pour une période de deux ans à compter de la date de remplacement du bien.</p>
<p>Le consommateur peut obtenir une réduction du prix d'achat en conservant le bien ou mettre fin au contrat en se faisant rembourser intégralement contre restitution du bien, si :</p>
<p>1° Le professionnel refuse de réparer ou de remplacer le bien ;</p>
<p>2° La réparation ou le remplacement du bien intervient après un délai de trente jours ;</p>
<p>3° La réparation ou le remplacement du bien occasionne un inconvénient majeur pour le consommateur, notamment lorsque le consommateur supporte définitivement les frais de reprise ou d'enlèvement du bien non conforme, ou s'il supporte les frais d'installation du bien réparé ou de remplacement ;</p>
<p>4° La non-conformité du bien persiste en dépit de la tentative de mise en conformité du vendeur restée infructueuse.</p>
<p>Le consommateur a également droit à une réduction du prix du bien ou à la résolution du contrat lorsque le défaut de conformité est si grave qu'il justifie que la réduction du prix ou la résolution du contrat soit immédiate. Le consommateur n'est alors pas tenu de demander la réparation ou le remplacement du bien au préalable.</p>
<p>Le consommateur n'a pas droit à la résolution de la vente si le défaut de conformité est mineur.</p>
<p>Toute période d'immobilisation du bien en vue de sa réparation ou de son remplacement suspend la garantie qui restait à courir jusqu'à la délivrance du bien remis en état.</p>
<p>Les droits mentionnés ci-dessus résultent de l'application des articles L. 217-1 à L. 217-32 du code de la consommation.</p>
<p>Le vendeur qui fait obstacle de mauvaise foi à la mise en œuvre de la garantie légale de conformité encourt une amende civile d'un montant maximal de 300 000 euros, qui peut être porté jusqu'à 10 % du chiffre d'affaires moyen annuel (article L. 241-5 du code de la consommation).</p>
<p>Le consommateur bénéficie également de la garantie légale des vices cachés en application des articles 1641 à 1649 du code civil, pendant une durée de deux ans à compter de la découverte du défaut. Cette garantie donne droit à une réduction de prix si le bien est conservé ou à un remboursement intégral contre restitution du bien.</p></div>
<h3 id="cgv-donnees">8. Données personnelles</h3>
<p>Les données nécessaires à votre commande sont traitées comme l’explique la partie <a href="#privacy">Confidentialité</a> de cette page.</p>
<h3 id="cgv-litiges">9. Droit applicable et litiges</h3>
<p>Ces conditions sont soumises au droit français. Si vous résidez dans un autre pays, vous gardez la protection des dispositions impératives de la loi de votre pays de résidence. En cas de difficulté, écrivez-nous d’abord à ${mail()} : nous chercherons une solution avec vous. À défaut, vous pouvez saisir, à votre choix, la juridiction du lieu où vous demeuriez au moment de la conclusion du contrat ou l’une des juridictions compétentes selon le Code de procédure civile (article R631-3 du Code de la consommation).</p>`;
}

/** Confidentialité: one line per real data flow, with the retention the code applies. */
export function privacyHtml(): string {
  return `<h2 id="privacy">Confidentialité</h2>
<p>Responsable du traitement : ${esc(BRAND.tradeName)}, ${mail()}. Nous ne vendons aucune donnée.</p>
<ul class="legal-list">
<li><b>Demande de commande et commande</b> : nom, adresse, téléphone, e-mail et articles, pour confirmer la commande, la préparer, l’expédier et vous envoyer le numéro de suivi. L’adresse IP de la connexion est enregistrée avec la demande, pour protéger la boutique contre les abus. Une demande non confirmée est effacée après 30 jours. L’adresse, le téléphone et l’e-mail du colis sont effacés 90 jours après sa remise au transporteur (ou 90 jours après la commande si le colis n’est jamais parti) ; le reste de la ligne du colis est supprimé après 400 jours. Pour une commande de 120 € ou plus, l’exemplaire archivé décrit ci-dessous est conservé à part.</li>
<li><b>Livraison hors de l’Union européenne</b> : pour acheminer et dédouaner le colis, le nom, l’adresse et le téléphone du destinataire, avec le contenu et la valeur du colis (déclaration en douane CN23 et facture), sont transmis à La Poste, à l’opérateur postal du pays de destination et à ses autorités douanières, situés hors de l’Union européenne ; ce transfert est nécessaire à l’exécution du contrat (RGPD, article 49, paragraphe 1, b).</li>
<li><b>Atelier</b> : l’écran de l’atelier ne voit que le prénom, l’initiale du nom, la ville, le code postal, le pays et les tissus de chaque commande, pendant 30 jours ; jamais l’e-mail, le téléphone, la rue ni le paiement.</li>
<li><b>Factures</b> : conservées 10 ans, comme l’exige la loi comptable.</li>
<li><b>Archivage des commandes</b> : pour une commande de 120 € ou plus, frais de livraison compris, un exemplaire du contrat (votre nom, votre e-mail, votre téléphone, l’adresse de livraison, les articles, les prix, le moyen de paiement et la version des conditions de vente acceptée) est conservé de la conclusion de la vente jusqu’à la livraison, puis pendant 10 ans à compter de la livraison, comme l’exige le Code de la consommation (articles L213-1, D213-1 et D213-2) ; base légale : obligation légale (RGPD, article 6, paragraphe 1, c). Seul le responsable de la boutique peut le consulter. Une demande d’effacement ne le supprime pas avant la fin de cette durée (RGPD, article 17, paragraphe 3, b) ; vous pouvez en obtenir une copie sur demande à ${mail()}. Il est supprimé à la fin de cette durée.</li>
<li><b>Paiement en ligne</b>, lorsqu’il est proposé (${payMeans('fr')}) : sur la page de Stripe, qui traite les données de paiement ; nous ne les voyons jamais et gardons seulement la référence du paiement chez Stripe, son montant et le moyen utilisé (par exemple « carte bancaire (Apple Pay) »), pour la facture et la comptabilité. Si vous choisissez ${payWallets('fr')}, ce service traite aussi le paiement, selon ses propres règles de confidentialité.</li>
<li><b>Conseillère</b> : vos questions et ses réponses sont conservées 90 jours. Les réponses sont écrites par un modèle d’intelligence artificielle (Cloudflare Workers AI ; en secours, Groq ou xAI lorsque ces services sont activés). N’y mettez pas de données sensibles. L’équipe de la boutique peut lire ces conversations et en reçoit le texte par notification sur ses téléphones, adresses e-mail et numéros de téléphone masqués, pour vous répondre si besoin.</li>
<li><b>Suivi de commande</b> : le numéro de commande et l’e-mail que vous saisissez servent seulement à retrouver votre colis.</li>
<li><b>Lettre d’information et formulaire de contact</b> : votre e-mail (et votre message), avec le texte de consentement et sa date ; chaque e-mail contient un lien de désinscription.</li>
<li><b>Mesure d’audience</b>, seulement avec votre accord : pages vues, pays, ville, type d’appareil et provenance, conservés 30 jours ; des totaux par ville et par jour, sans identifiant, conservés 400 jours.</li>
<li><b>Alertes de visite</b> : quand quelqu’un ouvre la boutique, l’équipe peut recevoir sur ses téléphones une notification avec le pays, la région et la ville approximatifs de la connexion (déduits de l’adresse IP par Cloudflare, notre hébergeur), le type d’appareil, le site d’où vient la visite et la première page ouverte. Elle ne contient ni l’adresse IP, ni un identifiant, ni un nom, et notre site ne garde aucune trace de la visite à cette fin. Pour n’envoyer qu’une notification par visite, l’adresse IP et le navigateur sont comparés en mémoire pendant 30 minutes, sans être enregistrés. Ces notifications sont chiffrées avant de passer par le service de notification du navigateur de l’équipe (Apple, Google, Mozilla ou Microsoft). Base légale : notre intérêt légitime à suivre l’activité de la boutique (RGPD, article 6, paragraphe 1, f). Pour vous y opposer, activez dans votre navigateur le signal « Global Privacy Control » (GPC) ou « Ne pas me suivre » (DNT) : votre visite n’envoie alors aucune notification ; vous pouvez aussi nous écrire à ${mail()}.</li>
<li><b>Statistiques de visite de Cloudflare</b> (Cloudflare Web Analytics) : une mesure d’audience sans cookie, qui compte les pages vues et mesure la vitesse de chargement des pages. Elle n’enregistre rien sur votre appareil et, selon Cloudflare, ne collecte pas vos données personnelles et ne vous suit pas d’un site à l’autre.</li>
<li><b>Mesure de nos publicités Facebook et Instagram</b>, seulement avec votre accord (catégorie « Publicités » du bandeau des cookies). Destinataire : Meta Platforms Ireland Ltd. Finalité : mesurer et améliorer nos publicités sur Facebook et Instagram. Données : les pages et les tissus consultés, l’ajout au panier, le début de la commande et l’achat (sa référence, son montant, les numéros des tissus et le nombre d’articles), envoyés par le Meta Pixel depuis votre navigateur, sous forme de simples requêtes que la boutique compose elle-même (aucun script de Meta ne s’exécute sur nos pages et rien de ce que vous tapez dans un formulaire n’est envoyé), avec l’adresse de la page, votre adresse IP, votre navigateur et les cookies de Meta ; pour un achat, notre serveur envoie aussi l’achat à Meta (API Conversions) avec vos coordonnées (e-mail, téléphone, prénom, nom, ville, code postal et pays), hachées (SHA-256) avant l’envoi, ainsi que l’adresse IP et le navigateur de la commande. La boutique efface ces éléments dès l’envoi, et au plus tard 31 jours après la commande si elle n’est jamais payée. Base légale : votre consentement (RGPD, article 6, paragraphe 1, a). Pour l’achat envoyé par notre serveur, c’est votre choix au moment de la commande qui compte. Vous pouvez le retirer à tout moment avec le lien « ${esc(CONSENT_LINK_FR)} » en bas de chaque page : le Pixel ne se charge plus. Pour la collecte de ces données sur notre site et leur transmission à Meta, ${esc(BRAND.tradeName)} et Meta Platforms Ireland Ltd sont responsables conjoints (addendum de Meta sur la responsabilité conjointe) ; l’usage que Meta en fait ensuite est décrit dans sa politique de confidentialité : <a href="https://www.facebook.com/privacy/policy/" rel="noopener" dir="ltr">facebook.com/privacy/policy</a>. Meta peut traiter ces données aux États-Unis, dans le cadre du Data Privacy Framework UE-États-Unis.</li>
<li><b>Avis clients</b> : après la livraison d’une commande, l’acheteur reçoit par e-mail, de ${esc(BRAND.email)}, une seule invitation à donner un avis sur les tissus commandés (au moins un jour après l’enregistrement de la livraison ; si aucune livraison n’est enregistrée, quelques jours après l’expédition), puis au plus un rappel une semaine plus tard (jamais après un avis) ; l’adresse sert à ces envois seulement, puis elle est effacée. Pour refuser ces invitations, utilisez le lien présent dans chaque e-mail ou écrivez à ${esc(BRAND.email)} : le refus vaut aussi pour les commandes suivantes, et seule une empreinte (hachage) de l’adresse est gardée pour le respecter. La trace de chaque invitation (le numéro de la commande, les tissus commandés, la langue de l’e-mail, l’adresse masquée, son empreinte et ses dates) est conservée un an, puis supprimée. Les avis publiés sont conservés 3 ans. Un avis publié écrit dans une autre langue que la page peut être traduit automatiquement par un service d’intelligence artificielle : seul son texte (et la réponse de la boutique) lui est transmis, jamais le nom ; la traduction est signalée comme telle et l’original reste accessible.</li>
</ul>
<p>Prestataires : Cloudflare (hébergement du site, base de données, Workers AI), Groq et xAI (réponses de secours de la conseillère), Zoho (e-mails, serveurs dans l’Union européenne), Stripe (paiement en ligne), Meta Platforms Ireland Ltd (mesure de nos publicités, seulement avec votre accord) et La Poste Colissimo (livraison ; hors de l’Union européenne, avec l’opérateur postal du pays de destination).</p>
<p>Vous pouvez demander l’accès à vos données, leur rectification, leur effacement, leur portabilité, la limitation de leur traitement ou vous y opposer, en écrivant à ${mail()}. Vous pouvez aussi adresser une réclamation à la CNIL (cnil.fr).</p>`;
}

/** The footer's consent link as the French footer names it (i18n/fr.ts 'foot.cookies'; tests/make-it-real.test.ts checks it). */
export const CONSENT_LINK_FR = 'Préférences cookies';
/** Cookies et traceurs: what this browser keeps, and the one measurement that waits for consent. `local`: the same link as
 * the page's own footer names it, shown beside the French name on the other languages' pages. */
export function cookiesHtml(local = CONSENT_LINK_FR): string {
  const link = `« ${CONSENT_LINK_FR} »${local && local !== CONSENT_LINK_FR ? ` (${esc(local)})` : ''}`;
  return `<h2 id="cookies">Cookies et traceurs</h2>
<p>Stockage local strictement nécessaire, sur votre appareil : le panier, la langue, la devise, vos dernières recherches, la conversation en cours avec la conseillère, votre choix de confidentialité, le formulaire de commande en cours de saisie (effacé à son envoi), l’adresse e-mail de votre dernière commande pour « Mon compte » (que vous pouvez effacer depuis « Mon compte ») et, pendant un paiement en ligne, un repère de ce paiement (effacé une fois le paiement confirmé). La mesure d’audience n’est active qu’avec votre accord, que vous pouvez changer à tout moment avec le lien ${link} en bas de chaque page. Les statistiques de visite de Cloudflare n’enregistrent rien sur votre appareil. Avec votre accord seulement (catégorie « Publicités »), le Meta Pixel de Meta Platforms Ireland Ltd est chargé une fois la page affichée et dépose les cookies de Meta (_fbp et, si vous arrivez d’une publicité, _fbc ; chacun conservé 90 jours), pour mesurer nos publicités Facebook et Instagram (voir <a href="#privacy">Confidentialité</a>) ; il n’est jamais chargé avant votre accord ni après un refus, et le retrait de votre accord efface ces deux cookies.</p>`;
}
