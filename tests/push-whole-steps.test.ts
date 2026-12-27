import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { freePushStep, takePushStep } from '../src/interaction.ts';

// A motion that moves the grabbed point little for its size (a model with a large drive train, rolled:
// the 42042's push of 188 LDU ended at 89) still takes whole steps where it is the only one.
describe("a push step's length", () => {
  // One motion of two bodies, which moves the grabbed point `speed` LDU a unit, and turns the second body
  // `turn` radians.
  const step = (speed: number, turn: number, gap: number) => {
    const kin = { mech: {}, pointVelocity: (m: number[]) => new Vector3(m[3], 0, 0), standingBody: () => 0, contactTreads: [] }; // stands in for the solver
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
    // About a slanting axis too: 0.35 radians about each of the three, 0.6 in all.
    const kin = { mech: {}, pointVelocity: (m: number[]) => new Vector3(m[3], 0, 0), standingBody: () => 0, contactTreads: [] };
    const slanting = [0, 0, 0, 0.001, 0, 0, 0.00035, 0.00035, 0.00035, 0, 0, 0];
    expect(freePushStep(kin as any, 0, new Vector3(), [slanting], new Vector3(10, 0, 0), (v) => v)!.motion[3]).toBeLessThan(0.02);
  });

  it('is as it was for another body that several motions move', () => {
    const kin = { mech: {}, pointVelocity: (m: number[]) => new Vector3(m[3], m[4], 0), standingBody: () => 1, contactTreads: [] };
    const ways = [[0, 0, 0, 0.001, 0, 0], [0, 0, 0, 0, 0.001, 0]];
    expect(freePushStep(kin as any, 0, new Vector3(), ways, new Vector3(10, 0, 0), (v) => v)!.motion[3]).toBeLessThan(0.02);
    expect(freePushStep({ ...kin, standingBody: () => 0, contactTreads: [] } as any, 0, new Vector3(), ways, new Vector3(10, 0, 0), (v) => v)!.motion[3]).toBeCloseTo(1, 6);
  });

  // A slide on a crank of 40 LDU: x = 40 cos(angle), so little of the crank's turn moves it near angle 0.
  // `open`: a whole step leaves the loops of a push by a coarser cut open.
  const slide = (angle: number, open = false) => {
    let whole = true;
    const size = 0.02; // the crank's turn in one unit of the motion
    const kin = {
      mech: {}, // no train
      angle,
      standingBody: () => 1,
      pointVelocity: (m: number[]) => new Vector3(-40 * Math.sin(kin.angle) * m[2], 0, 0),
      advance: (m: number[]) => (kin.angle += m[2]),
      snapshot: () => kin.angle,
      restore: (was: number) => (kin.angle = was),
      openPastLock: () => open && whole,
    };
    const grab = () => new Vector3(40 * Math.cos(kin.angle), 0, 0);
    const from = grab().x;
    const taken = takePushStep(kin as any, 0, grab, (w) => {
      whole = w;
      return freePushStep(kin as any, 0, grab(), [[0, 0, size, 0, 0, 0]], new Vector3(-10, 0, 0), (v) => v, [], 'try', undefined, w);
    });
    return { went: from - grab().x, whole, taken };
  };

  it('is short near a dead point, where a whole one lands off its aim, and goes on', () => {
    const near = slide(0.06);
    expect(near.whole).toBe(false);
    expect(near.taken).not.toBeNull();
    expect(near.went).toBeGreaterThan(0);
  });

  it('is whole away from it', () => {
    const far = slide(1.2);
    expect(far.whole).toBe(true);
    expect(far.went).toBeCloseTo(1, 1);
  });

  it('is short where a whole one leaves the loops of a push by a coarser cut open', () => {
    const past = slide(1.2, true);
    expect(past.whole).toBe(false);
    expect(past.taken).not.toBeNull();
    expect(past.went).toBeGreaterThan(0);
  });
});
