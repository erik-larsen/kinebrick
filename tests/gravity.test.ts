// The gravity trial (scripts/gravity-fall.ts): which bodies would fall from their built position.
import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { gravityFalls } from '../scripts/gravity-fall.ts';
import { compare } from '../scripts/gravity.ts';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import type { Joint, Mechanism } from '../src/mechanism.ts';

// A frame (part 0) and an arm (part 1) on one hinge along x through the origin. The arm's weight is
// at its part's origin, `at`; without shapes every part weighs 1 there, and no collision is tested.
function hinged(at: Vector3, joint: Partial<Joint> = {}): { mech: Mechanism; parts: { name: string; matrix: Matrix4 }[] } {
  const hinge: Joint = { kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(-10, 0, 0), to: new Vector3(10, 0, 0), stiff: false, ...joint };
  const mech: Mechanism = {
    roles: ['structure', 'structure'],
    bodyOf: [0, 1],
    bodies: [{ name: 'frame', parts: [0] }, { name: 'body 1', parts: [1] }],
    joints: [hinge],
    connections: [{ male: 0, female: 1, kind: 'revolute', from: hinge.from, to: hinge.to }],
    treads: [],
    gears: [],
    meshes: [],
    loose: [],
    couplings: [],
    loops: [],
    strings: [],
    screws: [],
    rests: [],
  };
  const parts = [{ name: '32524.dat', matrix: new Matrix4() }, { name: '32524.dat', matrix: new Matrix4().makeTranslation(at.x, at.y, at.z) }];
  return { mech, parts };
}

describe('the gravity trial on a hinge made by hand', () => {
  it('lists an arm that stands out level from a free hinge, by its joint and its way down', () => {
    const { mech, parts } = hinged(new Vector3(0, 0, 40));
    const { falls, counts } = gravityFalls(mech, parts, null);
    expect(counts).toEqual({ falls: 1 });
    expect(falls[0].kind).toBe('falls');
    expect(falls[0].parts).toEqual([1]);
    expect(falls[0].joint).toMatchObject({ kind: 'revolute', part: 1, on: 0 });
    // LDraw's y points down.
    expect(falls[0].way[1]).toBeGreaterThan(0.9);
    expect(falls[0].drop).toBeGreaterThan(1);
    expect(falls[0].stopped).toBeNull();
  });

  it('does not list an arm that hangs straight down from its hinge', () => {
    const { mech, parts } = hinged(new Vector3(0, 40, 0));
    expect(gravityFalls(mech, parts, null).falls).toEqual([]);
  });

  it('lists an arm that stands straight up on its hinge as one that tips', () => {
    const { mech, parts } = hinged(new Vector3(0, -40, 0));
    expect(gravityFalls(mech, parts, null).falls.map((f) => f.kind)).toEqual(['tips']);
  });

  it('holds an arm on a stiff joint, and counts the hold', () => {
    const { mech, parts } = hinged(new Vector3(0, 0, 40), { stiff: true });
    const found = gravityFalls(mech, parts, null);
    expect(found.falls).toEqual([]);
    expect(found.holds).toEqual({ 'stiff joint': 1 });
  });
});

describe("a run against the set's stored lines", () => {
  it('names the lines that are new and those that are gone, by key', () => {
    const stored = [{ key: 'falls: p1 a on p2 b in p3 c' }, { key: 'settles: p4 d on nothing' }];
    const now = [{ key: 'falls: p1 a on p2 b in p3 c' }, { key: 'tips: p9 e on p8 f in p7 g' }];
    const { fresh, gone } = compare(stored, now);
    expect([...fresh]).toEqual(['tips: p9 e on p8 f in p7 g']);
    expect(gone).toEqual(['settles: p4 d on nothing']);
  });

  it('takes every line as new where the stored file has none, or lines without keys', () => {
    expect(compare([], [{ key: 'a' }]).fresh.size).toBe(1);
    expect(compare([{}], [{ key: 'a' }])).toEqual({ fresh: new Set(['a']), gone: [] });
  });
});

// The find that started the trial: the 42024's two actuator rods (one body, joined by a cross
// piece) were drawn 3.48 LDU short of the pins p842 and p843 of the container arm they push, so the
// reading joined them to nothing (since mended by rodPins, see tests/rod-pins.test.ts). With the
// rule's joint taken out again, the arm must be listed; as read today, it must not be. With the
// parts' shapes, as the script runs: the arm and its container are drawn just above the truck's
// bed, so the arm comes down a little over 1 LDU and then lies on it ("settles").
const truck = 'omr/42024-1 Container Truck.mpd';
describe("the gravity trial on the 42024's rods", () => {
  it.skipIf(!existsSync(truck) || !existsSync('ldraw/parts'))('lists the container arm once the rods are unjoined, and not as read', async () => {
    const read = readParts(truck, true);
    const shapes = await partShapes(truck, read.text, read.parts);
    const { mech, parts } = await loadModel(truck, true, undefined, shapes);
    const [arm, rods] = [mech.bodyOf[842], mech.bodyOf[619]];
    const listed = (m: Mechanism) => gravityFalls(m, parts, shapes.map((s) => s.shape)).falls.filter((f) => f.bodies.includes(arm));
    expect(listed(mech)).toEqual([]);
    // The rule's work undone: no joint, and no connection, between the rods and the arm.
    const between = (a: number, b: number) => (a === arm && b === rods) || (a === rods && b === arm);
    const unjoined: Mechanism = {
      ...mech,
      joints: mech.joints.filter((j) => !between(j.bodyA, j.bodyB)),
      connections: mech.connections.filter((c) => !between(mech.bodyOf[c.male], mech.bodyOf[c.female])),
    };
    expect(unjoined.joints.length).toBe(mech.joints.length - 1);
    const falling = listed(unjoined);
    expect(falling.length).toBe(1);
    expect(falling[0].kind).toBe('settles');
    expect(falling[0].way[1]).toBeGreaterThan(0);
    expect(falling[0].drop).toBeGreaterThan(1);
    expect(falling[0].stopped).not.toBeNull();
  }, 240_000);
});
