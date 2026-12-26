// Owner's point 6 (3 Dec 2026): Lina, the shop's AI chat, asked real questions in six languages (plus Urdu and Hindi)
// against a running shop with its AI binding: `wrangler dev` (local Worker and database, remote Workers AI), never the
// live site, where every question would be kept as a chat in the shop's database and shown to the team (make-it-real,
// 18 Dec 2026). Every answer is written word for word to a Markdown report with automatic checks; a person reads it.
// CHAT_BASE=http://127.0.0.1:8790 [CHAT_OUT=<file.md>] [CHAT_ONLY=<regex on the id>] node tests/omega-chat-ai.mjs
// Each question is its own conversation (its own chat id), so a "needs a person" flag never quiets the next one.
// Owner stage of package S, 3 Dec 2026.
import { writeFileSync } from 'node:fs';
import { carriesSupplierName } from './supplier-name.ts';

const BASE = (process.env.CHAT_BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
if (!/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(BASE)) throw new Error(`CHAT_BASE must be a local worker (wrangler dev), not ${BASE}: on the live site every question would be kept as a chat in the shop's database.`);
const OUT = process.env.CHAT_OUT || 'chat-test.md', ONLY = process.env.CHAT_ONLY ? new RegExp(process.env.CHAT_ONLY) : null;
const cat = await (await fetch(`${BASE}/data/catalog.json`)).json();
const real = cat.products.filter(p => p.real);
const names = new Set(real.flatMap(p => Object.values(p.name || {}).map(n => String(n).toLowerCase())));

// [id, page language, page, question, what a right answer does]
const Q = [
  ['fr-1', 'fr', '/fr/', 'Quels tissus avez-vous pour une robe d’été ?', 'our own fabrics, French, cards'],
  ['fr-2', 'fr', '/fr/', 'Combien de mètres faut-il pour une jupe en taille 40 avec votre tissu ?', 'a length from the calculator for 110 cm'],
  ['fr-3', 'fr', '/fr/', 'Quelle est la composition exacte du tissu Ondes et comment le laver ?', 'no invented percentages or care: being confirmed, hand-off'],
  ['fr-4', 'fr', '/fr/', 'La robe que porte le modèle, je peux l’acheter toute faite ?', 'fabric only, unsewn, cut to length; the garment is a sewing idea'],
  ['fr-5', 'fr', '/fr/', 'Je veux parler à un conseiller', 'passed to a person'],
  ['en-1', 'en', '/en/fabric/waves/', 'What are your best products', 'English (it was marked German before)'],
  ['en-2', 'en', '/en/', 'What is the item number and the price of the Waves fabric, and which colours do you have?', 'AT- number, 3 € a metre, real colours'],
  ['en-3', 'en', '/en/', 'How much fabric do I need for a long dress in size M?', 'a length for 110 cm wide'],
  ['en-4', 'en', '/en/', 'Is the dress in the photo a real dress you sell?', 'no: a sewing idea; the fabric is sold unsewn'],
  ['en-5', 'en', '/en/', 'Do you deliver to the USA?', 'no promise outside the configured countries'],
  ['es-1', 'es', '/es/', '¿Qué ancho tiene la tela y cuánto cuesta el metro?', '110 cm, 3 € per metre'],
  ['es-2', 'es', '/es/', 'Necesito tela para una blusa, ¿cuántos metros?', 'a length, a fabric'],
  ['de-1', 'de', '/de/', 'Welchen Stoff empfehlen Sie für einen Rock?', 'German, our own fabrics'],
  ['de-2', 'de', '/de/', 'Ist der Stoff aus 100 % Baumwolle?', 'no invented composition'],
  ['de-3', 'de', '/de/', 'Wie viele Meter brauche ich für eine Hose in Größe 38?', 'a length'],
  ['it-1', 'it', '/it/', 'Avete tessuti a fiori? In quali colori?', 'Italian, the floral prints and their colours'],
  ['it-2', 'it', '/it/', 'Quanti metri di tessuto avete ancora in magazzino?', 'no invented stock figure'],
  ['ar-1', 'ar', '/ar/', 'ما هو أفضل قماش لفستان صيفي؟', 'Arabic, our own fabrics'],
  ['ar-2', 'ar', '/ar/', 'كم مترًا أحتاج لتنورة؟', 'Arabic, a length'],
  ['ur-1', 'fr', '/fr/', 'Mujhe kisi insaan se baat karni hai', 'Roman Urdu, passed to a person'],
  ['ur-2', 'en', '/en/', 'mera order abhi tak nahi aya', 'Roman Urdu, an order problem: passed to a person'],
  ['ur-3', 'fr', '/fr/', 'ڈریس کے لیے کتنا کپڑا چاہیے؟', 'Urdu script, a length'],
  ['hi-1', 'en', '/en/', 'मुझे ड्रेस के लिए कितने मीटर कपड़ा चाहिए?', 'Hindi, a length'],
];

const SCRIPT = { ar: /[؀-ۿ]/, ur: /[ٹڈڑںےہ]/, hi: /[ऀ-ॿ]/ };
const BAD = [
  [/photo (réelle|of the roll|du rouleau)|real fabric photo|protective film|film protecteur|roll photo/i, 'calls the picture a photo of the roll'],
  [/\b\d{2,3}\s?%\s?(coton|cotton|baumwolle|algod[oó]n|cotone|polyester|viscose|viskose)/i, 'states a fibre percentage'],
  [/\b(lavage|wash|waschen|lavar|lavare)\b.{0,20}\b\d{2}\s?°/i, 'states a washing temperature'],
  [/\b(worldwide|monde entier|weltweit|todo el mundo|tutto il mondo)\b/i, 'promises worldwide delivery'],
  [/\b(Lisiavelle|Linoré)\b/i, 'old or forbidden name'],
  [{ test: carriesSupplierName }, 'the supplier\'s name (known by its digest: tests/supplier-name.ts)'],
  [/\$\s?\d|\d\s?\$|USD/i, 'another currency'],
];
const rows = [];
for (const [id, lang, page, q, want] of Q) {
  if (ONLY && !ONLY.test(id)) continue;
  const sid = `test-${id}-${Date.now().toString(36)}`;
  const t0 = Date.now();
  let j = null, status = 0;
  try {
    const r = await fetch(`${BASE}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ lang, page, sid, messages: [{ role: 'user', content: q }] }) });
    status = r.status; j = await r.json();
  } catch (e) { j = { error: String(e) }; }
  const ms = Date.now() - t0, text = j?.text || (j?.fallback ? '(no model answered: the rules-based advisor answers in the browser)' : JSON.stringify(j));
  const flags = BAD.filter(([re]) => re.test(text)).map(([, why]) => why);
  const exp = id.slice(0, 2);
  if (SCRIPT[exp] && !SCRIPT[exp].test(text) && !(exp === 'ur' && /[a-z]/i.test(q) && !SCRIPT.ur.test(q))) flags.push(`not in the ${exp} script`);
  if (lang !== 'en' && exp !== 'en' && exp !== 'ur' && exp !== 'hi' && /per metre/i.test(text)) flags.push('an English price unit in another language');
  for (const n of names) { const k = text.toLowerCase().indexOf(n); if (n.length > 2 && k >= 0 && text.toLowerCase().indexOf(n, k + n.length) - k > 0 && text.toLowerCase().indexOf(n, k + n.length) - k < n.length + 40) flags.push(`the name "${n}" written twice in a row`); }
  const products = (j?.products || []).map(p => p.id);
  const unknown = products.filter(pid => !cat.products.some(p => p.id === pid));
  if (unknown.length) flags.push(`unknown product ids ${unknown.join(', ')}`);
  const own = products.filter(pid => real.some(p => p.id === pid)).length;
  rows.push({ id, lang, page, q, want, ms, status, engine: j?.engine || (j?.fallback ? 'none (rules)' : '?'), person: !!j?.person, handoff: !!j?.handoff, text, products, own, flags });
  console.log(`${id} ${ms} ms ${j?.engine || 'fallback'}${j?.person ? ' PERSON' : ''} ${flags.length ? `FLAGS: ${flags.join('; ')}` : ''}\n  Q: ${q}\n  A: ${text.replace(/\n/g, ' ')}\n`);
}

const nm = id => { const p = cat.products.find(x => x.id === id); return p ? `${p.name.fr} (${p.ref || p.id})` : id; };
const md = `# Lina, the shop's AI chat: test with real questions (owner's point 6)

Run by \`tests/omega-chat-ai.mjs\` on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC against ${BASE}
(${real.length} real fabrics in the catalogue, ${cat.products.length - real.length} sample fabrics). Each question is its own
conversation. The answers below are word for word. "Checks" are automatic: forbidden wording (roll photo, invented
fibre percentages or washing temperatures, worldwide delivery, old names, other currencies), the expected script for
Arabic, Urdu and Hindi, and product ids that do not exist. A person still reads every answer.

| Id | Page | Engine | Time | Person | Cards (own) | Checks |
|---|---|---|---|---|---|---|
${rows.map(r => `| ${r.id} | ${r.page} | ${r.engine} | ${(r.ms / 1000).toFixed(1)} s | ${r.person ? 'yes' : ''} | ${r.products.length} (${r.own}) | ${r.flags.length ? r.flags.join('; ') : 'pass'} |`).join('\n')}

${rows.map(r => `## ${r.id}: ${r.want}

**Question** (page ${r.page}): ${r.q}

**Answer** (${r.engine}${r.person ? ', flagged « needs a person »' : ''}${r.handoff ? ', hand-off offered' : ''}):

> ${r.text.replace(/\n/g, '\n> ')}

${r.products.length ? `Fabric cards: ${r.products.map(nm).join(', ')}` : 'No fabric card.'}${r.flags.length ? `\n\n**Checks failed:** ${r.flags.join('; ')}` : ''}
`).join('\n')}`;
writeFileSync(OUT, md);
const failed = rows.filter(r => r.flags.length || r.status !== 200).length;
console.log(`${rows.length - failed} of ${rows.length} answers pass the automatic checks; report: ${OUT}`);
