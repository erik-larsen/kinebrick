import { Vector2, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep, takePushStep } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { Joint, Mechanism } from '../src/mechanism.ts';
import { beforeStep, holdForPush, shareToEnd, stepToEnd } from '../src/push.ts';

// A hand's push brings a slide on its way to the end of its travel, and goes on from there (stepToEnd in
// src/push.ts): a step that would take the slide past its end was refused whole, for ever.

const slide = (bodyA: number, bodyB: number, travel: [number, number]): Joint =>
  ({ kind: 'slide', bodyA, bodyB, from: new Vector3(0, 0, 0), to: new Vector3(10, 0, 0), stiff: false, range: travel, sliding: [bodyA, bodyB] }) as Joint;

const pin = (bodyA: number, bodyB: number): Joint => ({ kind: 'revolute', bodyA, bodyB, from: new Vector3(0, 0, 3), to: new Vector3(0, 0, -3), stiff: false });

// A tray (1) that slides on the frame (0) along x, and a lever (2) that turns on the tray.
function tray(travel: [number, number]): Mechanism {
  return {
    roles: ['structure', 'structure', 'structure'],
    bodyOf: [0, 1, 2],
    bodies: [0, 1, 2].map((i) => ({ name: `body ${i}`, parts: [i] })),
    joints: [slide(0, 1, travel), pin(1, 2)],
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

// A hand on `body` at `grab`, a step at a time to the place `by` off from where the point is on a screen with these
// axes, as pushTowards takes it (its ends' part alone). With `own`, by the body's own motions, where it has any.
function hand(kin: Kinematics, body: number, grab: Vector3, axes: [Vector3, Vector3], by: Vector2, toEnds: boolean, own = true) {
  const at = () => grab.clone().applyMatrix4(kin.poses[body]);
  const flat = (v: Vector3) => new Vector2(v.dot(axes[0]), v.dot(axes[1]));
  const target = flat(at()).add(by);
  let tries = 0;
  const step = () => {
    const gap = target.clone().sub(flat(at()));
    if (gap.length() < 0.5) return false;
    const start = beforeStep(kin);
    let toEnd = 0;
    const allowed = () => {
      const past = kin.atLimit();
      toEnd = past ? (shareToEnd(kin, start) ?? 0) : 0;
      return past === null;
    };
    const take = (most: number) => {
      tries++;
      return kin.pushStepHoldingEnds(body, (ok) => {
        const before = kin.snapshot();
        const free = kin.freeMotions();
        const its = own ? kin.ownMotions(free, body, at()) : [];
        if (!takePushStep(kin, body, at, (whole) => freePushStep(kin, body, at(), its.length ? its : free, gap, flat, [], 'try', most, whole, gap))) return false;
        if (ok()) return true;
        kin.restore(before);
        return false;
      }, allowed, (stood) => stood);
    };
    if (take(1)) return true;
    return toEnds && toEnd > 0 && stepToEnd(toEnd, (share) => ((toEnd = 0), take(share) ? null : toEnd));
  };
  return { at, step, tries: () => tries };
}

describe("a push that takes a slide to the end of its travel", () => {
  // The lever pushed along x at its far end, by the least of its own turn and the tray's slide together.
  const push = (toEnds: boolean) => {
    const kin = new Kinematics(tray([-0.055, 0.055]));
    const it = hand(kin, 2, new Vector3(0, 6, 0), [new Vector3(1, 0, 0), new Vector3(0, 0, 1)], new Vector2(5, 0), toEnds, false);
    let steps = 0;
    while (steps < 60 && it.step()) steps++;
    return { kin, it, x: it.at().x };
  };

  it('stops a step short of it without the rule', () => {
    const { kin, x } = push(false);
    expect(kin.slideOffset(0)).toBeLessThan(0.045);
    expect(x).toBeLessThan(3);
  });

  it('brings it there and goes on with what still moves', () => {
    const { kin, it, x } = push(true);
    expect(kin.slideOffset(0)).toBeCloseTo(0.055, 6);
    expect(x).toBeGreaterThan(4.5); // of 5, where the hand is
    expect(it.tries()).toBe(7); // six steps, and one try more at the end
  });

  it('is asked at most four times for one stop', () => {
    let asked = 0;
    expect(stepToEnd(0.9, () => (asked++, 0.9))).toBe(false);
    expect(asked).toBe(4);
    asked = 0;
    expect(stepToEnd(0.9, () => (asked++, 0))).toBe(false); // refused for another reason
    expect(asked).toBe(1);
  });

  it("is not asked for a slide that rested at its end already, nor a shock absorber's, nor where the whole model moves", () => {
    const kin = new Kinematics(tray([0, 3.3]));
    const at = (x: number) => ({ stands: kin.poses[0].toArray(), slides: [x, 0] });
    const near = at(0.005);
    const further = at(0.5);
    const elsewhere = { ...further, stands: further.stands.map((x, k) => (k === 12 ? x + 1 : x)) };
    const slides = kin.freeMotions().find((m) => Math.abs(kin.pointVelocity(m, 1, new Vector3()).x) > 1e-6)!;
    const x = kin.pointVelocity(slides, 1, new Vector3()).x;
    kin.advance(slides.map((v) => -v / x), 1);
    expect(kin.slideOffset(0)).toBeCloseTo(-1, 6);
    expect(shareToEnd(kin, near)).toBeNull();
    expect(shareToEnd(kin, elsewhere)).toBeNull(); // the whole model moved
    expect(shareToEnd(kin, further)).toBeCloseTo(0.5 / 1.5, 6);
    kin.mech.joints[0].spring = {} as NonNullable<Joint['spring']>;
    expect(shareToEnd(kin, further)).toBeNull();
  });
});

describe("the 8855's stick", () => {
  it('tilts far on its loose axle, where it stood still', async () => {
    const { mech, parts } = await loadModel('models/8855-Prop Plane.mpd', false);
    const STICK = 144;
    const far = (toEnds: boolean) => {
      const kin = new Kinematics(mech, { lifted: true });
      const body = mech.bodyOf[STICK];
      const grab = new Vector3().setFromMatrixPosition(parts[STICK].matrix);
      holdForPush(kin, body, grab);
      const eye = new Vector3(Math.cos(0.5) * Math.cos(0.4), -Math.sin(0.4), Math.sin(0.5) * Math.cos(0.4));
      const right = new Vector3(0, 1, 0).cross(eye).normalize();
      const it = hand(kin, body, grab, [right, eye.clone().cross(right).normalize()], new Vector2(0, 40), toEnds);
      let steps = 0;
      while (steps < 60 && it.step()) steps++;
      return { away: it.at().distanceTo(grab), tries: it.tries(), steps };
    };
    const [was, now] = [far(false), far(true)];
    expect(was.away).toBeLessThan(3);
    expect(now.away).toBeGreaterThan(15);
    expect(now.tries).toBeLessThan(now.steps + 12);
  });
});
