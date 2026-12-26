// The shop's e-mail address (5 Dec 2026). Mail runs on Zoho Mail EU, and Zoho refused contact@avenuetissu.com as an
// alias (« already taken by a user in a different organization »), so Abdullah chose to show support@avenuetissu.com
// everywhere. BRAND.email is the one source; these checks make sure no page, script or advisor text keeps the old address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND } from '../src/config/brand.ts';

const OLD = 'contact@avenuetissu.com', NEW = 'support@avenuetissu.com';
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const TEXT = /\.(html|js|json|txt|xml|webmanifest|css)$|[\\/]_(headers|redirects)$/;

const OUT = '.real-test/email';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });

test('the shop address is support@, and contact@ is in no source file and no built file', () => {
  assert.equal(BRAND.email, NEW);
  const files = [...walk('src'), ...walk(OUT)].filter(f => TEXT.test(f) || f.endsWith('.ts'));
  assert.ok(files.length > 200, `${files.length} files read`);
  assert.deepEqual(files.filter(f => readFileSync(f, 'utf8').includes(OLD)), []);
});

test('in every language the home, About, Help and legal pages show support@, and Help links it in its Contact part', () => {
  const pages: Record<string, string[]> = {
    fr: ['', 'a-propos', 'aide', 'mentions-legales'], en: ['', 'about', 'help', 'legal'], es: ['', 'sobre-nosotros', 'ayuda', 'aviso-legal'],
    de: ['', 'ueber-uns', 'hilfe', 'impressum'], it: ['', 'chi-siamo', 'aiuto', 'note-legali'], ar: ['', 'about', 'help', 'legal'],
  };
  for (const [lang, slugs] of Object.entries(pages)) {
    for (const s of slugs) {
      const html = readFileSync(join(OUT, lang, s, 'index.html'), 'utf8');
      assert.ok(html.includes(NEW), `/${lang}/${s}${s ? '/' : ''} shows ${NEW}`);
    }
    const help = readFileSync(join(OUT, lang, slugs[2], 'index.html'), 'utf8');
    assert.match(help, new RegExp(`<h2 id="contact">[^<]*</h2><p><a href="mailto:${NEW.replace('.', '\\.')}">`), `/${lang}/${slugs[2]}/ Contact`);
  }
});
