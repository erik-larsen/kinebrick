// What a step on play leaves open is spread evenly over the joints of its loops, and each loop's play is counted
// once however many joints close it (see src/evenLoops.ts).
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { pointOnB } from '../src/constraints/equations.ts';
import { evenLoops, loopsRound, withinLoops } from '../src/evenLoops.ts';
import { Kinematics } from '../src/kinematics.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// Three cranks of 40 LDU side by side on one beam, and a second beam across their ends, all on pins without friction.
const beam = (name: string, x: number, y: number, z: number, way: string) => `1 71 ${x} ${y} ${z} ${way} ${name}.dat`;
const pin = (x: number, y: number, z: number) => `1 7 ${x} ${y} ${z} 0 -1 0 1 0 0 0 0 1 3673.dat`;
const [alongX, alongZ] = ['0 0 1 0 1 0 -1 0 0', '1 0 0 0 1 0 0 0 1'];
const at = [-60, 0, 60];
const lines = [beam('32524', 0, 0, 0, alongX), ...at.flatMap((x) => [pin(x, -10, 0), beam('32523', x, -20, 20, alongZ), pin(x, -30, 40)]), beam('32524', 0, -40, 40, alongX)];
const CRANK = 2; // the first crank's line
const read = () => {
  const mech = inferMechanism(parseLdr(lines.join('\n')), table, roles);
  const kin = new Kinematics(mech);
  return { mech, kin, joint: kin.parentLink(mech.bodyOf[CRANK])!.joint };
};
const openings = (kin: Kinematics) => kin.mech.joints.map((j) => pointOnB(j).clone().applyMatrix4(kin.poses[j.bodyB]).distanceTo(j.from.clone().applyMatrix4(kin.poses[j.bodyA])));
const squares = (all: number[]) => all.reduce((sum, x) => sum + x * x, 0);

describe('three cranks and the beam across them', () => {
  it('are two loops of joints that turn', () => {
    const { mech, kin } = read();
    expect(mech.joints.map((j) => j.kind)).toEqual(Array(6).fill('revolute'));
    expect([...kin.loopBudgets().keys()]).toHaveLength(2);
  });

  it('close to nothing where they can, the crank dragged left as it is', () => {
    const { kin, joint } = read();
    kin.turnJoint(joint, 0.3);
    kin.jointAngles.forEach((_, j) => j !== joint && (kin.jointAngles[j] += 0.002 * (j % 2 ? 1 : -1)));
    kin.restore({ ...kin.snapshot() });
    expect(Math.max(...openings(kin))).toBeGreaterThan(0.05);
    expect(evenLoops(kin, joint, 0.035, [])).toBeLessThan(1e-4);
    expect(Math.max(...openings(kin))).toBeLessThan(1e-4);
    expect(kin.jointAngles[joint]).toBeCloseTo(0.3, 5);
  });

  // The beam across a hair longer than the one below: no pose but at right angles closes both loops.
  const long = () => {
    const { mech, kin, joint } = read();
    const last = mech.joints.findIndex((j) => [j.bodyA, j.bodyB].includes(mech.bodyOf[lines.length - 1]) && Math.abs(j.from.x - 60) < 1);
    mech.joints[last].onB = pointOnB(mech.joints[last]).clone().add(new Vector3(0.3, 0, 0));
    return { kin, joint };
  };

  it('share what they cannot close, where it stood in one joint', () => {
    const { kin, joint } = long();
    const before = openings(kin);
    expect(before.filter((x) => x > 0.01)).toHaveLength(1);
    expect(evenLoops(kin, joint, 0.035, [])).not.toBeNull();
    const after = openings(kin);
    expect(squares(after)).toBeLessThan(0.6 * squares(before));
    expect(Math.max(...after)).toBeLessThan(0.7 * Math.max(...before));
  });

  it('stay as they were where that would take back the step', () => {
    const { kin, joint } = read();
    kin.turnJoint(joint, 0.3);
    kin.jointAngles.forEach((_, j) => j !== joint && (kin.jointAngles[j] += 0.2 * (j % 2 ? 1 : -1)));
    kin.restore({ ...kin.snapshot() });
    const before = kin.jointAngles.slice();
    expect(evenLoops(kin, joint, 0.035, [])).toBeNull();
    expect(kin.jointAngles).toEqual(before);
  });
});

describe("a loop's play", () => {
  // Two joints of the first loop, said to close it, each opened by 0.6 LDU by moving the crank between them.
  const { mech, kin } = read();
  const crank = mech.bodyOf[CRANK];
  const two = mech.joints.flatMap((j, i) => ([j.bodyA, j.bodyB].includes(crank) ? [i] : []));
  const loops = loopsRound(kin, new Set(two), () => 0.25);

  it('is that of all the joints round it', () => {
    expect(two).toHaveLength(2);
    expect(loops.length).toBeGreaterThan(0);
    for (const loop of loops) {
      expect(loop.joints.map(({ joint }) => joint).sort()).toEqual([...two].sort());
      expect(loop.play).toBeCloseTo(1, 9); // four joints
    }
  });

  it('is used by what the openings add up to, not by each alone', () => {
    const was = kin.poses[crank].clone();
    // The crank moved whole: open by as much at both ends, the loop has lost nothing.
    kin.poses[crank] = new Matrix4().makeTranslation(1.2, 0, 0).multiply(was);
    expect(withinLoops(kin, loops)).toBe(true);
    // As if it were too short: open the opposite way at each end, 0.6 LDU and 1.2 in all, where there is play for 1.
    const [a, b] = two.map((i) => mech.joints[i]);
    kin.poses[crank] = was;
    [a.onB, b.onB] = [a, b].map((j, n) => pointOnB(j).clone().add(new Vector3(0, 0, (n ? 0.6 : -0.6) * (j.bodyB === crank ? 1 : -1))));
    expect(withinLoops(kin, loops)).toBe(false);
    [a.onB, b.onB] = [a, b].map((j, n) => j.from.clone().add(new Vector3(0, 0, (n ? 0.4 : -0.4) * (j.bodyB === crank ? 1 : -1))));
    expect(withinLoops(kin, loops)).toBe(true);
    [a.onB, b.onB] = [undefined, undefined];
  });
});
