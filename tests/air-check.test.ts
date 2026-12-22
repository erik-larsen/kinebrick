import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The check of a function whose control is a valve's lever (decision 574, its second piece; see
// checkByLever): with the air held, the lever to down and back to the middle, then to up and back,
// the air's drive run at each place until every driven cylinder stops. On the 8049, its functions
// 4 and 5 in decision 559's form: the left lever p507 drives the post cylinder p420 (its casing
// built turned over: its down place, the handle up, extends it, book 2 page 36's left column), the
// right lever p506 the boom-top cylinder p450 (down extends, the middle and right columns).
const FILE = 'omr/8049-1 Tractor with Log Loader.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts/4694c04.dat'))('a function worked by its valve lever, in the check', () => {
  const check = (fn: number, ways: Record<string, { down?: 'extend' | 'retract'; up?: 'extend' | 'retract'; source: string }>, control: string, air: string | undefined = '1') => {
    const d = JSON.parse(readFileSync('data/sets/8049-1.json', 'utf-8'));
    d.curated.functions[fn] = { ...d.curated.functions[fn], control, air: 'function 6 (the hand pump)', ways };
    const file = join(mkdtempSync(join(tmpdir(), 'air-check-')), '8049-1.json');
    writeFileSync(file, JSON.stringify(d));
    const r = spawnSync(process.execPath, ['--max-old-space-size=4000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', file, '--only', String(fn)], { env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'KINEBRICK_AIR_HELD')), ...(air === undefined ? {} : { KINEBRICK_AIR_HELD: air }) }, encoding: 'utf-8', maxBuffer: 1e8 });
    return JSON.parse(r.stdout).functions.filter(Boolean)[0];
  };
  it('works the boom by the left lever: the post cylinder out at down, in at up, the boom moving', () => {
    const f = check(3, { 'p420 47224': { down: 'extend', up: 'retract', source: 'book 2 page 36' } }, 'p507 4695');
    expect(f.result).toBe('works');
    const [down, up] = f.air as { place: string; drove: Record<string, number>; stopped: Record<string, string> }[];
    expect([down.place, Math.sign(down.drove['p420 47224']), down.stopped['p420 47224']]).toEqual(['down', 1, 'end']);
    // Up, a part of the arm stops it on the way in, and which part it is hangs on a hair: 31.1 LDU in, the
    // boom's liftarm p375 and the bent liftarm p485 graze (parts 0.011 LDU from where they were pass), and
    // past them p335 and p477 meet, 40.7 in.
    expect(up.place).toBe('up');
    expect(['blocked: p375 40490 meets p485 32348', 'blocked: p335 32009 meets p477 32348']).toContain(up.stopped['p420 47224']);
    expect(up.drove['p420 47224']).toBeLessThan(-31);
    expect(up.drove['p420 47224']).toBeGreaterThan(-41);
    expect(f.air[0].movedParts).toContain('p424 32278 against p417 32009');
  }, 120_000);
  it('judges a way against the page: the same lever with the page read the other way is not working', () => {
    const f = check(3, { 'p420 47224': { down: 'retract', up: 'extend', source: 'a page read the wrong way' } }, 'p507 4695');
    expect(f.result).toBe('partly');
    expect(f.cause).toBe('other-motion');
  }, 120_000);
  // The switch (decision 574, piece 5): the air held by default; KINEBRICK_AIR_HELD=off turns it off.
  it('works the lever with the air held by default, and not with KINEBRICK_AIR_HELD=off', () => {
    const ways = { 'p420 47224': { down: 'extend' as const, up: 'retract' as const, source: 'book 2 page 36' } };
    expect(check(3, ways, 'p507 4695', undefined).air).toBeTruthy();
    const off = check(3, ways, 'p507 4695', 'off');
    expect(off.air).toBeUndefined();
  }, 240_000);
});

