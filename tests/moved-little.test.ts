import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { littleLines, type Went } from '../scripts/moved-little.ts';
import { lost } from '../scripts/ratchet.ts';

// What the check says of a function that works and moves its parts only a little (scripts/moved-little.ts).
const words = { by: 'the test', date: '2026-12-31', words: 'the lever slides the ring 4 LDU into its place' };
const record = (went: Record<string, Went>, more: object = {}) => ({ result: 'works', went, turned: [[18.85, -18.85]] as [number, number][], ...more });

describe('the functions that move their parts little', () => {
  const small = record({ 'p1 3001': [1.2, 0.4], 'p2 3002': [0, 3.1] }, { movedLittle: true as const });
  it('are named with the part that went farthest, unless the list is marked and signed', () => {
    const line = '1-1 function 1 (Lifts the blade): p2 3002 went farthest, 0 LDU, 3.1 degrees; the control turned 18.85 and -18.85';
    expect(littleLines('1-1', [{ does: 'Lifts the blade' }], [small])).toEqual({ little: [line], needless: [], under: [] });
    expect(littleLines('1-1', [{ does: 'Lifts the blade', movesLittle: { proposed: words } }], [small]).little).toEqual([line]);
    expect(littleLines('1-1', [{ does: 'Lifts the blade', movesLittle: { signedOff: words } }], [small])).toEqual({ little: [], needless: [], under: [] });
    // A held function by what the check found of it; one that does not work is not asked.
    expect(littleLines('1-1', [{ does: 'Lifts the blade' }], [{ result: 'partly', found: small }]).little).toEqual([line]);
    expect(littleLines('1-1', [{ does: 'Lifts the blade' }], [{ ...small, result: 'partly' }]).little).toEqual([]);
  });

  it('are apart from the parts that stayed behind another, and a mark that is not needed is told', () => {
    const one = record({ 'p1 3001': [1.2, 0.4], 'p2 3002': [40, 0], 'p3 3003': [5, 0] });
    const under = ['1-1 function 1 (Lifts the blade): p1 3001 went 1.2 LDU, 0.4 degrees, where p2 3002 went 40 LDU, 0 degrees'];
    expect(littleLines('1-1', [{ does: 'Lifts the blade' }], [one])).toEqual({ little: [], needless: [], under });
    expect(littleLines('1-1', [{ does: 'Lifts the blade', movesLittle: { signedOff: words } }], [one]).needless).toHaveLength(1);
    // None FAR, but its control met an end both ways: it went as far as it goes.
    expect(littleLines('1-1', [{ does: 'Shifts' }], [record({ 'p1 3001': [4, 0] })])).toEqual({ little: [], needless: [], under: [] });
  });

  it('are worse than one whose parts went far before, by the rates of an older record', () => {
    const before = { result: 'works', turned: [[1.5, -1.5]] as [number, number][], rates: [{ 'p2 3002': [0, 20] as [number, number] }] };
    expect(lost(before, small)).toEqual(['it moves its parts only a little (under 5 LDU and 5 degrees), and moved one further']);
    expect(lost({ ...before, rates: [{ 'p2 3002': [0.01, 1] }] }, small)).toEqual([]);
    expect(lost(small, small)).toEqual([]);
  });
});

// The control turned on: function 3 of the 42061, whose part goes 1.9 LDU in 1.5 radians, until it has gone 5.
const FILE = 'omr/42061-1 Telehandler.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))('a control that moves a part little', () => {
  it('is turned on until the part has gone 5 LDU, each way', () => {
    const r = spawnSync(process.execPath, ['--max-old-space-size=4000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', 'data/sets/42061-1.json', '--only', '2'], { encoding: 'utf-8', maxBuffer: 1e8, timeout: 110_000 });
    if (r.error) throw r.error;
    const f = JSON.parse(r.stdout).functions[2];
    expect(f.result).toBe('works');
    expect(f.turned).toEqual([[4, -4]]);
    expect(f.went).toBeUndefined(); // it did go 5, so there is nothing to tell
    expect(f.movedLittle).toBeUndefined();
  }, 120_000);
});
