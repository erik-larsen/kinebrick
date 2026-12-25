import type { PlacedPart } from './ldr.ts';
import type { Mechanism } from './mechanism.ts';

// The loose pieces of a model that stay where they were built, on the ground, whatever the model does
// (decision 156 of 2026-11-17), each as its parts. Every other loose part rides on the nearest
// connection point (see rideAlong.ts).
//
// A detached assembly in a model's file is truly detached (Erik, 2026-12-12): a loose piece that meets
// the ground and is an assembly of its own stays as one piece, also where the model stands on it or
// touches it. Nothing tests it against the model: the truck may pass through the ramp. The 42058 Stunt
// Bike's ramp, its rear wheel drawn above it, was given to the nearest connection point, a bush on that
// wheel's axle, and went round with it under Play; the 42059 Stunt Truck's, to its frame, and went along
// as the truck rolled.
//
// A piece is a group of loose parts joined to each other, with every such group it touches as built: the
// ramp's own piece and its beams touch, joined by no connection. It is an assembly of its own where each
// of its parts is in a submodel none of whose parts is fixed to the model (the ramps, the 42082's
// outrigger pads, the 42129's flags).
//
// A piece that touches nothing of the model as built and meets the ground lies beside it, whatever its
// submodel: the 42083's start key, which rode on a rear wheel; and the 42100's stones, 27 of which lie in
// seven heaps, touching each other. Until 2026-12-24 only a piece of one group counted here, and those
// seven heaps swung round with the excavator's arm while the 56 single stones stayed. The 17 stones in
// its bucket touch it or are off the ground, and ride in it.
//
// A loose tyre (a piece whose box holds a wheel's middle, as the 42063's tyres read as loose: see
// Kinematics.settleFooting) is no piece apart: it turns with its wheel. Nor is a piece with a part whose
// carrier is known (see carriers.ts): it rides on its carrier.
//
// `near` is every pair of parts that touch as built, `onGround` whether a part meets the ground.
export function staysPut(mech: Pick<Mechanism, 'loose' | 'connections' | 'treads' | 'looseBoxes'>, parts: Pick<PlacedPart, 'submodel' | 'carrier'>[], near: [number, number][], onGround: (part: number) => boolean): number[][] {
  const loose = new Set(mech.loose);
  const leader = new Map(mech.loose.map((i) => [i, i]));
  const find = (i: number): number => {
    while (leader.get(i) !== i) i = leader.get(i)!;
    return i;
  };
  for (const c of mech.connections) if (loose.has(c.male) && loose.has(c.female)) leader.set(find(c.male), find(c.female));
  const touchesModel = new Set<number>();
  for (const [a, b] of near) {
    if (loose.has(a) && loose.has(b)) leader.set(find(a), find(b));
    else if (loose.has(a) || loose.has(b)) touchesModel.add(loose.has(a) ? a : b);
  }
  const pieces = new Map<number, number[]>();
  for (const i of mech.loose) pieces.set(find(i), [...(pieces.get(find(i)) ?? []), i]);
  // The submodels with a part that isn't loose.
  const fixedIn = new Set(parts.flatMap((p, i) => (!loose.has(i) && p.submodel ? [p.submodel] : [])));
  const ownAssembly = (piece: number[]) => piece.every((i) => !!parts[i].submodel && !fixedIn.has(parts[i].submodel!));
  const touchesNothing = (piece: number[]) => !piece.some((i) => touchesModel.has(i));
  const boxes = new Map((mech.looseBoxes ?? []).map((b) => [b.part, b]));
  const holdsWheel = (i: number) => {
    const b = boxes.get(i);
    return !!b && mech.treads.some(({ center: c }) => c.x >= b.min.x && c.x <= b.max.x && c.y >= b.min.y && c.y <= b.max.y && c.z >= b.min.z && c.z <= b.max.z);
  };
  return [...pieces.values()].filter((piece) => (ownAssembly(piece) || touchesNothing(piece)) && !piece.some(holdsWheel) && !piece.some((i) => parts[i].carrier !== undefined) && piece.some(onGround));
}
