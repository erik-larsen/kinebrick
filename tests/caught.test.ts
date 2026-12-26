import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { connectedPairs } from '../src/collisions.ts';
import { libraryConnections } from '../src/connections.ts';
import { Kinematics } from '../src/kinematics.ts';
import { type PlacedPart, parseLdr } from '../src/ldr.ts';
import { inferMechanism, type Mechanism } from '../src/mechanism.ts';

// An arm's end caught between two walls of a rod, with no pin that joins them (see caughtArms), as the
// 8256 Go-Kart's steering has it. Small models of beams and pins, laid out flat, a layer 20 LDU high:
// a frame; two rockers on it, side by side, that carry a rod; two walls on the rod, a stud to either
// side of an arm that turns on the frame between the rockers.
const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

const alongX = '0 0 1 0 1 0 -1 0 0';
const alongZ = '1 0 0 0 1 0 0 0 1';
const beam = (name: string, x: number, y: number, z: number, way: string) => `1 71 ${x} ${y} ${z} ${way} ${name}.dat`;
// The pins that turn are grey: a black 3673 is read as a pin with friction (see readAs in src/pinColours.ts).
const pin = (name: string, x: number, y: number, z: number) => `1 ${name === FREE_PIN ? 7 : 0} ${x} ${y} ${z} 0 -1 0 1 0 0 0 0 1 ${name}.dat`;
const [BEAM_2, BEAM_3, BEAM_5, BEAM_7, BEAM_15] = ['43857', '32523', '32316', '32524', '32278'];
const [FREE_PIN, FRICTION_PIN] = ['3673', '2780'];

const frame = [0, 20, 40, 60].flatMap((y) => [beam(BEAM_15, 0, y, 0, alongX), ...(y ? [pin(FRICTION_PIN, -100, y - 10, 0), pin(FRICTION_PIN, 100, y - 10, 0)] : [])]);
const rocker = (x: number) => [beam(BEAM_3, x, -20, 20, alongZ), pin(FREE_PIN, x, -10, 0), pin(FREE_PIN, x, -30, 40)];
const rod = beam(BEAM_15, 0, -40, 40, alongX);
// The arm turns at x 0, z 0, and lies between the walls from z 30 to z 70, where they end.
const arm = [beam(BEAM_5, 0, -20, 20, alongZ), pin(FREE_PIN, 0, -10, 0)];
const wall = (x: number, name = BEAM_2, y = -20) => [beam(name, x, y, name === BEAM_7 ? 100 : 50, alongZ), pin(FRICTION_PIN, x, y - 10, 40)];
const linkage = [...frame, ...rocker(-120), ...rocker(120), rod, ...arm];

const read = (lines: string[], change = (_: PlacedPart[]) => {}): { mech: Mechanism; parts: PlacedPart[] } => {
  const parts = parseLdr(lines.join('\n'));
  change(parts);
  return { mech: inferMechanism(parts, table, roles), parts };
};

// The arm turned as far as it goes, up to `most`, and how far the rod went along x.
const turnArm = (mech: Mechanism, most: number) => {
  const kin = new Kinematics(mech);
  const joint = kin.parentLink(mech.bodyOf[linkage.indexOf(arm[0])])!.joint;
  let turned = 0;
  while (Math.abs(turned) < Math.abs(most) - 1e-9) {
    const step = kin.turnJoint(joint, Math.sign(most) * 0.025, () => kin.atLimit() === null);
    turned += step;
    if (Math.abs(step) < 0.025 - 1e-9) break;
  }
  const at = new Vector3(0, -40, 40);
  const went = at.clone().applyMatrix4(kin.poses[mech.bodyOf[linkage.indexOf(rod)]]).sub(at).applyMatrix4(kin.poses[0].clone().setPosition(0, 0, 0).invert());
  return { turned, went: Math.abs(went.x) };
};

describe('an arm caught between two walls of a rod', () => {
  const caught = [...linkage, ...wall(-20), ...wall(20)];
  const [left, right] = [linkage.length, linkage.length + 2];

  it('is found, between the two walls, and across them', () => {
    const { mech } = read(caught);
    expect(mech.caught).toHaveLength(1);
    const [place] = mech.caught!;
    expect(place.arm).toBe(mech.bodyOf[linkage.indexOf(arm[0])]);
    const on = mech.bodyOf[linkage.indexOf(rod)];
    expect(place.rods).toEqual([on, on]);
    expect([...place.walls].sort((a, b) => a - b)).toEqual([left, right]);
    expect(Math.abs(place.across.x)).toBeCloseTo(1, 6);
    expect(mech).not.toHaveProperty('mayCatch');
  });

  it('pushes the rod both ways, and leaves the linkage one way to move', () => {
    const { mech } = read(caught);
    expect(new Kinematics(mech).freeMotions()).toHaveLength(1);
    // The arm's point 60 LDU from where it turns goes along x with the rod.
    for (const way of [1, -1]) {
      const { turned, went } = turnArm(mech, way * 0.3);
      expect(turned).toBeCloseTo(way * 0.3, 6);
      expect(went).toBeCloseTo(60 * Math.sin(0.3), 2);
    }
  });

  it('ends its turn where its end leaves the walls', () => {
    // The rod comes 40 (1 - cos b) nearer the frame and the arm's point 60 (1 - cos a), where 40 sin b is
    // 60 sin a: at a = 0.64 the point is 10 LDU further along the walls, their end.
    for (const way of [1, -1]) {
      const { turned } = turnArm(read(caught).mech, way * 1);
      expect(Math.abs(turned)).toBeGreaterThan(0.6);
      expect(Math.abs(turned)).toBeLessThan(0.65);
    }
    // Longer walls carry the rod on.
    const { turned } = turnArm(read([...linkage, ...wall(-20, BEAM_7), ...wall(20, BEAM_7)]).mech, 0.7);
    expect(turned).toBeCloseTo(0.7, 6);
  });

  it('takes the arm and its two walls, and no other pair, out of the collision test', () => {
    const { mech } = read(caught);
    const without = connectedPairs({ ...mech, caught: undefined });
    const beamOfArm = linkage.indexOf(arm[0]);
    expect([...connectedPairs(mech)].filter((pair) => !without.has(pair)).sort()).toEqual([`${beamOfArm},${left}`, `${beamOfArm},${right}`].sort());
  });

  it('is not found with a wall missing, nor with one in the next layer', () => {
    expect(read([...linkage, ...wall(-20)]).mech.caught).toBeUndefined();
    expect(read([...linkage, ...wall(-20), beam(BEAM_2, 20, -60, 50, alongZ), pin(FRICTION_PIN, 20, -50, 40)]).mech.caught).toBeUndefined();
  });

  it('is not found where the walls are one part, or came with different submodels', () => {
    // One beam across the arm's end, its two outer holes either side of it.
    expect(read([...linkage, beam(BEAM_3, 0, -20, 60, alongX), pin(FRICTION_PIN, -20, -30, 40)]).mech.caught).toBeUndefined();
    expect(read(caught, (parts) => (parts[right].within = ['load.ldr'])).mech.caught).toBeUndefined();
  });

  it('is not found where a link already drives the rod with the arm', () => {
    // A beam from the arm's hole at z 40 to the same hole of a rocker: the arm turns as the rockers do.
    const { mech } = read([...caught, beam(BEAM_7, -60, 0, 40, alongX), pin(FREE_PIN, 0, -10, 40), pin(FREE_PIN, -120, -10, 40)]);
    expect(new Kinematics(mech).freeMotions()).toHaveLength(1);
    expect(mech.caught).toBeUndefined();
  });
});

// As the 42062's two steerings have it: the two walls are two levers of the rod, which swing alike. The
// arm lies between them, from the frame to under the rod.
describe('an arm caught between two bodies that go alike', () => {
  const levers = [...frame, ...rocker(-20), ...rocker(20), rod, ...arm];
  const armBeam = levers.indexOf(arm[0]);

  it('is found, and pushes them both ways', () => {
    const { mech } = read(levers);
    expect(mech.caught).toHaveLength(1);
    const [{ arm: on, rods, walls }] = mech.caught!;
    expect(on).toBe(mech.bodyOf[armBeam]);
    expect([...walls].sort((a, b) => a - b)).toEqual([levers.indexOf(rocker(-20)[0]), levers.indexOf(rocker(20)[0])]);
    expect(rods).toEqual(walls.map((wall) => mech.bodyOf[wall]));
    expect(new Set(rods).size).toBe(2);
    expect(new Kinematics(mech).freeMotions()).toHaveLength(1);
    for (const way of [1, -1]) {
      const { turned, went } = turnArm(mech, way * 0.3);
      expect(turned).toBeCloseTo(way * 0.3, 6);
      expect(went).toBeCloseTo(40 * Math.sin(0.3), 2);
    }
  });

  it('is not found where no rod joins the two', () => {
    // The rod in two halves, one on each lever.
    const halves = [beam(BEAM_7, -80, -40, 40, alongX), beam(BEAM_7, 80, -40, 40, alongX)];
    const { mech } = read([...frame, ...rocker(-20), ...rocker(20), ...halves, ...arm]);
    expect(mech.caught).toBeUndefined();
  });

  it('is not found where the two do not go alike', () => {
    // Two beams that each swing on a pin of the rod, a stud past the end of a shorter arm.
    const swinging = (x: number) => [beam(BEAM_3, x, -20, 20, alongZ), pin(FREE_PIN, x, -30, 40)];
    const short = [...linkage.slice(0, -2), beam(BEAM_3, 0, -20, 0, alongZ), arm[1]];
    expect(read([...short, ...swinging(-20), ...swinging(20)]).mech.caught).toBeUndefined();
    // Pinned to the frame too, they go alike.
    const pinned = [-20, 20].map((x) => pin(FREE_PIN, x, -10, 0));
    expect(read([...short, ...swinging(-20), ...swinging(20), ...pinned]).mech.caught).toHaveLength(1);
  });

  it('takes a wall that turns on a pin of the rod for the rod itself', () => {
    // A short beam on a pin of the rod either side of the arm's end: round there, it pushes the
    // same however it is turned.
    const swinging = (x: number) => [beam(BEAM_2, x, -20, 50, alongZ), pin(FREE_PIN, x, -30, 40)];
    const upToPin = [...linkage.slice(0, -2), beam(BEAM_3, 0, -20, 20, alongZ), arm[1]];
    const { mech } = read([...upToPin, ...swinging(-20), ...swinging(20)]);
    expect(mech.caught).toHaveLength(1);
    const on = mech.bodyOf[linkage.indexOf(rod)];
    expect(mech.caught![0].rods).toEqual([on, on]);
    const { turned, went } = turnArm(mech, 0.2);
    expect(turned).toBeCloseTo(0.2, 6);
    expect(went).toBeCloseTo(40 * Math.sin(0.2), 2);
  });

  it('is not found where what stands between them turns on no joint', () => {
    expect(read([...frame, ...rocker(-20), ...rocker(20), rod, arm[0]]).mech.caught).toBeUndefined();
  });
});
