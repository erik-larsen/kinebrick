// Shared description of a connection point, as stored in data/connections.json.
//
// Every connection point is a cylinder: a hole, an axle, a pin, a stud. It runs from
// `start` along `dir` and is made of sections laid end to end, each with its own
// cross-section shape and radius. All numbers are in LDraw units (LDU), in the part's
// own coordinates.

export type Vec3 = [number, number, number];

// Cross-section shapes. R, A and S come from the LDCad shadow library; the rest are Kinebrick's own.
//   R  round (Technic hole, pin, stud)
//   V  pivot: a door's stud or bore on its hinge axis, which turns in what it fits (from the
//      corrections only: 3821, 3822, 4181, 4182; see isPivot in inference/fits.ts)
//   A  axle-shaped (cross)
//   S  square
//   T  tyre seat (where a tyre sits on a rim)
//   W  tread (where a tyre touches the ground; worked out from the tyre's shape)
//   L  a flexible bit (a pin's springy tip, a driving ring's click-bump): fits nothing
//   B  bore: a bore a part may slide along (an engine cylinder's, which a piston slides in)
//   P  plain surface: a smooth surface a part may slide along (a tile's top, which a plate
//      slides on). A part may slide in a bore for as long as the two still overlap by half a
//      stud, and on a surface by a stud. Kinebrick only lets parts slide where its corrections
//      say so.
//   O  ball: a towball (M) or ball socket (F), from the shadow library's spheres; the
//      cylinder is as long as the ball is wide, centred on the ball
//   K  clutch: a driving ring's clutch teeth (M) and a clutch gear's clutch face (F); where
//      they overlap, the gear turns with the ring
//   H  hinge finger: a hinge plate's finger (M) or the gap between its fingers (F), from the
//      shadow library's finger hinges; fingers of two parts that interleave turn on each other
//   G  gear: radius is the pitch radius (where the teeth of two meshing gears meet),
//      length is the width of the teeth
//   N  pane: a window's glass (M), at its origin, in its frame (F), where the glass's origin
//      sits in it; the two are fixed together (from the corrections: the shadow library has
//      nothing for glass)
export interface Section {
  shape: string;
  radius: number;
  length: number;
  // Gears only:
  teeth?: number;
  spur?: boolean; // has straight teeth around its edge, for gears on parallel axles (default true)
  bevel?: string; // has bevel teeth facing along the axis: '+' (the way dir points), '-', or 'both'
  apex?: number; // for bevel teeth: how far from the gear's middle, along the axis, the
  //               tip of its 45 degree pitch cone is. Two bevel gears mesh when their tips meet.
  crown?: string; // has crown teeth on one face, pointing along the axis: '+' (the way dir points)
  //                or '-'. Their pitch plane goes through the gear's middle. Meshes with a spur
  //                gear whose axle crosses its own at right angles.
  worm?: number; // a worm: how far its thread advances along the axis per turn (positive for a
  //               right-handed thread about dir). Meshes with a spur gear at right angles.
  internal?: boolean; // its teeth face inward, round a ring (a turntable base's): meshes with a spur
  //                     gear inside it on a parallel axle, which turns the same way (decision 682)
  rack?: Vec3; // a rack: the way its teeth face, in the part's own coordinates. The cylinder
  //              is its pitch line, the section's length the length of its teeth, radius 0; or
  //              for a round rack (its teeth rings round a bar, facing every way), the bar's
  //              axis, and the rings' pitch radius about it.
  width?: number; // a rack: how wide its teeth are
  tube?: boolean; // a pivot (V) that is a tube between four anti-studs, added by the reading (see tubes.ts)
  clip?: boolean; // a clip (SNAP_CLP): grips a bar of its radius, which turns in it stiffly (see clipPins in pins.ts)
}

export interface Cylinder {
  gender: 'M' | 'F'; // M = sticks out (axle, pin, stud), F = receives (hole)
  caps: string; // 'none' = open at both ends, as for Technic holes, axles and pins
  start: Vec3;
  dir: Vec3; // unit vector
  secs: Section[];
}

export interface ConnectionTable {
  about: string;
  parts: Record<string, Cylinder[]>;
  // Parts that slide along something they sit on, into set positions (a gearbox's driving
  // ring): the direction they slide (in the part's own coordinates), and the positions, as
  // distances of the part's middle from the middle of what it sits on, along that direction.
  slides?: Record<string, Slide>;
  // Track links (a chain tread's): how far each reaches out beyond the line through its pins,
  // which a track runs round its wheels along, in LDU. A track touches the ground that much
  // further out than its path.
  tracks?: Record<string, { depth: number }>;
  // Grooves a plate slides into edge first (a tipper end's): boxes in the part's own
  // coordinates. A plate whose anti-studs lie in one, its thickness across the groove, is held
  // there (see inGrooves in inference/grooves.ts).
  grooves?: Record<string, Groove[]>;
  // Reductions inside a part read as its pieces (a planetary wheel hub, 46490c01): by the whole
  // part, the piece that drives (`from`), the piece driven (`to`), the piece both turn in
  // (`against`), and how many turns of `from` make one of `to`, the same way round.
  // `to` may name the hub under several numbers, separated by spaces.
  reductions?: Record<string, { from: string; to: string; against: string; ratio: number }>;
  // Shock absorbers in two parts, by cylinder: each rod that slides in it, and how far the rod's
  // origin lies from the cylinder's along `dir` (in the cylinder's own coordinates, the rod
  // placed the same way round): `from` with the rod fully in, `to` fully out, as the LDraw
  // library's compressed and extended shapes of the whole shock place the two parts.
  shocks?: Record<string, { rod: string; dir: [number, number, number]; from: number; to: number }[]>;
  // Stickers (parts the LDraw library describes as one), and flexible sections (a ribbed hose's
  // or a cable's segments): decoration, moving with what they're stuck on or lie next to (see
  // decorations in inference/rideAlong.ts).
  stickers?: string[];
  // Flexible parts drawn as one part (the Flex-System Hoses, and the pieces a hose may be drawn of,
  // by what the LDraw library calls them; see isFlexible).
  flexible?: string[];
}

// A flexible part a model draws as one straight part, not bent along a path (the 8012's right leg
// draws its 71505 Flex-System Hose straight, across the ankle, where its left leg bends the same
// hose along a path): it has no collision shape, as a path's part has none, so it stops nothing
// (ruled 2026-12-10, L1). Its connections stay as they are: a hose with a connector on its far end
// holds that connector in the real set (in 7 of the 13 models with one, a hose is what holds a
// part: the 8012's arms hang on two), so the reading is unchanged.
// The same for a hose drawn piece by piece with no path to say they are one hose: the 42000's
// exhausts are 232 loose segments, some read on the frame, some on the engine cover and some on an
// axle, and they stopped each other as the cover opened, after 0.05 of a radian.
export const isFlexible = (part: { name: string; path?: unknown }, table: ConnectionTable): boolean => !part.path && !!table.flexible?.includes(part.name);
// Marks the model's flexible parts (PlacedPart.flexible) as it is read, for the collision shapes.
export function markFlexible<T extends { name: string; path?: unknown; flexible?: boolean }>(parts: T[], table: ConnectionTable): T[] {
  for (const part of parts) if (isFlexible(part, table)) part.flexible = true;
  return parts;
}

export interface Groove {
  center: Vec3;
  along: Vec3; // unit: the groove's length
  across: Vec3; // unit: across it, the way a plate in it faces
  size: Vec3; // its length, its width across (a plate's thickness), and how deep it goes
}

export interface Slide {
  dir: Vec3;
  positions: number[];
}

// data/library-connections.json, the table for every part in the LDraw library: each cylinder
// is written once, in `cylinders`, and each part lists its cylinders by their place there.
export interface LibraryTable extends Omit<ConnectionTable, 'parts'> {
  cylinders: Cylinder[];
  parts: Record<string, number[]>;
}

// The library table as a connection table, each part with its own cylinders.
export function libraryConnections(library: LibraryTable): ConnectionTable {
  const parts: Record<string, Cylinder[]> = {};
  for (const [name, indices] of Object.entries(library.parts)) parts[name] = indices.map((i) => library.cylinders[i]);
  return { ...library, parts };
}

export function cylinderLength(cyl: Cylinder): number {
  let total = 0;
  for (const sec of cyl.secs) total += sec.length;
  return total;
}

// Older names of parts that model files carry copies of, and the library's names for them now: the
// 42053's and the 42043's pneumatic valve and small cylinder, copied before the library had them.
// Each is the library's part line by line but for its subpart's name (the figures differ by rounding
// only; 47223-v2-p1 places 47222-v2, 4713 and 4695 where 47223d-f1 places 47222b, 4713 and 4695).
const OLDER_NAMES: Record<string, string> = { '47222-v2.dat': '47222b.dat', '47223-v2-p1.dat': '47223d-f1.dat', '2947-v2.dat': '2947b.dat' };
export const currentName = (name: string): string => OLDER_NAMES[name] ?? name;

// LDraw file references are case-insensitive and may use backslashes.
export function normalizePartName(name: string): string {
  return name.trim().toLowerCase().replace(/\\/g, '/');
}
