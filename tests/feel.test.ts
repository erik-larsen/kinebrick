// The feel's pure functions (src/feel.ts, decision 632): each named constant with a test that says
// what it is for, and the coast's own rules: the decay reaches rest, a speed below a floor is rest,
// and an end is reached and not passed (that last in tests/feel-coast.test.ts, with a mechanism).
import { describe, expect, it } from 'vitest';
import { coastDistance, coastKind, coasts, coastStep, restFloor, decayConstant, MOTOR_RAMP, PULL_LAG, pullShare, rampSpeed, RELEASE_WINDOW, releaseSpeed, REST_FRACTION, REST_SPEED, REST_TIME } from '../src/feel.ts';

// A coast run frame by frame at 60 frames a second: its speed at each time asked, and how far it went.
function run(speed: number, restTime: number, seconds: number, frame = 1 / 60, floor = REST_SPEED) {
  let v = speed;
  let went = 0;
  let t = 0;
  let restAt: number | null = null;
  while (t < seconds - 1e-9) {
    const step = coastStep(v, frame, restTime, floor);
    went += step.turn;
    v = step.speed;
    t += frame;
    if (v === 0 && restAt === null) restAt = t;
  }
  return { speed: v, went, restAt };
}

describe('the coast', () => {
  it('REST_TIME.ended: a door let go mid-swing (3 rad/s) is at rest within a fifth of a second', () => {
    const r = run(3, REST_TIME.ended, 1);
    expect(r.restAt).not.toBeNull();
    expect(r.restAt!).toBeLessThanOrEqual(0.2 + 1 / 60);
  });

  it('REST_TIME.endless: a flicked wheel (10 rad/s) is still turning a second later, and at rest after ten', () => {
    expect(run(10, REST_TIME.endless, 1).speed).toBeGreaterThan(REST_SPEED);
    expect(run(10, REST_TIME.endless, 10).speed).toBe(0);
  });

  it('REST_TIME.train: a train of gears runs down between the two', () => {
    expect(REST_TIME.train).toBeGreaterThan(REST_TIME.ended);
    expect(REST_TIME.train).toBeLessThan(REST_TIME.endless);
    expect(run(10, REST_TIME.train, 0.3).speed).toBeGreaterThan(REST_SPEED);
    expect(run(10, REST_TIME.train, 3).speed).toBe(0);
  });

  it('REST_FRACTION: the time to rest is when the speed has fallen to that share of where it began', () => {
    const tau = decayConstant(REST_TIME.train);
    expect(Math.exp(-REST_TIME.train / tau)).toBeCloseTo(REST_FRACTION, 9);
  });

  it('REST_SPEED: a speed below it is rest, and nothing moves', () => {
    expect(coastStep(REST_SPEED / 2, 1 / 60, REST_TIME.endless)).toEqual({ turn: 0, speed: 0 });
    expect(coastStep(-REST_SPEED / 2, 1 / 60, REST_TIME.endless)).toEqual({ turn: 0, speed: 0 });
  });

  it('goes the same way as it was going, and as far in big frames as in small ones', () => {
    const small = run(-4, REST_TIME.train, 5, 1 / 120);
    const big = run(-4, REST_TIME.train, 5, 1 / 20);
    expect(small.went).toBeLessThan(0);
    expect(big.went).toBeCloseTo(small.went, 2);
    expect(small.went).toBeCloseTo(coastDistance(-4, REST_TIME.train), 2);
  });
});

describe('restFloor', () => {
  it('rests a coast in its REST_TIME whatever its speed, a fast push (in pixels a second) too', () => {
    for (const v of [3, 30, 3000]) {
      const r = run(v, REST_TIME.ended, 1, 1 / 600, restFloor(v));
      expect(r.restAt!).toBeCloseTo(REST_TIME.ended, 2);
    }
  });
});

describe('the speed at release', () => {
  it('RELEASE_WINDOW: is the joint turned over its last tenth of a second, not before', () => {
    const samples = [
      { t: 0.0, at: 0 },
      { t: 0.5, at: 5 }, // fast, but long before the release
      { t: 0.95, at: 5.0 },
      { t: 1.0, at: 5.1 },
    ];
    expect(RELEASE_WINDOW).toBe(0.1);
    expect(releaseSpeed(samples, 1.0)).toBeCloseTo(2, 9);
  });

  it('is nothing where the part was held still over that time, or only one sample is in it', () => {
    expect(releaseSpeed([{ t: 0.95, at: 2 }, { t: 1, at: 2 }], 1)).toBe(0);
    expect(releaseSpeed([{ t: 0.5, at: 0 }, { t: 1, at: 2 }], 1)).toBe(0);
  });
});

describe('the pull', () => {
  it('PULL_LAG: closes most of the gap to the pointer each frame at 60 frames a second, and all of it in a tenth of a second', () => {
    expect(pullShare(1, 1 / 60) / 1).toBeGreaterThan(0.5);
    let owed = 1;
    for (let f = 0; f < 6; f++) owed -= pullShare(owed, 1 / 60);
    expect(Math.abs(owed)).toBeLessThan(0.01);
    expect(PULL_LAG).toBeLessThan(1 / 30);
  });

  it('works the last tiny bit at once, so the part comes to rest on the pointer', () => {
    expect(pullShare(1e-7, 1 / 60)).toBe(1e-7);
  });
});

describe("the motor's ramp", () => {
  it('MOTOR_RAMP: a part kept turning comes up to speed over that time, and runs down over the same', () => {
    let v = 0;
    let t = 0;
    while (v < 3 && t < 5) {
      v = rampSpeed(v, 3, 1 / 60, 3);
      t += 1 / 60;
    }
    expect(t).toBeCloseTo(MOTOR_RAMP, 1);
    while (v > 0 && t < 5) {
      v = rampSpeed(v, 0, 1 / 60, 3);
      t += 1 / 60;
    }
    expect(t).toBeCloseTo(2 * MOTOR_RAMP, 1);
  });

  it('turns about through nought when reversed, not at once', () => {
    expect(rampSpeed(3, -3, 1 / 60, 3)).toBeGreaterThan(2.5);
  });
});

describe('when a release coasts, and how long', () => {
  it('does not coast where a release already means something', () => {
    const none = { places: false, steps: false, shifts: false, locks: false, atEnd: false };
    expect(coasts(none)).toBe(true);
    for (const k of Object.keys(none)) expect(coasts({ ...none, [k]: true })).toBe(false);
  });

  it('chooses the kind: freed pins make an end, a train comes before a part that turns without end', () => {
    expect(coastKind({ freed: true, geared: true, endless: true })).toBe('ended');
    expect(coastKind({ freed: false, geared: true, endless: true })).toBe('train');
    expect(coastKind({ freed: false, geared: false, endless: true })).toBe('endless');
    expect(coastKind({ freed: false, geared: false, endless: false })).toBe('ended');
  });
});
