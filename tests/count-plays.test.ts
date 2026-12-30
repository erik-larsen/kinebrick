import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compare, count, strokesOf, type Play } from '../scripts/count-plays.ts';

// The count of what the Play button's motor does over time (scripts/count-plays.ts).
const HOT_ROD = 'omr/42022-1 Hot Rod.mpd';

describe('the strokes of a Play', () => {
  it('go from one turn back to the next, and name the first and last turn each way', () => {
    expect(strokesOf([10, -5, 8, 7.5, 7.9, -4])).toEqual({ strokes: 5, short: 2, shortest: 0.40000000000000036, first: [10, -5], last: [7.9, -4] });
  });
  it('are none where it never turned back, or once', () => {
    expect(strokesOf([])).toMatchObject({ strokes: 0, shortest: null, first: [null, null] });
    expect(strokesOf([3])).toMatchObject({ strokes: 0, shortest: null });
  });
});

describe('two counts compared', () => {
  const play = (more: Partial<Play>): Play => ({ row: '42037/4', part: 58, way: 1, ms: 20, rpm: 15, frames: 500, stop: null, strokes: 9, short: 0, shortest: 5, jumps: [], first: [2, -36], last: [2, -36], open: 0, ...more });
  it('name what is worse and what is better, by the same Play', () => {
    const before = [play({}), play({ way: -1, short: 4 }), play({ ms: 25 })];
    const after = [play({ stop: { frame: 152, why: 'Stopped' } }), play({ way: -1 }), play({ ms: 25, last: [2, -1] }), play({ ms: 33, short: 9 })];
    const { worse, better, both } = compare(before, after);
    expect(both).toBe(3);
    expect(worse).toEqual(['42037/4 p58 up first, 15 rpm, 20 ms: stops at frame 152 (Stopped)', '42037/4 p58 up first, 15 rpm, 25 ms: its swing dies away']);
    expect(better).toEqual(['42037/4 p58 down first, 15 rpm, 20 ms: 4 -> 0 strokes under 1 degree']);
  });
});

// The 42022's steering (function 1) turns back at its lock, 51.65 degrees one way. Its whole first step back meets p200
// with p61. Asked a smaller one there, as an arm between two slides' ends must be, it went 0.8 degrees, took that for
// its other end, and trembled between the two for the rest of its Play (157 strokes in 5 s at frames of 20 ms).
describe('the steering of the 42022 as the card plays it', () => {
  it.skipIf(!existsSync(HOT_ROD))('does not tremble at its lock', async () => {
    const plays: Play[] = [];
    await count(process.cwd(), ['42022/1'], [20, 25], [60], 5, (p) => plays.push(p), [1]);
    expect(plays.map((p) => [p.ms, p.short, p.stop])).toEqual([[20, 0, null], [25, 0, null]]);
    expect(Math.min(...plays.map((p) => p.strokes))).toBeGreaterThan(8);
  }, 240_000);
});
