// A file's turns are rounded to three decimals; the points where bodies meet are measured with them exact
// (exactTurn and PlacedPart.hair in src/ldr.ts, src/inference/exactPoints.ts).
import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { exactTurn, parseModel } from '../src/ldr.ts';

const placed = (...n: number[]) => new Matrix4().set(n[0], n[1], n[2], 10, n[3], n[4], n[5], 20, n[6], n[7], n[8], 30, 0, 0, 0, 1);
// How far a placement's columns are from being square to each other and 1 long.
const off = (m: Matrix4) => {
  const [x, y, z] = [new Vector3(), new Vector3(), new Vector3()];
  m.extractBasis(x, y, z);
  return Math.max(Math.abs(x.lengthSq() - 1), Math.abs(y.lengthSq() - 1), Math.abs(z.lengthSq() - 1), Math.abs(x.dot(y)), Math.abs(y.dot(z)), Math.abs(x.dot(z)));
};

describe('a rounded turn', () => {
  it('is made the nearest rotation, where it stands', () => {
    const m = placed(1, 0, 0, 0, 0.161, -0.987, 0, 0.987, 0.161);
    const exact = exactTurn(m);
    expect(off(m)).toBeGreaterThan(5e-5);
    expect(off(exact)).toBeLessThan(1e-12);
    expect(new Vector3().setFromMatrixPosition(exact).toArray()).toEqual([10, 20, 30]);
    exact.elements.forEach((x, k) => expect(Math.abs(x - m.elements[k])).toBeLessThan(5e-4 + 1e-9));
  });

  it('keeps a mirror image mirrored', () => {
    expect(exactTurn(placed(-1, 0, 0, 0, 0.161, -0.987, 0, 0.987, 0.161)).determinant()).toBeCloseTo(-1, 12);
  });

  it('is left as written where it is exact, scaled, or further off than rounding puts it', () => {
    for (const m of [
      placed(0, 0, 1, 0, 1, 0, -1, 0, 0),
      placed(1, 0, 0, 0, 0.8, 0, 0, 0, 1),
      placed(1, 0, 0.259, 0, 1, 0, -0.259, 0, 1), // squaredUp's: a cosine rounded to 1
      placed(0.987, 0.161, 0.013, -0.163, 0.984, 0.082, 0, -0.081, 0.998), // the 42113's right engine
    ]) expect(exactTurn(m)).toBe(m);
  });
});

describe('a part under rounded turns', () => {
  const model = (line: string) => parseModel(['0 FILE main.ldr', line, '0 FILE arm.ldr', '1 0 100 0 0 1 0 0 0 1 0 0 0 1 3701.dat'].join('\n')).parts;

  it('stands as the file has it, and says what that is short of the exact place', () => {
    const [part] = model('1 0 0 0 0 0.161 -0.987 0 0.987 0.161 0 0 0 1 arm.ldr');
    const at = (m: Matrix4) => new Vector3().setFromMatrixPosition(m).length();
    expect(at(part.matrix)).toBeCloseTo(100 * Math.hypot(0.161, 0.987), 9);
    expect(at(part.matrix.clone().multiply(part.hair!))).toBeCloseTo(100, 9);
  });

  it('has none where nothing is rounded', () => {
    expect(model('1 0 5 0 0 0 0 1 0 1 0 -1 0 0 arm.ldr')[0].hair).toBeUndefined();
  });
});

// Not packed with the site: skipped where omr/ is not there.
const LOADER = 'omr/42081-1 Volvo Concept Wheel Loader ZEUX.mpd';
describe.skipIf(!existsSync(LOADER) || !existsSync('ldraw/parts'))('the 42081 wheel loader', () => {
  it('has its tyres exactly on their axles, whose parts are rounded otherwise', async () => {
    const { mech, kin } = await loadModel(LOADER, true);
    expect(kin.contactTreads.length).toBe(4);
    for (const i of kin.contactTreads) {
      const t = mech.treads[i];
      const on = mech.joints.filter((j) => j.kind === 'revolute' && (j.bodyA === t.body || j.bodyB === t.body));
      expect(on.length).toBeGreaterThan(0);
      for (const j of on) {
        const dir = new Vector3().subVectors(j.to, j.from).normalize();
        const off = new Vector3().subVectors(t.center, j.from);
        // Each gone with its own part, two stood 0.001 LDU beside them, and rolling lifted the loader.
        expect(off.addScaledVector(dir, -off.dot(dir)).length()).toBeLessThan(1e-9);
      }
    }
  });
});

// Not packed with the site: skipped where omr/ is not there.
const DIGGER = 'omr/42055-1 Bucket Wheel Excavator.mpd';
describe.skipIf(!existsSync(DIGGER) || !existsSync('ldraw/parts'))('the 42055 Bucket Wheel Excavator', () => {
  it('has its tracks\' wheels on their axles, not where a link of the track goes', async () => {
    const { mech } = await loadModel(DIGGER, true);
    const beside = mech.loops.flatMap((loop, track) => {
      if (loop.depth === null) return [];
      const own = mech.treads.filter((t) => t.track === track && !t.roll);
      return loop.wheels.map((w, i) => {
        const { from, to } = mech.joints[w.joint];
        const dir = new Vector3().subVectors(to, from).normalize();
        const off = new Vector3().subVectors(own[i].center, from);
        return off.addScaledVector(dir, -off.dot(dir)).length();
      });
    });
    expect(beside.length).toBeGreaterThan(3);
    // Gone with the track's first link, one stood 0.53 LDU beside its axle; left as the file has it, 0.29.
    expect(Math.max(...beside)).toBeLessThan(0.02);
  });
});

const RALLY = 'omr/42077-1 Rally Car.mpd';
describe.skipIf(!existsSync(RALLY) || !existsSync('ldraw/parts'))('the 42077 Rally Car', () => {
  it('has its wheels on their axles', async () => {
    const { mech } = await loadModel(RALLY, true);
    const beside = (r: { body: number; center: Vector3; axis: Vector3 }) => {
      const on = mech.joints.filter((j) => j.kind === 'revolute' && (j.bodyA === r.body || j.bodyB === r.body)).map((j) => {
        const dir = new Vector3().subVectors(j.to, j.from).normalize();
        const off = new Vector3().subVectors(r.center, j.from);
        return new Vector3().crossVectors(dir, r.axis).length() > 1e-3 ? Infinity : off.addScaledVector(dir, -off.dot(dir)).length();
      });
      return Math.min(...on);
    };
    // Left where the file has them, a wheel stood 0.13 LDU beside its axle.
    for (const t of mech.treads) expect(beside(t)).toBeLessThan(1e-3);
  });

  it('has an exact motion of its front shock absorbers (p578, p579)', async () => {
    const { mech } = await loadModel(RALLY, true);
    const motions = new Kinematics(mech, { lifted: true }).freeMotions();
    for (const rod of [578, 579]) {
      const j = mech.joints.find((x) => x.kind === 'slide' && x.springHeld && x.sliding?.[0] === rod)!;
      const d = new Vector3().subVectors(j.to, j.from).normalize();
      const speed = (q: ArrayLike<number>, b: number) => new Vector3(q[6 * b + 3], q[6 * b + 4], q[6 * b + 5]).add(new Vector3(q[6 * b], q[6 * b + 1], q[6 * b + 2]).cross(j.from)).dot(d);
      expect(Math.max(...motions.map((q) => Math.abs(speed(q, j.bodyA) - speed(q, j.bodyB))))).toBeGreaterThan(1e-4);
    }
  });
});
