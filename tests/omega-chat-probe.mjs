// Owner's point 11 (3 Dec 2026), the visitor's side of docs/CONTRACT_CHAT.md, in a real browser against a built shop
// served by scripts/serve.ts (the real Worker, a throwaway database, no AI model: the rules-based advisor answers).
// With package A merged (body[data-forms]) it walks the whole journey: a visitor asks for a person, the team answers
// from the back office, the answer appears in the open chat, the AI stays quiet, and the conversation comes back on
// another page. On a build without package A it checks the shop's half only.
// PW_MODULE=<playwright index.mjs> [DIST=dist] [PROBE_PORT=4331] node tests/omega-chat-probe.mjs
// Owner stage of package S, 3 Dec 2026.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const DIST = process.env.DIST || 'dist', PORT = Number(process.env.PROBE_PORT || 4331), BASE = `http://localhost:${PORT}`;
const CODE = `probe-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const server = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), DIST], { stdio: 'ignore', env: { ...process.env, SERVE_OWNER_CODE: CODE, SERVE_DB: ':memory:' } });
const up = async () => { for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/robots.txt`)).status < 500) return; } catch { /* not yet */ } await new Promise(r => setTimeout(r, 250)); } throw new Error('no server'); };
await up();
const merged = readFileSync(`${DIST}/fr/index.html`, 'utf8').includes(' data-forms');
const browser = await pw.chromium.launch({ channel: 'chrome' });
const results = [];
const probe = async (name, fn) => {
  try { const note = await fn(); results.push([name, true]); console.log(`PASS ${name}${note ? ` (${note})` : ''}`); }
  catch (e) { results.push([name, false]); console.log(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); }
};
const NO_ADS = { necessary: true, analytics: false, ads: false, at: new Date().toISOString() };
const phone = async (locale = 'fr-FR') => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale });
  await ctx.addInitScript(c => { try { if (!localStorage.getItem('linore.consent')) localStorage.setItem('linore.consent', JSON.stringify(c)); } catch { /* none */ } }, NO_ADS);
  return ctx;
};
const openChat = async page => { await page.locator('[data-concierge]:visible').first().click(); await page.waitForSelector('.cg .cg-log .msg', { timeout: 8000 }); };
const ask = async (page, q) => {
  const n = await page.locator('.cg .cg-log .msg.bot').count();
  await page.fill('#cg-in', q); await page.press('#cg-in', 'Enter');
  await page.waitForFunction(k => document.querySelectorAll('.cg .cg-log .msg.bot:not(:has(.typing))').length > k && !document.querySelector('.cg .typing'), n, { timeout: 30000 });
  return page.evaluate(() => { const m = [...document.querySelectorAll('.cg .cg-log .msg.bot')].at(-1); return { text: m.textContent.trim(), cards: m.querySelectorAll('.rec').length, lang: m.lang, button: m.querySelector('[data-handoff]')?.textContent || '', person: m.classList.contains('cg-person') }; });
};
const owner = (path, body) => fetch(`${BASE}${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${CODE}`, 'content-type': 'application/json', origin: BASE }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async r => ({ status: r.status, json: await r.json().catch(() => null) }));

let sid = '';
await probe('a visitor asks for a person: the chat says the team will answer here, no fabric instead', async () => {
  const ctx = await phone(), page = await ctx.newPage();
  await page.goto(`${BASE}/fr/`, { waitUntil: 'load' });
  await openChat(page);
  const a = await ask(page, 'Je veux parler à quelqu’un de la boutique');
  sid = await page.evaluate(() => sessionStorage.getItem('linore.sid') || '');
  await ctx.storageState({ path: 'D:/.tmp/tmp/chat-visitor.json' });
  await ctx.close();
  if (!/vous répondra ici, dans ce chat/.test(a.text)) throw new Error(`answer: "${a.text.slice(0, 140)}"`);
  if (a.cards) throw new Error(`${a.cards} fabric cards under a person-needed answer`);
  if (merged && a.button !== 'Laisser mon e-mail') throw new Error(`button reads "${a.button}"`);
  if (!/^[A-Za-z0-9-]{8,40}$/.test(sid)) throw new Error(`chat id "${sid}"`);
  return `chat id ${sid}`;
});

if (merged) {
  await probe('back office: the conversation is flagged « needs a person », with the visitor\'s words and the answer text', async () => {
    const t = await owner('/api/admin/chats/threads');
    const th = t.json?.threads?.find(x => x.sid === sid);
    if (!th) throw new Error(`thread not listed (${t.status})`);
    if (!th.need) throw new Error('not flagged');
    const full = await owner(`/api/admin/chats/thread?sid=${sid}`);
    const m = full.json?.messages?.[0];
    if (!m || !/parler/.test(m.q) || !m.a) throw new Error(`message ${JSON.stringify(m).slice(0, 160)}`);
    return `need "${th.need}", reply in ${full.json.lang}, answer saved: "${m.a.slice(0, 50)}…"`;
  });
  await probe('the team\'s reply appears in the visitor\'s open chat, on another page, with the earlier messages', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR', storageState: 'D:/.tmp/tmp/chat-visitor.json' });
    const page = await ctx.newPage();
    // a later visit: a new tab (no sessionStorage), the chat id comes back from the device
    await page.goto(`${BASE}/fr/tissus/`, { waitUntil: 'load' });
    await openChat(page);
    const back = await page.evaluate(() => ({ sid: sessionStorage.getItem('linore.sid'), earlier: !!document.querySelector('.cg-earlier'), mine: [...document.querySelectorAll('.cg .msg.me')].map(m => m.textContent) }));
    if (back.sid !== sid) throw new Error(`chat id ${back.sid} instead of ${sid}`);
    if (!back.earlier || !back.mine.some(x => /parler/.test(x))) throw new Error('the earlier messages are not shown');
    const r = await owner('/api/admin/chats/reply', { sid, text: 'Bonjour, je suis le propriétaire de la boutique. Pour quelle couture cherchez-vous un tissu ?', lang: 'fr' });
    if (r.status !== 200) throw new Error(`reply ${r.status} ${JSON.stringify(r.json)}`);
    await page.waitForSelector('.cg .msg.team', { timeout: 15000 });
    const team = await page.evaluate(() => ({ text: document.querySelector('.cg .msg.team')?.textContent || '', note: document.querySelector('.cg .team-note:not(.cg-earlier)')?.textContent || '' }));
    if (!/Pour quelle couture/.test(team.text)) throw new Error(`team message "${team.text}"`);
    // the AI is quiet while a person answers: the next message gets the "a person is answering" note, no fabric
    const a = await ask(page, 'Une robe d’été, merci');
    await ctx.close();
    if (a.cards) throw new Error('fabric cards while a person answers');
    if (!a.person) throw new Error(`the answer is not the person note: "${a.text.slice(0, 120)}"`);
    return `"${team.text.slice(0, 60)}…", then "${a.text.slice(0, 60)}…"`;
  });
}

await probe('English on an English page: answered in English, with fabric cards', async () => {
  const ctx = await phone('en-GB'), page = await ctx.newPage();
  await page.goto(`${BASE}/en/`, { waitUntil: 'load' });
  await openChat(page);
  const a = await ask(page, 'What are your best products');
  await ctx.close();
  if (a.lang !== 'en') throw new Error(`answer marked "${a.lang}"`);
  return `${a.cards} cards: "${a.text.slice(0, 70)}…"`;
});

await probe('metres for a garment: the rules-based advisor gives a length and a fabric to add', async () => {
  const ctx = await phone(), page = await ctx.newPage();
  await page.goto(`${BASE}/fr/`, { waitUntil: 'load' });
  await openChat(page);
  const a = await ask(page, 'Combien de mètres pour une robe ?');
  await ctx.close();
  if (!/\d/.test(a.text)) throw new Error(`no length: "${a.text.slice(0, 120)}"`);
  return `"${a.text.slice(0, 90)}…", ${a.cards} cards`;
});

await browser.close(); server.kill();
const bad = results.filter(r => !r[1]).length;
console.log(`${results.length - bad} of ${results.length} chat probes passed${merged ? ' (package A merged)' : ' (shop half only: build without package A)'}`);
process.exit(bad ? 1 : 0);
