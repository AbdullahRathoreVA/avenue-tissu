// The owner's standing rule (23 Dec 2026): his repositories never credit an AI. No « written by » line, model name or
// model id as a credit in any file here. Functional names stay: the crawler names in the robots and llms rules, the
// referrer list of the visitor statistics, and the instruction files for coding tools (never in the public mirror).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// spelled in parts, so this file passes its own check
const NAME = ['Cl', 'aude'].join(''), MODELS = ['Opus', 'Fable', 'Sonnet', 'Haiku'].join('|');
const CREDIT = new RegExp(`(?:written|run|made|built|generated|applied|authored)(?: by| with)? ${NAME}|${NAME} (?:${MODELS}) \\d|${NAME.toLowerCase()}-(?:${MODELS.toLowerCase()})-\\d|co-authored-by:[^\\n]*${NAME}`, 'i');
const SKIP = new Set(['AGENTS.md', 'CLAUDE.md']);
// the public mirror's guard and its test spell the credits they refuse
const GUARD = /^scripts\/public(?:-guard\.mjs$|\/)|^tests\/public-guard\.test\.ts$/;

test('no file credits an AI: no « written by », model name or model id', () => {
  const bad: string[] = [];
  // the files Git tracks (private notes kept out of Git are not the repository)
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean);
  for (const f of files) {
    if (SKIP.has(f) || GUARD.test(f) || !/\.(?:ts|mjs|js|json|md|css|html|txt|yml|cmd|py|toml)$/.test(f)) continue;
    readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (CREDIT.test(l)) bad.push(`${f}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
});
