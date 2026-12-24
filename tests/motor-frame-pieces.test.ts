import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { motorPiece, pieceTurn } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { panelsOf } from '../src/panel-rows.ts';
import { findCatches, findSliders } from '../src/shift.ts';

// Why a part kept turning takes a long frame in pieces of 6 degrees (MOTOR_PIECE in
// src/interaction.ts): a step tests for a collision only where it ends, so a step wider than a stop
// carries the part past it. The 42039's selector lever p716 meets the beam p725 between 24 and 29
// degrees from where it is built: frames of 6 degrees end there; frames of 13 degrees end beyond it.
// Each frame as the motor turns it (runMotorFrame): the joint turned with the collision test, in
// steps of up to 15 degrees, then crept up to what it met.
const car = 'omr/42039-1 24 Hours Race Car.mpd';
describe("the steps of a part kept turning, at a stop narrower than a step", () => {
  const reach = async (degreesAFrame: number) => {
    const loaded = await loadModel(car, true);
    const { parts, mech } = loaded;
    const kin = new Kinematics(mech);
    kin.scrub = loaded.kin.scrub;
    const placed = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const shapes = await partShapes(car, loaded.text, parts);
    // As the viewer and the check: connected parts are not tested, nor a changeover catch and the
    // driving ring its fork sits in.
    const connected = connectedPairs(mech);
    for (const c of findCatches(parts, findSliders(parts, mech, loaded.table, loaded.slides ?? []), mech.roles)) {
      for (const ring of c.ring.riders ?? [c.ring.part]) connected.add(c.part < ring ? `${c.part},${ring}` : `${ring},${c.part}`);
    }
    const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), mech.bodyOf, connected, placed());
    for (const key of collisions.faceToFace(mech, parts.map((p) => p.matrix)).keys()) connected.add(key);
    collisions.watch(mech.bodyOf, connected, placed());
    collisions.ignored = new Set(mech.loose);
    const body = mech.bodyOf[716];
    const joint = kin.parentLink(body)!.joint;
    const sign = mech.joints[joint].bodyB === body ? 1 : -1;
    const built = kin.jointAngles[joint];
    const degrees = () => (sign * (kin.jointAngles[joint] - built) * 180) / Math.PI;
    let met: [number, number] | null = null;
    const allowed = () => {
      const hit = collisions.check(placed());
      if (hit) met = hit;
      return !hit;
    };
    const frame = (sign * degreesAFrame * Math.PI) / 180;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    for (let n = 0; n < 12 && !met; n++) {
      const turned = kin.turnJoint(joint, frame, allowed, ((15 * Math.PI) / 180) * (1 + 1e-9));
      if (met) kin.turnJoint(joint, frame - turned, allowed);
    }
    return { degrees: degrees(), met: met as [number, number] | null };
  };
  it.skipIf(!existsSync(car) || !existsSync('ldraw'))('frames of 6 degrees end at the stop, the lever against the beam', async () => {
    const end = await reach(6);
    expect([...end.met!].sort((a, b) => a - b)).toEqual([716, 725]);
    expect(end.degrees).toBeGreaterThan(23);
    expect(end.degrees).toBeLessThan(30);
  });
  it.skipIf(!existsSync(car) || !existsSync('ldraw'))('frames of 13 degrees carry the lever past that stop', async () => {
    const end = await reach(13);
    expect(end.degrees).toBeGreaterThan(35);
    expect([...end.met!].sort((a, b) => a - b)).not.toEqual([716, 725]);
  });
});

// Which rows take their frames in pieces: those whose control has an end to meet. A row whose check
// found no end for its control (PanelRow.endless) takes the frame whole, in one step, as before.
describe("a frame of a part kept turning: whole, or in pieces", () => {
  it('is one piece where the part takes its frames whole, however long the frame', () => {
    expect(motorPiece(0.1, 2 * Math.PI, true)).toBe(0.1);
    expect(motorPiece(1 / 60, 2 * Math.PI, true)).toBe(1 / 60);
  });
  it('is cut into pieces of 6 degrees where the part has an end to meet', () => {
    // 60 rpm: 6 degrees take a sixtieth of a second, so a frame of a tenth of a second is six pieces.
    expect(motorPiece(0.1, 2 * Math.PI, false)).toBeCloseTo(1 / 60, 12);
    // 150 rpm: a normal frame of a sixtieth turns 15 degrees, cut at 6.
    expect(motorPiece(1 / 60, 5 * Math.PI, false) * 5 * Math.PI).toBeCloseTo((6 * Math.PI) / 180, 12);
    // A frame shorter than a piece is taken as it is.
    expect(motorPiece(1 / 120, 2 * Math.PI, false)).toBe(1 / 120);
  });
  it('turns further on a row geared far down, only where nothing new can be met', () => {
    const deg = (d: number) => (d * Math.PI) / 180;
    // A row with an end by the check: 6 degrees over new ground, its own piece over ground turned over
    // before, and 6 again in the last 6 degrees before where that ends.
    expect(pieceTurn(deg(45), false, 0, false)).toBeCloseTo(deg(6), 9);
    expect(pieceTurn(deg(45), false, deg(200), true)).toBeCloseTo(deg(45), 9);
    expect(pieceTurn(deg(45), false, deg(30), true)).toBeCloseTo(deg(24), 9);
    expect(pieceTurn(deg(45), false, deg(5), true)).toBeCloseTo(deg(6), 9);
    // One with none by the check: its own piece, until it has met an end that way.
    expect(pieceTurn(deg(45), true, 0, false)).toBeCloseTo(deg(45), 9);
    expect(pieceTurn(deg(45), true, deg(30), true)).toBeCloseTo(deg(24), 9);
    // A row geared no further down than a part of its own size: 6 degrees, as ever.
    expect(pieceTurn(deg(6), false, deg(200), true)).toBeCloseTo(deg(6), 9);
  });
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
  const rowsOf = (set: string) => [...panelsOf(set, read(`data/sets/${set}.json`), read(`data/viewer/${set}.json`), read('data/holds.json'), read('data/mechanisms.json').kinds, 'all').values()].flatMap((p) => p.rows);
  it("marks the 851 Tractor's free wheels and power take-off as rows without an end, and its hitch, which the check turned to a dead point, as a row with one", () => {
    const rows = rowsOf('851-1');
    const kind = (n: number) => rows.find((r) => r.n === n)?.endless === true;
    expect([kind(2), kind(3), kind(4)]).toEqual([true, true, false]);
  });
  it("marks the 42039 24 Hours Race Car's selector lever, stopped both ways in the check, as a row with an end", () => {
    expect(rowsOf('42039-1').find((r) => r.n === 10)?.endless).toBeUndefined();
  });
});
