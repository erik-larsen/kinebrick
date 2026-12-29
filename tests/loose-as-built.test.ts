import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// A set's list of loose parts is its model's as built, whichever functions ran in the process that wrote it. The
// 42114's function 7 slides the sleeve p2956 first, which leaves that part and two more loose: checked last, it put
// 12 parts in the list where function 1 put 9.
const LIST = 'data/sets/42114-1.json';
const missing = !existsSync('ldraw/parts') || !existsSync(JSON.parse(readFileSync(LIST, 'utf-8')).curated.model);

function looseAfter(only: number): string[] {
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-functions.ts', '--one', LIST, '--only', String(only)], { encoding: 'utf-8', maxBuffer: 1e8, timeout: 110_000 });
  if (r.error) throw r.error;
  return JSON.parse(r.stdout).loose;
}

it.skipIf(missing)("a set's loose parts are the model's as built, whichever functions were checked (the 42114)", () => {
  const first = looseAfter(0);
  expect(first).toHaveLength(9);
  expect(looseAfter(6)).toEqual(first);
}, 240_000);
