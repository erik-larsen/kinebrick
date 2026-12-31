// The readings that the rows' driving rings will need, made ahead by the viewer's helper (src/rings-ahead.ts):
// that they are the ones the page comes to need, and the page's own. scripts/rings-read-ahead.ts does every set.
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ringsFromHelper, ringsReadAhead } from '../scripts/rings-read-ahead.ts';

const fileOf = (set: string) => (existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith(`${set} `) && f.endsWith('.mpd')) : undefined);
const lacks = (set: string) => !fileOf(set) || !existsSync('ldraw/parts') || !existsSync('packed/pieces.json');

describe('the rings read ahead', () => {
  // The 42024: a catch linked to the row's control, and two rows whose first step turns that control.
  it.skipIf(lacks('42024-1'))('are at each place that a row brings them to, in its order (the 42024)', async () => {
    const r = await ringsReadAhead('42024-1', `omr/${fileOf('42024-1')}`);
    expect(r.ahead.map(({ rows, rings }) => [rows, ...rings])).toEqual([[[2, 4], [561, 5]], [[2], [561, 0]], [[2, 3], [561, -5]]]);
    expect(r.found.map((f) => [f.row, f.needed, f.met])).toEqual([[2, 3, 3], [3, 1, 1], [4, 1, 1]]);
  }, 240_000);

  it.skipIf(lacks('42024-1'))('are worked out by the helper, whose readings of them are the page\'s own', async () => {
    const r = await ringsFromHelper('42024-1', `omr/${fileOf('42024-1')}`, () => {
      vi.resetModules();
      return import('../src/pinWorker.ts');
    });
    expect(r.places.map(({ rows, rings }) => [rows, ...rings])).toEqual([[[2, 4], [561, 5]], [[2], [561, 0]], [[2, 3], [561, -5]]]);
    expect(r.same).toEqual([true, true]);
  }, 240_000);
});
