// Mirrors a committed private revision to the matching public branch. Business notes, runbooks and private media stay outside
// the mirror, and the private words listed in scripts/public/redact.json (a folder that is never mirrored) are replaced in every
// text file and in the commit message, so that the copy still reads naturally (« the supplier », « du propriétaire »:
// public-guard.mjs redactor); a file of scripts/public/stubs stands in for the private file of the same path. Nothing is
// mirrored when that list gives no well-formed digest or no rule of the private material (public-guard.mjs guardOf), and the
// copy is not written out or pushed while scripts/public-guard.mjs finds, in the forms it reads (its header lists them and what
// it does not read: line by line, two lines joined, a sentence over several lines, the whole file for a digest), a word of the
// redaction list, the private material's own patterns (read from the revision's src/worker/private-words.ts, never from the
// stand-in), its placeholder said to be made of a fibre, a name known only by its digest or that digest itself, an AI credit,
// a NUL byte in a file that is not a picture, font or other binary, or an archive or office file it is not told to allow
// (its contents are compressed, so not read). A refusal prints « *** » for what it found and masks the paths that hold it.
//   node scripts/sync-public.mjs [refs/heads/<branch>] [<commit>]   mirror and push (.githooks/pre-push runs it when main is pushed)
//   node scripts/sync-public.mjs --copy-to=<new folder> [<commit>]   write the public copy only, to check it: no clone, no push
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, rmSync, readdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findPrivate, guardOf, maskPath, redactor } from './public-guard.mjs';

const repository = 'https://github.com/AbdullahRathoreVA/avenue-tissu.git';
const formerNames = ['https://github.com/AbdullahRathoreVA/linore.git']; // the same repository before its rename (10 Dec 2026)
const temp = resolve('D:/.tmp');
const mirror = join(temp, 'linore-public');
const options = process.argv.slice(2);
const copyTo = options.find(a => a.startsWith('--copy-to='))?.slice('--copy-to='.length);
const positional = options.filter(a => !a.startsWith('--'));
const publicRef = copyTo ? 'refs/heads/main' : positional[0] || 'refs/heads/main';
const commit = (copyTo ? positional[0] : positional[1]) || 'HEAD';
const exclude = [/^(?:CLAUDE|PROJECT_STATE|README|AGENTS|CHANGELOG)\.md$/, /^docs\/(?:AI_HANDOVER|BUSINESS|PRESENTATION|LAUNCH|PROJECT_STATUS|BRAND_SCREENING|AI_FASHION_STUDIO|IMAGE_PROVIDER_SETUP|PRODUCT_WORKFLOW|RESEARCH|REAL_CATALOGUE|GO_LIVE|PLAN[\w-]*)\.md$/, /^docs\/OMEGA_[\w-]*\.md$/, /^(?:scripts\/public|\.githooks)\//, /^\.github\/workflows\/daily-audit\.yml$/, /^tests\/e2e-report\.json$/];
const git = (args, cwd = '.') => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }).trim();

if (!/^refs\/heads\/[a-zA-Z0-9][a-zA-Z0-9/_.-]*$/.test(publicRef)) throw Error('Invalid public branch');
git(['check-ref-format', publicRef]);
const revision = git(['rev-parse', '--verify', commit + '^{commit}']);
mkdirSync(temp, { recursive: true });
const snapshot = mkdtempSync(join(temp, 'linore-mirror-'));
const safeRemove = (base, path) => {
  if (dirname(resolve(path)) !== resolve(base)) throw Error('Refusing to remove a path outside the mirror workspace');
  rmSync(path, { recursive: true, force: true });
};
try {
  // the files as committed, whatever the host's core.autocrlf (a system-wide true would write CRLF into the copy)
  const archive = execFileSync('git', ['-c', 'core.autocrlf=false', 'archive', '--format=tar', revision], { maxBuffer: 128 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-f', '-', '-C', snapshot], { input: archive });
  const files = git(['ls-tree', '-r', '--name-only', revision]).split('\n').filter(f => f && !exclude.some(pattern => pattern.test(f)));
  const listFile = join(snapshot, 'scripts/public/redact.json');
  if (!existsSync(listFile)) throw Error('scripts/public/redact.json is missing in ' + revision + ': no mirror without the list of private words');
  const list = JSON.parse(readFileSync(listFile, 'utf8'));
  const redact = redactor(list.replace);
  const stubDir = 'scripts/public/stubs/';
  const stubs = git(['ls-tree', '-r', '--name-only', revision, stubDir]).split('\n').filter(Boolean).map(f => f.slice(stubDir.length));
  // the guard reads the private material's own patterns from the revision (the copy only has the stand-in)
  const privateWorker = join(snapshot, 'src/worker');
  if (!existsSync(join(privateWorker, 'private-words.ts'))) throw Error('src/worker/private-words.ts is missing in ' + revision + ': no mirror without the private patterns');
  const words = await import(pathToFileURL(join(privateWorker, 'private-words.ts')).href);
  const { isPrivateWord } = await import(pathToFileURL(join(privateWorker, 'private-material.ts')).href);
  // the guard's words, patterns and digests (it throws on a list without a well-formed digest or a rule of the material)
  const guard = guardOf(list, { PRIVATE_WORDS: words.PRIVATE_WORDS, PAIRED: words.PAIRED, isPrivateWord });
  // a stand-in must replace a file the copy has (a stand-in left behind by a rename would hide nothing); its path is printed
  // masked, as the guard prints one (a private word in it as « *** »)
  const lost = stubs.filter(f => !files.includes(f));
  if (lost.length) throw Error(`${lost.length} stand-in(s) in ${stubDir} replace no file of the copy: ` + lost.map(f => maskPath(f, guard)).join(', '));
  const refuse = (what, hits) => { if (hits.length) throw Error(`A private word is still in ${what} (${hits.length}):\n  ` + hits.slice(0, 40).join('\n  ')); };
  // text files are rewritten only where a private word was found (byte for byte otherwise); files with a NUL byte go as they are
  // (the guard refuses one that is not a picture, font, archive or other binary: its text would go out unredacted).
  // The whole copy and its message are checked before anything is written, so a refusal leaves the mirror as it was.
  const copy = [...files.map(file => [stubs.includes(file) ? stubDir + file : file, file]), ['scripts/public/README.md', 'README.md']].map(([from, file]) => {
    const data = readFileSync(join(snapshot, from)), text = data.includes(0) ? '' : data.toString('utf8'), clean = text && redact(text);
    return { path: file, data: clean && clean !== text ? Buffer.from(clean, 'utf8') : data };
  });
  refuse('the public copy', findPrivate({ ...guard, files: copy }));
  const message = redact(git(['log', '-1', '--format=%s', revision]));
  refuse('the commit message', findPrivate({ ...guard, message }));
  const writeCopy = target => { for (const { path, data } of copy) { const to = join(target, path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, data); } };
  if (copyTo) {
    const target = resolve(copyTo);
    if (existsSync(target) && readdirSync(target).length) throw Error('--copy-to needs a new or empty folder');
    writeCopy(target);
    console.log('Public copy of ' + revision.slice(0, 7) + ' written to ' + target + ' (' + copy.length + ' files, ' + stubs.length + ' stand-in, no private word)');
  } else {
    if (!existsSync(join(mirror, '.git'))) execFileSync('git', ['clone', repository, mirror], { stdio: 'inherit' });
    const origin = git(['remote', 'get-url', 'origin'], mirror).replace(/\.git$/, '');
    if (formerNames.some(n => n.replace(/\.git$/, '') === origin)) git(['remote', 'set-url', 'origin', repository], mirror);
    else if (origin !== repository.replace(/\.git$/, '')) throw Error('Unexpected public mirror remote');
    git(['fetch', 'origin'], mirror);
    const branch = 'refs/remotes/origin/' + publicRef.slice('refs/heads/'.length);
    const base = git(['branch', '-r', '--list', branch.slice('refs/remotes/'.length)], mirror) ? branch : 'origin/main';
    git(['checkout', '--detach', base], mirror);
    if (git(['status', '--porcelain'], mirror)) throw Error('Public mirror checkout has local changes');
    for (const item of readdirSync(mirror)) if (item !== '.git') safeRemove(mirror, join(mirror, item));
    writeCopy(mirror);
    git(['add', '-A'], mirror);
    if (git(['status', '--porcelain'], mirror)) {
      const who = ['-c', 'user.name=' + git(['config', 'user.name']), '-c', 'user.email=' + git(['config', 'user.email'])];
      git([...who, 'commit', '-q', '-m', message], mirror);
    }
    execFileSync('git', ['push', '-q', 'origin', 'HEAD:' + publicRef], { cwd: mirror, stdio: 'inherit' });
    console.log('Public mirror updated on ' + publicRef.slice('refs/heads/'.length));
  }
} finally { safeRemove(temp, snapshot); }
