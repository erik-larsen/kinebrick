import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// A function comes out the same whether it is checked alone or after others in the same process, as each is
// checked on a model read anew for it. The 8859 Tractor's hitch (function 4) did not until 28 December 2026:
// checked after function 1, whose steering wheel is on a loose mounting, it went to -0.73 rad, where alone it
// stops at -0.60 on the Mac mini and at -0.69 on the iMac (a rounding at p116 on p149, so no figure is asked for).
const SET = 'data/sets/8859-1.json';
const missing = !existsSync('ldraw/parts') || !existsSync(JSON.parse(readFileSync(SET, 'utf-8')).curated.model);

// The hitch's entry, with these functions checked in one process, by their places in the list; the hitch last.
function hitchAfter(places: string) {
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-functions.ts', '--one', SET, '--only', places], { encoding: 'utf-8', maxBuffer: 1e8, timeout: 110_000 });
  if (r.error) throw r.error;
  const { seconds: _, ...entry } = [JSON.parse(r.stdout)].flat().at(-1).functions[3];
  return entry;
}

it.skipIf(missing)('a function comes out the same alone and after others in one process (the 8859’s hitch)', () => {
  const alone = hitchAfter('3');
  expect(alone.result).toBe('works');
  expect(hitchAfter('0,3')).toEqual(alone);
}, 240_000);
