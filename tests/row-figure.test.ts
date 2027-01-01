// The frame figure of a row in the Play test (scripts/drags/row-figure.ts), and its first play beside it in the
// status and in the gate's report.
import { describe, expect, it } from 'vitest';
import type { FrameFigures } from '../scripts/drags/drag.ts';
import { MANY, openedPlays, playsNeeded, rowFigure, UNDER_MOST, wasMixed } from '../scripts/drags/row-figure.ts';
import { statusOf } from '../scripts/green.ts';

const f = (worst: number) => ({ worst, median: 30, pressMs: 5, load: 2 }) as FrameFigures;
// Plays a row whose plays, the first included, have these worst seconds, as panel.ts does.
function play(worst: number[], known = false) {
  const [first, ...rest] = worst.map(f);
  const later = [rest[0]];
  while (later.length < playsNeeded(first, later, known)) later.push(rest[later.length]);
  return rowFigure(later)!;
}

describe("a row's frame figure", () => {
  it('is the second play where the first two are clear of the bar', () => {
    expect(play([10, 12])).toMatchObject({ worst: 12, plays: { of: 1, under: 0 } });
    expect(play([60, 58])).toMatchObject({ worst: 58, plays: { of: 1, under: 0 } });
  });

  it('is the middle one of three later plays where the first is slow, or the second near the bar', () => {
    // The 42055's function 6, by plays of 31 December: its first play is always lost, and was all that stood behind the second.
    expect(play([0, 12, 13, 11])).toMatchObject({ worst: 12, plays: { of: 3, under: 0 } });
    expect(play([20, 11, 14, 13])).toMatchObject({ worst: 13, plays: { of: 3, under: 0 } });
    // The 42131's function 5: slow in every play.
    expect(play([2, 6, 7, 8])).toMatchObject({ worst: 7, plays: { of: 3, under: 3 } });
  });

  it('is under the bar where three or more of nine are, once three lie on both sides of it', () => {
    expect(play([26, 6, 27, 28, 27, 26, 27, 27, 28, 29])).toMatchObject({ worst: 27, plays: { of: 9, under: 1 } });
    expect(play([26, 6, 27, 28, 27, 26, 6, 27, 28, 29])).toMatchObject({ worst: 26, plays: { of: 9, under: 2 } });
    expect(play([26, 6, 27, 28, 27, 6, 6, 27, 28, 29])).toMatchObject({ worst: 6, plays: { of: 9, under: 3 } });
    // In whatever way the nine fall, the figure is under the bar in just that case.
    for (let bits = 0; bits < 2 ** MANY; bits++) {
      const all = Array.from({ length: MANY }, (_, k) => f(bits & (1 << k) ? 6 : 27));
      const x = rowFigure(all)!;
      expect(x.worst < 10).toBe(x.plays.under >= UNDER_MOST);
    }
  });

  it('is of nine plays at once where the record has nine on both sides of the bar', () => {
    expect(wasMixed(play([26, 6, 27, 28, 27, 26, 27, 27, 28, 29]))).toBe(true);
    // Two good plays, which would else have been enough.
    expect(play([26, 27, 6, 6, 27, 6, 28, 29, 6, 27], true)).toMatchObject({ worst: 6, plays: { of: 9, under: 4 } });
    // Not where all nine were on one side, nor in a record from before this measure.
    expect(wasMixed(play([26, ...Array(9).fill(27)], true))).toBe(false);
    expect(wasMixed({ plays: { of: 3, under: 1 } })).toBe(false);
    expect(wasMixed({ worst: 26 } as any)).toBe(false);
    expect(wasMixed(undefined)).toBe(false);
  });

  it('is there where a further play was cut off, and none where no later play has frames', () => {
    expect(rowFigure([f(12), f(8)])).toMatchObject({ worst: 8, plays: { of: 2, under: 1 } });
    expect(rowFigure([])).toBeNull();
  });
});

describe("a row's first play", () => {
  const record = { set: '1-1', curated: { model: 'models/1-1.mpd', functions: [{ control: 'p1 3000' }, { control: 'p2 3000' }] }, generated: { functions: [{ result: 'works' }, { result: 'works' }] } };
  const swept = { date: '2027-01-01', commit: 'x', roll: null, functions: [1, 2].map((n) => ({ function: n, verdict: 'shown', fps: f(60) })) };
  const opened = { commit: 'x', date: '2027-01-01' };
  const panel = { functions: [{ function: 1, verdict: 'plays', fps: f(12), firstPlay: { ...f(0), opened } }, { function: 2, verdict: 'plays', fps: f(12), firstPlay: { ...f(30), opened } }] };

  it('is one play in the opened model, or the middle one of three where that is slow, all on a quiet machine', () => {
    const at = (worst: number, load = 4) => ({ ...f(worst), load });
    const worst = (plays: ReturnType<typeof at>[]) => openedPlays(plays)?.map((x) => x.worst) ?? null;
    expect(worst([])).toBeNull();
    expect(worst([at(12)])).toEqual([12]);
    // At 12 or more it is proof at any load.
    expect(worst([at(30, 20)])).toEqual([30]);
    // The 42055's function 6, by its plays of 31 December.
    expect(worst([at(11)])).toBeNull();
    expect(worst([at(10), at(9)])).toBeNull();
    expect(worst([at(10), at(9), at(10)])).toEqual([10, 9, 10]);
    expect(rowFigure(openedPlays([at(10), at(9), at(10)])!)).toMatchObject({ worst: 10, plays: { of: 3, under: 1 } });
    expect(rowFigure(openedPlays([at(9), at(30), at(8)])!)).toMatchObject({ worst: 9, plays: { of: 3, under: 2 } });
    // Slow at a load over 12 is no proof: the next play is then the first; and the three are three quiet ones.
    expect(worst([at(3, 13)])).toBeNull();
    expect(worst([at(3, 13), at(25)])).toEqual([25]);
    expect(worst([at(9), at(3, 13), at(11), at(20, 14)])).toBeNull();
    expect(worst([at(9), at(3, 13), at(11), at(20, 14), at(12, 12)])).toEqual([9, 11, 12]);
  });

  it('holds its set back where it is under the bar (decision 788)', () => {
    const s = statusOf(record, swept, panel);
    expect(s).toMatchObject({ bucket: 3, firstPlays: [['fn 1', 0, 5]], firstPlaysMissing: [] });
    expect(s.slow).toMatchObject({ below: [['fn 1 in its first play', 0, 5]], loaded: [] });
  });

  it('is listed as not yet measured, and holds nothing back, where its record has none or one that is no proof', () => {
    const [one, two] = panel.functions;
    const none = statusOf(record, swept, { functions: [{ ...one, firstPlay: undefined }, two] });
    expect(none).toMatchObject({ bucket: 4, firstPlays: [], firstPlaysMissing: [1], slow: { below: [], loaded: [] } });
    const busy = statusOf(record, swept, { functions: [{ ...one, firstPlay: { ...f(0), load: 20, opened } }, two] });
    expect(busy).toMatchObject({ bucket: 4, firstPlays: [], firstPlaysMissing: [1], slow: { below: [], loaded: [] } });
    // The first of a gate's plays, after other rows in the same page, is no such first play, slow or not.
    for (const worst of [0, 30]) expect(statusOf(record, swept, { functions: [{ ...one, firstPlay: f(worst) }, two] })).toMatchObject({ bucket: 4, firstPlays: [], firstPlaysMissing: [1], slow: { below: [], loaded: [] } });
    // At the bar or over it, it is proof at any load; and a row that does not play has no first play to measure.
    const over = statusOf(record, swept, { functions: [{ ...one, firstPlay: { ...f(10), load: 20, opened } }, { ...two, verdict: 'does not play', firstPlay: undefined }] });
    expect(over).toMatchObject({ firstPlays: [], firstPlaysMissing: [] });
  });
});
