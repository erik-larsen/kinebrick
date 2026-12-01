import { describe, expect, it } from 'vitest';
import { Matrix4 } from 'three';
import { motionOf } from '../scripts/drags/drag.ts';

// The 42099's frame part p140, a hose segment placed four times as long as its shape, and its rear
// wheel p1868 as the sweep read them before and after a hand drag (2026-11-29): the wheel turned
// about 79 degrees, which the sweep, taking p140's inverse as its transpose, measured as 0.
const frame = [0, -1, 0.09, 0, 0, 0.35, 3.98, 0, -1, 0, 0, 0, 0, -243.1, 30.81, 1];
const wheel = (c: number, s: number) => [0, c, s, 0, 0, s, -c, 0, -1, 0, 0, 0, 223.12, -134.58, 239.79, 1];
const angle = (a: number, b: number) => Math.abs(((a - b) * 180) / Math.PI);

describe('motionOf, the sweep measure', () => {
  it('measures a turn against a stretched frame part', () => {
    const [t0, t1] = [Math.atan2(0.88, 0.48), Math.atan2(0.64, -0.77)];
    const { ldu, degrees } = motionOf(frame, wheel(Math.cos(t0), Math.sin(t0)), frame, wheel(Math.cos(t1), Math.sin(t1)));
    expect(degrees).toBeCloseTo(angle(t1, t0), 6);
    expect(degrees).toBeGreaterThan(70);
    expect(ldu).toBeCloseTo(0, 6);
  });

  it('measures a stretched part by its turn, and the same against a rigid reference', () => {
    const stretch = new Matrix4().makeScale(1, 4, 1);
    const turn = (deg: number) => new Matrix4().makeRotationZ((deg * Math.PI) / 180).setPosition(10, 20, 30);
    const before = turn(0).multiply(stretch).toArray();
    const now = turn(30).multiply(stretch).toArray();
    const rigid = new Matrix4().makeRotationX(0.3).setPosition(5, 5, 5).toArray();
    expect(motionOf(rigid, before, rigid, now).degrees).toBeCloseTo(30, 6);
    expect(motionOf(frame, before, frame, now).degrees).toBeCloseTo(30, 6);
  });

  it('measures how far a part went in LDU, the reference moved with it or not', () => {
    const at = (x: number) => new Matrix4().setPosition(x, 0, 0).toArray();
    const moved = (m: Matrix4) => new Matrix4().setPosition(0, 0, 7).multiply(m).toArray();
    expect(motionOf(frame, at(0), frame, at(12)).ldu).toBeCloseTo(12, 6);
    // Both moved 7 along z: against the reference, nothing moved.
    expect(motionOf(frame, at(0), moved(new Matrix4().fromArray(frame)), moved(new Matrix4())).ldu).toBeCloseTo(0, 6);
  });
});
