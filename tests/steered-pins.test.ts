import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { steeredPins } from '../src/inference/steeredPins.ts';
import type { Connection, Rail, Tread } from '../src/mechanism.ts';

// A frame on wheels and a truck on wheels, joined by a link with an upright friction pin in each end
// (the 10194's leading truck).
describe('an upright friction pin between two halves that stand on wheels', () => {
  // Parts: 0 the frame, 1 its wheel, 2 a pin, 3 the link, 4 a pin, 5 the truck, 6 its wheel, 7 one part more.
  const roles = ['', 'wheel', '', '', '', '', 'wheel', ''];
  const UP = new Vector3(0, 1, 0);
  const X = new Vector3(1, 0, 0);
  const join = (kind: Connection['kind'], male: number, female: number, x: number, way = UP): Connection => {
    const from = new Vector3(x, -30, 0);
    return { male, female, kind, from, to: from.clone().addScaledVector(way, 10) };
  };
  const held = (male: number, female: number, x: number, way = UP): Connection => ({ ...join('rigid', male, female, x, way), held: true });
  const Z = new Vector3(0, 0, 1);
  const wheels = [join('revolute', 1, 0, 0, Z), join('revolute', 6, 5, 200, Z)];
  const tread = (part: number, x: number, low = 0): Tread => ({ part, body: part, center: new Vector3(x, low - 20, 0), axis: Z.clone(), radius: 20 });
  const treads = [tread(1, 0), tread(6, 200)];
  const link = [held(2, 0, 100), held(2, 3, 100), held(4, 3, 140), held(4, 5, 140)];

  it('turns, and so does each pin of a link between them', () => {
    expect(steeredPins([...wheels, ...link], treads, [], roles)).toEqual([2, 4]);
  });
  it('is held where a second pin on another line joins the same two', () => {
    expect(steeredPins([...wheels, ...link, held(7, 3, 160), held(7, 5, 160)], treads, [], roles)).toEqual([2]);
  });
  it('turns with a second pin on its own line', () => {
    expect(steeredPins([...wheels, ...link, held(7, 3, 140), held(7, 5, 140)], treads, [], roles)).toEqual([2, 4, 7]);
  });
  it('is held where something else leads from the one half to the other: a part, or gears that mesh', () => {
    expect(steeredPins([...wheels, ...link, join('revolute', 0, 5, 60, Z)], treads, [], roles)).toEqual([]);
    expect(steeredPins([...wheels, ...link], treads, [], roles, [[0, 5]])).toEqual([]);
  });
  it('is held where it lies level, or where one half has no wheel on the ground', () => {
    expect(steeredPins([...wheels, ...[held(2, 0, 100, X), held(2, 3, 100, X), held(4, 3, 140, X), held(4, 5, 140, X)]], treads, [], roles)).toEqual([]);
    // (The 42106's motorbike on its trailer, its wheels 87 LDU up, and two small wheels high on the 8274.)
    expect(steeredPins([...wheels, ...link], [treads[0], tread(6, 200, -87)], [], roles)).toEqual([]);
  });
  it('on a layout, a wheel stands at the height of a rail, though another stands lower down a ramp', () => {
    const rails = [{ part: 7, from: new Vector3(-100, 0, 0), to: new Vector3(300, -50, 0) }] as Rail[];
    expect(steeredPins([...wheels, ...link], [treads[0], tread(6, 200, -30)], rails, roles)).toEqual([2, 4]);
  });
});
