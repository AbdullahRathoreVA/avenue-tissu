// The owner's standing rule (23 Dec 2026): his repositories never credit an AI. No « written by » line, model name or
// model id as a credit in any file here. Functional names stay: the crawler names in the robots and llms rules, the
// referrer list of the visitor statistics, and the instruction files for coding tools (never in the public mirror). Outside
// Git (the public copy written by scripts/sync-public.mjs --copy-to, before its own git init) it reads the folders instead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// spelled in parts, so this file passes its own check
const NAME = ['Cl', 'aude'].join(''), MODELS = ['Opus', 'Fable', 'Sonnet', 'Haiku'].join('|');
const CREDIT = new RegExp(`(?:written|run|made|built|generated|applied|authored)(?: by| with)? ${NAME}|${NAME} (?:${MODELS}) \\d|${NAME.toLowerCase()}-(?:${MODELS.toLowerCase()})-\\d|co-authored-by:[^\\n]*${NAME}`, 'i');
const SKIP = new Set(['AGENTS.md', 'CLAUDE.md']);
// the public mirror's guard and its test spell the credits they refuse
const GUARD = /^scripts\/public(?:-guard\.mjs$|\/)|^tests\/public-guard\.test\.ts$/;
// folders that are not the repository: dependencies, builds, reports (and every dot folder but .github and .githooks)
const NOT_SOURCE = new Set(['node_modules', 'dist', 'coverage', 'test-results']);

/** The files Git tracks (private notes kept out of Git are not the repository), or outside Git the files of the folders. */
function repositoryFiles(): string[] {
  if (existsSync('.git')) {
    try { return execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean); } catch { /* no git: read the folders */ }
  }
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir || '.', { withFileTypes: true })) {
      const at = dir ? `${dir}/${e.name}` : e.name;
      if (e.name.startsWith('.') && !(e.isDirectory() && (e.name === '.github' || e.name === '.githooks'))) continue;
      if (e.isDirectory()) { if (!NOT_SOURCE.has(e.name)) walk(at); } else if (e.isFile()) files.push(at);
    }
  };
  walk('');
  return files;
}

test('no file credits an AI: no « written by », model name or model id', () => {
  const bad: string[] = [];
  const files = repositoryFiles();
  assert.ok(files.includes('tests/no-ai-credit.test.ts'), 'the repository\'s files were found');
  for (const f of files) {
    if (SKIP.has(f) || GUARD.test(f) || !/\.(?:ts|mjs|js|json|md|css|html|txt|yml|cmd|py|toml)$/.test(f)) continue;
    readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (CREDIT.test(l)) bad.push(`${f}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
});
