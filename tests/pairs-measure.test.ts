import { existsSync, readdirSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { cardStops, carrierOf, keepPlaces, keptPlace, leastWays, lockedBy, moved, offPlace, placesOf, SPRING_PRESSED, springsOut, stopsOf } from '../scripts/drags/places.ts';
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

describe('what the earlier row left in the way', () => {
  // The 8245's row 2 rolls the buggy to where its p38 meets the arm p244, which row 8 turns at p242; the other way the
  // arm stands at its own stop, p249, as loaded.
  it.skipIf(!fileOf('8245-1'))('is one of the two contacts that stop a control, between parts it brought together', async () => {
    const k: any = await firstStepsViewer({ file: `omr/${fileOf('8245-1')}`, steps: [], controls: [28] });
    k.firstSteps = firstSteps;
    k.kin.findGround(k.parts);
    const page = { kinebrick: k };
    const ask = (text: string) => new Function('window', `return ${text}`)(page);
    expect(ask(stopsOf(242, 12))).toBeNull();
    ask(keepPlaces('loaded'));
    const body = k.kin.whole(k.mech.bodyOf[28]);
    const { joint } = k.kin.parentLink(body);
    k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
    const roll = () => Math.abs(k.kin.turnJoint(joint, -0.025, () => k.setup.blockedBy() === null));
    // Short of there the arm has a little way to go: its last step is cut off to where nothing meets any more, and it
    // is asked for the way that the test counts, 85 LDU of the 213 it goes alone.
    const names: string[] = [];
    for (let rolled = 0; ; ) {
      const by = roll();
      if (by < 1e-9) break;
      if ((rolled += by) < 2.6) continue;
      names.push(JSON.stringify(ask(stopsOf(242, 85))));
      k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
    }
    expect(names.length).toBeGreaterThan(5);
    expect(new Set(names)).toEqual(new Set(['[[38,244],[244,249]]']));
    k.kin.letGoAfterDrag();
    ask(keepPlaces('left'));
    const before = k.matrices()[244].elements.slice();
    const pairs = ask(stopsOf(242, 12)) as [number, number][];
    expect(pairs).toEqual([[38, 244], [244, 249]]);
    expect(moved(before, k.matrices()[244].elements)).toBeLessThan(1e-6); // asked, and left as it was
    const broughtBy = pairs.map((pair) => moved(ask(keptPlace('loaded', pair)), ask(keptPlace('left', pair))));
    expect(broughtBy[0]).toBeGreaterThan(50);
    expect(broughtBy[1]).toBeLessThan(0.01);
  }, 60_000);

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
    expect(seenBy({ kin, mech: { joints: [{ kind: 'revolute' }] }, firstSteps: { stepBody: () => 1 }, setup: { blockedBy: () => null }, matrices: () => Array(6).fill(kin.poses[1]) }, stopsOf(5, 100))).toBeNull();
  });

  it("is told by the card, where it has a row of several controls", () => {
    const blocked = [{ part: 242, met: [[244, 249], [38, 244]] }];
    expect(seenBy({ cardTurn: () => ({ blocked }) }, cardStops)).toEqual(blocked);
    expect(seenBy({ cardTurn: () => null }, cardStops)).toEqual([]);
    expect(seenBy({}, cardStops)).toEqual([]);
  });
});
