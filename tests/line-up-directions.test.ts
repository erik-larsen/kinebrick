import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HAIR, lineUpDirections, squareUpSlides, straighten } from '../src/inference/lineUp.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import type { Joint, Mechanism } from '../src/mechanism.ts';
import { loadModel } from '../scripts/load-model.ts';

// Joints drawn a hair off parallel or off square (the files round a part's turn to three
// decimals) are put parallel or square: see lineUpDirections and squareUpSlides.
describe('joints drawn a hair off parallel or square', () => {
  const joint = (kind: Joint['kind'], bodyA: number, bodyB: number, at: [number, number, number], axis: [number, number, number]): Joint => {
    const from = new Vector3(...at);
    return { kind, bodyA, bodyB, from, to: from.clone().add(new Vector3(...axis).normalize()), stiff: false };
  };
  const axisOf = (j: Joint) => new Vector3().subVectors(j.to, j.from).normalize();
  // The 8272's numbers: a wishbone's hinge on the frame, the axle through the wishbone that carries
  // the shock absorber's rod (0.013 degrees off the hinge), and the shock absorber's own slide.
  const hinge = (): Joint => joint('revolute', 0, 1, [20, 50.6, -23.8], [0, -0.235943, -0.971767]);
  const axle = (): Joint => joint('revolute', 1, 2, [96.4, 72.3, -35.2], [0, 0.235722, 0.97182]);
  const shock = (): Joint => joint('slide', 2, 3, [96, 69, -47], [-0.330673, -0.917151, 0.222462]);

  it('puts an axle 0.013 degrees off a hinge parallel to it, about its own middle, the way it pointed', () => {
    const joints = [hinge(), axle()];
    const middle = new Vector3().addVectors(joints[1].from, joints[1].to).multiplyScalar(0.5);
    expect(new Vector3().crossVectors(axisOf(joints[0]), axisOf(joints[1])).length()).toBeGreaterThan(1e-4);
    lineUpDirections(joints);
    expect(new Vector3().crossVectors(axisOf(joints[0]), axisOf(joints[1])).length()).toBeLessThan(1e-12);
    expect(axisOf(joints[0]).dot(axisOf(joints[1]))).toBeLessThan(0); // still the other way round
    expect(new Vector3().addVectors(joints[1].from, joints[1].to).multiplyScalar(0.5).distanceTo(middle)).toBeLessThan(1e-9);
    expect(joints[1].from.distanceTo(joints[1].to)).toBeCloseTo(1, 9);
  });

  it('puts a slide a hair off square to the pins of its bodies square to them, about its own start', () => {
    const joints = [hinge(), axle(), shock()];
    const start = joints[2].from.clone();
    lineUpDirections(joints);
    expect(Math.abs(axisOf(joints[2]).dot(axisOf(joints[1])))).toBeGreaterThan(1e-5);
    squareUpSlides(joints);
    expect(Math.abs(axisOf(joints[2]).dot(axisOf(joints[1])))).toBeLessThan(1e-12);
    expect(joints[2].from.distanceTo(start)).toBe(0);
  });

  it('leaves alone a pair 0.2 degrees off parallel, and a slide 0.2 degrees off square', () => {
    const off = (0.2 * Math.PI) / 180;
    expect(Math.sin(off)).toBeGreaterThan(HAIR);
    const joints = [joint('revolute', 0, 1, [0, 0, 0], [0, 0, 1]), joint('revolute', 1, 2, [50, 0, 0], [0, Math.sin(off), Math.cos(off)]), joint('slide', 2, 3, [50, 0, 0], [Math.cos(off), 0, Math.sin(off)])];
    const before = joints.map((j) => [j.from.clone(), j.to.clone()]);
    lineUpDirections(joints);
    squareUpSlides(joints);
    joints.forEach((j, i) => {
      expect(j.from.distanceTo(before[i][0])).toBe(0);
      expect(j.to.distanceTo(before[i][1])).toBe(0);
    });
  });

  // The solver leaves the bodies it moved up to 1.6e-5 off (the 9395, read afresh after its selector
  // has moved): that is no hair of the file's, which is told by where the file has the parts.
  const read = (kind: Joint['kind'], bodyA: number, part: number, at: [number, number, number], axis: [number, number, number]): Joint => ({ ...joint(kind, bodyA, part, at, axis), read: { part } });
  const placed = (built: Matrix4, moved: Matrix4): PlacedPart => ({ name: 'x.dat', color: 0, matrix: moved.clone().multiply(built), built });
  const still = () => new Matrix4();
  const tilt = (by: number) => new Matrix4().makeRotationX(by);

  it('leaves alone what stands off only since the solver moved it', () => {
    const joints = [read('revolute', 0, 1, [0, 0, 0], [0, 0, 1]), read('revolute', 1, 2, [50, 0, 0], [0, -Math.sin(1.6e-5), Math.cos(1.6e-5)])];
    const before = joints.map((j) => [j.from.clone(), j.to.clone()]);
    straighten(joints, [placed(still(), still()), placed(still(), still()), placed(still(), tilt(1.6e-5))]);
    joints.forEach((j, i) => {
      expect(j.from.distanceTo(before[i][0])).toBe(0);
      expect(j.to.distanceTo(before[i][1])).toBe(0);
    });
  });

  it("mends the file's hair where the parts have moved since, and leaves what the move left", () => {
    // The file has part 2 off by 2.7e-5; the solver has turned it by 1.6e-5 more.
    const off = 2.7e-5 + 1.6e-5;
    const joints = [read('revolute', 0, 1, [0, 0, 0], [0, 0, 1]), read('revolute', 1, 2, [50, 0, 0], [0, -Math.sin(off), Math.cos(off)])];
    straighten(joints, [placed(still(), still()), placed(still(), still()), placed(tilt(2.7e-5), tilt(1.6e-5))]);
    expect(new Vector3().crossVectors(axisOf(joints[0]), axisOf(joints[1])).length()).toBeCloseTo(1.6e-5, 9);
  });

  // Whether an exact free motion of the model, held in the hand, slides the shock absorber whose rod is `rod`.
  const slides = (mech: Mechanism, rod: number) => {
    const slide = mech.joints.find((j) => j.kind === 'slide' && j.springHeld && j.sliding?.[0] === rod)!;
    const apart = (m: number[]) => Math.max(...[0, 1, 2, 3, 4, 5].map((k) => Math.abs(m[6 * slide.bodyA + k] - m[6 * slide.bodyB + k])));
    return new Kinematics(mech, { lifted: true }).freeMotions().some((m) => apart(m) > 1e-6);
  };

  // Read from the OMR files, which a checkout on GitHub does not have.
  const snowmobile = 'omr/8272-1 Snowmobile.mpd';
  it.skipIf(!existsSync(snowmobile) || !existsSync('ldraw/parts'))("8272: with the ski arms' friction pins free, both shock absorbers slide in an exact motion", async () => {
    const loaded = await loadModel(snowmobile, true);
    const { mech } = loaded.read(loaded.parts, new Set([20, 24]));
    expect(slides(mech, 33)).toBe(true);
    expect(slides(mech, 34)).toBe(true);
  }, 120000);

  const offRoader = 'omr/42037-1 Formula Off-Roader.mpd';
  it.skipIf(!existsSync(offRoader) || !existsSync('ldraw/parts'))('42037: the two front shock absorbers slide in an exact motion', async () => {
    const { mech } = await loadModel(offRoader, true);
    expect(slides(mech, 96)).toBe(true);
    expect(slides(mech, 97)).toBe(true);
  }, 120000);
});
