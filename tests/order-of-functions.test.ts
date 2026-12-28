import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// A function comes out the same wherever it stands in its set's list, as each is checked in a process of its
// own. The 8859 Tractor's hitch (function 4) did not until 28 December 2026: checked after function 1, whose
// steering wheel is on a loose mounting, it went to -0.73 rad, where alone it stops at -0.60.
const LIST = JSON.parse(readFileSync('data/sets/8859-1.json', 'utf-8'));
const missing = !existsSync('ldraw/parts') || !existsSync(LIST.curated.model);

// The hitch's entry, checked as the check does it, with the set's list holding these functions in this order.
function hitch(numbers: number[]) {
  const functions = numbers.map((n) => LIST.curated.functions[n - 1]);
  const file = join(mkdtempSync(join(tmpdir(), 'order-')), '8859-1.json');
  writeFileSync(file, JSON.stringify({ ...LIST, curated: { ...LIST.curated, functions }, generated: {} }));
  const at = numbers.indexOf(4);
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-functions.ts', '--one', file, '--only', String(at)], { encoding: 'utf-8', maxBuffer: 1e8, timeout: 110_000 });
  if (r.error) throw r.error;
  const { seconds: _, ...entry } = JSON.parse(r.stdout).functions[at];
  return entry;
}

it.skipIf(missing)('a function comes out the same wherever it stands in the list (the 8859’s hitch)', () => {
  const last = hitch([1, 4]);
  expect(last.result).toBe('works');
  expect(last.turned).toEqual([[0.58, -0.6]]);
  expect(hitch([4, 1])).toEqual(last);
}, 240_000);
