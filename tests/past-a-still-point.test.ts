import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics } from '../src/kinematics.ts';
import type { Joint, Mechanism } from '../src/mechanism.ts';
import { type Going, goOnJoint, holdForPush, pushAsFarAs, pushOn, wayOnJoint } from '../src/push.ts';

// A crank (body 1) and a rocker (body 3) on the frame, and the bar between them (body 2), pushed by a point next to
// the one that the bar turns about as built: there the point hardly goes, while the linkage does.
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

// Pushed on from 0.5 rad before that place, by the crank's angle, in steps of `size`, until it is `far` past it or
// finds no step: the crank's angle then.
function end(off: number, size: number, turns: boolean, stop = Infinity) {
  const grab = new Vector3(off, 250 / 3, 0);
  const kin = new Kinematics(linkage());
  kin.turnJoint(0, -0.5);
  const now = () => grab.clone().applyMatrix4(kin.poses[2]);
  const going: Going = { dir: wayOnJoint(kin, 2, now(), 0)! };
  holdForPush(kin, 2, grab);
  for (let k = 0; k < 400 && kin.jointAngles[0] < 0.4; k++) {
    if (!turns) goOnJoint(kin, 2, now(), going, 0);
    const { how } = turns ? pushOn(kin, 2, grab, going, size, () => kin.jointAngles[0] <= stop, 0) : pushAsFarAs(kin, 2, grab, going.dir, size, () => true);
    if (how !== 'moved') break;
  }
  return kin.jointAngles[0];
}

describe('a push of a point that stands still on its way', () => {
  const cases = [0, 0.01, 0.05, 0.2].flatMap((off) => [1, 0.7, 0.35, 0.1].map((size) => [off, size]));
  it('turns the joint on past there, whatever its steps', () => {
    for (const [off, size] of cases) expect(end(off, size, true), `${off} LDU off, steps of ${size}`).toBeGreaterThanOrEqual(0.4);
  });
  it('goes past no stop that lies there', () => {
    for (const [off, size] of cases) for (const stop of [-0.02, 0, 0.02]) expect(end(off, size, true, stop), `${off} LDU off, steps of ${size}, stopped at ${stop}`).toBeLessThanOrEqual(stop);
  });
  it('would stick there in some of them, pushed alone', () => {
    expect(cases.filter(([off, size]) => end(off, size, false) < 0.4).length).toBeGreaterThan(0);
  });
});
