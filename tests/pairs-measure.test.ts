import { existsSync, readdirSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { carrierOf, leastWays, leftInWay, leftStanding, lists, lockedBy, middleFrame, moved, notePlayed, offPlace, placesOf, type Played, SPRING_PRESSED, springsOut, type Stop, turnedHome, wentHome } from '../scripts/drags/places.ts';
import { firstStepsViewer } from '../scripts/first-steps-viewer.ts';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { motorRunPart } from '../src/mechanism.ts';
import * as firstSteps from '../src/first-steps.ts';
import { placements } from '../src/placed.ts';

// What the card's switching test measures a first step's control against (scripts/drags/places.ts).
const fileOf = (set: string) => (existsSync('omr') && existsSync('ldraw/parts') ? readdirSync('omr').find((f) => f.startsWith(`${set} `) && f.endsWith('.mpd')) : undefined);
const file = fileOf('42031-1');
const [crane, truck, buggy] = ['8270-1', '42078-1', '42124-1'].map(fileOf);
// An expression for the page, worked out as the page would.
const seenBy = (kinebrick: unknown, text: string) => new Function('window', `return ${text}`)({ kinebrick });
const slid = (...parts: number[]) => ({ first: parts.map((control) => ({ control, by: -20, slide: true })) });

describe('a control that the first steps set', () => {
  // The 42031's boom row: its first step raises the boom with the knob p139, which sits on the boom; its motor then slews
  // the boom at p101. Play on another row puts the knob back and leaves the boom slewed.
  it.skipIf(!file)('is at its place once it is back on the part that carries it, wherever the row left that part', async () => {
    const { mech, kin, parts } = await loadModel(`omr/${file}`, true);
    const placeMoved = placements();
    const matrices = () => placeMoved(kin.poses, mech.bodyOf, parts.map((p) => p.matrix));
    // As the page works them out.
    const inPage = (text: string) => new Function('window', `return ${text}`)({ kinebrick: { mech, kin, matrices } });
    const places = (part: number, on: number): number[][] => inPage(placesOf([[part, -1], [part, on]]));
    const turn = (part: number, by: number) => {
      const body = mech.bodyOf[part];
      const { joint } = kin.parentLink(body)!;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const went = kin.turnJoint(joint, by);
      kin.letGoAfterDrag();
      return went;
    };
    const row = { control: 101, first: [{ control: 139, by: -12 }], moves: [[101, 1], [122, 1]] as [number, number][] };
    const on = inPage(carrierOf(row, 139));
    expect(on).toBe(101);
    const loaded = places(139, on);

    expect(turn(139, -12)).toBeCloseTo(-12);
    expect(Math.abs(turn(101, 1))).toBeCloseTo(1);
    // Not put back yet: off its place on the boom too.
    expect(offPlace(loaded, places(139, on))).toBeGreaterThan(1);
    expect(turn(139, 12)).toBeCloseTo(12);
    expect(offPlace(loaded, places(139, on))).toBeLessThan(0.01);
    expect(moved(loaded[0], places(139, on)[0])).toBeGreaterThan(50);

    // The boom's own row (function 1) moves nothing that carries the slewing boom: against the frame, as before.
    expect(inPage(carrierOf({ control: 139, moves: [[120, 101], [133, 101]] }, 101))).toBe(-1);
    // A row that works several controls in turn: each of them may carry it.
    expect(inPage(carrierOf({ control: 120, controls: [120, 101].map((part) => ({ part, ref: '', reach: [0, 1] as [number, number], open: [false, false] as [boolean, boolean], shows: [] })), moves: [] }, 139))).toBe(101);
  });

  it('is at its place where it has not left the frame, whatever went on under it', () => {
    const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
    expect(offPlace([at(0), at(5)], [at(0), at(90)])).toBe(0);
    expect(offPlace([at(0), at(5)], [at(90), at(5)])).toBe(0);
    expect(offPlace([at(0), at(5)], [at(90), at(25)])).toBe(20);
  });

  // The 8270's lock pin p88 (row 5) sits in the chassis p61, which row 1 turns under the frame, the upper works.
  it.skipIf(!crane)('is at its place on what the new row turns under the frame', async () => {
    const { mech, kin, parts } = await loadModel(`omr/${crane}`, true);
    const placeMoved = placements();
    const page = { mech, kin, matrices: () => placeMoved(kin.poses, mech.bodyOf, parts.map((p) => p.matrix)) };
    const row = { control: 0, moves: [[30, 61], [60, 61]] as [number, number][] };
    expect(seenBy(page, carrierOf(row, 88))).toBe(0); // the row's control, which is of the frame
    expect(seenBy(page, carrierOf(row, 88, true))).toBe(61);
    const places = () => seenBy(page, placesOf([[88, -1], [88, 61]])) as number[][];
    const loaded = places();
    const { joint } = kin.parentLink(mech.bodyOf[61])!;
    expect(Math.abs(kin.turnJoint(joint, 1))).toBeCloseTo(1);
    expect(moved(loaded[0], places()[0])).toBeGreaterThan(20);
    expect(offPlace(loaded, places())).toBeLessThan(0.01);
  });
});

describe('what may go home as the next row plays', () => {
  it.skipIf(!crane || !truck)("is what a slid lock pin goes through: the 8270's legs, and not the 42078's door", async () => {
    const { mech } = await loadModel(`omr/${crane}`, true);
    // The legs' controls and listed parts, and an arm.
    expect(seenBy({ mech }, lockedBy(slid(88, 89, 90, 91), [73, 75, 76, 77, 64]))).toEqual([true, true, true, true, false]);
    expect(seenBy({ mech }, lockedBy({ first: [{ control: 88, by: 1 }] }, [73]))).toEqual([false]);
    const door = await loadModel(`omr/${truck}`, true);
    expect(seenBy({ mech: door.mech }, lockedBy(slid(2641, 2675), [2631, 2665]))).toEqual([false, false]);
  }, 60_000);

  it.skipIf(!buggy)("is what stands on a pressed spring: the 42124's rear unit pushed in, and not its steering turned", async () => {
    const model = await loadModel(`omr/${buggy}`, true);
    const out = (mech: unknown, kin: unknown) => seenBy({ mech, kin }, springsOut) as number;
    const turn = (mech: typeof model.mech, kin: Kinematics, part: number, by: number) => {
      const body = kin.whole(mech.bodyOf[motorRunPart(mech, part)]);
      const { joint } = kin.parentLink(body)!;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      let went = 0;
      for (let n = 0; n < Math.abs(by) / 0.025; n++) went += kin.turnJoint(joint, Math.sign(by) * 0.025, () => kin.atLimit() === null);
      kin.letGoAfterDrag();
      return went;
    };
    const rear = new Kinematics(model.mech, { lifted: true });
    expect(out(model.mech, rear)).toBeLessThan(0.001);
    expect(turn(model.mech, rear, 470, -0.1)).toBeCloseTo(-0.1);
    expect(out(model.mech, rear)).toBeGreaterThan(SPRING_PRESSED);
    // Function 1 frees two pins.
    const { mech } = model.read(model.parts, new Set([358, 360]));
    const front = new Kinematics(mech);
    expect(turn(mech, front, 0, 1)).toBeGreaterThan(0.3);
    expect(out(mech, front)).toBeLessThan(SPRING_PRESSED);
  }, 60_000);
});

describe('how far the new row must work its controls', () => {
  // How far a turn of `angle` radians moves a part, by the test's measure.
  const turned = (angle: number) => moved([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [Math.cos(angle), Math.sin(angle), 0, 0, -Math.sin(angle), Math.cos(angle), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  // The 8245's row 8 after its row 2: its first arm, p242, which turns 2.2 radians alone, twitched by 0.39 to 2.65 LDU.
  it('is more than a twitch', () => {
    const [arm] = leastWays([turned(2.2), 0]);
    expect(arm).toBeGreaterThan(2 * 2.65);
  });

  // A motor turns round at both ends: from the middle of the way it goes alone, it has half of it either side.
  it('is no more than a row can go from anywhere on its way', () => {
    for (const way of [0.2, 0.5, 1, 2, 3, 6]) for (const start of [0, 0.25, 0.5, 0.75, 1]) {
      const most = Math.max(...Array.from({ length: 101 }, (_, k) => turned((k / 100 - start) * way)));
      expect(most).toBeGreaterThanOrEqual(leastWays([turned(way)])[0]);
    }
  });

  it('is asked of each control that the row alone moves, and 1 LDU of the first in any case', () => {
    expect(leastWays([30, 0.4, 1.5])).toEqual([12, 0, 1]);
    expect(leastWays([0.3, 20])).toEqual([1, 8]);
    expect(leastWays([0])).toEqual([1]);
  });
});

it('a row lists what each of its controls moves', () => {
  const one = (part: number, shows: number) => ({ part, ref: '', reach: [0, 1] as [number, number], open: [false, false] as [boolean, boolean], shows: [[shows, -1]] as [number, number][] });
  const sticks = { control: 829, moves: [[576, -1]] as [number, number][], controls: [one(829, 576), one(840, 578)] };
  expect([829, 840, 576, 578, 577].map((p) => lists(sticks, p))).toEqual([true, true, true, true, false]);
  expect(lists({ control: 539, moves: [[578, -1]] }, 578)).toBe(true);
});

describe("an earlier row's control", () => {
  const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
  const loaded = [at(0), at(5), at(9)];

  it('may be home, with what it carries, where the page says that it turned it there', () => {
    expect(wentHome([false, false, false], loaded, [at(0.5), at(5), at(20)], true)).toEqual([true, true, false]);
    // Home, and the page did not turn it there for a first step: a fault, as the 8258's crane was.
    expect(wentHome([false, false, false], loaded, loaded, false)).toEqual([false, false, false]);
  });

  // (That the page's word is of the last putting back only: tests/pins-back-in-line.test.ts, with a third row.)
  it("is turned home by the page's own word", () => {
    expect(seenBy({ turnedHome: new Set([2637]) }, turnedHome)).toEqual([2637]);
    expect(seenBy({}, turnedHome)).toEqual([]);
  });

  it('is not home part of the way, and what it moves does not go home without it', () => {
    expect(wentHome([false, false, false], loaded, [at(4), at(5), at(9)], true)).toEqual([false, false, false]);
    expect(wentHome([false, true, true], loaded, [at(4), at(5), at(20)], false)).toEqual([false, true, false]);
  });
});

describe('what the earlier row left in the way', () => {
  // A set's page, as far as the note of what a motor meets asks it. `play`: a control turned one way and the other to where
  // something stops it, or `far` radians, as a row's motor does; what it met.
  const pageOf = async (set: string) => {
    const k: any = await firstStepsViewer({ file: `omr/${fileOf(set)}`, steps: [], controls: [] });
    k.firstSteps = firstSteps;
    k.kin.findGround(k.parts);
    const w: any = { kinebrick: k };
    let draw = () => {};
    const inPage = (text: string) => new Function('window', 'requestAnimationFrame', `return ${text}`)(w, (look: () => void) => (draw = look));
    const turnFar = (part: number, by: number, far: number) => {
      const body = k.kin.whole(k.mech.bodyOf[part]);
      const { joint } = k.kin.parentLink(body);
      k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
      for (let went = 0, by1 = by; went < far && Math.abs(by1) > 1e-9; went += Math.abs(by1)) {
        by1 = k.kin.turnJoint(joint, by, () => k.setup.blockedBy() === null);
        draw();
      }
      k.kin.letGoAfterDrag();
    };
    const play = (part: number, far: number, ways = [1, -1]): Played => {
      const was = k.kin.snapshot();
      inPage(notePlayed([[part, -1]]));
      for (const way of ways) {
        turnFar(part, way * 0.025, far);
        k.kin.restore(was);
      }
      return w.asPlayed;
    };
    return { k, turnFar, play };
  };
  const left = (stops: Stop[] | null) => (stops ?? []).filter((s) => s.why === 'left').map((s) => s.met);

  // The 8245's row 2 rolls the buggy to where its p38 meets the arm p244, which row 8 turns at p242; the other way the
  // arm stands at its own stop, p249, as loaded.
  it.skipIf(!fileOf('8245-1'))('is a contact that does not stop the control when its row is played alone', async () => {
    const { turnFar, play } = await pageOf('8245-1');
    const alone = play(242, 3);
    expect(leftInWay(alone, alone, 0)).toBeNull();
    turnFar(28, -0.025, 7);
    expect(left(leftInWay(play(242, 3), alone, 0))).toEqual([[38, 244]]);
  }, 60_000);

  // The 8063's row 1 steers the tractor hard over, and row 4 then rolls it at its front wheels, into its trailer at both
  // ends: no part of row 1 moved the two that meet there against each other.
  it.skipIf(!fileOf('8063-1'))('is one between parts that the control itself brings together, too', async () => {
    const { turnFar, play } = await pageOf('8063-1');
    const alone = play(700, 1.5);
    expect(alone.met).toEqual([]);
    turnFar(499, 0.025, 7);
    expect(left(leftInWay(play(700, 1.5), alone, 0))).toEqual([[555, 837], [557, 791]]);
  }, 60_000);

  // The 42125's row 1 steers the front wheels to full lock, where row 4, which pushes them one way and lets them come
  // back, cannot press them up, as each meets a part of the car. (At one lock two contacts meet at the same place, and
  // either may be named.)
  it.skipIf(!fileOf('42125-1'))('is one on a way that the row goes and comes back from', async () => {
    for (const [lock, parts] of [[1, [[339, 431], [343, 435]]], [-1, [[339, 432]]]] as const) {
      const { turnFar, play } = await pageOf('42125-1');
      const alone = [318, 326].map((part) => play(part, 0.47, [-1]));
      turnFar(675, lock * 0.025, 7);
      const stops = [318, 326].map((part, i) => leftInWay(play(part, 0.47, [-1]), alone[i], 0));
      expect(alone.map((a) => a.ends[0].map((x) => x.toFixed(2)))).toEqual([['-0.48', '0.00'], ['-0.48', '0.00']]);
      for (const by of stops) {
        expect(by?.[0]).toEqual({ met: null, why: 'own' });
        expect(parts).toContainEqual(by?.[1].met);
        expect(by?.[1].why).toBe('left');
      }
    }
  }, 60_000);

  const played = (ends: [number, number], ...met: [[number, number], number][]): Played => ({ went: [0], ends: [ends], met: met.map(([pair, at]) => ({ pair, at: [[at, at]] })) });

  it('is none that stops the control alone too, nor any where it may go one way', () => {
    const [a, b, c]: [number, number][] = [[1, 2], [3, 4], [5, 6]];
    const alone = played([0, 1], [a, 1.01], [b, -0.01]);
    expect(leftInWay(played([0, 0.1], [c, 0.11], [b, -0.01]), alone, 0)).toEqual([{ met: c, why: 'left' }, { met: b, why: 'own' }]);
    expect(leftInWay(played([0, 1], [c, 1.01], [b, -0.01]), alone, 0)).toBeNull(); // the next tooth of its own stop
    expect(leftInWay(played([0, 0.1], [[2, 1], 0.11], [b, -0.01]), alone, 0)).toBeNull();
    // One that it met there alone too and got past, in that play: not left there, and no stop of its own (the 8081's
    // door p507, row 3 then 5 on 30 December). Met elsewhere on its way alone, it is left where it stands now.
    const past: Played = { went: [0], ends: [[0, 1]], met: [{ pair: c, at: [[0.3, 0.3]] }, { pair: a, at: [[1.01, 1.01]] }, { pair: b, at: [[-0.01, -0.01]] }] };
    expect(leftInWay(played([0, 0.29], [c, 0.3], [b, -0.01]), past, 0)).toBeNull();
    expect(leftInWay(played([0, 0.59], [c, 0.6], [b, -0.01]), past, 0)).toEqual([{ met: c, why: 'left' }, { met: b, why: 'own' }]);
    expect(leftInWay(played([-0.082, 0.08], [[488, 510], -0.084]), { went: [32], ends: [[-0.33, 0.08]], met: [{ pair: [488, 510], at: [[-0.0861, -0.0844]] }] }, 0)).toBeNull();
    // Nothing met at the other end, though it came further that way than alone; or only on the way there.
    expect(leftInWay(played([-0.4, 0.1], [c, 0.11]), alone, 0)).toBeNull();
    expect(leftInWay(played([-0.4, 0.1], [c, 0.11], [b, -0.1]), alone, 0)).toBeNull();
    // Nothing met there, where alone it goes no further that way; and that is not enough by itself.
    expect(leftInWay(played([-0.13, 0], [c, -0.15]), played([-0.47, 0]), 0)).toEqual([{ met: null, why: 'own' }, { met: c, why: 'left' }]);
    // Pressed against it from the start, it is met on the one way only.
    expect(leftInWay(played([0, 0], [c, -0.015]), played([-0.47, 0]), 0)).toEqual([{ met: null, why: 'own' }, { met: c, why: 'left' }]);
    expect(leftInWay(played([-0.47, 0]), played([-0.47, 0]), 0)).toBeNull();
    // Both, where neither stops it alone.
    expect(leftInWay(played([-0.5, 0.5], [a, 0.51], [b, -0.52]), played([-1.5, 1.5]), 0)).toEqual([{ met: a, why: 'left' }, { met: b, why: 'left' }]);
    // One on a way that it does not go so far alone is not called its own: the 42068's upper boom, once row 3 has raised
    // the boom (p985 on p1061 at -0.16 radians, where alone its motor goes on and on the other way).
    expect(leftInWay(played([-0.16, 0], [b, 0.02], [c, -0.17]), played([0, 4.9]), 0)).toEqual([{ met: b, why: 'left' }, { met: c, why: 'unseen' }]);
  });

  it('is noted of the control that was on its way, counted as built, and afresh each time', () => {
    const at = [0, 0.1];
    let bar: [number, number] | null = null;
    let time = 0;
    let look = (_: number) => {};
    const draw = () => look((time += 20));
    const k: any = { mech: {}, kin: { poses: [new Matrix4()] }, setup: { blockedBy: () => bar }, matrices: () => at.map((x) => new Matrix4().makeTranslation(x * 10, 0, 0)) };
    k.firstSteps = { stepOffset: (_: unknown, p: number) => at[p], fromAsBuilt: (_: unknown, p: number, x: number) => (p ? -x : x) };
    const w: any = { kinebrick: k };
    const note = () => new Function('window', 'requestAnimationFrame', `return ${notePlayed([[0, -1], [1, -1]], 'window.steps')}`)(w, (next: typeof look) => (look = next));
    const step = (p: number, to: number, met: typeof bar = null) => {
      const was = at[p];
      [at[p], bar] = [to, met];
      expect(k.setup.blockedBy()).toBe(met);
      if (met) at[p] = was;
      draw();
    };
    note();
    step(0, 0.1);
    step(0, 0.2, [7, 8]);
    step(1, 0.3);
    step(1, 0.4, [7, 9]);
    // Tried and let be before a frame was drawn: no way gone.
    [at[0], at[0]] = [0.9, 0.1];
    draw();
    const first = w.asPlayed;
    expect(first.went.map((x: number) => x.toFixed(6))).toEqual(['1.000000', '2.000000']);
    expect({ ends: first.ends, met: first.met }).toEqual({ ends: [[0, 0.1], [-0.3, -0.1]], met: [{ pair: [7, 8], at: [[0.2, 0.2], null] }, { pair: [7, 9], at: [null, [-0.4, -0.4]] }] });
    // Five frames drawn, 20 ms apart.
    expect(w.frameTimes).toEqual([20, 40, 60, 80, 100]);
    const old = look;
    note();
    expect(w.asPlayed).toEqual({ went: [0, 0], ends: [[0.1, 0.1], [-0.3, -0.3]], met: [] });
    at[0] = 0.5;
    old(120); // The look of the note before ends with it.
    expect(first.ends[0]).toEqual([0, 0.1]);
    expect(w.frameTimes).toEqual([]);
    // Another part, no control of the row: how far it went, and nothing else.
    new Function('window', 'requestAnimationFrame', `return ${notePlayed([[0, -1]], 'false', [[1, -1]])}`)(w, (next: typeof look) => (look = next));
    at[1] = 0.8;
    draw();
    expect(w.asPlayed.went.map((x: number) => x.toFixed(6))).toEqual(['0.000000', '5.000000']);
    expect(w.asPlayed.ends).toEqual([[0.5, 0.5]]);
    // What the row's first steps do, up to the last frame of them, is no part of the motor's way.
    w.steps = true;
    note();
    step(0, 0.8, [7, 8]);
    step(0, 0.7);
    w.steps = false;
    step(0, 0.75);
    expect(w.asPlayed.went[0]).toBeCloseTo(0.5, 6);
    expect([w.asPlayed.ends[0], w.asPlayed.met]).toEqual([[0.7, 0.75], []]);
    expect(w.frameTimes).toHaveLength(1);
  });

  it('comes with the middle length of a frame, which one long frame does not change', () => {
    expect(middleFrame([0, 17, 34, 134, 151])).toBe(17);
    expect(middleFrame([5])).toBeNaN();
  });
});

describe('what must stand where the earlier row left it', () => {
  // The 8851's valves: the boom's, and the bucket's.
  const boom = { control: 1116, moves: [[1038, -1], [261, -1], [1034, -1]] as [number, number][], air: true as const };
  const bucket = { control: 1118, moves: [[1070, 1034], [1058, 1034], [1062, 1034]] as [number, number][], air: true as const };

  it("is what an air row moved too, as Play turns its valve's lever home", () => {
    expect(leftStanding(bucket, boom)).toEqual([[1070, 1034], [1058, 1034], [1062, 1034]]);
    expect(leftStanding(boom, bucket)).toEqual([[1038, -1], [261, -1], [1034, -1]]);
  });
  it('is not what the new row lists or sets, nor what the earlier row sets, nor its control', () => {
    expect(leftStanding({ control: 1, moves: [[1, -1], [2, -1], [3, -1], [4, -1], [5, -1]], first: [{ control: 2, by: 1 }] }, { control: 4, moves: [[6, -1]], first: [{ control: 3, by: 1 }] })).toEqual([[5, -1]]);
  });
});
