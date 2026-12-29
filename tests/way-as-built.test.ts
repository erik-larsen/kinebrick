import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { workFirst } from '../src/first-steps.ts';
import { turnFar } from '../src/pieces.ts';
import { hungOn, otherWayRound, wayOf, waysAsBuilt } from '../src/way-as-built.ts';

// The sign of a list's first step is read on the model as built (see way-as-built.ts).
describe('which way a joint turns a part', () => {
  const [low, high] = [new Vector3(0, 0, 0), new Vector3(0, 0, 10)];
  const way = (joint: { from: Vector3; to: Vector3; bodyA: number; bodyB: number }, place = new Matrix4(), pose = new Matrix4()) => wayOf({ joints: [joint] } as any, 0, 1, pose, place);
  const built = way({ from: low, to: high, bodyA: 0, bodyB: 1 });

  it('turns round where the part is the first body instead of the second, or the line runs back, and not where both are so', () => {
    expect(otherWayRound(built, way({ from: low, to: high, bodyA: 1, bodyB: 0 }))).toBe(true);
    expect(otherWayRound(built, way({ from: high, to: low, bodyA: 0, bodyB: 1 }))).toBe(true);
    expect(otherWayRound(built, way({ from: high, to: low, bodyA: 1, bodyB: 0 }))).toBe(false);
  });

  it('is the same wherever the part has been carried or turned to', () => {
    const moved = new Matrix4().makeRotationAxis(new Vector3(1, 2, -1).normalize(), 1.3).setPosition(30, -8, 5);
    expect(way({ from: low, to: high, bodyA: 0, bodyB: 1 }, moved, moved).distanceTo(built)).toBeLessThan(1e-9);
  });

  it('is not compared where the part now turns about another line, or hung on nothing as built', () => {
    expect(otherWayRound(built, way({ from: low, to: new Vector3(10, 0, 0), bodyA: 1, bodyB: 0 }))).toBe(false);
    expect(otherWayRound(null, built)).toBe(false);
  });
});

// The 42077's bonnet (its function 5): the nose flap p813 is tipped from it first. The pins p793 and p809, which let the
// bonnet go, are freed after that step by the page and before it by the check, and by a hand's Shift at any time.
const car = 'omr/42077-1 Rally Car.mpd';
it.skipIf(!existsSync(car) || !existsSync('ldraw/parts'))("the 42077's nose flap is tipped the same way before its pins are freed and after", async () => {
  const { parts, mech, kin, read } = await loadModel(car, true);
  const [FLAP, HOOD] = [813, 697];
  const hung = hungOn(mech, kin);
  const wayAsBuilt = waysAsBuilt(parts, () => hung);
  // The flap as it stands against p697, which it meets where it is tipped to the bonnet, after the step `by`.
  const tipped = (now: { mech: typeof mech; kin: typeof kin }, by: number, asBuilt = true) => {
    const matrices = () => parts.map((p, i) => now.kin.poses[now.mech.bodyOf[i]].clone().multiply(p.matrix));
    const k = {
      ...now, matrices, ...(asBuilt ? { wayAsBuilt } : {}),
      setup: { camera: { position: new Vector3() }, blockedBy: () => null, onDragEnded: () => {} },
      interaction: {
        *turnPartSteps(part: number, turn: number, _from: unknown, slice: number) {
          const body = now.mech.bodyOf[part];
          const { joint } = now.kin.parentLink(body)!;
          now.kin.holdWhatTheDragDoesntNeed(body, () => now.kin.jointMotion(joint) !== null, joint);
          yield* turnFar(now.kin, joint, turn, () => true, slice, matrices);
          now.kin.letGoAfterDrag();
        },
      },
    };
    expect(workFirst(k, FLAP, by, null).went).toBeCloseTo(0.35, 6);
    const at = matrices();
    return at[HOOD].clone().invert().multiply(at[FLAP]).elements;
  };
  const freed = () => read(parts, new Set([793, 809]));
  const off = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  const first = tipped(read(parts), 0.35);
  expect(off(tipped(freed(), 0.35), first)).toBeLessThan(1e-3);
  // The sign taken as the joint now has it, as it was: the other way round.
  expect(off(tipped(freed(), 0.35, false), first)).toBeGreaterThan(1);
  expect(off(tipped(freed(), -0.35, false), first)).toBeLessThan(1e-3);
}, 120_000);
