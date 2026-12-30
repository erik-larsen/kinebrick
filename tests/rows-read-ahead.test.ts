// The readings that Play on the Mechanisms card's rows will need, made ahead by the viewer's helper (see
// readRowsAhead in src/main.ts): which, and that each is the page's own, a rope read from the parts' shapes
// among them. scripts/rows-read-ahead.ts does the same over every set.
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { rowsReadAhead } from '../scripts/rows-read-ahead.ts';
import { rowsToRead } from '../src/panel-rows.ts';

const fileOf = (set: string) => (existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith(`${set} `) && f.endsWith('.mpd')) : undefined);

describe('the rows read ahead', () => {
  it('are the lots of pins their Play would free now, each once', () => {
    const rows = [{ shift: [5, 3] }, {}, { shift: [3, 5] }, { shift: [7] }, { shift: [] }];
    expect(rowsToRead(rows, new Set())).toEqual([[3, 5], [7]]);
    // The row of 3 and 5 played before: only what is not free yet.
    expect(rowsToRead(rows, new Set([3, 5]))).toEqual([[7]]);
    expect(rowsToRead([{ shift: [3, 5] }], new Set([3]))).toEqual([[5]]);
  });

  it('are not those of a row whose first steps slide or shift a part, but of one whose steps only turn', () => {
    expect(rowsToRead([{ shift: [1], first: [{ slide: true }] }, { shift: [2], first: [{ place: 4 }] }, { shift: [3], first: [{}] }], new Set())).toEqual([[3]]);
  });

  // The 42004: four rows, each after each other. The 42038: a rope, read from the parts' shapes, which the helper
  // is told with the model, or else asks for.
  for (const [set, ropes, tell] of [['42004-1', 0, true], ['42038-1', 1, true], ['42038-1', 1, false]] as const) {
    it.skipIf(!fileOf(set) || !existsSync('ldraw/parts') || !existsSync('packed/pieces.json'))(`are the page's own readings (the ${set}${tell ? '' : ', told nothing beforehand'})`, async () => {
      const r = await rowsReadAhead(set, `omr/${fileOf(set)}`, () => {
        vi.resetModules();
        return import('../src/pinWorker.ts');
      }, tell);
      expect(r.ropes).toBe(ropes);
      expect(r.found.length).toBeGreaterThan(0);
      for (const f of r.found) expect([f.before, f.lot, f.same, f.key]).toEqual([f.before, f.lot, true, true]);
      // Early, without the shapes: the 42004's first row, not the 42038, which has a rope.
      expect(r.early && { ...r.early, ms: 0 }).toEqual(ropes ? null : { same: true, key: true, asked: 0, ms: 0 });
      if (tell) expect(r.found[0].asked).toBe(0);
      else expect(r.found[0].asked).toBeGreaterThan(0);
    }, 240_000);
  }
});
