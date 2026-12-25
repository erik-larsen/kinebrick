// Parts made to slide on the ground.

import { Vector3 } from 'three';
import type { Matrix4 } from 'three';

// A slider under a model: its smooth underside is part of a sphere, so where it touches the ground is
// straight below the sphere's middle, however the model is tipped.
export interface Slider {
  part: number;
  body: number;
  center: Vector3; // the sphere's middle, in model coordinates as built
  radius: number;
}

// The 2 x 2 dish (LDraw's keywords: "skid plate, smooth bottom, spherical"): its underside, 20 LDU to the
// rim and 5.75 deep, reaches down to y = 8 in the part's own coordinates.
const SKIDS = /^2654[ab]?(p\w+)?\.dat$/;
const RADIUS = (20 ** 2 + 5.75 ** 2) / (2 * 5.75);
const LOWEST = 8;

// The sliders whose underside faces the ground (within 45 degrees of straight down): whether one reaches it is
// asked with the tyres (see Kinematics.findGround).
export function findSliders(parts: { matrix: Matrix4 }[], names: (part: number) => string, bodyOf: number[]): Slider[] {
  return parts.flatMap((p, part) => {
    if (!SKIDS.test(names(part)) || new Vector3(0, 1, 0).transformDirection(p.matrix).y < Math.SQRT1_2) return [];
    return [{ part, body: bodyOf[part], center: new Vector3(0, LOWEST - RADIUS, 0).applyMatrix4(p.matrix), radius: RADIUS }];
  });
}
