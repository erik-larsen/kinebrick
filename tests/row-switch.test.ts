import { describe, expect, it } from 'vitest';
import { shiftOrTurnFirst, stepOffset } from '../src/first-steps.ts';
import { noteLever, RowWait, type StepDone, toPutBack } from '../src/row-settings.ts';

// Play on another row puts back only what the earlier row set (src/row-settings.ts; Erik's report
// of 18 December 2026 on the 8258: the turntable played, then the boom, and the turntable went back
// to where the model was loaded).
describe('what Play on another row puts back', () => {
  // The 8258's turntable row has set its selector lever p171; the boom's row sets another, p166.
  const turntable = { row: 4, lifted: false, frozen: [], steps: [{ control: 171, slide: false }] };
  it('holds again the pins the earlier row freed, but not those this row frees too', () => {
    const set = { row: 9, lifted: false, frozen: [], steps: [], pins: new Map([[153, 9], [180, 9], [175, 5]]) };
    expect(toPutBack(set, { n: 5, shift: [153] }).hold).toEqual([180]);
    expect(toPutBack(set, { n: 4 }).hold).toEqual([153, 180, 175]);
    expect(toPutBack(set, { n: 9 }).hold).toEqual([]);
  });
  it("undoes the earlier row's first step, and nothing else, where the new row sets another control", () => {
    expect(toPutBack(turntable, { n: 3, first: [{ control: 166 }] })).toEqual({ unfreeze: [], unlift: false, undo: [{ control: 171, slide: false }], hold: [] });
  });
  it('leaves a control that the new row sets itself: its own step brings it to its place', () => {
    expect(toPutBack(turntable, { n: 5, first: [{ control: 171 }] }).undo).toEqual([]);
  });
  it('puts nothing back for the row that set it', () => {
    const set = { row: 4, lifted: true, frozen: [12], steps: [{ control: 171, slide: false }] };
    expect(toPutBack(set, { n: 4, lifted: true, first: [{ control: 171 }] })).toEqual({ unfreeze: [], unlift: false, undo: [], hold: [] });
  });
  it('lets the held parts go, and takes the lift off only where the new row is not lifted', () => {
    const set = { row: 2, lifted: true, frozen: [12, 40], steps: [] };
    expect(toPutBack(set, { n: 3 })).toEqual({ unfreeze: [12, 40], unlift: true, undo: [], hold: [] });
    expect(toPutBack(set, { n: 3, lifted: true })).toEqual({ unfreeze: [12, 40], unlift: false, undo: [], hold: [] });
    // A lift the card did not set (a user's) is not the card's to take off.
    expect(toPutBack({ ...set, lifted: false }, { n: 3 }).unlift).toBe(false);
  });
  it('tries again at the next Play, of any row, after a step could not be put back (the card then knows no row that set it)', () => {
    const left = { row: -1, lifted: false, frozen: [], steps: [{ control: 171, slide: false }] };
    expect(toPutBack(left, { n: 4 }).undo).toEqual([{ control: 171, slide: false }]);
    expect(toPutBack(left, { n: 3, first: [{ control: 166 }] }).undo).toEqual([{ control: 171, slide: false }]);
  });
  it('undoes the steps the last done first, each control once, a slide marked as one', () => {
    const set = { row: 7, lifted: false, frozen: [], steps: [{ control: 5, slide: true }, { control: 9, slide: false }, { control: 30, slide: false }] };
    expect(toPutBack(set, { n: 8, first: [{ control: 9 }] }).undo).toEqual([{ control: 30, slide: false }, { control: 5, slide: true }]);
  });
  it("leaves the row's own control, which its motor turned on from where a step had set it (the 42068's knob p309)", () => {
    const set = { row: 8, lifted: false, frozen: [], steps: [{ control: 327, slide: false, own: false }, { control: 309, slide: false, own: true }] };
    expect(toPutBack(set, { n: 1 }).undo.map((s) => s.control)).toEqual([327]);
  });
  it("turns back the valve lever an air row worked, after its own first steps' levers in turn (the 8862's rows 7 to 9)", () => {
    // Row 8 raises the boom first by p660, then works the dipper arm's valve p661.
    const steps: StepDone[] = [{ control: 660, slide: false }];
    noteLever(steps, 661);
    noteLever(steps, 661); // Play pressed again on the same row
    const set = { row: 8, lifted: false, frozen: [], steps };
    expect(toPutBack(set, { n: 9 }).undo.map((s) => s.control)).toEqual([661, 660]);
    // Told apart from a first step's: the page notes that it turned this one home.
    expect(toPutBack(set, { n: 9 }).undo.map((s) => s.lever)).toEqual([true, undefined]);
    expect(toPutBack(set, { n: 8, first: [{ control: 660 }] }).undo).toEqual([]);
    // Row 7 left, and row 8's own first step sets the boom's lever itself.
    expect(toPutBack({ ...set, row: 7, steps: [{ control: 660, slide: false }] }, { n: 8, first: [{ control: 660 }] }).undo).toEqual([]);
  });
});

// Play pressed again on a row still at its first steps: the 41999's function 7 threw "reading 'clone'" then,
// and functions 2 and 6, played after it, ended there (gate 763's Play test).
describe('Play pressed again while a row still does what comes before its motor', () => {
  // The card's Play cut down to its order: the steps marked done at their start, the pins freed and the
  // motor begun once this press's wait is over, if no other press came after it.
  const card = () => {
    const wait = new RowWait();
    const said: string[] = [];
    let row = -1;
    let undone = 0;
    let asks = 0;
    let end: (went: boolean | string) => void = () => {};
    const prepared = new Set<number>();
    const prepare = (n: number): Promise<boolean | string> | null => {
      const going = row === n ? wait.of(n, undone) : null;
      if (going) return going;
      if (row !== n) {
        undone++;
        prepared.clear();
      }
      row = n;
      if (prepared.has(n)) return null;
      prepared.add(n);
      said.push(`steps ${n}`);
      return wait.keep(n, undone, new Promise((resolve) => (end = resolve)));
    };
    const press = (n: number) => {
      const steps = prepare(n);
      const ask = ++asks;
      const begin = () => said.push(`motor ${n}`);
      if (!steps) return void begin();
      void steps.then((went) => (went === true && ask === asks ? begin() : 0), () => said.push('threw'));
    };
    const reset = () => {
      undone++;
      asks++;
      row = -1;
      prepared.clear();
    };
    return { press, reset, said, wait, end: async (went: boolean | string) => { end(went); await new Promise((r) => setTimeout(r)); } };
  };
  it('waits for the steps under way, does them once and starts its motor once', async () => {
    const c = card();
    c.press(7);
    c.press(7);
    c.press(7);
    expect(c.said).toEqual(['steps 7']);
    await c.end(true);
    expect(c.said).toEqual(['steps 7', 'motor 7']);
  });
  it('starts at once where the steps are done', async () => {
    const c = card();
    c.press(7);
    await c.end(true);
    c.press(7);
    expect(c.said).toEqual(['steps 7', 'motor 7', 'motor 7']);
  });
  it('starts nothing where the steps under way stop short', async () => {
    const c = card();
    c.press(7);
    c.press(7);
    await c.end('p1190, which this row turns first, went 3 of 77 degrees');
    expect(c.said).toEqual(['steps 7']);
    expect(c.wait.of(7, 1)).toBeNull();
  });
  it('does not wait for steps that Reset or another row has stopped', () => {
    const c = card();
    c.press(7);
    c.reset();
    c.press(7);
    expect(c.said).toEqual(['steps 7', 'steps 7']);
    c.press(5);
    expect(c.said).toEqual(['steps 7', 'steps 7', 'steps 5']);
  });
  it('keeps a later wait where an earlier one ends after it', async () => {
    const wait = new RowWait();
    let first: (went: boolean) => void = () => {};
    void wait.keep(7, 1, new Promise((resolve) => (first = resolve)));
    const second = wait.keep(5, 2, new Promise(() => {}));
    first(false);
    await new Promise((r) => setTimeout(r));
    expect(wait.of(7, 1)).toBeNull();
    expect(wait.of(5, 2)).toBe(second);
  });
});

// A turned first step is counted from the joint's angle in the model as loaded, as a ring's from its
// place as built (shiftOrTurnFirstSteps and stepOffset in src/first-steps.ts). A stand-in for the
// viewer: a lever on one joint, turned as a drag turns it.
describe("a row's turned first step, counted from the model as loaded", () => {
  const viewer = (angle: number) => {
    const kin = {
      whole: (body: number) => body,
      jointAngles: [angle],
      parentLink: () => ({ joint: 0 }),
      turnsLikeAKnob: () => false,
      jointMotion: () => ({}),
      holdWhatTheDragDoesntNeed: () => {},
      letGoAfterDrag: () => {},
      turnJoint: (joint: number, by: number) => { kin.jointAngles[joint] += by; return by; },
    };
    const k = { mech: { roles: [], bodyOf: [0, 1] }, kin, setup: { slideOf: () => null, blockedBy: () => null, onDragEnded: () => {} } };
    return { k, kin };
  };
  it('turns it by the amount from the model as loaded, as before', () => {
    const a = viewer(0);
    expect(shiftOrTurnFirst(a.k, 1, 0.4, null)).toBe(true);
    expect(a.kin.jointAngles[0]).toBeCloseTo(0.4, 12);
  });
  it('does nothing where an earlier row or a hand has left it at the place already', () => {
    const a = viewer(0.4);
    expect(shiftOrTurnFirst(a.k, 1, 0.4, null)).toBe(false);
    expect(a.kin.jointAngles[0]).toBeCloseTo(0.4, 12);
  });
  it('brings it to its place, not past it, from wherever it stands', () => {
    const a = viewer(0.4);
    expect(shiftOrTurnFirst(a.k, 1, -0.4, null)).toBe(true);
    expect(a.kin.jointAngles[0]).toBeCloseTo(-0.4, 12);
    const b = viewer(0.25);
    expect(shiftOrTurnFirst(b.k, 1, 0.4, null)).toBe(true);
    expect(b.kin.jointAngles[0]).toBeCloseTo(0.4, 12);
  });
  it('a step of 0 puts it back to its place as loaded, which is how a change of row undoes it', () => {
    const a = viewer(0.4);
    expect(stepOffset(a.k, 1)).toBeCloseTo(0.4, 12);
    expect(shiftOrTurnFirst(a.k, 1, 0, null)).toBe(true);
    expect(stepOffset(a.k, 1)).toBeCloseTo(0, 12);
  });
  it('turns a knob back to its place in one turn where the camera sees it the other way round', () => {
    // A lever at 0.4 of a travel from -0.5 to 0.5, turned as a knob, which goes by how the camera
    // sees it: here the other way round. Asked back to 0, it goes there and never out to its end.
    const kin = { whole: (body: number) => body, jointAngles: [0.4], parentLink: () => ({ joint: 0 }), turnsLikeAKnob: () => true };
    const been: number[] = [];
    const interaction = {
      turnSense: () => -1,
      *turnPartSteps(_part: number, angle: number): Generator<void, number> {
        const to = Math.max(-0.5, Math.min(0.5, kin.jointAngles[0] - angle));
        const went = to - kin.jointAngles[0];
        kin.jointAngles[0] = to;
        been.push(to);
        return went;
      },
    };
    const k = { mech: { roles: [], bodyOf: [0, 1] }, kin, interaction, setup: { slideOf: () => null, camera: { position: null }, onDragEnded: () => {} } };
    expect(shiftOrTurnFirst(k, 1, 0, null)).toBe(true);
    expect(kin.jointAngles[0]).toBeCloseTo(0, 12);
    expect(been).toHaveLength(1);
  });
  it('says how far a ring stands from its place as built', () => {
    const k = { mech: { roles: [], bodyOf: [0, 1] }, kin: {}, setup: { slideOf: () => ({ position: 10, built: 0, positions: [-10, 0, 10] }) } };
    expect(stepOffset(k, 1)).toBe(10);
  });
});
