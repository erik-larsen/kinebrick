// Whether what a viewer test measured at a commit still holds: nothing it reads has changed since, in the
// files as they stand now (committed or not). Any file may change what a row does (the solver, the set's
// list, the test itself), so every one counts but those named here: the viewer tests' own records, and text.
import { spawnSync } from 'node:child_process';

const RECORDS = ['data/locomotion', 'data/viewer', 'data/panel', 'data/menu', 'data/pairs', 'data/decisions.json', 'docs', '*.md'];

const but = ['.', ...RECORDS.map((path) => `:(exclude)${path}`)];
const known = new Map<string, boolean>();
export function sameCodeAs(commit: string | undefined): boolean {
  if (!commit) return false;
  const same = () => {
    // 0: no difference; 1: some; anything else: a commit that this copy doesn't have.
    if (spawnSync('git', ['diff', '--quiet', commit, '--', ...but]).status !== 0) return false;
    // A new data file is read although git doesn't know it yet (a set's first errata page).
    return spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'data', ...but.slice(1)], { encoding: 'utf-8' }).stdout === '';
  };
  if (!known.has(commit)) known.set(commit, same());
  return known.get(commit)!;
}
