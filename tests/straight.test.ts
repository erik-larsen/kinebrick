import { expect, test } from 'vitest';
import { askedAlong, rolledAndSlid, type Wheel } from '../scripts/drags/straight.ts';

// Four wheels round (x, z), the model turned by `heading`, its front wheels steered by `steer` on top; the
// right wheels' axles point the other way.
const car = (x: number, z: number, heading: number, steer = 0): Wheel[] =>
  [[-50, 80], [50, 80], [-50, -80], [50, -80]].map(([across, along], i) => {
    const turned = heading + (i < 2 ? steer : 0);
    const side = i % 2 ? -1 : 1;
    return {
      center: [x + across * Math.cos(heading) + along * Math.sin(heading), 0, z - across * Math.sin(heading) + along * Math.cos(heading)],
      axle: [side * Math.cos(turned), 0, -side * Math.sin(turned)],
    };
  });
const steps = Array.from({ length: 101 }, (_, i) => i / 100);

test('a model rolled straight goes forward only', () => {
  const { forward, sideways } = rolledAndSlid(steps.map((s) => car(0, 300 * s, 0)));
  expect(forward).toBeCloseTo(300, 6);
  expect(sideways).toBeCloseTo(0, 6);
});

test('a model that slides is found, whatever way it goes', () => {
  // The 42042 on claude/solver-760, 25 December 2026: 371 forward and 224 to the side, not turned.
  const { forward, sideways } = rolledAndSlid(steps.map((s) => car(-224 * s, 371 * s, 0)));
  expect(forward).toBeCloseTo(371, 6);
  expect(sideways).toBeCloseTo(224, 6);
});

test('a steered model goes round a bend without sliding', () => {
  // Round a point level with the back axle, 400 LDU aside; the front wheels steered to it.
  const radius = 400;
  const steer = Math.atan(160 / radius);
  const frames = steps.map((s) => {
    const heading = 0.8 * s;
    // The middle of the back axle on the circle, the model's middle 80 ahead of it.
    const [bx, bz] = [radius - radius * Math.cos(heading), radius * Math.sin(heading)];
    return car(bx + 80 * Math.sin(heading), bz + 80 * Math.cos(heading), heading, steer);
  });
  const { forward, sideways } = rolledAndSlid(frames);
  expect(forward).toBeGreaterThan(300);
  expect(sideways / forward).toBeLessThan(0.03);
});

test('tracks that turn on the spot do not slide as a whole', () => {
  const { sideways } = rolledAndSlid(steps.map((s) => car(0, 0, s)));
  expect(sideways).toBeLessThan(1);
});

test('how far the pointer asks grows as the model goes from the camera', () => {
  // The camera 100 behind the grab and 100 above it; a ray through a point on the way.
  const ray = (to: number) => [0, -100, 100 + to];
  expect(askedAlong([0, 0, 0], [0, 0, 1], [0, 100, -100], ray(50))).toBeCloseTo(50, 6);
  expect(askedAlong([0, 0, 0], [0, 0, 1], [0, 100, -100], ray(400))).toBeCloseTo(400, 6);
  expect(askedAlong([0, 0, 0], [0, 0, 1], [0, 100, -100], ray(-60))).toBeCloseTo(-60, 6);
});
