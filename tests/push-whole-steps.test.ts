import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { freePushStep } from '../src/interaction.ts';

// A motion that moves the grabbed point little for its size (a model with a large drive train, rolled:
// the 42042's push of 188 LDU ended at 89) still takes whole steps where it is the only one.
describe("a push step's length", () => {
  // One motion of two bodies, which moves the grabbed point `speed` LDU a unit, and turns the second body
  // `turn` radians.
  const step = (speed: number, turn: number, gap: number) => {
    const kin = { pointVelocity: (m: number[]) => new Vector3(m[3], 0, 0), parentLink: () => null }; // stands in for the solver
    const roll = [0, 0, 0, speed, 0, 0, 0, 0, turn, 0, 0, 0];
    return freePushStep(kin as any, 0, new Vector3(), [roll], new Vector3(gap, 0, 0), (v) => v)?.motion[3] ?? 0;
  };

  it('is 1 LDU for one motion, however little it moves the point', () => {
    for (const speed of [1, 0.01, 0.001]) expect(step(speed, 0.3 * speed, 10)).toBeCloseTo(1, 6);
  });

  it('is what closes the gap, where that is less', () => {
    expect(step(0.001, 0, 0.4)).toBeCloseTo(0.4, 3);
  });

  it('is next to nothing where the motion is another part turning', () => {
    expect(step(0.001, 1, 10)).toBeLessThan(0.02);
  });
});
