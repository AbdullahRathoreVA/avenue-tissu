// Owner's order of 11 Dec 2026 (ship-now-1211, 2d): the legal page's line about the shop and the advisor's seller answer
// (the same sentence) and the package description lose « demo / demonstration » and say only what is true: no payment is
// taken yet. Make-it-real review (19 Dec 2026): the shop takes orders, so the seller answer no longer says « no payment yet »
// in any language (a production build had shipped it, its removal key stripped with the demo keys); only the demo build's
// legal line still says it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { demoNote } from '../src/config/demo-note.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const DICTS = { fr, en, es, de, it, ar } as Record<string, Record<string, string>>;
const DEMO = /d[ée]mo|demostraci|dimostra|تجريبي/i, SIMULATED = /simul|محاكاة/i;
const YET: Record<string, RegExp> = { fr: /Aucun paiement n’est encore encaissé\./, en: /No payment is taken yet\./, es: /Todavía no se cobra ningún pago\./,
  de: /Es wird noch keine Zahlung eingezogen\./, it: /Non viene ancora incassato alcun pagamento\./, ar: /لا يُحصَّل أي دفع بعد\./ };

test('ship 11 Dec: no « demo » in the legal line, the advisor’s seller answer or the package description; « no payment yet » only in the demo legal line', () => {
  assert.doesNotMatch(JSON.parse(readFileSync('package.json', 'utf8')).description, /demo/i);
  for (const l of Object.keys(DICTS)) {
    for (const [what, s] of [['legal line', demoNote(l as 'fr')], ['c.seller', DICTS[l]['c.seller']]]) {
      assert.doesNotMatch(s, DEMO, `${l} ${what}`);
      assert.doesNotMatch(s, SIMULATED, `${l} ${what}`);
    }
    assert.match(demoNote(l as 'fr'), YET[l], `${l} legal line (demo build)`);
    assert.doesNotMatch(DICTS[l]['c.seller'], YET[l], `${l} c.seller: the shop takes orders`);
    assert.match(demoNote(l as 'fr'), /^Avenue Tissu /, `${l}: the line still says what the shop is`);
  }
});

// The shop is built in the « demo » mode without --catalogue=real (docs/AI_HANDOVER.md), so every branch for that mode is
// live: the facts line and the footer (at.demo), the JSON-LD, the language page and the sales terms said « démo » on every
// public page. Built like the live shop (samples off: a sample card keeps its own « sample » label), no public page says
// it in its text, its attributes or its JSON-LD.
const OUT = '.real-test/ship-1211-wording';
test('ship 11 Dec: no public page calls the shop a demo (text, attributes, JSON-LD), in six languages', () => {
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`, '--sample-models=none', '--samples=off'], { stdio: 'pipe' });
  try {
    const files = (d: string, acc: string[] = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) files(p, acc); else if (p.endsWith('.html')) acc.push(p.replace(/\\/g, '/')); } return acc; };
    const STAFF = /\/(admin|atelier|display|equipe|audit)\//;
    const WORD = /(?<!\p{L})(d[ée]mo(nstration)?s?|demostraci[oó]n|dimostrazione|demonstration)(?!\p{L})|تجريبي/giu;
    const said: string[] = [];
    const pages = files(OUT).filter(f => !STAFF.test(f));
    assert.ok(pages.length > 100, 'the site is built');
    for (const f of pages) {
      const h = readFileSync(f, 'utf8');
      const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]).join(' ');
      const text = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
      const attrs = [...h.matchAll(/\s(?:alt|title|aria-label|placeholder|content)="([^"]*)"/g)].map(m => m[1]).join(' ');
      for (const s of [text, attrs, ld]) for (const m of s.matchAll(WORD)) said.push(`${f.slice(OUT.length)}: …${s.slice(Math.max(0, m.index! - 40), m.index! + 30).replace(/\s+/g, ' ')}…`);
    }
    assert.deepEqual([...new Set(said)].slice(0, 12), []);
    for (const l of Object.keys(DICTS)) assert.match(DICTS[l]['at.demo'], YET[l], `${l}: the facts line and the footer say no payment is taken yet`);
  } finally { rmSync(OUT, { recursive: true, force: true }); }
});
