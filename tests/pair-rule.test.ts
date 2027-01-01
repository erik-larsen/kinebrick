import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { motorWorks, pairsOf } from '../scripts/drags/pair-rule.ts';
import { modelName } from '../scripts/green.ts';
import { switchesOf } from '../scripts/runner/viewer.ts';
import { panelsOf, type PanelRow } from '../src/panel-rows.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));

describe("which switches between two rows the pairs' run plays", () => {
  it('goes from every row that leaves something to every other row, but not within a group', () => {
    const row = (n: number, has: Partial<PanelRow> = {}) => ({ n, ...has }) as PanelRow;
    // Function 1 leaves nothing, 2 is lifted, 3 steers, and 4 sets a first step and is of a group with 5.
    const rows = [row(1), row(2, { lifted: true }), row(3), row(4, { first: [{ control: 7, by: 1 }], group: [4, 5] }), row(5, { group: [4, 5] })];
    expect(pairsOf(rows, new Set([3]), new Set()).map(([from, to]) => `${rows[from].n}-${rows[to].n}`)).toEqual(['2-1', '2-3', '2-4', '2-5', '3-1', '3-2', '3-4', '3-5', '4-1', '4-2', '4-3']);
  });

  it('goes twice from a steering that a motor works: from its first end, and from its other after some rounds', () => {
    const rows = [{ n: 1 }, { n: 2 }, { n: 3 }] as PanelRow[];
    const tracks = { n: 1, controls: [{ part: 13, endless: true, open: [true, true] }] } as PanelRow;
    expect(pairsOf([tracks, rows[1]], new Set([1]), new Set([1]))).toEqual([[0, 1, false]]); // no end to turn back at
    // Function 1 steers by a motor, 2 is a motor's that does not steer, 3 steers by hand.
    expect(pairsOf(rows, new Set([1, 3]), new Set([1, 2])).map(([from, to, back]) => `${rows[from].n}${back ? 'b' : ''}-${rows[to].n}`)).toEqual(['1-2', '1b-2', '1-3', '1b-3', '3-1', '3-2']);
  });

  it("tells a motor by the list's control, and by the first of several", () => {
    const record = { curated: { functions: [{ control: 'p0 22169' }, { control: ['p13 u9367c02', 'p5 3648b'] }, { control: 'p136 3648b' }] } } as unknown as Parameters<typeof motorWorks>[0];
    expect([1, 2, 3, 4].map((n) => motorWorks(record, n, read('data/roles.json')))).toEqual([true, true, false, false]);
  });

  it("goes from an air row too, as it leaves its valve's lever worked", () => {
    const rows = [{ n: 1, air: true }, { n: 2 }, { n: 3, air: true }] as PanelRow[];
    expect(pairsOf(rows, new Set(), new Set()).map(([from, to]) => `${rows[from].n}-${rows[to].n}`)).toEqual(['1-2', '1-3', '3-1', '3-2']);
  });

  // The runners' report counts the switches ahead of a run; the record says how many the run then played. Only the rows
  // that the run had are counted, as another gate may show others.
  // (None with air rows until their pairs have been played by the rule of 31 December 2026, which has them.)
  it.each(['8275-1', '8258-1', '42070-1'])('%s: the report counts as many as the run played', (set) => {
    const record = read(`data/sets/${set}.json`);
    // A row held since the run is not on the card any more, but the run played it: it counts as the check found it
    // (the 8275's function 5, held at join 765's close, 31 December 2026).
    record.generated.functions = record.generated.functions.map((f: { hold?: object; found?: object }) => (f.hold && f.found ? f.found : f));
    const shown = { functions: record.curated.functions.map((_: unknown, i: number) => ({ function: i + 1, verdict: 'shown' })) };
    const cards = [...panelsOf(set, record, shown, [], read('data/mechanisms.json').kinds, 'all')];
    for (const { model, rows, pairs } of read(`data/pairs/${set}.json`).models) {
      const card = cards.find(([file]) => modelName(file) === model)![1];
      const played = card.rows.filter((r) => rows.includes(r.n));
      expect(played.length).toBe(rows.length);
      expect(pairs).toBeGreaterThan(0);
      expect(switchesOf(played, record, read('data/roles.json'))).toBe(pairs);
    }
  });
});
