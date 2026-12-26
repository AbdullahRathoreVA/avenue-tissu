// Admin AI chats (owner's point 11, 3 Dec 2026): the language a visitor really wrote in, who needs a person (any
// language, direct or indirect), every answer saved whichever engine wrote it, a staff reply that reaches the
// visitor's open chat and keeps the AI quiet for 15 minutes. The Worker runs here on an in-memory database with a
// THROWAWAY owner key made in this file (never .dev.vars).
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { replyLang, needsPerson, replyIn, deviceOf, QUIET_MS, NEED_LABEL, PERSON_NOTE, type NeedReason } from '../src/client/admin-chat-care.ts';
import { d1 } from '../scripts/d1-local.ts';
import worker from '../src/worker/index.ts';

test('reply language: what the visitor wrote, in any script; short or unclear messages take the page language', () => {
  const cases: [string[], string, string][] = [
    // the owner's example: a plain English question on an English page was marked DE
    [['What are your best products'], 'en', 'en'],
    [['What are your best products'], 'de', 'en'],
    [['Bonjour, je cherche un tissu fleuri pour une robe d’été'], 'en', 'fr'],
    [['Hola, ¿cuántos metros necesito para una falda?'], 'fr', 'es'],
    [['Hallo, ich suche einen Stoff für ein Kleid. Wie viel brauche ich?'], 'fr', 'de'],
    [['Buongiorno, vorrei un tessuto per una gonna, quanto costa la spedizione?'], 'fr', 'it'],
    [['مرحبا، أريد قماشا لفستان صيفي'], 'fr', 'ar'],
    [['السلام علیکم، مجھے کپڑا چاہیے، قیمت کیا ہے؟'], 'en', 'ur'],
    [['mujhe ek dress ke liye kapra chahiye, kitne meter lagega?'], 'en', 'ur'],
    [['kisi insaan se baat karni hai'], 'fr', 'ur'],
    [['नमस्ते, मुझे ड्रेस के लिए कपड़ा चाहिए'], 'en', 'hi'],
    [['Olá, preciso de um tecido para um vestido, quanto custa?'], 'fr', 'pt'],
    [['Привет, сколько стоит доставка?'], 'fr', 'ru'],
    // too short to tell: the page decides
    [['ok'], 'de', 'de'], [['👍'], 'it', 'it'], [['3 m'], 'es', 'es'], [['Waves'], 'en', 'en'], [['?'], 'ar', 'ar'],
    // a whole conversation: the language of most of it, later messages counting a little more
    [['hello', 'je voudrais savoir si vous livrez en Belgique', 'et combien coûte la livraison ?'], 'en', 'fr'],
  ];
  for (const [texts, page, want] of cases) assert.equal(replyLang(texts, page), want, `${texts.join(' / ')} on /${page}/`);
  assert.equal(replyIn('en', 'fr'), 'Répondre en anglais');
  assert.equal(replyIn('ur', 'fr'), 'Répondre en ourdou');
  assert.equal(replyIn('de', 'en'), 'Reply in German');
  assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148'), 'phone');
  assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142'), 'computer');
});

test('needs a person: asked directly, in six languages plus Urdu and Hindi, however it is phrased', () => {
  const asked = [
    'can I talk to a representative', 'Can I speak to a person please?', 'I want to chat with a human', 'is there someone I can talk to', 'real person please', 'customer service?',
    'connect me to an agent', 'I need to speak with the owner', 'are you a bot? I want a real human',
    'je veux parler à un conseiller', 'Je voudrais parler à quelqu’un', 'puis-je parler à un humain ?', 'je souhaite joindre une personne de la boutique', 'avez-vous un service client ?', 'passez-moi une vraie personne',
    'quiero hablar con una persona', 'necesito hablar con alguien', 'atención al cliente por favor',
    'Ich möchte mit einem Mitarbeiter sprechen', 'kann ich mit einem Menschen sprechen?', 'Kundenservice bitte',
    'vorrei parlare con un operatore', 'posso parlare con qualcuno?', 'assistenza clienti',
    'أريد التحدث مع موظف', 'هل يمكنني أن أكلم شخص حقيقي', 'خدمة العملاء',
    'kisi insaan se baat karni hai', 'mujhe kisi se baat karni hai', 'owner se baat karwa do', 'koi banda hai jis se baat ho sake? kisi bande se baat karni hai',
    'مجھے کسی سے بات کرنی ہے', 'نمائندہ سے بات کروائیں', 'मुझे किसी से बात करनी है', 'किसी इंसान से बात करवाइए',
  ];
  for (const q of asked) assert.equal(needsPerson(q), 'asked', q);
});

test('needs a person: the indirect cases, each with its reason', () => {
  const cases: [string, NeedReason][] = [
    ['My order has not arrived yet, where is it?', 'order'], ['je n’ai toujours pas reçu ma commande, où en est-elle ?', 'order'], ['Meine Bestellung ist nicht angekommen', 'order'], ['mi pedido no ha llegado', 'order'], ['il mio ordine non è arrivato', 'order'], ['mera order nahi aya', 'order'],
    ['the parcel is lost and tracking does not move', 'delivery'], ['le colis est arrivé abîmé', 'delivery'], ['I still have not received anything', 'delivery'], ['میرا پارسل ابھی تک نہیں پہنچا، مجھے مدد چاہیے', 'delivery'], ['मेरा पार्सल अभी तक नहीं आया', 'delivery'], ['آرڈر کینسل کرنا ہے', 'order'],
    ['my payment failed twice', 'payment'], ['le paiement a été refusé mais j’ai été débité', 'payment'],
    ['I want a refund', 'return'], ['comment retourner le tissu ? je veux être remboursée', 'return'], ['Ich möchte den Stoff zurückgeben', 'return'], ['paise wapas chahiye', 'return'],
    ['this is unacceptable, I am going to complain', 'complaint'], ['c’est une arnaque', 'complaint'], ['voglio fare un reclamo', 'complaint'],
    ['do you sell wholesale? I need 200 metres for my boutique', 'wholesale'], ['je suis revendeuse, avez-vous des prix de gros ?', 'wholesale'], ['Ich brauche 80 m für mein Atelier', 'wholesale'],
    ['can you print my own design on this fabric?', 'custom'], ['faites-vous du sur mesure ?', 'custom'],
    ['please call me on WhatsApp', 'call'], ['pouvez-vous me rappeler ?', 'call'], ['what is your phone number', 'call'], ['mon numéro : 06 12 34 56 78', 'call'], ['whatsapp number de dein', 'call'],
    ['THIS IS RIDICULOUS!!!', 'angry'], ['votre robot est nul, n’importe quoi', 'angry'],
  ];
  for (const [q, want] of cases) assert.equal(needsPerson(q), want, q);
  // ordinary shop questions stay with the AI
  for (const q of ['What are your best products', 'Bonjour, quel tissu pour une robe d’été ?', 'combien de mètres pour une jupe taille 40 ?', 'do you deliver to Germany?', 'livrez-vous en Belgique ?',
    'pouvez-vous me conseiller un tissu pour une blouse ?', 'I need 3 m of the blue waves', 'is this fabric good for someone who is a beginner?', 'wie breit ist der Stoff?', 'hello', 'merci beaucoup', 'quanto costa al metro?', 'kya yeh kapra dress ke liye acha hai?'])
    assert.equal(needsPerson(q), null, q);
  assert.equal(QUIET_MS, 15 * 60_000);
  for (const r of Object.keys(NEED_LABEL)) assert.ok(NEED_LABEL[r as NeedReason].length > 5);
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar', 'ur', 'hi']) assert.ok(PERSON_NOTE[l], l);
});

// ---------- the Worker ----------
const KEY = 'admin-chats-test-owner-key-0123456789abcdef';
ensureBuilt(); // reads the shared demo build (tests/dist.ts)
const CATALOG = existsSync('dist/data/catalog.json') ? readFileSync('dist/data/catalog.json', 'utf8') : JSON.stringify({ products: [] });
function make(ai?: (model: string, input: { messages: { role: string; content: string }[] }) => Promise<unknown>) {
  const waits: Promise<unknown>[] = [];
  const env = { DB: d1(':memory:'), ADMIN_TOKEN: KEY, AI: ai ? { run: ai } : undefined,
    ASSETS: { fetch: async (r: Request | string | URL) => { const u = new URL(typeof r === 'string' ? r : r instanceof URL ? r.href : r.url); return u.pathname === '/data/catalog.json' ? new Response(CATALOG) : u.pathname === '/data/offers.json' ? new Response('[]') : new Response('', { status: 404 }); } } };
  let ip = 0;
  const call = async (path: string, o: { method?: string; body?: unknown; auth?: boolean; ua?: string } = {}) => {
    const r = await worker.fetch(new Request(`https://shop.test${path}`, { method: o.method || (o.body ? 'POST' : 'GET'), headers: { origin: 'https://shop.test', 'cf-connecting-ip': `10.1.${ip++ >> 8}.${ip & 255}`, 'user-agent': o.ua || 'Mozilla/5.0 (iPhone) Mobile', ...(o.body ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${KEY}` } : {}) }, ...(o.body ? { body: JSON.stringify(o.body) } : {}) }), env as never, { waitUntil: (p: Promise<unknown>) => { waits.push(p); } });
    await Promise.all(waits.splice(0));
    return { status: r.status, json: await r.json().catch(() => ({})) as Record<string, any> };
  };
  const ask = (sid: string, q: string, lang = 'fr', page = `/${lang}/`) => call('/api/chat', { body: { lang, page, sid, messages: [{ role: 'user', content: q }] } });
  return { call, ask, env };
}

test('every answer is saved with its text, whichever engine wrote it; the rules-based answer is no longer a blank', async () => {
  const { call, ask } = make();
  const r = await ask('sid-rules-000000001', 'Bonjour');
  assert.equal(r.status, 200);
  assert.equal(r.json.fallback, true, 'with no model the browser still answers by the rules');
  const t = await call('/api/admin/chats/thread?sid=sid-rules-000000001', { auth: true });
  assert.equal(t.status, 200);
  assert.equal(t.json.messages.length, 1);
  assert.equal(t.json.messages[0].q, 'Bonjour');
  assert.equal(t.json.messages[0].engine, 'rules');
  assert.ok(t.json.messages[0].a.length > 20, `the rules-based text is saved: ${JSON.stringify(t.json.messages[0].a)}`);
  assert.equal(t.json.device, 'phone');
  assert.equal((await call('/api/admin/chats/thread?sid=sid-rules-000000001')).status, 401, 'the owner only');
});

test('the AI’s own judgement: a [[person]] marker flags the conversation and never reaches the visitor', async () => {
  const { call, ask } = make(async () => ({ response: 'Je transmets votre demande à l’équipe. [[person]]' }));
  const r = await ask('sid-ai-0000000001', 'ma cousine se marie samedi et il me faut le tissu avant', 'fr');
  assert.equal(r.json.text, 'Je transmets votre demande à l’équipe.');
  assert.equal(r.json.person, true);
  const list = await call('/api/admin/chats/threads', { auth: true });
  assert.equal(list.json.needs, 1);
  assert.equal(list.json.threads[0].need, 'ai');
});

test('needs a person: flagged first with the reason and counted; a staff reply reaches the visitor and quiets the AI', async () => {
  let aiCalls = 0;
  const { call, ask, env } = make(async () => { aiCalls++; return { response: 'Bien sûr, voici une idée.' }; });
  await ask('sid-calm-000000001', 'Quel tissu pour une robe ?', 'fr', '/fr/tissu/ondes/');
  await ask('sid-need-000000001', 'kisi insaan se baat karni hai', 'en', '/en/fabric/waves/');
  await ask('sid-need-000000002', 'What are your best products', 'en', '/en/fabric/waves/');
  await ask('sid-need-000000002', 'my order has not arrived, where is it?', 'en', '/en/fabric/waves/');
  const list = await call('/api/admin/chats/threads', { auth: true });
  assert.equal(list.status, 200);
  assert.equal(list.json.needs, 2);
  assert.deepEqual(list.json.threads.map((t: any) => [t.sid, t.need, t.lang]), [['sid-need-000000002', 'order', 'en'], ['sid-need-000000001', 'asked', 'ur'], ['sid-calm-000000001', null, 'fr']]);
  assert.equal(list.json.threads[0].n, 2);
  assert.equal((await call('/api/admin/chats/needs', { auth: true })).json.needs, 2);
  assert.equal((await call('/api/admin/chats/threads')).status, 401);

  // nothing for the visitor yet; an unknown or malformed chat id gets nothing either
  assert.deepEqual((await call('/api/chat/live?sid=sid-need-000000001')).json, { person: false, messages: [] });
  assert.equal((await call('/api/chat/live?sid=x')).status, 400);

  // staff answer in Urdu from a French draft: the original is kept
  const bad = await call('/api/admin/chats/reply', { body: { sid: 'sid-need-000000001', text: 'Salam' } });
  assert.equal(bad.status, 401);
  const sent = await call('/api/admin/chats/reply', { auth: true, body: { sid: 'sid-need-000000001', text: 'Assalam o alaikum, main Owner hoon. Bataiye?', original: 'Bonjour, je suis le propriétaire. Dites-moi ?', lang: 'ur' } });
  assert.equal(sent.status, 200);
  const live = await call('/api/chat/live?sid=sid-need-000000001');
  assert.equal(live.json.person, true);
  assert.equal(live.json.messages.length, 1);
  assert.equal(live.json.messages[0].text, 'Assalam o alaikum, main Owner hoon. Bataiye?');
  assert.equal(live.json.messages[0].original, undefined, 'the visitor never sees the team’s draft');
  assert.deepEqual((await call(`/api/chat/live?sid=sid-need-000000001&after=${live.json.messages[0].id}`)).json.messages, []);
  // another visitor's id sees nothing of it
  assert.deepEqual((await call('/api/chat/live?sid=sid-calm-000000001')).json, { person: false, messages: [] });

  // while the person answers, the AI stays quiet: the visitor's message is saved and passed on
  const before = aiCalls;
  const quiet = await ask('sid-need-000000001', 'ji, mujhe 5 meter chahiye', 'en', '/en/fabric/waves/');
  assert.equal(aiCalls, before, 'no model was called');
  assert.equal(quiet.json.engine, 'person');
  assert.equal(quiet.json.text, PERSON_NOTE.ur);
  const thread = await call('/api/admin/chats/thread?sid=sid-need-000000001', { auth: true });
  assert.equal(thread.json.messages.length, 2);
  assert.equal(thread.json.messages[1].engine, 'person');
  assert.equal(thread.json.replies.length, 1);
  assert.equal(thread.json.replies[0].original, 'Bonjour, je suis le propriétaire. Dites-moi ?');
  assert.equal(thread.json.lang, 'ur');
  assert.equal(thread.json.person, true);
  assert.equal(thread.json.need, null, 'answered: no longer waiting');
  assert.equal((await call('/api/admin/chats/needs', { auth: true })).json.needs, 1);

  // 15 minutes after the team's last message the AI answers again
  await env.DB.prepare('UPDATE chat_care SET staff_at = ? WHERE sid = ?').bind(new Date(Date.now() - QUIET_MS - 1000).toISOString(), 'sid-need-000000001').run();
  const again = await ask('sid-need-000000001', 'merci', 'en', '/en/fabric/waves/');
  assert.equal(again.json.engine, 'gemma-4');
  assert.equal((await call('/api/chat/live?sid=sid-need-000000001')).json.person, false);
  // a new ask for a person after the answer flags the conversation again
  await ask('sid-need-000000001', 'can I talk to a human again please', 'en');
  assert.equal((await call('/api/admin/chats/thread?sid=sid-need-000000001', { auth: true })).json.need, 'asked');

  // "handled" clears the flag without a reply
  assert.equal((await call('/api/admin/chats/handled', { auth: true, body: { sid: 'sid-need-000000002' } })).status, 200);
  const after = await call('/api/admin/chats/threads', { auth: true });
  assert.equal(after.json.threads.find((t: any) => t.sid === 'sid-need-000000002').need, null);
});

test('the AI could not answer twice: two hand-offs in one conversation flag it', async () => {
  const { call, ask } = make(async () => ({ response: 'Je ne sais pas, je transmets à l’équipe. [[handoff]]' }));
  await ask('sid-miss-000000001', 'avez-vous un code promo ?');
  assert.equal((await call('/api/admin/chats/thread?sid=sid-miss-000000001', { auth: true })).json.need, null);
  await ask('sid-miss-000000001', 'et quand revient le coloris vert ?');
  assert.equal((await call('/api/admin/chats/thread?sid=sid-miss-000000001', { auth: true })).json.need, 'unanswered');
});

test('one-tap translation of a staff reply: the model’s text, or a plain refusal when no model can answer', async () => {
  const withAi = make(async (_m, input) => ({ response: /English/.test(input.messages[0].content) ? 'Hello, your order leaves tomorrow.' : '???' }));
  const ok = await withAi.call('/api/admin/chats/translate', { auth: true, body: { text: 'Bonjour, votre commande part demain.', to: 'en' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.text, 'Hello, your order leaves tomorrow.');
  assert.equal((await withAi.call('/api/admin/chats/translate', { body: { text: 'x', to: 'en' } })).status, 401);
  assert.equal((await withAi.call('/api/admin/chats/translate', { auth: true, body: { text: 'x', to: 'xx' } })).status, 400);
  const none = make();
  assert.equal((await none.call('/api/admin/chats/translate', { auth: true, body: { text: 'Bonjour', to: 'en' } })).status, 503);
});

test('Lina’s daily budget: after the day’s share of AI units the rules answer, and the count is kept in the database', async () => {
  let aiCalls = 0;
  const { ask, env, call } = make(async () => { aiCalls++; return { response: 'Voici une idée.' }; });
  await ask('sid-budget-00000001', 'Bonjour');
  assert.equal(aiCalls, 1);
  const day = new Date().toISOString().slice(0, 10);
  const row = (await env.DB.prepare('SELECT units FROM ai_budget WHERE day = ?').bind(day).all()).results[0] as { units: number };
  assert.ok(row.units > 0, 'units are counted');
  await env.DB.prepare('UPDATE ai_budget SET units = 999999 WHERE day = ?').bind(day).run();
  const r = await ask('sid-budget-00000002', 'Bonjour');
  assert.equal(aiCalls, 1, 'no model call once the budget is used');
  assert.equal(r.json.fallback, true);
  const h = await call('/api/health', { auth: true });
  assert.equal(h.json.aiBudget.left, 0);
  // without the owner, the public health check shows no budget, no provider error and no owner-key flag (security review)
  const pub = await call('/api/health');
  assert.equal(pub.json.ok, true); assert.equal(pub.json.aiBudget, undefined); assert.equal(pub.json.ownerKey, undefined);
});
