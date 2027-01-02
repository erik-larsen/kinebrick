import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import { goesHomeSteps, makesRoomSteps, ROOM_TURN, standsAsBuilt, workFirst } from '../src/first-steps.ts';
import { runSteps } from '../src/pieces.ts';

// Play on another row puts back what a row's first steps slid. Where the row's motor has turned one of the parts
// that a lock pin goes back into, that part is turned back first (see holesInLineSteps in src/first-steps.ts).
const ready = (set: string, fn: number) => existsSync('ldraw/parts') && existsSync(rowOf(set, fn).file);
const inFrame = (k: any, part: number): number[] => k.kin.poses[0].clone().invert().multiply(k.matrices()[part]).elements.slice();
const moved = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i]) * (i >= 12 ? 1 : 20)));
// A control turned as its row's motor turns it, `by` radians at most: how far it went.
function turn(k: any, part: number, by: number): number {
  const body = k.kin.whole(k.mech.bodyOf[part]);
  const { joint } = k.kin.parentLink(body);
  k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
  let went = 0;
  for (let n = 0; n < Math.abs(by) / 0.025; n++) {
    const step = k.kin.turnJoint(joint, Math.sign(by) * 0.025, () => k.setup.blockedBy() === null);
    went += step;
    if (Math.abs(step) < 1e-9) break;
  }
  k.kin.letGoAfterDrag();
  return went;
}
const hold = (k: any, parts: number[]) => parts.map((p) => k.kin.whole(k.mech.bodyOf[p])).filter((b) => !k.kin.isFrozen(b)).forEach((b) => k.kin.toggleFreeze(b));

describe('what a row slid first, put back for the next row', () => {
  // Its outriggers (function 5): four lock pins, p88 to p91, the legs p73 and p75, the arms p64 and p65 held.
  it.skipIf(!ready('8270-1', 5))("the 8270's lock pins go in with the legs back in line, and the other rows go", async () => {
    // The last: more than half a turn out, from where the shorter way round is barred.
    for (const way of [1, -1, -4.7]) {
      const k: any = await firstStepsViewer(rowOf('8270-1', 5));
      const parts = [73, 75, 88, 89, 90, 91];
      const built = parts.map((p) => inFrame(k, p));
      hold(k, [64, 65]);
      runSteps(k.run(true));
      hold(k, [64, 65]);
      expect(Math.abs(turn(k, 73, way))).toBeGreaterThan(0.3);
      expect(Math.abs(turn(k, 75, way))).toBeGreaterThan(0.3);
      k.kin.unfreezeAll(); // what the row held is let go before its steps are undone
      expect(runSteps(k.putBack([73, 75], [64, 65]))).toBe(true);
      expect(k.kin.loopOpening().most).toBeLessThan(1e-3);
      parts.forEach((p, i) => expect(moved(built[i], inFrame(k, p))).toBeLessThan(0.1));
      // The controls of functions 2, 3, 6 and 8.
      for (const control of [39, 33, 93]) expect(turn(k, control, 0.4)).toBeCloseTo(0.4, 6);
    }
  }, 120_000);

  // Its door (function 12): p2631 and p2665, whose lock bars p2641 and p2675 go back down beside no hole.
  it.skipIf(!ready('42078-1', 12))("the 42078's door stays open as its lock bars go back", async () => {
    const k: any = await firstStepsViewer(rowOf('42078-1', 12));
    const built = inFrame(k, 2631);
    runSteps(k.run(true));
    turn(k, 2631, 1);
    const open = inFrame(k, 2631);
    expect(moved(built, open)).toBeGreaterThan(20);
    expect(runSteps(k.putBack([2631, 2665], []))).toBe(true);
    expect(moved(open, inFrame(k, 2631))).toBeLessThan(0.1);
  }, 120_000);

  // Its cover (function 4), p506, opened with the pins p499 and p500 pulled out of it.
  it.skipIf(!ready('42095-1', 4))("the 42095's cover closes before its two pins go back in", async () => {
    const k: any = await firstStepsViewer(rowOf('42095-1', 4));
    const built = [499, 500, 506].map((p) => inFrame(k, p));
    runSteps(k.run(true));
    expect(turn(k, 506, -1)).toBeLessThan(-0.2);
    expect(runSteps(k.putBack([506], []))).toBe(true);
    [499, 500, 506].forEach((p, i) => expect(moved(built[i], inFrame(k, p))).toBeLessThan(0.1));
  }, 60_000);

  it.skipIf(!ready('8270-1', 5))('a pin stays out where nothing of the row can bring its holes in line', async () => {
    const k: any = await firstStepsViewer(rowOf('8270-1', 5));
    hold(k, [64, 65]);
    runSteps(k.run(true));
    hold(k, [64, 65]);
    turn(k, 73, 1);
    turn(k, 75, 1);
    k.kin.unfreezeAll();
    // The row says which two stand out of line: the last pin undone first, and what it goes into.
    expect(runSteps(k.putBack([], [64, 65]))).toMatch(/^, where p(88|89|90|91) and p\d+ stand out of line$/);
  }, 60_000);

  // Its hood (function 7), p2928, over the grille p2650, which the row tips forward by 1.2 once its long axle is out.
  // The hood stands in the grille's way where it is a little open, and not where it is shut or further up.
  // One test for each place of the hood, as each opens the model afresh: in one test they took longer than its limit on a slower machine.
  it.skipIf(!ready('42114-1', 7)).each([[0, false], [0.025, true], [0.05, true], [0.1, true], [0.15, true], [0.2, false], [0.26, false]])("the 42114's grille goes home from under the hood, which closes first where they meet (open by %s: %s)", async (open, closes) => {
    const k: any = await firstStepsViewer(rowOf('42114-1', 7));
    const built = [2650, 2928, 2956].map((p) => inFrame(k, p));
    runSteps(k.run(true));
    expect(turn(k, 2928, -open)).toBeCloseTo(-open, 1);
    const opened = inFrame(k, 2928);
    expect(runSteps(k.putBack([2928], []))).toBe(true);
    expect(moved(built[0], inFrame(k, 2650))).toBeLessThan(0.5);
    expect(moved(built[2], inFrame(k, 2956))).toBeLessThan(0.5);
    expect(moved(closes ? built[1] : opened, inFrame(k, 2928))).toBeLessThan(0.1);
    expect([...k.turnedHome]).toEqual(closes ? [2928] : []);
  }, 120_000);

  // The page's note of what it turned home is of one putting back only: a third row, before which the hood is not turned
  // home, finds it empty. Else a hood that then went home by a fault would pass in the test of the pairs of rows.
  it.skipIf(!ready('42114-1', 7))("the 42114's hood, turned home for one row, is not noted so for the next", async () => {
    const k: any = await firstStepsViewer(rowOf('42114-1', 7));
    for (const [open, noted] of [[0.05, [2928]], [0.26, []]] as const) {
      runSteps(k.run(true));
      expect(turn(k, 2928, -open)).toBeCloseTo(-open, 1);
      expect(runSteps(k.putBack([2928], []))).toBe(true);
      expect([...k.turnedHome]).toEqual(noted);
    }
  }, 120_000);

  it.skipIf(!ready('42114-1', 7))('and where nothing of the row can clear its way, the row names the two parts that meet', async () => {
    const k: any = await firstStepsViewer(rowOf('42114-1', 7));
    runSteps(k.run(true));
    turn(k, 2928, -0.05);
    expect(runSteps(k.putBack([], []))).toBe(', where p2650 meets p2947');
  }, 60_000);

  // Its boom (function 2): raised by p139, then slewed by p101 to where it cannot come down again.
  it.skipIf(!ready('42031-1', 2))("the 42031's boom slews back before it comes down, where it stands over something", async () => {
    for (const slew of [0.025, 0.1, 0.3, -0.3]) {
      const k: any = await firstStepsViewer(rowOf('42031-1', 2));
      const built = inFrame(k, 139);
      runSteps(k.run(true));
      expect(turn(k, 101, slew)).toBeCloseTo(slew, 2);
      expect(runSteps(k.putBack([101], []))).toBe(true);
      expect(moved(built, inFrame(k, 139))).toBeLessThan(0.5);
    }
  }, 120_000);

  // Its two front doors (function 7), opened for the shell p1351, which its row then tilts with the pins 1434 and 1462
  // freed. Up to 0.05 the shell stands in the way of the door p1235 (p1338 meets p1242), from 0.075 on no more.
  it.skipIf(!ready('41999-1', 7))("the 41999's shell comes down before its doors close, where it stands in their way", async () => {
    for (const [tilt, comesDown] of [[-0.01, true], [-0.05, true], [-0.1, false], [-0.3, false]] as const) {
      const k: any = await firstStepsViewer(rowOf('41999-1', 7));
      const built = [1190, 1235, 1351].map((p) => inFrame(k, p));
      runSteps(k.run(true));
      k.freePins([1434, 1462]);
      const body = k.kin.whole(k.mech.bodyOf[1351]);
      const { joint } = k.kin.parentLink(body);
      k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
      expect(k.kin.turnJoint(joint, tilt, () => k.setup.blockedBy() === null)).toBeCloseTo(tilt, 6);
      k.kin.letGoAfterDrag();
      const tilted = inFrame(k, 1351);
      expect(runSteps(k.putBack([1351], []))).toBe(true);
      [0, 1].forEach((i) => expect(moved(built[i], inFrame(k, [1190, 1235][i]))).toBeLessThan(comesDown ? 0.5 : Infinity));
      expect(moved(comesDown ? built[2] : tilted, inFrame(k, 1351))).toBeLessThan(0.1);
    }
  }, 120_000);

  // Its motor p3153 (function 2), run on by about five turns with the knob p2253 and the gear lever p3250 set first. With
  // the lever home again the motor drives other parts than it did, and nothing brings the knob home: each put back by
  // itself here, with no room made first (see makesRoomSteps, below).
  it.skipIf(!ready('42055-1', 2))("the 42055's motor is not turned back for nothing, and the row names what meets", async () => {
    const k: any = await firstStepsViewer(rowOf('42055-1', 2));
    runSteps(k.run(true));
    expect(workFirst(k, 3153, 32, null).went).toBeGreaterThan(31);
    const stands = inFrame(k, 3153);
    expect(runSteps(goesHomeSteps(k, 3250, [3153], [], 0.05))).toBe(null);
    expect(runSteps(goesHomeSteps(k, 2253, [3153], [], 0.05))).toMatch(/^, where p2252 meets p\d+$/);
    expect(moved(stands, inFrame(k, 3153))).toBeLessThan(0.1);
    expect([...k.turnedHome]).toEqual([]); // a trial is no turn home
  }, 120_000);

  // Reset, or Play on another row, ends the steps between two pauses: the trial leaves nothing behind.
  it.skipIf(!ready('42055-1', 2))("the 42055's trial, ended half way, leaves the model as it stood and nothing held", async () => {
    const k: any = await firstStepsViewer(rowOf('42055-1', 2));
    runSteps(k.run(true));
    workFirst(k, 3153, 32, null);
    const held = k.kin.frozenBodies().slice();
    const steps = goesHomeSteps(k, 2253, [3153], [], 0.05);
    for (let n = 0; n < 60; n++) expect(steps.next().done).toBe(false);
    const stood = k.matrices().map((m: any) => m.elements.slice());
    expect(k.setup.longStep).toBe(false);
    steps.return(null);
    k.matrices().forEach((m: any, i: number) => expect(moved(stood[i], m.elements)).toBeLessThan(1e-9));
    expect(k.kin.frozenBodies()).toEqual(held);
  }, 120_000);

  // Function 3: a tip, p2253, turned out of the bucket wheel's way, two levers, and the motor. With a bucket beside the tip
  // the motor is turned to the nearest place that lets it by, while the levers still stand; else it stays where it is.
  it.skipIf(!ready('42055-1', 3))("the 42055's motor makes room for the tip before the levers go home, and only where a bucket bars it", async () => {
    for (const [by, turns] of [[-21.2, true], [-27.5, false]] as const) {
      const k: any = await firstStepsViewer(rowOf('42055-1', 3));
      runSteps(k.run(true));
      expect(workFirst(k, 3153, by, null).went).toBeCloseTo(Math.abs(by), 3);
      const undo = [3241, 3250, 2253].map((control) => ({ control, worked: [3153], held: [] }));
      let solved = 0;
      const turnJoint = k.kin.turnJoint;
      k.kin.turnJoint = (...args: unknown[]) => (solved++, turnJoint.apply(k.kin, args));
      const before = k.matrices().map((m: any) => m.elements.slice());
      const made = runSteps(makesRoomSteps(k, undo, 0.05)) as Map<number, number>;
      delete k.kin.turnJoint;
      // A clear way is only looked at: no step is solved for it, and nothing is moved.
      if (!turns) expect(solved).toBe(0);
      if (!turns) k.matrices().forEach((m: any, i: number) => expect(moved(before[i], m.elements)).toBeLessThan(1e-9));
      const went = Math.abs(standsAsBuilt(k, 3153) - by);
      expect([...made.keys()]).toEqual(turns ? [3153] : []);
      if (turns) expect(Math.abs(made.get(3153)!)).toBeCloseTo(went, 6);
      if (turns) expect(went).toBeGreaterThan(0.2);
      else expect(went).toBeLessThan(1e-9);
      expect(went).toBeLessThanOrEqual(ROOM_TURN + 1e-6);
      expect([...k.madeRoom]).toEqual([]); // the page tells it once the turn is drawn
      expect(runSteps(k.putBack([3153], []))).toBe(true);
      expect(Math.abs(standsAsBuilt(k, 2253))).toBeLessThan(0.02);
    }
  }, 120_000);

  it.skipIf(!ready('42055-1', 3))("the 42055's motor stays where it is where no place lets the tip by", async () => {
    const k: any = await firstStepsViewer(rowOf('42055-1', 3));
    runSteps(k.run(true));
    workFirst(k, 3153, -21.2, null);
    const blockedBy = k.setup.blockedBy;
    k.setup.blockedBy = () => blockedBy() ?? (Math.abs(standsAsBuilt(k, 2253)) < 0.05 ? [2252, 2439] : null);
    const stood = k.matrices().map((m: any) => m.elements.slice());
    const made = runSteps(makesRoomSteps(k, [3241, 3250, 2253].map((control) => ({ control, worked: [3153], held: [] })), 0.05));
    k.matrices().forEach((m: any, i: number) => expect(moved(stood[i], m.elements)).toBeLessThan(1e-9));
    expect([...(made as Map<number, number>)]).toEqual([]);
  }, 120_000);
});
