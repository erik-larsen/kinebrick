import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics } from '../src/kinematics.ts';
import type { Joint, Mechanism } from '../src/mechanism.ts';
import { type Going, goOnJoint, holdForPush, pushStep, turnRound, wayOnJoint } from '../src/push.ts';

// A crank (body 1) and a rocker (body 3) on the frame, and the bar between them (body 2), pushed by a point 2.5 LDU
// from the one that the bar turns about as built: there the point goes round a bend so tight that it goes back
// within a step, while the bar swings on.
const pin = (bodyA: number, bodyB: number, x: number, y: number): Joint => ({ kind: 'revolute', bodyA, bodyB, from: new Vector3(x, y, -10), to: new Vector3(x, y, 10), stiff: false });
const linkage = (): Mechanism => ({
  roles: ['structure', 'structure', 'structure', 'structure'],
  bodyOf: [0, 1, 2, 3],
  bodies: ['frame', 'crank', 'bar', 'rocker'].map((name, i) => ({ name, parts: [i] })),
  joints: [pin(0, 1, 0, 0), pin(1, 2, 0, 40), pin(2, 3, 20, 50), pin(0, 3, 50, 0)],
  connections: [],
  treads: [],
  gears: [],
  meshes: [],
  loose: [],
  couplings: [],
  loops: [],
  strings: [],
  screws: [],
  rests: [],
});
const grab = new Vector3(2.5, 250 / 3, 0);

// Pushed on from 0.5 rad before the bend, by the crank's angle, `length` LDU in steps of `size`: the angle after
// each step, how the way its point went turned from step to step (the least cosine), and the push itself.
function pushed(length: number, size: number) {
  const kin = new Kinematics(linkage());
  kin.turnJoint(0, -0.5);
  const now = () => grab.clone().applyMatrix4(kin.poses[2]);
  const going: Going = { dir: wayOnJoint(kin, 2, now(), 0)! };
  holdForPush(kin, 2, grab);
  const angles = [kin.jointAngles[0]];
  let turned = 1;
  const push = (far: number, done: () => boolean = () => false) => {
    for (let gone = 0; gone < far - 1e-9 && !done(); gone += size) {
      const was = going.dir.clone();
      goOnJoint(kin, 2, now(), going, 0);
      turned = Math.min(turned, was.dot(going.dir));
      expect(pushStep(kin, 2, grab, going.dir, size)).toBe('moved');
      angles.push(kin.jointAngles[0]);
    }
  };
  push(length);
  return { going, angles, turned: () => turned, push };
}

describe('a push of a point that goes round a tight bend', () => {
  const sizes = [1, 0.9, 0.7, 0.5, 0.35, 0.25, 0.1];
  it('goes on the way the linkage goes, whatever its steps', () => {
    for (const size of sizes) {
      const { angles } = pushed(25, size);
      for (let k = 1; k < angles.length; k++) expect(angles[k], `steps of ${size}, step ${k}`).toBeGreaterThan(angles[k - 1]);
      expect(angles.at(-1)!).toBeGreaterThan(0.4);
    }
    // Among them one where the point itself goes back, more than 90 degrees from the step before.
    expect(Math.min(...sizes.map((size) => pushed(25, size).turned()))).toBeLessThan(0);
  });
  it('turned round, comes back past the bend', () => {
    for (const size of sizes) {
      const { going, angles, push } = pushed(25, size);
      turnRound(going);
      const from = angles.length;
      push(40, () => angles.at(-1)! <= -0.5);
      for (let k = from; k < angles.length; k++) expect(angles[k], `steps of ${size}, step ${k}`).toBeLessThan(angles[k - 1]);
      expect(angles.at(-1)!).toBeLessThanOrEqual(-0.5);
    }
  });
});
