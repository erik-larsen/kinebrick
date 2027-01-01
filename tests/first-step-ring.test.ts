import { describe, expect, it } from 'vitest';
import { shiftOrTurnFirst, shiftOrTurnFirstSteps } from '../src/first-steps.ts';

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

// A ring that a changeover catch holds goes where the catch's fork stands, so the step turns the
// catch. A stand-in: a lever at an angle, the ring at -10 below -0.1 rad, at 10 above 0.1, else in
// neutral; a shift is due while the ring is not where the lever puts it, and done at the drag's end.
describe("a row's first step on a ring that a catch holds", () => {
  const viewer = (angle: number) => {
    const placeAt = (a: number) => (a < -0.1 ? -10 : a > 0.1 ? 10 : 0);
    const slide = { position: placeAt(angle), positions: [-10, 0, 10], built: 0 };
    const ends: number[] = [];
    const k = {
      mech: { bodyOf: [0, 1, 2], roles: [] },
      kin: {
        whole: (body: number) => body,
        parentLink: () => ({ joint: 0 }),
        jointMotion: () => ({}),
        holdWhatTheDragDoesntNeed: () => {},
        letGoAfterDrag: () => {},
        turnJoint: (_joint: number, by: number) => { angle += by; return by; },
        snapshot: () => angle,
        restore: (was: number) => { angle = was; },
      },
      setup: {
        slideOf: () => slide,
        shift: () => { throw new Error('a ring on a catch is not slid by itself'); },
        blockedBy: () => null,
        onDragEnded: () => { slide.position = placeAt(angle); ends.push(slide.position); },
      },
      catchOf: () => 2,
      catchShiftsNow: () => (placeAt(angle) === slide.position ? [] : [[1, placeAt(angle)]]),
    };
    return { k, slide, ends };
  };
  it('goes one place, as before', () => {
    const a = viewer(0);
    expect(shiftOrTurnFirst(a.k, 1, 10, null)).toBe(true);
    expect(a.ends).toEqual([10]);
  });
  it('goes through neutral to the far place where the ring was slid to the other gear by hand', () => {
    // The 42039's ring at 10 (its lever turned 0.14 rad by hand) for the row whose step is "by -10".
    const a = viewer(0.14);
    expect(shiftOrTurnFirst(a.k, 1, -10, null)).toBe(true);
    expect(a.ends).toEqual([0, -10]);
    const b = viewer(-0.14);
    expect(shiftOrTurnFirst(b.k, 1, 10, null)).toBe(true);
    expect(b.ends).toEqual([0, 10]);
  });
  it('pauses before the shift till its reading is there, but not where the step is done at once', () => {
    const a = viewer(0);
    let left = 5;
    const asked: number[] = [];
    const k = { ...a.k, setup: { ...a.k.setup, shiftReads: () => { asked.push(a.ends.length); return left-- > 0; } } };
    const steps = shiftOrTurnFirstSteps(k, 1, 10, null, 0.1);
    let pauses = 0;
    while (!steps.next().done) pauses++;
    expect(a.ends).toEqual([10]);
    expect(asked).toEqual([0, 0, 0, 0, 0, 0]);
    expect(pauses).toBeGreaterThanOrEqual(5);
    const b = viewer(0);
    expect(shiftOrTurnFirst({ ...b.k, setup: { ...b.k.setup, shiftReads: () => true } }, 1, 10, null)).toBe(true);
    expect(b.ends).toEqual([10]);
  });
  it('does nothing where the ring stands there already', () => {
    const a = viewer(0.14);
    expect(shiftOrTurnFirst(a.k, 1, 10, null)).toBe(false);
    expect(a.ends).toEqual([]);
  });
});
