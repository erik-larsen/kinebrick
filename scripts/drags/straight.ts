// Whether a model pushed along its way really rolls that way (part of the locomotion test, locomote.ts):
// how far it slid sideways over its wheels, and how far it went for how far the pointer asked.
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

// `frames`: the ground wheels in each frame, always in the same order; y is the upright. In LDU, how far the
// model rolled forward (less where it came back) and slid sideways, both without a sign.
export function rolledAndSlid(frames: Wheel[][]): { forward: number; sideways: number } {
  let forward = 0;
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
      const axle = [(flip * x) / level, 0, (flip * z) / level];
      sideways += dot(moved, axle) / wheels;
      forward += dot(moved, [axle[2], 0, -axle[0]]) / wheels;
    }
  }
  return { forward: Math.abs(forward), sideways: Math.abs(sideways) };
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
