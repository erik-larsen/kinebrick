import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { slidersOnRods } from '../src/inference/axleSlides.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import type { Connection } from '../src/mechanism.ts';

// An axle in the frame's holes that a crank pushes and pulls through a link (the 42113's landing
// gear). All in the plane x = 0: the axle along z at y 0, the crank's pivot at y 40, z 100.
describe('an axle that a linkage slides in its holes', () => {
  // Parts: 0 the frame, 1 the axle, 2 the connector on it, 3 the link, 4 the crank, 5 a second link.
  const roles = ['structure', 'axle', 'structure', 'structure', 'structure', 'structure'];
  const bodies = [0, 1, 1, 2, 3, 4];
  const hinge = (male: number, female: number, y: number, z: number, way = new Vector3(1, 0, 0)): Connection => {
    const from = new Vector3(0, y, z);
    return { male, female, kind: 'revolute', from, to: from.clone().addScaledVector(way, 10) };
  };
  const along = new Vector3(0, 0, 1);
  const bore = (part: number, gender: 'M' | 'F', z: number, length: number) =>
    ({ part, gender, start: new Vector3(0, 0, z), dir: along.clone(), secs: [{ shape: gender === 'M' ? 'A' : 'R', radius: 6, length }] }) as unknown as WorldCylinder;
  // The axle from z -60 to 60, in holes at -50 and 40 (10 long); the connector `at` z, 20 long.
  const cyls = (at = -10) => [bore(1, 'M', -60, 120), bore(0, 'F', -50, 10), bore(0, 'F', 40, 10), bore(2, 'F', at, 20)];
  const bearings = () => [hinge(1, 0, 0, -50, along), hinge(1, 0, 0, 40, along)];
  const pin = () => hinge(2, 3, 0, 0);
  const kinds = (c: Connection[]) => c.map((x) => x.kind);

  it('slides, for as far as the axle stays in each hole', () => {
    const c = [...bearings(), pin(), hinge(3, 4, 40, 70), hinge(4, 0, 40, 100)];
    expect(slidersOnRods(roles, cyls(), c, bodies)).toEqual([1]);
    expect(kinds(c)).toEqual(['slide', 'slide', 'revolute', 'revolute', 'revolute']);
    expect(c[0]).toMatchObject({ turns: true, extents: { male: [-10, 110], female: [0, 10] } });
    expect(c[1]).toMatchObject({ turns: true, extents: { male: [-100, 20], female: [0, 10] } });
  });
  it('slides with a ball at its end, which alone makes no linkage', () => {
    const ball = (): Connection => ({ ...hinge(1, 5, 0, 60), kind: 'ball' });
    const c = [...bearings(), ball(), pin(), hinge(3, 4, 40, 70), hinge(4, 0, 40, 100)];
    expect(slidersOnRods(roles, cyls(), c, bodies)).toEqual([1]);
    expect(kinds(c)).toEqual(['slide', 'slide', 'ball', 'revolute', 'revolute', 'revolute']);
    expect(slidersOnRods(roles, cyls(), [...bearings(), ball()], bodies)).toEqual([]);
  });
  // The connector turns on the axle's own line: a swivel, a body of its own (part 2 on body 5).
  it('slides where the linkage holds it by a swivel on its line, and carries what slides on it', () => {
    const swivelling = [0, 1, 5, 2, 3, 4];
    const links = () => [pin(), hinge(3, 4, 40, 70), hinge(4, 0, 40, 100)];
    const hub = (): Connection => ({ ...hinge(1, 5, 0, 70, along), kind: 'slide' });
    const rod = () => [...cyls(), bore(1, 'F', -10, 20)];
    const c = [...bearings(), hinge(1, 2, 0, -10, along), hub(), ...links()];
    expect(slidersOnRods(roles, rod(), c, swivelling)).toEqual([1]);
    expect(kinds(c)).toEqual(['slide', 'slide', 'revolute', 'slide', 'revolute', 'revolute', 'revolute']);
    // Not where a part on its line is joined to the frame too (a shaft's bearing, a universal joint's).
    const joint = () => [...bearings(), hinge(1, 2, 0, -10, along), hub(), hinge(5, 0, 0, 80), ...links()];
    expect(slidersOnRods(roles, rod(), joint(), swivelling)).toEqual([]);
    // Not without the linkage, nor where the axle is hinged across its line besides.
    expect(slidersOnRods(roles, rod(), [...bearings(), hinge(1, 2, 0, -10, along), hub()], swivelling)).toEqual([]);
    expect(slidersOnRods(roles, rod(), [...bearings(), hinge(1, 2, 0, -10, along), hinge(1, 5, 0, 60), ...links()], swivelling)).toEqual([]);
  });
  it('only turns with no linkage, or one that moves with the axle still', () => {
    for (const rest of [[], [pin()], [pin(), hinge(3, 4, 40, 70)], [pin(), hinge(3, 4, 40, 70), hinge(4, 5, 80, 70), hinge(5, 0, 40, 100)]]) {
      const c = [...bearings(), ...rest];
      expect(slidersOnRods(roles, cyls(), c, bodies)).toEqual([]);
      expect(kinds(c)).toEqual(c.map(() => 'revolute'));
    }
  });
  it('only turns where the links turn another way, or the body is held besides', () => {
    const back = [hinge(3, 4, 40, 70), hinge(4, 0, 40, 100)];
    const other = hinge(4, 0, 40, 100, new Vector3(0, 1, 0));
    for (const rest of [[pin(), back[0], other], [pin(), ...back, hinge(2, 0, 30, 0)], [hinge(2, 3, 0, 0, along), ...back]]) {
      const c = [...bearings(), ...rest];
      expect(slidersOnRods(roles, cyls(), c, bodies)).toEqual([]);
    }
  });
  it('only turns where what it carries fills the room between its holes', () => {
    const c = [...bearings(), pin(), hinge(3, 4, 40, 70), hinge(4, 0, 40, 100)];
    const tight = [...cyls(-35), bore(2, 'F', 15, 20)]; // 5 LDU free either way
    expect(slidersOnRods(roles, tight, c, bodies)).toEqual([]);
  });
});
