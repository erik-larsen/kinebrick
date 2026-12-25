// Whether a model pushed along its way really rolls that way (part of the locomotion test, locomote.ts):
// how far it slid sideways over its wheels, and how far it went for how far the pointer asked.
//
// How far it went is measured at the point grabbed. The wheels may rightly go further: pushed at its front
// end, the 42121 Excavator swings round by 180 degrees, as a trailer pushed at its drawbar, and its wheels
// went twice as far as the pointer asked while the point grabbed followed the pointer.
//
// Sideways is measured at each ground wheel (a track's wheels too), from frame to frame, along the wheel's
// own axle as it stands in that frame, and the wheels' sums are averaged with their signs. So:
//   - a steered model goes round a bend, and each wheel still rolls its own way: about nothing;
//   - tracks turning on the spot slide out at the front and in at the back, which cancel out: about nothing;
//   - what turns on top of the undercarriage, on a turntable, isn't looked at: only the wheels are;
//   - a model that slides over the ground slides at every wheel, the same way: all of it.
export type Wheel = { center: number[]; axle: number[] };

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// `frames`: the ground wheels in each frame, always in the same order; y is the upright. How far the model
// slid sideways, in LDU, without a sign.
export function slidSideways(frames: Wheel[][]): number {
  let sideways = 0;
  const wheels = frames[0]?.length ?? 0;
  for (let w = 0; w < wheels; w++) {
    // Axles drawn the other way round (the wheels of the other side) are read the same way as the first.
    const flip = dot(frames[0][w].axle, frames[0][0].axle) < 0 ? -1 : 1;
    for (let f = 1; f < frames.length; f++) {
      const moved = minus(frames[f][w].center, frames[f - 1][w].center);
      const [x, , z] = frames[f][w].axle;
      const level = Math.hypot(x, z);
      if (level < 0.5) continue; // an axle standing upright rolls no way along the ground
      sideways += (dot(moved, [x, 0, z]) * flip) / level / wheels;
    }
  }
  return Math.abs(sideways);
}

// How far along the way it rolls the pointer asks the grabbed point to go: from `grab`, along `way` (a unit
// vector), to where that line passes nearest to what the pointer points at, the ray from `eye` along `ray`.
// The stroke's own length holds only near the grab: further from the camera, a pixel is more LDU.
export function askedAlong(grab: number[], way: number[], eye: number[], ray: number[]): number {
  const between = minus(eye, grab);
  const across = dot(way, ray);
  const rays = dot(ray, ray);
  return (dot(between, way) * rays - dot(between, ray) * across) / (rays - across * across);
}

// A push, in LDU: how far the pointer asked along the way the model rolls, how far the point grabbed went, and
// how far the model slid sideways.
export type Straight = { asked: number; went: number; sideways: number };

// The most a push may show, as shares of what the pointer asked. By the push of every set that stands on
// wheels or tracks, forward and back, on preview 1154c6ea5 (25 December 2026, 338 pushes of 169 sets):
//   - sideways: 0.071 at most, the 8270 pushed back (0.011 in two of six pushes), then the 42121's 0.040. The
//     solver itself lets a tyre scrub by 0.1, so the limit lies above that;
//   - how far it went: 1.12 at most, the 42116. Up to there it is how the camera sees the stroke.
// The 42042 as it slid that day, on claude/solver-760 f2c6ea04a, had 1.28 and 2.5.
export const SIDEWAYS_MOST = 0.2;
export const FURTHER_MOST = 1.3;

// Why a push was not straight, or none.
export function crooked(s: Straight): string[] {
  const why: string[] = [];
  if (s.sideways > SIDEWAYS_MOST * s.asked) why.push(`slid ${s.sideways} LDU sideways, pushed ${s.asked}`);
  if (s.went > FURTHER_MOST * s.asked) why.push(`went ${s.went} LDU, pushed ${s.asked}`);
  return why;
}
