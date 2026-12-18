import { describe, expect, it } from 'vitest';
import { shiftOrTurnFirst } from '../src/first-steps.ts';

// A row's first step on a driving ring is counted from where the ring stood in the model as loaded,
// not from where it stands now (shiftOrTurnFirstSteps in src/first-steps.ts): the 42039's functions
// 8 and 9 set one ring by 10 and by -10. A stand-in for the viewer: a ring with its click-in places,
// and a note of where it was shifted to.
describe("a row's first step on a ring", () => {
  const viewer = (position: number, built: number | undefined) => {
    const shifted: number[] = [];
    const slide = { position, positions: [-10, 0, 10], ...(built === undefined ? {} : { built }) };
    const k = {
      setup: {
        slideOf: () => slide,
        shift: (_part: number, to: number) => { shifted.push(to); slide.position = to; },
        onDragEnded: () => {},
      },
      catchOf: () => null,
    };
    return { k, shifted };
  };
  it('goes by its amount from the place as loaded where the ring has been slid since', () => {
    // Loaded in neutral, then slid to +10 by hand: "by -10" is the gear at -10, not neutral.
    const a = viewer(10, 0);
    expect(shiftOrTurnFirst(a.k, 1, -10, null)).toBe(true);
    expect(a.shifted).toEqual([-10]);
    // The same ring, "by 10": it stands there already, so nothing is done.
    const b = viewer(10, 0);
    expect(shiftOrTurnFirst(b.k, 1, 10, null)).toBe(false);
    expect(b.shifted).toEqual([]);
  });
  it('is as before on a model as loaded', () => {
    const a = viewer(0, 0);
    expect(shiftOrTurnFirst(a.k, 1, 10, null)).toBe(true);
    expect(a.shifted).toEqual([10]);
  });
  it('goes from where the ring stands where the place as loaded is not known', () => {
    const a = viewer(10, undefined);
    expect(shiftOrTurnFirst(a.k, 1, -10, null)).toBe(true);
    expect(a.shifted).toEqual([0]);
  });
});
