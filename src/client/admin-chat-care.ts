// Reading a visitor's chat the way a careful shop assistant would (owner's point 11, 3 Dec 2026). Pure functions,
// shared by the Worker (src/worker/chat.ts, chat-live.ts) and the back office (admin-chats.ts), so both always agree:
// - replyLang: the language the visitor really wrote in (any script, Roman Urdu and Hindi included); a short or
//   unclear message falls back to the language of the page they were on;
// - needsPerson: does this message ask for, or need, a person of the shop? Direct ("can I talk to someone") or
//   indirect (a problem with an order, a delivery or a payment, a complaint, a return, a large order, a custom
//   request, a call or WhatsApp, an angry tone). The AI model adds its own judgement on the server; these rules are
//   the floor that works when no model answers.
// Pattern from Trendify's concierge (the person-quiet window) and Alrobel's assistant (talk-to-a-person hand-off).

/** While a person of the shop is answering, the AI stays quiet in that conversation for this long after their last message. */
export const QUIET_MS = 15 * 60_000;

export type NeedReason = 'asked' | 'order' | 'delivery' | 'payment' | 'complaint' | 'return' | 'wholesale' | 'custom' | 'call' | 'angry' | 'unanswered' | 'ai';
/** Why a conversation needs a person, in the words the back office shows (French in admin-fr.ts). */
export const NEED_LABEL: Record<NeedReason, string> = {
  asked: 'Asked for a person', order: 'Problem with an order', delivery: 'Problem with a delivery', payment: 'Problem with a payment',
  complaint: 'Complaint', return: 'Return or refund', wholesale: 'Large or wholesale order', custom: 'Custom request',
  call: 'Wants a call or WhatsApp', angry: 'Unhappy tone', unanswered: 'The AI could not answer twice', ai: 'The AI thinks a person should answer',
};
export const NEED_REASONS = Object.keys(NEED_LABEL) as NeedReason[];
export const isNeed = (v: unknown): v is NeedReason => typeof v === 'string' && v in NEED_LABEL;

/** Languages a visitor may write in: the shop's six, then the ones the team meets most. `fr` is the name inside
 * « Répondre en … », `en` inside "Reply in …". */
export const LANG_NAMES: Record<string, { en: string; fr: string }> = {
  fr: { en: 'French', fr: 'français' }, en: { en: 'English', fr: 'anglais' }, es: { en: 'Spanish', fr: 'espagnol' }, de: { en: 'German', fr: 'allemand' },
  it: { en: 'Italian', fr: 'italien' }, ar: { en: 'Arabic', fr: 'arabe' }, ur: { en: 'Urdu', fr: 'ourdou' }, hi: { en: 'Hindi', fr: 'hindi' },
  pt: { en: 'Portuguese', fr: 'portugais' }, nl: { en: 'Dutch', fr: 'néerlandais' }, tr: { en: 'Turkish', fr: 'turc' }, pl: { en: 'Polish', fr: 'polonais' },
  ru: { en: 'Russian', fr: 'russe' }, zh: { en: 'Chinese', fr: 'chinois' }, fa: { en: 'Persian', fr: 'persan' }, he: { en: 'Hebrew', fr: 'hébreu' }, el: { en: 'Greek', fr: 'grec' },
};
export const langName = (code: string, ui: 'fr' | 'en') => LANG_NAMES[code]?.[ui] || code.toUpperCase();
/** "Reply in English" / « Répondre en anglais ». */
export const replyIn = (code: string, ui: 'fr' | 'en') => (ui === 'fr' ? `Répondre en ${langName(code, 'fr')}` : `Reply in ${langName(code, 'en')}`);
/** Languages written right to left. */
export const isRtl = (code: string) => code === 'ar' || code === 'ur' || code === 'fa' || code === 'he';

const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘`´]/g, "'");
const words = (s: string) => strip(s).split(/[^a-z']+/).filter(Boolean);
const set = (s: string) => new Set(s.split(' '));
// everyday words of each language written in Latin letters: the ones a short shop question is made of
const WORDS: Record<string, Set<string>> = {
  en: set("the is are do does you your what which how can could would i my me have has this that these those for with and of to it's it in on please thanks thank hello hi hey best need want looking where when why much many any some there here about fabric fabrics dress skirt price order delivery ship shipping products product colour color buy sell"),
  fr: set("le la les un une des du de est sont vous votre vos je j'ai mon ma mes quel quelle quels quelles comment combien pour avec et ou où ce cette ces que qui quoi dans sur s'il plait merci bonjour bonsoir salut besoin veux voudrais cherche avez-vous avez pouvez peut faire tissu tissus robe jupe prix commande livraison couleur acheter pas ne c'est j'aimerais bien svp"),
  es: set("el la los las un una unos es son usted tu su mi mis que cual cuales como cuanto cuanta cuantos para con y o donde este esta estos por favor gracias hola buenas necesito quiero busco tiene tienen puede pueden tela telas vestido falda precio pedido envio entrega color comprar hay muy del al"),
  de: set("der die das den dem ein eine einen ist sind sie ihr ihre ich mein meine was welche welcher welches wie wieviel viel fur mit und oder wo dieser diese dieses bitte danke hallo guten tag brauche mochte suche haben hat konnen kann stoff stoffe kleid rock preis bestellung lieferung versand farbe kaufen nicht auch noch gibt es wir"),
  it: set("il lo la i gli le un uno una e sono lei tu tuo suo io mio mia che quale quali come quanto quanta quanti per con o dove questo questa questi per favore grazie ciao buongiorno buonasera ho bisogno vorrei cerco avete ha puo potete tessuto tessuti vestito gonna prezzo ordine spedizione consegna colore comprare non anche del della c'e"),
  pt: set("o a os as um uma e sao voce seu sua eu meu minha que qual quais como quanto quanta para com ou onde este esta por favor obrigado obrigada ola bom dia preciso quero procuro tem pode tecido tecidos vestido saia preco pedido envio entrega cor comprar nao tambem do da"),
  nl: set("de het een is zijn u uw jij je ik mijn wat welke hoe hoeveel voor met en of waar deze dit alstublieft dank bedankt hallo goedendag nodig wil zoek heeft hebben kan kunnen stof stoffen jurk rok prijs bestelling levering verzending kleur kopen niet ook"),
  tr: set("bir bu ve ile icin mi mu ne nasil kac nerede var yok merhaba selam tesekkurler lutfen istiyorum ariyorum kumas elbise etek fiyat siparis kargo teslimat renk almak ben sen siz benim"),
  // Roman Urdu and Hindi, the way people type them on a phone
  ur: set("hai hain ho hoon hun kya kia kaise kese kitna kitne kitni kahan kab kyun kyu mujhe mujhay mujhko mera meri mere aap ap apka apki apke tum hum main mein nahi nahin nhi haan han ji bhi aur ya se ko ka ki ke par pe chahiye chahie karna karni karta karti karo kar sakta sakti sakte baat kisi koi kuch yeh ye woh wo is us kapra kapda kapray qeemat keemat dam daam salam assalam walaikum shukriya meharbani bhai behen batao batayein bataiye chahta chahti milega milta bhejo bhej dena lena acha accha theek thik insaan insan"),
};
// a greeting or thank-you on its own is enough to know the language
const STRONG: Record<string, RegExp> = {
  fr: /\b(bonjour|bonsoir|merci|svp|s'il vous plait|est-ce que|je voudrais|j'aimerais)\b/, en: /\b(hello|thanks|thank you|please|good morning|i would like|do you)\b/,
  es: /\b(hola|gracias|por favor|buenos dias|buenas tardes)\b|[¿¡ñ]/, de: /\b(hallo|danke|bitte|guten (tag|morgen|abend))\b|ß/,
  it: /\b(ciao|grazie|buongiorno|buonasera|per favore)\b/, pt: /\b(ola|obrigad[oa]|bom dia|boa tarde)\b|[ãõ]/, nl: /\b(hallo|bedankt|alstublieft|goedendag|dank je)\b/,
  tr: /\b(merhaba|tesekkurler|lutfen)\b|[ğış]/, ur: /\b(assalam|salam alaikum|shukriya|kya hai|kaise|mujhe|chahiye|karni hai|karna hai)\b/,
};
const scriptOf = (s: string): string | null => {
  const n = (re: RegExp) => (s.match(re) || []).length;
  const arab = n(/[؀-ۿݐ-ݿ]/g), deva = n(/[ऀ-ॿ]/g), cyr = n(/[Ѐ-ӿ]/g), han = n(/[一-鿿぀-ヿ]/g), heb = n(/[֐-׿]/g), grk = n(/[Ͱ-Ͽ]/g);
  const latin = n(/[A-Za-zÀ-ɏ]/g), top = Math.max(arab, deva, cyr, han, heb, grk);
  if (!top || top < latin) return null;
  if (top === deva) return 'hi';
  if (top === cyr) return 'ru';
  if (top === han) return 'zh';
  if (top === heb) return 'he';
  if (top === grk) return 'el';
  // Arabic script: Urdu has letters and little words Arabic never uses; Persian has its own
  if (/[ٹڈڑںےھ]/.test(s) || /(?:^|\s)(ہے|ہیں|کیا|میں|مجھے|کو|کی|کا|سے|نہیں|آپ)(?:\s|$|[؟?.,،])/.test(s)) return 'ur';
  if (/[پچژگ]/.test(s) && /(?:^|\s)(است|می|را|این|که|برای)(?:\s|$)/.test(s)) return 'fa';
  return 'ar';
};
/** Points per language for one message: 0 everywhere when nothing can be told. */
function score(text: string): Record<string, number> {
  const out: Record<string, number> = {}, sc = scriptOf(text);
  if (sc) { out[sc] = 6; return out; }
  const flat = strip(text), ws = words(text);
  for (const [l, list] of Object.entries(WORDS)) { let n = 0; for (const w of ws) if (list.has(w)) n++; if (n) out[l] = n; }
  for (const [l, re] of Object.entries(STRONG)) if (re.test(l === 'es' || l === 'de' || l === 'pt' || l === 'tr' ? text.toLowerCase() : flat)) out[l] = (out[l] || 0) + 3;
  if (/[àâçèéêëîïôœùû]/i.test(text) && !/[ñßäöüìò]/i.test(text)) out.fr = (out.fr || 0) + 1;
  if (/[äöü]/i.test(text)) out.de = (out.de || 0) + 1;
  return out;
}
/**
 * The language to answer in: what the visitor wrote, over all their messages (later ones count a little more).
 * When the messages are too short or too mixed to tell (fewer than 2 points, or two languages level), the page's
 * language wins, as a shop assistant would assume.
 */
export function replyLang(texts: string[], pageLang = 'fr'): string {
  const total: Record<string, number> = {};
  texts.forEach((t, i) => { const s = score(String(t || '').slice(0, 800)); for (const [l, n] of Object.entries(s)) total[l] = (total[l] || 0) + n * (1 + i * 0.25); });
  const ranked = Object.entries(total).sort((a, b) => b[1] - a[1]);
  const page = (pageLang || 'fr').slice(0, 2).toLowerCase();
  if (!ranked.length || ranked[0][1] < 2) return page;
  if (ranked[1] && ranked[1][1] >= ranked[0][1] * 0.8) return ranked.slice(0, 2).some(r => r[0] === page) && ranked[1][1] >= ranked[0][1] * 0.95 ? page : ranked[0][0];
  return ranked[0][0];
}

// ---------- does the visitor need a person? ----------
const HUMAN = [
  // English
  /\b(talk|speak|chat|write|get|reach|connect\w*|contact|transfer\w*|put me through)\b.{0,30}\b(human|person|people|someone|somebody|representative|rep|agent|advisor|adviser|staff|team|owner|manager|seller|operator|assistant|employee|support|customer (service|care))\b/,
  /\b(someone|somebody|anyone|anybody|a person|a human|an agent|an advisor)\b.{0,25}\b(talk|speak|chat|contact|call|help me)\b/,
  /\b(real|live|actual) (human|person|agent|people)\b|\b(human|representative|customer (service|care|support)|live agent|live chat|operator)\b|\bnot a (bot|robot|machine)\b|\b(a|any) (person|human) (i can|to|who)\b/,
  // French
  /\b(parler|discuter|ecrire|echanger|joindre|contacter|avoir|passer)\b.{0,30}\b(quelqu'?un|une? (vraie? )?(personne|humaine?|conseill\w+|vendeu\w+|employe\w*|responsable)|l'equipe|le (gerant|patron|responsable|vendeur)|la (gerante|patronne|vendeuse)|service client)\b/,
  /\b(vraie? personne|un humain|une humaine|etre humain|service client|un conseiller|une conseillere|pas (un|a un) (robot|bot)|quelqu'?un de (la boutique|l'equipe|chez vous)|une personne (reelle|de la boutique))\b/,
  // Spanish, German, Italian, Portuguese, Dutch
  /\b(hablar|chatear|contactar|comunicarme)\b.{0,30}\b(alguien|una persona|un humano|un agente|un asesor|una asesora|un representante|el dueno|atencion al cliente)\b|\b(persona real|un humano|atencion al cliente|servicio al cliente)\b/,
  /\b(mit|einen|einem)\b.{0,20}\b(menschen?|mitarbeiter\w*|berater\w*|jemand\w*|person|ansprechpartner\w*|kundenservice|kundendienst)\b.{0,20}\b(sprechen|reden|schreiben|chatten|verbinden)\b|\b(echten? (mensch\w*|person)|kundenservice|kundendienst|kein(en)? (bot|roboter))\b|\b(sprechen|reden)\b.{0,20}\b(menschen?|mitarbeiter\w*|berater\w*|jemand\w*)\b/,
  /\b(parlare|chattare|contattare|scrivere)\b.{0,30}\b(qualcuno|una persona|un umano|un operatore|un'operatrice|un consulente|il titolare|assistenza clienti)\b|\b(persona reale|un operatore|servizio clienti|assistenza clienti)\b/,
  /\b(falar|conversar)\b.{0,30}\b(alguem|uma pessoa|um humano|um atendente|atendimento)\b|\b(pessoa real|atendimento ao cliente)\b|\b(iemand|een (mens|persoon|medewerker)) (spreken|praten)\b|\b(echte? (mens|persoon)|klantenservice)\b/,
  // Roman Urdu and Hindi
  /\b(kisi|kisee|koi)\b.{0,20}\b(insaa?n|banda|bande|aadmi|admi|shakhs|representative|agent|numainda|staff|malik|owner)\b|\b(insaa?n|banda|bande|aadmi|admi|representative|agent|numainda|malik|owner|staff)\b.{0,12}\bse\b.{0,12}\b(baat|bat|rabta|contact)\b|\b(kisi|kisee|koi) se (baat|bat|rabta)\b|\b(baat|bat) kar(a|wa)\w*\b.{0,20}\b(insaa?n|banda|kisi|representative|agent|owner|malik)\b/,
];
const HUMAN_SCRIPT = /(انسان|إنسان|شخص حقيقي|موظف|موظفة|خدمة العملاء|ممثل|مندوب|بشري|أتحدث مع|اتحدث مع|أكلم|اكلم|التحدث (مع|إلى)|نمائندہ|نمائندے|کسی سے بات|بندے سے|بات کرنی|بات کرنا|مالک سے|इंसान|इन्सान|किसी से बात|प्रतिनिधि|व्यक्ति से|बात करनी|बात करना|मालिक से|человек\w*|оператор\w*|живым|人工|真人|客服)/;
const RULES: [NeedReason, RegExp][] = [
  ['payment', /\b(payment|card|paypal)\b.{0,40}\b(fail\w*|declin\w*|refus\w*|error|problem|issue|twice|double|not (work\w*|go\w*))\b|\b(charged|debited|paid)\b.{0,30}\b(twice|double|but|and (no|nothing|still))\b|\b(paiement|carte)\b.{0,40}\b(refus\w*|echou\w*|erreur|probleme|bloque\w*|deux fois)\b|\b(debite\w*|preleve\w*|paye)\b.{0,30}\b(deux fois|mais|sans)\b|\b(pago|tarjeta)\b.{0,40}\b(rechaz\w*|fall\w*|error|problema|dos veces)\b|\b(zahlung|karte)\b.{0,40}\b(fehlgeschlagen|abgelehnt|fehler|problem|doppelt)\b|\b(pagamento|carta)\b.{0,40}\b(rifiutat\w*|fallit\w*|errore|problema|due volte)\b|\b(paise|payment)\b.{0,30}\b(kat gaye|cut|nahi hu[ai]|fail)\b|(مشكلة|خطأ|فشل).{0,20}(الدفع|البطاقة)|(الدفع|البطاقة).{0,20}(مشكلة|خطأ|فشل|مرتين)/],
  ['order', /\b(my|our|an?) order\b.{0,60}\b(not|never|no[tn]?|wrong|missing|late|lost|cancel\w*|change|modify|problem|issue|status|where|track\w*|arriv\w*|receiv\w*|damag\w*)\b|\b(where|track|cancel|change|modify|status)\b.{0,30}\b(my|our|the) order\b|\border (number|no|#)\b|\b(ma|notre|une) commande\b.{0,60}\b(pas|jamais|erreur|mauvais\w*|manqu\w*|retard|perdu\w*|annul\w*|modif\w*|chang\w*|probleme|suivi|ou|arriv\w*|recu\w*|abime\w*)\b|\b(ou en est|suivre|annuler|modifier|changer)\b.{0,30}\b(ma|notre|la) commande\b|\bnumero de commande\b|\b(mi|nuestro|un) pedido\b.{0,60}\b(no|nunca|error|equivocad\w*|falta\w*|retras\w*|perdid\w*|cancel\w*|cambi\w*|problema|donde|lleg\w*|recib\w*)\b|\b(meine|unsere|eine) bestellung\b.{0,60}\b(nicht|nie|falsch\w*|fehl\w*|verspat\w*|verloren|storn\w*|ander\w*|problem|wo|angekommen|erhalten)\b|\b(il mio|il nostro|un) ordine\b.{0,60}\b(non|mai|sbagliat\w*|manca\w*|ritard\w*|pers\w*|annull\w*|modific\w*|problema|dove|arrivat\w*|ricevut\w*)\b|\b(mera|mere|hamara) (order|parcel)\b|\border\b.{0,20}\b(nahi (aya|mila|pohancha)|kahan hai|cancel kar)\b|(طلبي|طلبيتي|الطلبية).{0,40}(لم|ما وصل|أين|اين|إلغاء|الغاء|مشكلة|خطأ|متأخر)|(میرا|میرے|ہمارا) آرڈر|آرڈر.{0,40}(نہیں|کینسل|منسوخ|مسئلہ|غلط|کہاں)|(मेरा|मेरे|हमारा) (ऑर्डर|आर्डर)|(ऑर्डर|आर्डर).{0,40}(नहीं|रद्द|कैंसिल|समस्या|गलत|कहाँ|कहां)/],
  ['delivery', /\b(parcel|package|shipment|delivery)\b.{0,50}\b(not (arriv\w*|receiv\w*|deliver\w*|here)|never|late|lost|missing|damag\w*|stuck|wrong address|problem)\b|\b(haven't|have not|didn't|did not|still not) (received|got)\b|\btracking\b.{0,30}\b(not|no|doesn't|does not|problem|stuck)\b|\b(colis|paquet|livraison)\b.{0,50}\b(pas (arriv\w*|recu\w*|livr\w*)|jamais|retard|perdu\w*|manqu\w*|abime\w*|endommag\w*|bloque\w*|mauvaise adresse|probleme)\b|\b(toujours pas|pas encore|jamais) recu\b|\bsuivi\b.{0,30}\b(pas|aucun|bloque|probleme)\b|\b(paquete|envio|entrega)\b.{0,50}\b(no (lleg\w*|recib\w*)|nunca|retras\w*|perdid\w*|dan\w*|problema)\b|\b(paket|lieferung|sendung)\b.{0,50}\b(nicht (angekommen|erhalten|geliefert)|nie|verspat\w*|verloren|beschadigt|problem)\b|\b(pacco|spedizione|consegna)\b.{0,50}\b(non (arrivat\w*|ricevut\w*)|mai|ritard\w*|pers\w*|danneggiat\w*|problema)\b|\b(parcel|order)\b.{0,20}\b(nahi (aya|mila|pohancha)|late|gum)\b|(الطرد|الشحنة|التوصيل).{0,30}(لم|ما وصل|متأخر|مفقود|تالف|مشكلة)|(پارسل|پیکج|پیکٹ|ڈیلیوری|ڈلیوری|سامان).{0,40}(نہیں|نہ ملا|دیر|لیٹ|گم|خراب|مسئلہ|غلط)|(पार्सल|पैकेज|पैकेट|डिलीवरी|डिलिवरी|सामान).{0,40}(नहीं|देर|लेट|गुम|खराब|समस्या|गलत)/],
  ['return', /\b(refund\w*|money back|send (it|them|this) back|return (it|them|this|my|the|an?)\b|returns?\b.{0,20}\b(policy|how|possible|can)|exchange (it|them|this|my))\b|\b(rembours\w*|retourn\w*|renvoy\w*|retractation|echang\w*)\b|\b(reembols\w*|devolv\w*|devolucion|devolver)\b|\b(ruckgabe|zuruckgeben|zurucksenden|zuruckschicken|ruckerstattung|erstatt\w*|widerruf\w*|umtausch\w*)\b|\b(rimbors\w*|restituir\w*|reso|resi|rendere)\b|\b(wapas|wapis|return kar\w*|paise wapas)\b|(استرجاع|إرجاع|ارجاع|استرداد|استبدال|واپس|वापस|रिफंड)/],
  ['complaint', /\b(complain\w*|unacceptable|scam\w*|fraud\w*|rip.?off|disappoint\w*|terrible|awful|worst|disgust\w*|report you|lawyer|trading standards|chargeback)\b|\b(reclamation|plainte|inadmissible|inacceptable|arnaque\w*|escroquerie|decu\w*|scandaleu\w*|honteu\w*|lamentable|avocat|signaler)\b|\b(queja|reclamo|reclamacion|estafa|inaceptable|decepcionad\w*|fraude|pesim\w*)\b|\b(beschwer\w*|betrug|inakzeptabel|enttauscht|unverschamt|anwalt)\b|\b(reclamo|truffa|inaccettabile|delus\w*|vergogn\w*|avvocato)\b|\b(shikayat|shikaayat|dhoka|dhokha|fraud|bekar service|ghatiya)\b|(شكوى|احتيال|نصب|غير مقبول|خيبة|شکایت|دھوکہ|शिकायत|धोखा)/],
  ['wholesale', /\b(wholesale|bulk|b2b|reseller|resell|trade (price|account)|large (order|quantity)|big order|whole roll|full roll|entire roll|rolls of|for my (shop|store|boutique|brand|business|company|atelier|workshop))\b|\b(grossiste|en gros|prix de gros|revendeu\w*|revendre|professionnel\w*|grande quantite|grosse commande|rouleau entier|rouleaux? complets?|pour (ma|mon|notre) (boutique|magasin|marque|atelier|entreprise|societe))\b|\b(mayorista|al por mayor|revend\w*|gran cantidad|rollo entero|para mi (tienda|marca|negocio|taller))\b|\b(grosshandel|großhandel|wiederverkauf\w*|grosse menge|große menge|ganze rolle|fur (mein|meinen|unser) (geschaft|laden|label|atelier|unternehmen))\b|\b(ingrosso|rivendit\w*|grande quantita|rotolo intero|per (il mio|la mia) (negozio|marchio|laboratorio|azienda))\b|\b(thok|wholesale rate|pura roll|poora roll|dukaan ke liye|dukan ke liye)\b|(بالجملة|جملة|كمية كبيرة|تھوک|थोक)|\b([3-9]\d|\d{3,})\s?(m|metres?|meters?|metros?|metri|mtr|gaz|yards?)\b/],
  ['custom', /\b(custom\w*|bespoke|made to (order|measure)|special (order|request)|my own (design|print|pattern|logo)|print my|personali[sz]ed?)\b|\b(sur mesure|sur-mesure|personnalis\w*|commande speciale|demande speciale|mon propre (motif|dessin|logo|imprime)|imprimer mon)\b|\b(a medida|personalizad\w*|pedido especial|mi propio (diseno|estampado|logo))\b|\b(massanfertigung|maßanfertigung|nach mass|nach maß|sonderanfertigung|individuell\w*|eigenes (design|muster|logo))\b|\b(su misura|personalizzat\w*|ordine speciale|il mio (disegno|logo))\b|\b(apna design|apni marzi|custom banwa\w*)\b|(حسب الطلب|تصميمي|تصميم خاص|طلب خاص)/],
  ['call', /\b(call me|phone me|ring me|call (you|us|back)|phone call|give me a call|your (phone|mobile|telephone|whatsapp|contact) ?(number)?|whats ?app|by phone|on the phone)\b|\b(appel\w*[- ]moi|rappel\w*|me (rappeler|telephoner|joindre)|vous appeler|par telephone|au telephone|votre (numero|telephone|whatsapp)|un numero|whats ?app)\b|\b(llam\w+|por telefono|su (numero|telefono|whatsapp)|whats ?app)\b|\b(anruf\w*|ruckruf|zuruckrufen|telefonisch|ihre (nummer|telefonnummer)|telefonnummer|whats ?app)\b|\b(chiam\w+|richiam\w+|per telefono|il vostro (numero|telefono)|whats ?app)\b|\b(call kar\w*|phone kar\w*|number (de|do|dein|den|dijiye|bata\w*)|whats ?app (number|pe|par))\b|(اتصل|اتصال|هاتف|واتساب|واتس اب|رقمكم|رقم الهاتف|فون نمبر|کال کریں|واٹس ایپ|फोन नंबर|कॉल|व्हाट्सएप)/],
  ['angry', /\b(useless|ridiculous|stupid|idiot\w*|rubbish|garbage|pathetic|waste of (time|money)|fed up|sick of|wtf|bullshit|damn)\b|\b(inutile|ridicule|nul(le)?|n'importe quoi|stupide|debile|marre|ras le bol|honte|foutage|merde)\b|\b(inutil|ridicul\w*|estupid\w*|harto|harta|basura|mierda)\b|\b(nutzlos|lacherlich|dumm|blod|frechheit|sauerei|scheiss\w*|scheiß\w*)\b|\b(inutile|ridicol\w*|stupid\w*|schifo|stufo|stufa|vergogna)\b|\b(bakwas|bekar|bekaar|faltu|pagal)\b/],
];
const loud = (s: string) => (s.match(/!/g) || []).length >= 3 || (s.replace(/[^A-Za-zÀ-ÖØ-Þ]/g, '').length >= 16 && s.replace(/[^A-ZÀ-ÖØ-Þ]/g, '').length / s.replace(/[^A-Za-zÀ-ÖØ-Þ]/g, '').length > 0.8);
/** Why this message needs a person, or null when the AI can go on alone. The direct ask always wins. */
export function needsPerson(text: string): NeedReason | null {
  const raw = String(text || '').slice(0, 1200), flat = ` ${strip(raw)} `;
  if (HUMAN.some(re => re.test(flat)) || HUMAN_SCRIPT.test(raw)) return 'asked';
  for (const [reason, re] of RULES) if (re.test(flat) || re.test(raw.toLowerCase())) return reason;
  // a phone number left in the chat: they expect a call or a message
  if (/(?:\+|00)\d[\d\s().-]{8,}\d|\b0\d(?:[\s.-]?\d{2}){4}\b|\b03\d{2}[\s-]?\d{7}\b/.test(raw)) return 'call';
  if (loud(raw)) return 'angry';
  return null;
}
/** The line the visitor reads while a person of the shop has the conversation: their message is passed on, a person answers here. */
export const PERSON_NOTE: Record<string, string> = {
  fr: 'Votre message est transmis. Une personne de la boutique vous répond ici, dans cette conversation.',
  en: 'Your message has been passed on. A person from the shop is answering you here, in this conversation.',
  es: 'Su mensaje ha sido transmitido. Una persona de la tienda le responde aquí, en esta conversación.',
  de: 'Ihre Nachricht wurde weitergeleitet. Eine Person aus dem Shop antwortet Ihnen hier, in diesem Gespräch.',
  it: 'Il suo messaggio è stato trasmesso. Una persona del negozio le risponde qui, in questa conversazione.',
  ar: 'تم إرسال رسالتك. سيجيبك أحد أفراد المتجر هنا، في هذه المحادثة.',
  ur: 'آپ کا پیغام پہنچا دیا گیا ہے۔ دکان کا ایک فرد آپ کو یہیں، اسی گفتگو میں جواب دے گا۔',
  hi: 'आपका संदेश पहुँचा दिया गया है। दुकान का एक व्यक्ति आपको यहीं, इसी बातचीत में जवाब देगा।',
};
/** What heads a message written by the team, in the visitor's chat. */
export const TEAM_LABEL: Record<string, string> = {
  fr: 'L’équipe Avenue Tissu', en: 'The Avenue Tissu team', es: 'El equipo de Avenue Tissu', de: 'Das Team von Avenue Tissu', it: 'Il team di Avenue Tissu', ar: 'فريق Avenue Tissu', ur: 'Avenue Tissu ٹیم', hi: 'Avenue Tissu टीम',
};
/** Shown once in the visitor's chat when a person of the shop starts answering. */
export const PERSON_HERE: Record<string, string> = {
  fr: 'Une personne de la boutique vous répond.', en: 'A person from the shop is answering you.', es: 'Una persona de la tienda le responde.', de: 'Eine Person aus dem Shop antwortet Ihnen.',
  it: 'Una persona del negozio le risponde.', ar: 'أحد أفراد المتجر يجيبك الآن.', ur: 'دکان کا ایک فرد آپ کو جواب دے رہا ہے۔', hi: 'दुकान का एक व्यक्ति आपको जवाब दे रहा है।',
};
/** The small notice when the team answered while the chat window is closed: the words, then the button. */
export const TEAM_REPLIED: Record<string, [string, string]> = {
  fr: ['La boutique vous a répondu.', 'Lire'], en: ['The shop has answered you.', 'Read'], es: ['La tienda le ha respondido.', 'Leer'], de: ['Der Shop hat Ihnen geantwortet.', 'Lesen'],
  it: ['Il negozio le ha risposto.', 'Leggi'], ar: ['لقد أجابك المتجر.', 'اقرأ'], ur: ['دکان نے آپ کو جواب دیا ہے۔', 'پڑھیں'], hi: ['दुकान ने आपको जवाब दिया है।', 'पढ़ें'],
};
/** Phone, tablet or computer, from the browser's own description (no fingerprint, nothing else kept). Instagram on an
 *  Android phone names Android a second time after « Mobile », so the whole text is searched for it. */
export const deviceOf = (ua: string) => /ipad|tablet/i.test(ua) || (/android/i.test(ua) && !/mobi/i.test(ua)) ? 'tablet' : /mobi|iphone|android/i.test(ua) ? 'phone' : ua ? 'computer' : '';
