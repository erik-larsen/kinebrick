import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// Two parts that a function's first step brings close are still tested in the check, as on the page. The
// 42077's bonnet (function 5) meets the nose flap's pivot p790 with its p780 after 0.15 rad. With the flap tipped
// first, 0.05 rad towards it, the pair was left out as near, and until 28 December 2026 the bonnet went 0.7 rad
// on through it. It meets it at 0.10, and pushes it aside from there (see Kinematics.guidesPast): page 180 of the booklet shows
// the bonnet stood up at the windscreen, the flap folded out at its front edge. The signs are the model's as built (see
// src/way-as-built.ts), though the check frees the bonnet's pins
// before the step, which names the flap's joint the other way round.
const LIST = JSON.parse(readFileSync('data/sets/42077-1.json', 'utf-8'));
const missing = !existsSync('ldraw/parts') || !existsSync(LIST.curated.model);

// The bonnet's entry, with the flap tipped so far first.
function bonnet(by: number) {
  const functions = [...LIST.curated.functions];
  functions[4] = { ...functions[4], first: [{ control: 'p813 18944', by }] };
  const file = join(mkdtempSync(join(tmpdir(), 'first-step-')), '42077-1.json');
  writeFileSync(file, JSON.stringify({ ...LIST, curated: { ...LIST.curated, functions } }));
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-functions.ts', '--one', file, '--only', '4'], { encoding: 'utf-8', maxBuffer: 1e8, timeout: 110_000 });
  if (r.error) throw r.error;
  return JSON.parse(r.stdout).functions[4];
}

it.skipIf(missing)('a part near after a first step is still met (the 42077’s bonnet)', () => {
  const towards = bonnet(-0.05);
  expect(towards.collisionStops[0].slice(0, 5)).toEqual([0, 1, 780, 790, 0.1]);
  expect(towards.turned[0][0]).toBeGreaterThan(1);
  const away = bonnet(0.35);
  expect(away.result).toBe('works');
  expect(away.turned[0][0]).toBeGreaterThan(0.4);
}, 240_000);
