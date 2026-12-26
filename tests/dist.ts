// The demo build that several test files read (dist). On a fresh checkout `npm test` runs the files in parallel, and two of
// them used to build into dist at the same time while others read it half-written (finisher review of 10 Dec 2026). Each
// file now builds into its own folder and moves it into place in one step; the first to finish wins, the others drop theirs.
import { execFileSync } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export function ensureBuilt(out = 'dist', args: string[] = []): void {
  if (existsSync(join(out, 'data/catalog.json'))) return;
  const tmp = `.real-test/build-${process.pid}-${Date.now()}`;
  rmSync(tmp, { recursive: true, force: true });
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--out=${tmp}`, ...args], { stdio: 'pipe' });
  if (existsSync(join(out, 'data/catalog.json'))) { rmSync(tmp, { recursive: true, force: true }); return; }
  try { renameSync(tmp, out); } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    if (!existsSync(join(out, 'data/catalog.json'))) throw e;
  }
}
