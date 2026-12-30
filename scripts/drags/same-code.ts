// Whether what a viewer test measured at a commit still holds: nothing it reads has changed since, in the
// files as they stand now (committed or not). Any file may change what a row does (the solver, the set's
// list, the test itself), so every one counts but those named here: the viewer tests' own records, and text.
import { spawnSync } from 'node:child_process';

const RECORDS = ['data/locomotion', 'data/viewer', 'data/viewer-floor', 'data/panel', 'data/menu', 'data/pairs', 'data/decisions.json', 'docs', '*.md'];

const but = ['.', ...RECORDS.map((path) => `:(exclude)${path}`)];
// `folder`: the copy of the files asked about, this one unless a test says otherwise.
export function unchangedSince(commit: string, folder = '.'): boolean {
  // 0: no difference; 1: some; anything else: a commit that this copy doesn't have.
  if (spawnSync('git', ['diff', '--quiet', commit, '--', ...but], { cwd: folder }).status !== 0) return false;
  // A new data file is read although git doesn't know it yet (a set's first errata page).
  return spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'data', ...but.slice(1)], { cwd: folder, encoding: 'utf-8' }).stdout === '';
}

// The same, asked once for each commit in a run.
const known = new Map<string, boolean>();
export function sameCodeAs(commit: string): boolean {
  if (!known.has(commit)) known.set(commit, unchangedSince(commit));
  return known.get(commit)!;
}

// A row of a locomotion record. `playedAt`: the commit it was played at (none in older records).
export type RowRecord = { name?: string; drives?: boolean; turnsWheel?: boolean; error?: string; playedAt?: string };

// Whether a row need not be played: it turned no ground wheel when it was, and nothing has changed since.
export function rowStands(was: RowRecord | undefined, unchanged: (commit: string) => boolean): boolean {
  return !!was && !was.drives && !was.turnsWheel && !was.error && !!was.playedAt && unchanged(was.playedAt);
}

// How many of the rows were played, and how many were not, as the test's log says it.
export function rowsTold(rows: { notPlayed?: string; steering?: boolean; error?: string }[]): string {
  const count = (is: (row: (typeof rows)[number]) => unknown) => rows.filter(is).length;
  const [skipped, steering, broken] = [count((row) => row.notPlayed), count((row) => row.steering), count((row) => row.error)];
  const line = `rows: ${rows.length - skipped - steering - broken} played, ${skipped} skipped (turned no ground wheel on this same code), ${steering} steering, never played`;
  return broken ? `${line}; ${broken} sets whose rows ended in an error, the rest of their rows not counted` : line;
}
