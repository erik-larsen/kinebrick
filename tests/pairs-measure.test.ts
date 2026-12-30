import { existsSync, readdirSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { cardStops, carrierOf, leastWays, leftInWay, lockedBy, moved, offPlace, placesOf, SPRING_PRESSED, springsOut, type Stop, stopsOf, turnedHome, wentHome } from '../scripts/drags/places.ts';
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

describe("an earlier row's control", () => {
  const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
  const loaded = [at(0), at(5), at(9)];

  it('may be home, with what it carries, where the page says that it turned it there', () => {
    expect(wentHome([false, false, false], loaded, [at(0.5), at(5), at(20)], true)).toEqual([true, true, false]);
    // Home, and the page did not turn it there for a first step: a fault, as the 8258's crane was.
    expect(wentHome([false, false, false], loaded, loaded, false)).toEqual([false, false, false]);
  });

  it("is turned home by the page's own word, asked once for each switch", () => {
    const k = { turnedHome: new Set([2637]) };
    expect(seenBy(k, turnedHome)).toEqual([2637]);
    expect(seenBy(k, turnedHome)).toEqual([]);
    expect(seenBy({}, turnedHome)).toEqual([]);
  });

  it('is not home part of the way, and what it moves does not go home without it', () => {
    expect(wentHome([false, false, false], loaded, [at(4), at(5), at(9)], true)).toEqual([false, false, false]);
    expect(wentHome([false, true, true], loaded, [at(4), at(5), at(20)], false)).toEqual([false, true, false]);
  });
});

describe('what the earlier row left in the way', () => {
  // A set's page, as far as the search for stops asks it, with a control of its earlier row to turn.
  const pageOf = async (set: string, control: number) => {
    const k: any = await firstStepsViewer({ file: `omr/${fileOf(set)}`, steps: [], controls: [control] });
    k.firstSteps = firstSteps;
    k.kin.findGround(k.parts);
    const body = k.kin.whole(k.mech.bodyOf[control]);
    const { joint } = k.kin.parentLink(body);
    // One step of the control; 0 where it goes no further.
    const turn = (by: number): number => {
      k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
      const went = k.kin.turnJoint(joint, by, () => k.setup.blockedBy() === null);
      k.kin.letGoAfterDrag();
      return went;
    };
    return { k, turn, stops: (part: number, far: number) => new Function('window', `return ${stopsOf(part, far)}`)({ kinebrick: k }) as (Stop | null)[] };
  };

  const leftOf = (stops: (Stop | null)[], asLoaded: (Stop | null)[]) => (leftInWay(stops, asLoaded) ?? []).flatMap((left, way) => (left ? [stops[way]!.met!] : []));

  // The 8245's row 2 rolls the buggy to where its p38 meets the arm p244, which row 8 turns at p242; the other way the
  // arm stands at its own stop, p249, as loaded. Short of there the arm has a little way to go, and its last step is cut
  // off to where nothing meets any more.
  it.skipIf(!fileOf('8245-1'))('is a contact that does not stop the control in the model as loaded', async () => {
    const { k, turn, stops } = await pageOf('8245-1', 28);
    const asLoaded = stops(242, Infinity);
    expect(asLoaded.map((s) => s?.met)).toEqual([[234, 242], [244, 249]]);
    expect(leftInWay(stops(242, Infinity), asLoaded)).toBeNull();
    // Told the same way round where the joint, read afresh, counts the other way.
    k.firstSteps = { ...firstSteps, fromAsBuilt: (_k: unknown, _part: number, angle: number) => -angle };
    expect(stops(242, Infinity).map((s) => [s!.met, (-s!.at!).toFixed(6)])).toEqual([...asLoaded].reverse().map((s) => [s!.met, s!.at!.toFixed(6)]));
    k.firstSteps = firstSteps;
    let short = 0;
    for (let rolled = 0, by = 1; by !== 0; rolled += Math.abs(by)) {
      by = Math.abs(turn(-0.025)) > 1e-9 ? 0.025 : 0;
      if (rolled < 2.6) continue;
      const before = k.matrices()[244].elements.slice();
      const now = stops(242, 85); // of the 213 LDU that it goes alone
      expect(leftOf(now, asLoaded)).toEqual([[38, 244]]);
      expect(moved(before, k.matrices()[244].elements)).toBeLessThan(1e-6); // asked, and left as it was
      short++;
    }
    expect(short).toBeGreaterThan(5);
  }, 60_000);

  // The 8063's row 1 steers the tractor hard over, and row 4 then rolls it at its front wheels, into its trailer: no part
  // of row 1 moved the two that meet there against each other.
  it.skipIf(!fileOf('8063-1'))('is one between parts that the control itself brings together, too', async () => {
    const { turn, stops } = await pageOf('8063-1', 499);
    const asLoaded = stops(700, Infinity);
    expect(asLoaded).toEqual([null, null]);
    while (Math.abs(turn(0.025)) > 1e-9);
    expect([[555, 837], [557, 791]]).toContainEqual(leftOf(stops(700, 16), asLoaded)[0]);
  }, 60_000);

  // The 42125's row 1 steers the front wheels to full lock, where row 4 cannot press them up, as each meets a part of the
  // car; the other way a wheel hangs at the end of its spring's travel, as loaded, whichever two parts are named there.
  // (At one lock two contacts meet at the same place, and either may be named.)
  it.skipIf(!fileOf('42125-1'))('is what steering brought to a wheel, beside the stop that it stands at as loaded', async () => {
    for (const [way, left] of [[1, [[339, 431], [343, 435]]], [-1, [[339, 432]]]] as const) {
      const { turn, stops } = await pageOf('42125-1', 675);
      const asLoaded = [318, 326].map((part) => stops(part, Infinity));
      while (Math.abs(turn(way * 0.025)) > 1e-9);
      for (const [k, part] of [318, 326].entries()) expect(left).toContainEqual(leftOf(stops(part, 2.4), asLoaded[k])[0]);
    }
  }, 60_000);

  it('is none that stops the control at the same place as loaded, nor any where it may go one way', () => {
    const [a, b, c]: [number, number][] = [[1, 2], [3, 4], [5, 6]];
    const at = (met: [number, number] | null, where: number | null): Stop => ({ met, at: where });
    expect(leftInWay([at(c, 0.1), at(b, 0)], [at(a, 1), at(b, 0)])).toEqual([true, false]);
    expect(leftInWay([at(c, 1), at(b, 0)], [at(a, 1), at(b, 0)])).toBeNull(); // the next tooth of its own stop
    // A stop that it reaches only now, as the one before it is out of the way, is its own: the 42068's upper boom, once
    // row 3 has raised the boom (p985 on p1061 at -0.16 radians, where p427 stops it at -0.08 as loaded).
    expect(leftInWay([at(b, 0), at(c, -0.16)], [null, at(a, -0.08)])).toEqual([true, false]);
    expect(leftInWay([at(c, 1.5), at(b, 0)], [at(a, 1), at(b, 0)])).toBeNull();
    expect(leftInWay([at([2, 1], 0.1), at(b, 0)], [at(a, 1), at(b, 0)])).toBeNull();
    expect(leftInWay([at(c, 0.1), null], [at(a, 1), at(b, 0)])).toBeNull();
    // By the card's word, which says no place.
    expect(leftInWay([at(b, null), at(c, null)], [at(a, 1), at(b, 0)])).toEqual([false, true]);
    // Both, where neither stops it as loaded.
    expect(leftInWay([at(b, 0.1), at(c, 0.2)], [null, null])).toEqual([true, true]);
    expect(leftInWay([at(b, null), at(a, null)], [at(a, 1), at(b, 0)])).toBeNull();
  });

  it('is nothing for a part that goes round and round, however far it is asked', () => {
    let round = 0;
    const kin = {
      poses: [new Matrix4(), new Matrix4()], parentLink: () => ({ joint: 0, parent: 0 }), jointMotion: () => null,
      snapshot: () => null, restore: () => {}, holdWhatTheDragDoesntNeed: () => {}, letGoAfterDrag: () => {},
      turnJoint: (_: number, by: number) => {
        kin.poses[1].makeRotationX((round += by));
        return by;
      },
    };
    expect(seenBy({ kin, mech: { joints: [{ kind: 'revolute' }] }, firstSteps: { stepBody: () => 1 }, setup: { blockedBy: () => null }, matrices: () => Array(6).fill(kin.poses[1]) }, stopsOf(5, 100))).toEqual([null, null]);
  });

  it("is told by the card, where it has a row of several controls", () => {
    const blocked = [{ part: 242, met: [[244, 249], [38, 244]] }];
    expect(seenBy({ cardTurn: () => ({ blocked }) }, cardStops)).toEqual([{ part: 242, stops: [{ met: [244, 249], at: null }, { met: [38, 244], at: null }] }]);
    expect(seenBy({ cardTurn: () => null }, cardStops)).toEqual([]);
    expect(seenBy({}, cardStops)).toEqual([]);
  });
});
