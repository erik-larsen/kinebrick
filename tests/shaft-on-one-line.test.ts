import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { lineUpTurningSlides } from '../src/inference/lineUp.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { Joint } from '../src/mechanism.ts';

const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
const joint = (kind: 'revolute' | 'slide', bodyB: number, from: Vector3, to: Vector3): Joint => ({ kind, bodyA: 1, bodyB, from, to, ...(kind === 'slide' ? { turns: true } : {}) }) as Joint;

describe('a shaft that turns in one bearing and slides in another', () => {
  it('has the slide put on the line it turns about, where it is a hair beside it', () => {
    const slide = joint('slide', 2, at(0, 0.001, 50), at(0, 0.001, 70));
    lineUpTurningSlides([joint('revolute', 0, at(0, 0, 0), at(0, 0, 20)), slide]);
    expect(slide.from.distanceTo(at(0, 0, 50))).toBeLessThan(1e-9);
    expect(slide.to.distanceTo(at(0, 0, 70))).toBeLessThan(1e-9);
  });

  it('keeps a slide that is really beside the line, or aslant to it', () => {
    const beside = joint('slide', 2, at(0, 0.5, 50), at(0, 0.5, 70));
    const aslant = joint('slide', 2, at(0, 0, 50), at(0, 1, 70));
    lineUpTurningSlides([joint('revolute', 0, at(0, 0, 0), at(0, 0, 20)), beside, aslant]);
    expect(beside.from.y).toBe(0.5);
    expect(aslant.to.y).toBe(1);
  });

  const file = 'omr/9396-1 Helicopter.mpd';
  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))("9396: the long shaft down the tail boom turns the tail rotor's slanted shaft", async () => {
    const { mech } = await loadModel(file, true);
    const [long, slanted, rotor] = [1087, 1324, 1337].map((p) => mech.bodyOf[p]);
    const kin = new Kinematics(mech, { lifted: true });
    const turn = (m: number[], b: number) => Math.hypot(m[6 * b + 3], m[6 * b + 4], m[6 * b + 5]);
    const together = kin.freeMotions().some((m) => turn(m, long) > 1e-3 && turn(m, slanted) > 1e-3 && turn(m, rotor) > 1e-3);
    expect(together).toBe(true);
  }, 120000);
});
