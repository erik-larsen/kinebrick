// The pairs worked out again after a paddle has clicked its pin wheel on (see Collisions.watchAgain), with the
// 42083's own shapes: the wheel's next pin may touch what the one before touched, and nothing else gains.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, pairNumber } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { neverStops, turnsWithAWheel } from '../src/mechanism.ts';
import { findCatches, findSliders } from '../src/shift.ts';

const BUGATTI = 'omr/42083-1 Bugatti Chiron.mpd';

async function bugatti() {
  const { mech, parts, table } = await loadModel(BUGATTI, true);
  const shapes = await partShapes(BUGATTI);
  const built = parts.map((p) => p.matrix);
  const connected = connectedPairs(mech);
  for (const c of findCatches(parts, findSliders(parts, mech, table), mech.roles)) for (const ring of c.ring.riders ?? [c.ring.part]) connected.add(c.part < ring ? `${c.part},${ring}` : `${ring},${c.part}`);
  const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true);
  for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
  const kept = readdirSync('data/collisions').find((f) => f.startsWith('42083-1 '))!;
  const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${kept}`, 'utf-8')).near;
  collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
  collisions.ignored = neverStops(mech);
  collisions.turning = turnsWithAWheel(mech, built);
  const kin = new Kinematics(mech, { lifted: false });
  const at = (): Matrix4[] => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  let met: [number, number] | null = null;
  // Turns a part on its joint as a drag does, as far as nothing meets: how far it went.
  const turn = (part: number, by: number) => {
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    met = null;
    const went = kin.turnJoint(joint, by, () => !(met = collisions.check(at())));
    kin.letGoAfterDrag();
    return went;
  };
  const bodies = mech.pinWheels!.flatMap((w) => [w.wheel, ...w.lobeBodies]);
  const wheel = new Set(mech.bodyOf.flatMap((body, part) => (bodies.includes(body) ? [part] : [])));
  return { collisions, at, turn, wheel, met: () => met };
}

describe.skipIf(!existsSync(BUGATTI) || !existsSync('ldraw/parts'))('the pairs worked out again after a click', () => {
  it("leave the stop of another part as it was: the 42083's drive lever at its end", async () => {
    const { collisions, at, turn, wheel, met } = await bugatti();
    expect(turn(1257, 1.5)).toBeCloseTo(0.51, 2);
    collisions.watchAgain(wheel, at());
    expect(turn(1257, 0.7)).toBeLessThan(0.001);
    expect(met()).toEqual([1251, 1257]);
  }, 120_000);

  it("let the wheel's next pin stand where the one before stood", async () => {
    const { collisions, at, turn, wheel, met } = await bugatti();
    // A quarter turn, as its click turns it, past what it meets on the way.
    const check = collisions.check;
    collisions.check = () => null;
    expect(turn(1345, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 6);
    collisions.check = check;
    expect(turn(1366, 0.03)).toBe(0);
    expect(met()).toContain(1319);
    collisions.watchAgain(wheel, at());
    expect(turn(1366, 0.03)).toBeCloseTo(0.03, 6);
  }, 120_000);
});
