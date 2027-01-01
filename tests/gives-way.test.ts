import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { mayStand, pushMayStand } from '../src/givesWay.ts';
import { Kinematics, LEAST_TURN_STEP } from '../src/kinematics.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// A part that only hangs gives way where it is met (see mayStand). A small model laid out flat: an arm
// that turns on a frame, and on the arm's end a beam that hangs on one pin, along z as the arm is. It
// is met by posts: points of the frame, that it may not come nearer than 20 LDU to.
const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

const alongX = '0 0 1 0 1 0 -1 0 0';
const alongZ = '1 0 0 0 1 0 0 0 1';
const beam = (name: string, x: number, y: number, z: number, way: string) => `1 71 ${x} ${y} ${z} ${way} ${name}.dat`;
// The pins that turn are grey: a black 3673 is read as a pin with friction (see readAs in src/pinColours.ts).
const pin = (name: string, x: number, y: number, z: number) => `1 ${name === '3673' ? 7 : 0} ${x} ${y} ${z} 0 -1 0 1 0 0 0 0 1 ${name}.dat`;
const lines = [
  ...[0, 20, 40].flatMap((y) => [beam('32278', 0, y, 0, alongX), ...(y ? [pin('2780', -100, y - 10, 0), pin('2780', 100, y - 10, 0)] : [])]),
  beam('32316', 0, -20, 40, alongZ), // the arm, from z 0, where it turns, to z 80
  pin('3673', 0, -10, 0),
  beam('32523', 0, -40, 100, alongZ), // the beam that hangs, from z 80 to z 120
  pin('3673', 0, -30, 80),
];
const [ARM, HANGS] = [lines.indexOf(beam('32316', 0, -20, 40, alongZ)), lines.indexOf(beam('32523', 0, -40, 100, alongZ))];
const onPin = inferMechanism(parseLdr(lines.join('\n')), table, roles);
// The same with a second arm on the first, on two axles that turn freely in both, and the beam hangs on that:
// so the second arm goes round with the first, and neither it nor the axles need turn in one another.
const twoArms = [...lines.slice(0, HANGS), beam('32523', 0, -60, 100, alongZ), pin('3673', 0, -50, 80), pin('4519', 0, -30, 20), pin('4519', 0, -30, 60), beam('32316', 0, -40, 40, alongZ)];
const SECOND = twoArms.length - 1;
const onAxles = inferMechanism(parseLdr(twoArms.join('\n')), table, roles);
// The second arm on one pin instead, on the line that the first turns on: each turns by itself.
const onOneLine = inferMechanism(parseLdr([...twoArms.slice(0, -3), pin('3673', 0, -30, 0), twoArms[SECOND]].join('\n')), table, roles);

const setUp = (posts: Vector3[], tellsPair = true, mech = onPin) => {
  const kin = new Kinematics(mech);
  const joint = kin.parentLink(mech.bodyOf[ARM])!.joint;
  const hanging = kin.parentLink(mech.bodyOf[HANGS])!.joint;
  // The nearest a post is to the line through the hanging beam's holes.
  const nearest = () => {
    const place = kin.poses[0].clone().invert().multiply(kin.poses[mech.bodyOf[HANGS]]);
    const [a, b] = [80, 120].map((z) => new Vector3(0, 0, z).applyMatrix4(place).setY(0));
    const along = b.clone().sub(a).normalize();
    return Math.min(...posts.map((p) => p.distanceTo(a.clone().addScaledVector(along, Math.min(Math.max(p.clone().sub(a).dot(along), 0), 40)))));
  };
  const allowed = () => {
    const met = nearest() < 20 - 1e-9;
    if (tellsPair) kin.met = () => (met ? [HANGS, 0] : null);
    return !met;
  };
  // The arm turned by up to `most`, a step at a time, as a drag does.
  const turn = (most: number) => {
    let turned = 0;
    while (Math.abs(turned) < Math.abs(most) - 1e-9) {
      const piece = Math.sign(most) * Math.min(0.025, Math.abs(most) - Math.abs(turned));
      const step = kin.turnJoint(joint, piece, allowed);
      turned += step;
      expect(nearest()).toBeGreaterThan(20 - 1e-6);
      if (Math.abs(step) < Math.abs(piece) - 1e-9) break;
    }
    return turned;
  };
  // How far the hanging beam points from where it hangs.
  const aside = () => {
    const place = kin.poses[0].clone().invert().multiply(kin.poses[mech.bodyOf[HANGS]]);
    return new Vector3(0, 0, 1).transformDirection(place).angleTo(new Vector3(0, 0, 1));
  };
  return { kin, joint, hanging, allowed, turn, aside };
};

// The way the arm's end goes along x as it turns the positive way.
const side = (() => {
  const { kin, joint } = setUp([]);
  kin.turnJoint(joint, 0.1);
  const place = kin.poses[0].clone().invert().multiply(kin.poses[onPin.bodyOf[ARM]]);
  return Math.sign(new Vector3(0, 0, 80).applyMatrix4(place).x);
})();
const post = (way: number, x: number, z: number) => new Vector3(way * side * x, 0, z);

describe('a part that only hangs gives way where it is met', () => {
  it('is a body on one free joint, tied to nothing else', () => {
    const { kin, hanging } = setUp([]);
    expect([...kin.hangingParts()]).toEqual([[onPin.bodyOf[HANGS], hanging]]);
  });

  it('stops the turn where nobody says which two parts meet', () => {
    // The beam goes along with the arm's end, and comes within 20 LDU of the post on the way.
    const turned = setUp([post(1, 40, 110)], false).turn(0.5);
    expect(turned).toBeGreaterThan(0.1);
    expect(turned).toBeLessThan(0.3);
  });

  it('is turned aside, either way, and hangs again when the turn goes back', () => {
    for (const way of [1, -1]) {
      const { turn, aside } = setUp([post(way, 40, 110)]);
      expect(turn(way * 0.4)).toBeCloseTo(way * 0.4, 6);
      expect(aside()).toBeGreaterThan(0.2);
      expect(turn(-way * 0.4)).toBeCloseTo(-way * 0.4, 6);
      expect(aside()).toBeLessThan(1e-6);
    }
  });

  it('ends where it began, to 1e-6 LDU, after a drag past the post and back', () => {
    for (const most of [0.4, 1.4]) {
      const { kin, turn } = setUp([post(1, 40, 110)]);
      const ends = () => [80, 120].map((z) => new Vector3(0, -40, z).applyMatrix4(kin.poses[0].clone().invert().multiply(kin.poses[onPin.bodyOf[HANGS]])));
      const built = ends();
      expect(turn(most)).toBeCloseTo(most, 9);
      expect(ends()[1].distanceTo(built[1])).toBeGreaterThan(20);
      expect(turn(-most)).toBeCloseTo(-most, 9);
      ends().forEach((p, i) => expect(p.distanceTo(built[i])).toBeLessThan(1e-6));
    }
  });

  it('looks once for a way to turn, not at each frame that a hand holds the drag at the stop', () => {
    const { kin, joint } = setUp([]);
    // Nothing the hanging beam does clears it: the arm may not pass 0.2 rad, and the beam is said to meet.
    const frame = (way: number) => {
      let n = 0;
      const went = kin.turnJoint(joint, way * 0.025, () => {
        n++;
        const clear = Math.abs(kin.jointAngles[joint]) < 0.2;
        kin.met = () => (clear ? null : [HANGS, 0]);
        return clear;
      });
      return { n, went };
    };
    while (Math.abs(frame(1).went) > 1e-12);
    const held = [frame(1), frame(1)];
    for (const f of held) {
      expect(Math.abs(f.went)).toBeLessThan(1e-12);
      expect(f.n).toBeLessThan(20);
    }
    // Back, it goes as ever.
    expect(frame(-1).went).toBeCloseTo(-0.025, 6);
  });

  it('asks the collision test no more often where what is met does not hang', () => {
    // A stop of the arm itself: with the parts that hang known, and with none known.
    const asks = (none: boolean) => {
      const { kin, joint } = setUp([]);
      if (none) kin.hangingParts = () => new Map();
      let n = 0;
      let turned = 0;
      for (let i = 0; i < 20; i++) {
        turned += kin.turnJoint(joint, 0.025, () => {
          n++;
          const clear = Math.abs(kin.jointAngles[joint]) < 0.2;
          kin.met = () => (clear ? null : [ARM, 0]);
          return clear;
        });
      }
      expect(turned).toBeGreaterThan(0.15);
      expect(turned).toBeLessThan(0.2);
      return n;
    };
    expect(asks(false)).toBe(asks(true));
  });

  it('goes back the way it came where it was pushed over the post', () => {
    const { turn, aside } = setUp([post(1, 40, 110)]);
    expect(turn(1.4)).toBeCloseTo(1.4, 6);
    // In steps of another size than on the way out.
    for (let i = 0; i < 100; i++) expect(turn(-0.014)).toBeCloseTo(-0.014, 6);
    expect(aside()).toBeLessThan(1e-6);
  });

  it('goes back the way it came over the post where what is pushed turns with the axle it is on', () => {
    // Pushed over the top of what it met, as the 8848's lever is: without the way back it goes home the wrong way round.
    for (const together of [false, true]) {
      const { kin, allowed, aside } = setUp([post(1, 40, 110)], true, onAxles);
      const arm = onAxles.bodyOf[SECOND];
      const own = kin.parentLink(arm)!;
      const grab = new Vector3(0, -40, 80);
      holdForPush(kin, arm, grab);
      if (together) kin.drag.heldJoints.add(kin.parentLink(own.parent)!.joint);
      const at = () => grab.clone().applyMatrix4(kin.poses[arm]);
      // Along the circle the arm's end goes round on, 2 LDU a step.
      const push = (way: number) => pushStep(kin, arm, grab, new Vector3(at().z, 0, -at().x).normalize().multiplyScalar(way * side), 2, allowed);
      let steps = 0;
      while (steps < 55 && push(1) === 'moved') steps++;
      expect(steps).toBe(55);
      expect(aside()).toBeGreaterThan(1);
      if (together) expect(Math.abs(kin.jointAngles[own.joint])).toBeLessThan(1e-9);
      for (let i = 0; i < steps; i++) expect(push(-1)).toBe('moved');
      expect(at().distanceTo(grab)).toBeLessThan(0.1);
      expect(aside()).toBeLessThan(1e-3);
    }
  });

  it('keeps the way where the joint that tells it slows down in the middle of a push', () => {
    const { kin, joint, allowed, aside } = setUp([post(1, 40, 110)], true, onOneLine);
    const arm = onOneLine.bodyOf[SECOND - 1];
    const own = kin.parentLink(arm)!.joint;
    const sign = (j: number) => (onOneLine.joints[j].bodyB === 0 || (j === own && onOneLine.joints[j].bodyA === arm) ? -1 : 1);
    // A step of 0.025 rad of the second arm: half of it its own turn on the first, but in the middle a twentieth.
    const step = (i: number, way: number) => {
      const stands = pushMayStand(kin, arm, allowed);
      const share = i >= 25 && i < 30 ? 0.05 : 0.5;
      kin.jointAngles[own] += way * sign(own) * 0.025 * share;
      kin.jointAngles[joint] += way * sign(joint) * 0.025 * (1 - share);
      kin.updatePoses();
      expect(stands(true)).toBe(true);
    };
    for (let i = 0; i < 56; i++) step(i, 1);
    expect(aside()).toBeGreaterThan(1);
    expect(kin.aside.dragged).toBe(own);
    for (let i = 55; i >= 0; i--) step(i, -1);
    expect(aside()).toBeLessThan(1e-6);
  });

  it('stops the turn where nothing it can turn to is clear', () => {
    // Its end between two posts, and a third in the way of its pin. (No step ever stands with it nearer a
    // post than it may be: see turn above.)
    const { turn } = setUp([post(1, 24, 118), post(-1, 24, 118), post(1, 45, 80)]);
    const turned = turn(1.4);
    expect(turned).toBeGreaterThan(0.02);
    expect(turned).toBeLessThan(0.5);
  });

  it('is tried once where it meets the ground, which names it twice', () => {
    const asks = (pair: [number, number]) => {
      const kin = new Kinematics(onPin);
      kin.met = () => pair;
      let asked = 0;
      expect(mayStand(kin, () => (asked++, false), kin.parentLink(onPin.bodyOf[ARM])!.joint, 0)).toBe(false);
      return asked;
    };
    expect(asks([HANGS, HANGS])).toBe(asks([HANGS, 0]));
  });

  it('does not give way where it is itself what is dragged', () => {
    const { kin, hanging } = setUp([]);
    const straight = () => Math.abs(kin.jointAngles[hanging]) < 0.1;
    let turned = 0;
    for (let i = 0; i < 10; i++) {
      turned += kin.turnJoint(hanging, 0.025, () => {
        kin.met = () => (straight() ? null : [HANGS, 0]);
        return straight();
      });
    }
    expect(turned).toBeLessThan(0.1);
  });

  it('does not give way as a pawl on a lobe of its wheel, which that contact steps round', () => {
    const { kin, turn } = setUp([post(1, 40, 110)]);
    kin.mech = { ...kin.mech, pinWheels: [{ wheel: 0, wheelPart: 0, lobes: 1, lobeBodies: [0] }] };
    expect(turn(0.5)).toBeLessThan(0.3);
  });

  it('is not brought back where it has weight, which brings it down itself', () => {
    // Laid out flat, so its weight doesn't turn it here: it stays where the post left it.
    for (const heavy of [false, true]) {
      const { kin, turn, aside } = setUp([post(1, 40, 110)]);
      if (heavy) kin.weights.set(HANGS, { weight: 1, at: new Vector3(0, -40, 100) });
      expect(turn(0.4)).toBeCloseTo(0.4, 6);
      const pushed = aside();
      expect(pushed).toBeGreaterThan(0.2);
      expect(kin.aside.turns.size).toBe(heavy ? 0 : 1);
      expect(turn(-0.4)).toBeCloseTo(-0.4, 6);
      if (heavy) expect(aside()).toBeGreaterThan(0.1);
      else expect(aside()).toBeLessThan(1e-6);
    }
  });

  it('is put back with the rest by a snapshot', () => {
    const { kin, turn, aside } = setUp([post(1, 40, 110)]);
    const built = kin.snapshot();
    turn(0.4);
    kin.restore(built);
    expect(aside()).toBeLessThan(1e-9);
    expect(kin.aside.turns.size).toBe(0);
  });

  // A step that meets it was asked only whole whether the beam could give way, so how far the arm went before the
  // beam was caught between two posts hung on where its steps fell (the 42079's function 2: 0.10 or 0.13 radian).
  it('ends where it can give way no further, to the least step, whatever the steps', () => {
    const posts = () => [post(1, 24, 118), post(-1, 24, 118), post(1, 45, 80)];
    const ends = [0.0313, 0.035, 0.05, 0.1].map((piece) => {
      const { kin, joint, allowed } = setUp(posts());
      let turned = 0;
      for (let step = piece; step > piece - 1e-9 && turned < 1.5; turned += step) step = kin.turnJoint(joint, piece, allowed);
      return turned;
    });
    expect(ends[0]).toBeGreaterThan(0.05);
    expect(ends[0]).toBeLessThan(1);
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(2 * LEAST_TURN_STEP);
  });

  describe('and rests on what it met', () => {
    // The arm turned up to the post, where the beam gives way; then steps on in which the solver turns the beam towards the post again,
    // as it does with a part it keeps level.
    const SMALL = 1e-5; // of the arm, which itself takes the beam no further into the post
    const atThePost = () => {
      const { kin, joint, hanging, allowed } = setUp([post(1, 40, 110)]);
      const step = (by: number, back: number, gives: boolean) => {
        const [from, was] = [kin.jointAngles[joint], kin.snapshot()];
        kin.jointAngles[joint] += by;
        kin.jointAngles[hanging] += back;
        kin.updatePoses();
        const stands = mayStand(kin, allowed, joint, from, gives);
        if (!stands) kin.restore(was);
        return stands;
      };
      const built = kin.snapshot();
      while (step(0.01, 0, false));
      expect(kin.rested).toBeNull();
      expect(step(0.01, 0, true)).toBe(true);
      const into = -Math.sign(kin.jointAngles[hanging]);
      return { kin, joint, hanging, step, into, built };
    };

    it('is carried along there without the holds being asked', () => {
      const { kin, hanging, step, into } = atThePost();
      const stood = kin.jointAngles[hanging];
      for (let i = 0; i < 3; i++) {
        expect(step(SMALL, 0.02 * into, false)).toBe(true);
        expect(kin.jointAngles[hanging]).toBeCloseTo(stood, 12);
      }
      // Only at the angle where it stood: further on it must be turned aside again, and that is asked as before.
      expect(step(0.05, 0.02 * into, false)).toBe(false);
      expect(step(0.05, 0.02 * into, true)).toBe(true);
      expect(Math.abs(kin.jointAngles[hanging])).toBeGreaterThan(Math.abs(stood));
    });

    it('is asked again where other joints are held, the drag turned round, or another drag began', () => {
      const held = atThePost();
      held.kin.drag.heldJoints = new Set([held.joint]);
      expect(held.step(SMALL, 0.02 * held.into, false)).toBe(false);
      held.kin.drag.heldJoints = new Set();
      expect(held.step(SMALL, 0.02 * held.into, false)).toBe(true);

      const round = atThePost();
      expect(round.step(-SMALL, 0, false)).toBe(true);
      expect(round.kin.rested).toBeNull();
      expect(round.step(SMALL, 0.02 * round.into, false)).toBe(false);

      const other = atThePost();
      other.kin.drag = other.kin.drag.copy();
      expect(other.step(SMALL, 0.02 * other.into, false)).toBe(false);
    });

    it('is kept and put back with a snapshot', () => {
      const { kin, step, into, built } = atThePost();
      const stood = kin.snapshot();
      kin.restore(built);
      expect(kin.rested).toBeNull();
      kin.restore(stood);
      expect(step(SMALL, 0.02 * into, false)).toBe(true);
    });
  });
});
