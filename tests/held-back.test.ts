import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { jointsUp, noteNoWay, noWayHere, whichTells } from '../src/givesWay.ts';
import { heldBack, type HeldPair, stepHoldingBack } from '../src/heldBack.ts';
import { Drag, Kinematics } from '../src/kinematics.ts';
import { Joint, Mechanism } from '../src/mechanism.ts';

// What only swings into a hand's push is held back, and what the push itself drives is not (src/heldBack.ts).

const pin = (bodyA: number, bodyB: number, x: number, y: number): Joint => ({ kind: 'revolute', bodyA, bodyB, from: new Vector3(x, y, 3), to: new Vector3(x, y, -3), stiff: false });

// A bar (3) on two upright links (1, 2) on the frame (0), with a flap (4) hinged on the bar by itself, and a
// loose pin (5) through the flap.
function barWithFlap(): Mechanism {
  const all = [0, 1, 2, 3, 4, 5];
  return {
    roles: all.map(() => 'structure' as const),
    bodyOf: all,
    bodies: all.map((i) => ({ name: `body ${i}`, parts: [i] })),
    joints: [pin(0, 1, 0, 0), pin(0, 2, 40, 0), pin(1, 3, 0, 40), pin(2, 3, 40, 40), pin(3, 4, 60, 40), pin(4, 5, 80, 40)],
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
  };
}
const [LINK, BAR, FLAP, PIN] = [1, 3, 4, 5];
const [FLAP_HINGE, PIN_HINGE] = [4, 5];

// The model, and a step in which everything that is free turns: every free motion at once.
function allAtOnce() {
  const kin = new Kinematics(barWithFlap());
  const free = kin.freeMotions();
  const motion = free[0].map((_, k) => free.reduce((sum, m, i) => sum + (1 + i / 3) * m[k], 0));
  return { kin, free, motion };
}

describe('a part that swings into a push', () => {
  it('stands as it was on its hinge, and the pushed part goes as before', () => {
    const { kin, free, motion } = allAtOnce();
    expect(Math.abs(kin.jointRate(motion, FLAP_HINGE))).toBeGreaterThan(1e-3);
    const held = heldBack(kin, BAR, motion, free, [FLAP])!;
    expect(kin.jointRate(held, FLAP_HINGE)).toBeCloseTo(0, 9);
    for (let k = 0; k < 6; k++) expect(held[6 * BAR + k]).toBeCloseTo(motion[6 * BAR + k], 9);
  });

  it('has what carries it held too', () => {
    const { kin, free, motion } = allAtOnce();
    const held = heldBack(kin, BAR, motion, free, [PIN])!;
    expect(kin.jointRate(held, PIN_HINGE)).toBeCloseTo(0, 9);
    expect(kin.jointRate(held, FLAP_HINGE)).toBeCloseTo(0, 9);
  });

  it('is not held where the push itself turns it', () => {
    const { kin, free, motion } = allAtOnce();
    expect(heldBack(kin, BAR, motion, free, [LINK])).toBeNull();
    expect(heldBack(kin, BAR, motion, free, [BAR, 0])).toBeNull();
  });

  it('is held from where it met, further on, and let go there on the way back', () => {
    const kin = new Kinematics(barWithFlap());
    const at = new Vector3();
    const held: HeldPair[] = [];
    const asked: number[][] = [];
    // The flap meets the frame from 3 on, unless it's held.
    const step = (way: number, search = true) => {
      let met: [number, number] | null = null;
      return stepHoldingBack(kin, 0, () => at.clone(), held, (parts) => {
        asked.push(parts.slice());
        if (at.x + way > 3 && !parts.includes(FLAP)) {
          met = [FLAP, 0];
          return 'blocked';
        }
        at.x += way;
        return 'moved';
      }, () => met, search);
    };
    for (let i = 0; i < 3; i++) expect(step(1)).toBe('moved');
    expect(step(1, false)).toBe('blocked');
    expect(held).toHaveLength(0);
    expect(step(1)).toBe('moved');
    expect(held.map((h) => h.parts)).toEqual([[FLAP, 0]]);
    asked.length = 0;
    expect(step(1)).toBe('moved');
    expect(asked).toEqual([[FLAP, 0]]); // held from the first try
    expect(step(-1)).toBe('moved');
    expect(held).toHaveLength(1);
    expect(step(-1)).toBe('moved');
    expect(step(-1)).toBe('moved'); // back where it began: let go
    expect(held).toHaveLength(0);
  });

  it("is let go on the way back by a joint further up, where the pushed part's own stands still", () => {
    const kin = new Kinematics(barWithFlap());
    // The loose pin is pushed: its own hinge stands still, and the flap's, further up, turns.
    const at = new Vector3();
    const held: HeldPair[] = [];
    const step = (way: number) => {
      let met: [number, number] | null = null;
      return stepHoldingBack(kin, PIN, () => at.clone(), held, (parts) => {
        if (kin.jointAngles[FLAP_HINGE] + way > 0.25 && !parts.includes(LINK)) {
          met = [LINK, 0];
          return 'blocked';
        }
        kin.jointAngles[FLAP_HINGE] += way;
        at.y += 1; // the point grabbed goes up all the while, so it doesn't tell the way back
        return 'moved';
      }, () => met);
    };
    for (let i = 0; i < 4; i++) expect(step(0.1)).toBe('moved');
    expect(held.map((h) => h.joint)).toEqual([FLAP_HINGE]);
    expect(step(-0.1)).toBe('moved');
    expect(held).toHaveLength(1);
    expect(step(-0.1)).toBe('moved');
    expect(step(-0.1)).toBe('moved');
    expect(held).toHaveLength(0);
  });

  it('is told by its own joint wherever that one turns', () => {
    const kin = new Kinematics(barWithFlap());
    const up = jointsUp(kin, PIN);
    expect(up.slice(0, 2)).toEqual([PIN_HINGE, FLAP_HINGE]);
    const tells = (own: number, next: number, kept?: number) => whichTells(up, (j) => (j === PIN_HINGE ? own : j === FLAP_HINGE ? next : 0), kept);
    expect(tells(0.02, 0.1)).toBe(PIN_HINGE);
    expect(tells(0.005, 0.1)).toBe(FLAP_HINGE);
    expect(tells(0.005, 0.1, PIN_HINGE)).toBe(PIN_HINGE); // a way begun by it goes on by it
    expect(tells(0, 0)).toBe(PIN_HINGE);
    expect(whichTells([], () => 0)).toBe(-1);
  });

  it('is looked for once at a stop that nothing helps, until a joint moves or the hand pulls another way', () => {
    const kin = new Kinematics(barWithFlap());
    // One frame of a hand that pulls `way` against a stop, as pushTowards takes it: how many tries it made.
    const frame = (way: number[]) => {
      let tries = 0;
      expect(stepHoldingBack(kin, 0, () => new Vector3(), [], () => (tries++, 'blocked'), () => [FLAP, 0], !noWayHere(kin, 0, way))).toBe('blocked');
      noteNoWay(kin, 0, way);
      return tries;
    };
    expect(frame([1, 0])).toBe(2); // refused, and once more with the flap held
    expect([frame([1, 0]), frame([1, 0])]).toEqual([1, 1]); // the hand rests there
    expect(frame([0, 1])).toBe(2);
    expect(frame([0, 1])).toBe(1);
    kin.jointAngles[0] += 0.01;
    expect(frame([0, 1])).toBe(2);
    kin.drag = new Drag();
    expect(frame([0, 1])).toBe(2);
  });

  it('stops the push where holding it does not help', () => {
    const kin = new Kinematics(barWithFlap());
    let tries = 0;
    const held: HeldPair[] = [];
    expect(stepHoldingBack(kin, 0, () => new Vector3(), held, () => (tries++, 'blocked'), () => [FLAP, 0])).toBe('blocked');
    expect(tries).toBe(2);
    expect(held).toHaveLength(0);
  });
});
