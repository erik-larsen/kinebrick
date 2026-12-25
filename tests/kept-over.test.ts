// What the viewer keeps of a model over a fresh reading of its mechanism (see src/kept-over.ts).
import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { libraryConnections } from '../src/connections.ts';
import { frozenParts, keepFrozen, type Stood, stoodOver } from '../src/kept-over.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { holdAgain, inferMechanism, meshesChanged } from '../src/mechanism.ts';
import { turnedBefore } from '../src/turned-before.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const placed = (name: string, x: number, y: number, z: number, rows: number[]): PlacedPart => ({ name, color: 16, matrix: new Matrix4().set(rows[0], rows[1], rows[2], x, rows[3], rows[4], rows[5], y, rows[6], rows[7], rows[8], z, 0, 0, 0, 1) });
const BEAM = [0, 0, 1, 0, 1, 0, -1, 0, 0];
const UPRIGHT = [0, -1, 0, 1, 0, 0, 0, 0, 1];

// A frame beam (15L, 32278), a second beam above it held to it by one friction pin (2780), and an axle
// (32073) that turns in a hole at the frame's other end.
const [FRAME, ARM, PIN, AXLE] = [0, 1, 2, 3];
const parts = [placed('32278.dat', 0, 0, 0, BEAM), placed('32524.dat', -80, -20, 0, BEAM), placed('2780.dat', -140, -10, 0, UPRIGHT), placed('32073.dat', 140, 0, 0, UPRIGHT)];
const read = (freed: number[], holding: number[] = []) => {
  const free = inferMechanism(parts, table, roles, [], new Set([...freed, ...holding]));
  const mech = holding.length ? holdAgain(free, new Set(holding)) : free;
  return { mech, kin: new Kinematics(mech) };
};
type Reading = ReturnType<typeof read>;
const bodyAt = ({ mech, kin }: Reading, part: number) => kin.whole(mech.bodyOf[part]);

describe('the parts frozen, over a fresh reading', () => {
  it('a part frozen by hand stays frozen when a pin elsewhere is freed', () => {
    const was = read([]);
    was.kin.toggleFreeze(bodyAt(was, AXLE));
    const now = read([PIN]);
    expect(now.mech.bodyOf[ARM]).not.toBe(now.mech.bodyOf[FRAME]);
    expect(now.kin.frozenBodies()).toEqual([]);
    keepFrozen(was, now);
    expect(now.kin.frozenBodies()).toEqual([bodyAt(now, AXLE)]);
  });
  it('of a frozen body that a pin freed splits, the side with its first part stays frozen, or the part a row holds', () => {
    const was = read([]);
    was.kin.toggleFreeze(bodyAt(was, FRAME));
    const byHand = read([PIN]);
    keepFrozen(was, byHand);
    expect(byHand.kin.frozenBodies()).toEqual([bodyAt(byHand, FRAME)]);
    const byRow = read([PIN]);
    keepFrozen(was, byRow, [ARM]);
    expect(byRow.kin.frozenBodies()).toEqual([bodyAt(byRow, ARM)]);
  });
  it('are named for the pin helper: the part a row holds, or the first part of a body frozen by hand', () => {
    const now = read([]);
    expect(frozenParts(now)).toEqual([]);
    now.kin.toggleFreeze(bodyAt(now, FRAME));
    expect(bodyAt(now, ARM)).toBe(bodyAt(now, FRAME));
    expect(frozenParts(now)).toEqual([FRAME]);
    expect(frozenParts(now, [ARM])).toEqual([ARM]);
    now.kin.toggleFreeze(bodyAt(now, AXLE));
    expect(frozenParts(now, [ARM]).sort()).toEqual([ARM, AXLE]);
  });
  it('a part frozen on a pin that holds again does not freeze the frame it is then one with', () => {
    const was = read([PIN]);
    was.kin.toggleFreeze(bodyAt(was, ARM));
    was.kin.toggleFreeze(bodyAt(was, AXLE));
    const now = read([], [PIN]);
    expect(bodyAt(now, ARM)).toBe(bodyAt(now, FRAME));
    keepFrozen(was, now);
    expect(now.kin.frozenBodies()).toEqual([bodyAt(now, AXLE)]);
  });
});

// The 851 Tractor's hitch lever p232 (function 4, played lifted): its gears come out of mesh as it turns,
// and the mechanism is read afresh from where the parts stand (see readWhereItIs in src/main.ts).
const file = 'omr/851-1 Tractor.mpd';
const LEVER = 232;
it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))('a model lifted by a row is set down as it stood, also once read afresh while lifted', async () => {
  const model = await loadModel(file, true);
  const { mech } = model;
  const at = (part: number, pose: Matrix4, of: PlacedPart[]) => new Vector3().setFromMatrixPosition(pose.clone().multiply(of[part].matrix));
  const kin = new Kinematics(mech, { lifted: true });
  const turn = (by: number) => {
    const body = mech.bodyOf[LEVER];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    const went = kin.turnJoint(joint, by);
    kin.letGoAfterDrag();
    return went;
  };
  // Turned a little before it is lifted, so that its angles then are not all 0.
  expect(turn(0.02)).toBeCloseTo(0.02, 6);
  const stood: Stood = { mech, poses: kin.poses.map((p) => p.clone()), angles: [...kin.jointAngles], before: [] };
  const lever = kin.jointAngles[kin.parentLink(mech.bodyOf[LEVER])!.joint];
  turn(0.05);
  expect(meshesChanged(mech, kin.poses)).toBe(true);

  const back = kin.poses[0].clone().invert();
  const places = kin.poses.map((pose) => back.clone().multiply(pose));
  const now = model.read(model.parts.map((p, i) => ({ ...p, matrix: places[mech.bodyOf[i]].clone().multiply(p.matrix) })));
  const before = turnedBefore(now.mech, mech, kin.jointAngles, (body) => places[body]);
  const over = stoodOver(stood, model.parts, now.mech, now.parts, before);
  now.kin.poseAs(over.poses, over.angles);
  let furthest = 0;
  let without = 0;
  model.parts.forEach((_, i) => {
    const was = at(i, stood.poses[mech.bodyOf[i]], model.parts);
    furthest = Math.max(furthest, was.distanceTo(at(i, now.kin.poses[now.mech.bodyOf[i]], now.parts)));
    without = Math.max(without, was.distanceTo(at(i, stood.poses[mech.bodyOf[i]], now.parts)));
  });
  expect(without).toBeGreaterThan(5);
  expect(furthest).toBeLessThan(0.01);
  const joint = now.kin.parentLink(now.mech.bodyOf[LEVER])!.joint;
  expect(now.kin.jointAngles[joint] + before[joint]).toBeCloseTo(lever, 5);
}, 120_000);
