import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics, LEAST_SLIDE_STEP, LEAST_TURN_STEP } from '../src/kinematics.ts';
import { Joint, Mechanism } from '../src/mechanism.ts';
import { type Arrival, pushAsFarAs } from '../src/push.ts';

// Where something stops a control is found to the least step there is, and does not hang on where its whole steps
// happen to fall (step 2 of the stepping join, decision 772): a push's step refused is closed on by halves
// (pushAsFarAs in src/push.ts), and so is a turn's very first (Kinematics.turnPastGrazes).

// A lever (1) on a pin through the frame (0), along z.
const pin: Joint = { kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(0, 0, 3), to: new Vector3(0, 0, -3), stiff: false };
const lever = (joint = pin): Mechanism => ({
  roles: ['structure', 'structure'],
  bodyOf: [0, 1],
  bodies: [0, 1].map((i) => ({ name: `body ${i}`, parts: [i] })),
  joints: [joint],
  connections: [],
  treads: [],
  gears: [],
  meshes: [],
  loose: [],
  couplings: [],
  loops: [],
  strings: [],
  screws: [],
  rests: [],
});

describe("a turn's first step refused", () => {
  const turn = (stop: number, angle: number) => {
    const kin = new Kinematics(lever());
    const asked: number[] = [];
    const turned = kin.turnJoint(0, angle, () => {
      asked.push(kin.jointAngles[0]);
      return Math.abs(kin.jointAngles[0]) <= stop;
    });
    return { kin, turned, asked };
  };

  it('ends at what it meets, within the least step', () => {
    for (const stop of [0.004, 0.012, 0.021, 0.03]) {
      for (const way of [1, -1]) {
        const { turned } = turn(stop, way * 0.1);
        expect(Math.sign(turned)).toBe(way);
        expect(Math.abs(turned)).toBeLessThanOrEqual(stop);
        expect(Math.abs(turned)).toBeGreaterThan(stop - LEAST_TURN_STEP - 1e-9);
      }
    }
  });

  it('never tries past the step that was refused', () => {
    const { asked } = turn(0.012, 0.1);
    expect(Math.max(...asked)).toBeLessThanOrEqual(0.1 / 3 + 1e-9);
  });

  it('is closed on by the motion found for it, which is not worked out again', () => {
    const kin = new Kinematics(lever());
    const inside = kin as unknown as { jointMotion: (joint: number, ...rest: boolean[]) => number[] | null };
    const search = inside.jointMotion.bind(kin);
    const from: number[] = [];
    inside.jointMotion = (joint, ...rest) => {
      if (kin.jointAngles[0] === 0) from.push(joint);
      return search(joint, ...rest);
    };
    expect(kin.turnJoint(0, 0.1, () => Math.abs(kin.jointAngles[0]) <= 0.012)).toBeGreaterThan(0);
    expect(from).toHaveLength(1);
  });

  it('stays where it is against something it touches already', () => {
    const { kin, turned } = turn(0, 0.1);
    expect(turned).toBe(0);
    expect(kin.jointAngles[0]).toBe(0);
  });
});

describe("a push's step refused", () => {
  // The lever pushed at 20 LDU from its pin, a step at a time, until it is stopped.
  const push = (stop: number, step: number) => {
    const kin = new Kinematics(lever());
    const dir = new Vector3(0, 1, 0);
    let length = 0;
    let furthest = 0;
    for (let k = 0; k < 100; k++) {
      const from = kin.jointAngles[0];
      const { how, went } = pushAsFarAs(kin, 1, new Vector3(20, 0, 0), dir, step, () => {
        furthest = Math.max(furthest, Math.abs(kin.jointAngles[0] - from));
        return Math.abs(kin.jointAngles[0]) <= stop;
      });
      length += went;
      if (how !== 'moved') return { how, length, turned: Math.abs(kin.jointAngles[0]), furthest };
    }
    throw new Error('not stopped');
  };

  it('ends at what it meets, whatever its length', () => {
    for (const step of [1, 0.5, 0.25]) {
      const { how, turned, length, furthest } = push(0.18, step);
      expect(how).toBe('blocked');
      expect(turned).toBeLessThanOrEqual(0.18);
      expect(turned).toBeGreaterThan(0.18 - (1.1 * LEAST_SLIDE_STEP) / 20);
      expect(length / 20).toBeCloseTo(turned, 2);
      expect(furthest).toBeLessThan((1.01 * step) / 20);
    }
  });

  // Pushed to and fro by Play, a part ends where it ended the round before: that place is asked first, in two tries for
  // seven (the 42110's latch, 0.1 to 0.2 s at each end, four times a second).
  it('is asked first where it ended before, and ends there again or where the stop now is', () => {
    for (const stop of [0.01, 0.3, 0.77]) {
      const count = (hint?: number) => {
        const kin = new Kinematics(lever());
        let asked = 0;
        const { how, went } = pushAsFarAs(kin, 1, new Vector3(20, 0, 0), new Vector3(0, 1, 0), 1, () => (asked++, Math.abs(kin.jointAngles[0]) * 20 <= stop), hint);
        expect(how).toBe('blocked');
        expect(went).toBeLessThanOrEqual(stop + 1e-3);
        expect(went).toBeGreaterThan(stop - LEAST_SLIDE_STEP - 1e-3);
        return { asked, went };
      };
      const first = count();
      expect(first.asked).toBeGreaterThanOrEqual(7);
      const again = count(first.went);
      expect(again.asked).toBeLessThanOrEqual(3);
      expect(again.went).toBeCloseTo(first.went, 9);
      // A hair past the stop, as rounding may leave it.
      expect(count(Math.floor(stop / LEAST_SLIDE_STEP) * LEAST_SLIDE_STEP + LEAST_SLIDE_STEP).asked).toBeLessThanOrEqual(3);
      // The stop elsewhere now, and one that is none of this step's.
      for (const wrong of [0, 0.15, 0.5, 0.95, 3, -1]) count(wrong);
    }
  });

  // Play's frames have a few milliseconds each, and a first arrival at an end up to ten tries (see Arrival).
  it('comes to the same end closed on over many frames as in one', () => {
    // (`hint`: none, where it ended before, and one that is wrong now.)
    for (const [stop, hint] of [0.01, 0.3, 0.77].flatMap((x) => [undefined, Math.floor(x / LEAST_SLIDE_STEP) * LEAST_SLIDE_STEP, 0.5].map((h) => [x, h] as const))) {
      const close = (each: number) => {
        const kin = new Kinematics(lever());
        let far = 0;
        let most = 0;
        const closing: Arrival = { at: null, more: () => true };
        for (let frames = 1; frames < 20; frames++) {
          let tries = 0;
          closing.more = () => ++tries < each;
          let asked = 0;
          const { how, went } = pushAsFarAs(kin, 1, new Vector3(20, 0, 0), new Vector3(0, 1, 0), 1, () => (asked++, Math.abs(kin.jointAngles[0]) * 20 <= stop), hint, closing);
          far += went;
          most = Math.max(most, asked);
          if (how === 'blocked') return { far, angle: kin.jointAngles[0], frames, most };
          expect(closing.at).not.toBeNull();
        }
        throw new Error('no end');
      };
      const whole = close(Infinity);
      const spread = close(1);
      expect(whole.frames).toBe(1);
      expect(spread.frames).toBeGreaterThanOrEqual(hint === undefined ? 5 : 2);
      expect(spread.most).toBeLessThanOrEqual(2);
      expect(spread.far).toBeCloseTo(whole.far, 9);
      expect(spread.angle).toBeCloseTo(whole.angle, 9);
    }
  });

  it('says that nothing went where it stands against it already', () => {
    expect(push(0, 1)).toMatchObject({ how: 'blocked', length: 0, turned: 0 });
  });

  it('takes a whole step where nothing is in its way', () => {
    const kin = new Kinematics(lever());
    expect(pushAsFarAs(kin, 1, new Vector3(20, 0, 0), new Vector3(0, 1, 0), 1, () => true)).toEqual({ how: 'moved', went: 1 });
  });
});
