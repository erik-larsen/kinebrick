// A hose that bends (Erik's item; drawing only): a hose, tube or cable that a CAD program draws along a
// path in many short pieces, which the reading gives to the bodies they touch. Where its two ends sit in
// two bodies that move against each other, the pieces followed the one or the other and the hose came
// apart (the 8012's right hip hose by 80.8 LDU). Here its pieces are placed along one curve between the
// two parts that hold its ends. One drawn as one shape, with no pieces (most flexible axles), bends along
// the same curve (see bentShapes.ts). The solver, the collision test and the check know nothing of it: a
// piece keeps its body there.
//
// While the two ends stand to each other as the file has them, the hose is drawn as the file has it.
// Else a curve leaves each end the way the hose was drawn there, as long as the hose is, and the hose's
// own shape is laid over it. Ends further apart than the hose is long: it goes straight and its pieces
// spread. Ends close together: it bows out only so far, and where it would bend tighter than such a hose
// is ever drawn, it is drawn shorter (its pieces overlap, which does not show).

import { Matrix4, Quaternion, Vector3 } from 'three';
import type { WorldCylinder } from './inference/shared.ts';
import type { PlacedPart, PlacedPath } from './ldr.ts';
import { pathCarrier } from './shapeCarrier.ts';

// The pieces hoses are drawn with, each with the tightest bend any of the OMR's sets has a hose of
// that kind drawn with (its radius, in LDU, on 23 December 2026). Not a string's or a chain's pieces.
const LEAST_RADIUS: Record<string, number> = {
  // pneumatic tube (the 42043's)
  '166.dat': 6, '165.dat': 6, '71533k01.dat': 6, '71533k03.dat': 6,
  // ribbed hose (the 42115's)
  '79.dat': 11.8, '80.dat': 11.8, '71944k01.dat': 11.8, '71944k02.dat': 11.8,
  // Flex-System hose and cable (the 8002's)
  '77.dat': 29.7, 'u9053.dat': 29.7, '343.dat': 29.7,
  // electric cables (the 42080's, 42099's and 8868's)
  'u9190.dat': 7.3, 'u9218.dat': 4.8, '993.dat': 17.7,
  // flexible hose with stud ends (the 8832's and 42114's)
  '754.dat': 15.8, '755.dat': 15.8, '756.dat': 15.8, '57539k01.dat': 16.9, '57539k02.dat': 16.9,
};
// The same for the hoses and flexible axles drawn as one shape, by what their path is made of
// (PATH_SKIN). Not a string's or a rope's, which has no stiffness: it isn't bent here.
const LEAST_RADIUS_OF_SHAPE: Record<string, number> = {
  // flexible axles (the 42079's; the 42115's; those with a stud at each end, the 42123's)
  'ldcflexaxleenda.dat': 20.5, 'ldcflexaxleendd.dat': 31.7, 'stud3a.dat': 26,
  // rigid hose (the 8283's), Flex-System hose (the 8856's; the 42111's has a handle at its end)
  'ldcrigid3mmhosecap.dat': 26.8, 'u9053.dat': 31, '23443.dat': 31,
  // ribbed hose (the 42026's), pneumatic tube (the 8049's), Flex-System cable (the 8856's)
  '79.dat': 12, '166.dat': 8.9, 'ldctechflexsyscableseg.dat': 32.4,
  // electric cable (the 42054's)
  'ldcpwrfuncwire4seg.dat': 7,
};
// A set's own copy of a part is named "42053 - 77.dat".
const plain = (name: string) => name.split(' - ').pop()!;

export const STRETCHES = 48; // the hose is bent as a line of so many equal stretches
const INWARDS = 40; // how far from its end, in LDU, a hose may run on past the hole that holds it
const HANDLE = 0.8; // how far the curve reaches out from an end at most, in the distance between the ends
const LEAST_HANDLE = 0.4; // and at least, in the hose's length: with less, a hose pulled straight leaves its hole at a corner
const ROUNDS = 60; // passes over a bend that is too tight, at most
const LONG = 6; // a piece longer than this, in LDU, is placed by both its ends
const STILL = 1e-6; // the ends stand to each other as before: every number of the one's place in the other's within this

export interface Hose {
  pieces: number[]; // the parts it is drawn with
  shapes: number[]; // the shapes it is drawn with (see bentShapes.ts), by their number in the model
  ends: [number, number]; // the parts that hold its ends, or its own end piece where none is found
  loaded: Matrix4[]; // each piece's place in the model as loaded
  along: number[]; // how far along the hose each piece lies, in stretches
  offset: Vector3[]; // each piece from the line there
  long: ({ along: number; offset: Vector3 } | null)[]; // for a long straight piece, the same of its other end
  line: Vector3[]; // the hose as drawn: STRETCHES + 1 points, equally far apart along it
  ways: Vector3[]; // the way it goes at each
  bow: Vector3[]; // each point of the line from the bare curve between its ends
  length: number;
  least: number; // the tightest it may bend, as a radius in LDU
}

const lengthOf = (c: WorldCylinder) => c.secs.reduce((sum, sec) => sum + sec.length, 0);
const between = (points: Vector3[], at: number): Vector3 => {
  const k = Math.min(points.length - 2, Math.floor(at));
  return points[k].clone().lerp(points[k + 1], at - k);
};
const lengthsOf = (points: Vector3[]): number[] => {
  const s = [0];
  for (let k = 1; k < points.length; k++) s.push(s[k - 1] + points[k].distanceTo(points[k - 1]));
  return s;
};
// So many + 1 points equally far apart along a line.
function evenly(points: Vector3[], stretches: number): Vector3[] {
  const s = lengthsOf(points);
  let k = 1;
  return Array.from({ length: stretches + 1 }, (_, i) => {
    const want = (i / stretches) * s[s.length - 1];
    while (k < s.length - 1 && s[k] < want) k++;
    return points[k - 1].clone().lerp(points[k], Math.min(1, (want - s[k - 1]) / Math.max(1e-9, s[k] - s[k - 1])));
  });
}
const waysOf = (line: Vector3[]): Vector3[] => line.map((_, k) => line[Math.min(k + 1, line.length - 1)].clone().sub(line[Math.max(k - 1, 0)]).normalize());

// The radius of the circle through three points.
export function radiusAt(a: Vector3, b: Vector3, c: Vector3): number {
  const [x, y] = [b.clone().sub(a), c.clone().sub(b)];
  const twice = x.clone().cross(y).length();
  return twice < 1e-9 ? (x.dot(y) < 0 ? 0 : Infinity) : (x.length() * y.length() * a.distanceTo(c)) / (2 * twice);
}

// The curve between two points that leaves the first going `out` and comes to the second going `into`,
// as long as asked, or as near to it as HANDLE allows.
function curve(from: Vector3, out: Vector3, to: Vector3, into: Vector3, length: number): Vector3[] {
  const withHandle = (h: number) =>
    Array.from({ length: STRETCHES + 1 }, (_, k) => {
      const x = k / STRETCHES;
      const y = 1 - x;
      const [a, b, c, d] = [y * y * y, 3 * y * y * x, 3 * y * x * x, x * x * x];
      return new Vector3().addScaledVector(from, a + b).addScaledVector(out, b * h).addScaledVector(to, c + d).addScaledVector(into, -c * h);
    });
  let low = LEAST_HANDLE * length;
  let high = Math.max(low, HANDLE * from.distanceTo(to));
  for (let k = 0; k < 12; k++) {
    const middle = (low + high) / 2;
    if (lengthsOf(withHandle(middle))[STRETCHES] < length) low = middle;
    else high = middle;
  }
  return evenly(withHandle((low + high) / 2), STRETCHES);
}

// Draws in every bend tighter than `least`, its ends and the way it leaves them kept.
function round(line: Vector3[], least: number) {
  for (let pass = 0; pass < ROUNDS; pass++) {
    let tight = false;
    for (let k = 2; k < line.length - 2; k++) {
      if (radiusAt(line[k - 1], line[k], line[k + 1]) >= least) continue;
      tight = true;
      line[k].lerp(line[k - 1].clone().add(line[k + 1]).multiplyScalar(0.5), 0.7);
    }
    if (!tight) return;
  }
}

// An electric cable is fixed to its motor at one end and to its plug at the other. A file has the three in
// one submodel (the cable drawn by a submodel of that one), with nothing else but a second plug: every
// one of the OMR's has, but for the 8868's cable, which is placed among the set's other parts. So the
// ends share the two out, each its own and as near as can be, whatever hole is near: a hole took 13 of
// the ends, as a motor's own origin is 100 to 147 LDU from its cable's (one of the 42070's rode on a
// connecting rod of its engine, and went 21 LDU from its motor). A cable with only one of them there is
// held by that where it is beside it (`within`), or where no hole holds the end; by nearness alone it rode
// on whatever stands beside it (the plug end of a cable of the 42114's on its beacon).
const CABLE = new Set(['u9190.dat', 'u9218.dat']);
const FEW = 3;
function cableHolder(end: Vector3, other: Vector3, piece: PlacedPart, parts: PlacedPart[], within: number): number {
  const around = piece.within?.[piece.within.length - 2];
  if (!CABLE.has(plain(piece.name)) || !around) return -1;
  const beside = parts.flatMap((p, i) => (p.submodel === around ? [i] : []));
  if (beside.length > FEW) return -1;
  const far = (i: number, from = end) => new Vector3().setFromMatrixPosition(parts[i].matrix).distanceTo(from);
  // With the nearest one left for the cable's other end.
  const both = (i: number) => far(i) + Math.min(...beside.filter((j) => j !== i).map((j) => far(j, other)));
  if (beside.length > 1) return beside.reduce((best, i) => (both(i) < both(best) ? i : best));
  return beside.length && far(beside[0]) < within ? beside[0] : -1;
}

// A shape the model draws a hose with (PlacedShape), and the part it moves with.
export interface HoseShape {
  path?: PlacedPath;
  curve?: Vector3[];
  nearPart: number;
}

// How far along a line a point lies, in its stretches: at its nearest place on it.
export function alongLine(line: Vector3[], p: Vector3): number {
  let [best, along] = [Infinity, 0];
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / Math.max(1e-12, x * x + y * y + z * z)));
    const off = (a.x + t * x - p.x) ** 2 + (a.y + t * y - p.y) ** 2 + (a.z + t * z - p.z) ** 2;
    if (off < best) [best, along] = [off, k - 1 + t];
  }
  return along;
}

// The hoses, from the parts as loaded. `cylinders`: see carrierCylinders. `strung`: the paths the
// mechanism's strings run along, which are drawn as they run. `shapes`: the shapes the model draws; a
// hose drawn with one runs along its path's own curve, and one drawn in pieces only through the pieces.
export function findHoses(parts: PlacedPart[], cylinders: WorldCylinder[], strung: Set<PlacedPath>, shapes: HoseShape[] = []): Hose[] {
  const shapesOf = new Map<PlacedPath, number[]>();
  shapes.forEach(({ path, curve }, k) => {
    if (path && curve && !path.looped && !strung.has(path) && plain(path.skin) in LEAST_RADIUS_OF_SHAPE) shapesOf.set(path, [...(shapesOf.get(path) ?? []), k]);
  });
  const drawn = new Map<PlacedPath, number[]>([...shapesOf.keys()].map((path) => [path, []]));
  parts.forEach((p, i) => {
    if (!p.path || p.path.looped || p.removed || strung.has(p.path) || (!shapesOf.has(p.path) && (plain(p.path.skin) === 'stud3a.dat' || !(plain(p.name) in LEAST_RADIUS)))) return;
    if (!drawn.has(p.path)) drawn.set(p.path, []);
    drawn.get(p.path)!.push(i);
  });
  const hoses: Hose[] = [];
  for (const [path, pieces] of drawn) {
    const own = shapesOf.get(path) ?? [];
    const at = pieces.map((i) => new Vector3().setFromMatrixPosition(parts[i].matrix));
    let run: Vector3[];
    const inLine: number[] = [];
    if (own.length) {
      // Its path's curve, without what steps back (many overshoot by a few LDU, and the 42079's cabin axles' fold back at one end).
      const curve = shapes[own[0]].curve!;
      run = [];
      for (const p of evenly(curve, Math.max(2, Math.ceil(lengthsOf(curve).pop()! / 2)))) {
        const [last, before] = [run[run.length - 1], run[run.length - 2]];
        if (!before || p.clone().sub(last).dot(last.clone().sub(before)) >= 0) run.push(p);
      }
    } else {
      // The pieces are in order along the hose, but for the 1972's, whose two end pieces come first.
      if (pieces.length > 2 && at[0].distanceTo(at[1]) > 2 * at[0].distanceTo(at[2])) for (const list of [pieces, at]) list.push(...(list.splice(1, 1) as any));
      // The line through them, without a piece that steps back (two of a cable's that overlap).
      at.forEach((p, k) => {
        const [last, before] = [inLine[inLine.length - 1], inLine[inLine.length - 2]];
        const steps = before === undefined || p.clone().sub(at[last]).dot(at[last].clone().sub(at[before])) >= 0;
        if (steps || k - last > 2) inLine.push(k);
      });
      if (inLine.length < 3) continue;
      run = inLine.map((k) => at[k]);
    }
    const s = lengthsOf(run);
    const length = s[s.length - 1];
    const line = evenly(run, STRETCHES);
    const order = run.map((_, k) => k);
    const along = at.map((p, k) => {
      if (own.length) return alongLine(line, p);
      const place = inLine.indexOf(k);
      const near = place >= 0 ? place : order.reduce((best, j) => (run[j].distanceTo(p) < run[best].distanceTo(p) ? j : best), 0);
      return (s[near] / length) * STRETCHES;
    });
    // Who holds an end: the hole it lies in, or the first the hose runs through from there.
    const holder = (order: number[], last: number): number => {
      const end = run[order[0]];
      const other = run[order[order.length - 1]];
      const plug = last >= 0 ? cableHolder(end, other, parts[last], parts, INWARDS) : -1;
      if (plug >= 0) return plug;
      const near = cylinders.filter((c) => c.start.distanceTo(end) < 2 * INWARDS + lengthOf(c));
      for (const k of order) {
        if (Math.abs(s[k] - s[order[0]]) > INWARDS) break;
        const held = pathCarrier({ ...path, points: [{ ...path.points[0], center: run[k] }] }, near);
        if (held >= 0) return held;
      }
      const motor = last >= 0 ? cableHolder(end, other, parts[last], parts, Infinity) : -1;
      return motor >= 0 ? motor : last;
    };
    // (Its own end piece where none does; a shape alone, with an end that nothing holds, moves as one.)
    const lasts = own.length ? [along.indexOf(Math.min(...along)), along.indexOf(Math.max(...along))] : [inLine[0], inLine[inLine.length - 1]];
    const ends: [number, number] = [holder(order, pieces[lasts[0]] ?? -1), holder([...order].reverse(), pieces[lasts[1]] ?? -1)];
    if (ends[0] === ends[1] || ends.includes(-1)) continue;
    const ways = waysOf(line);
    // A long straight piece runs from its own place along its y, to the piece before it or the one after.
    const long = pieces.map((i, k) => {
      const y = new Vector3().setFromMatrixColumn(parts[i].matrix, 1);
      if (y.length() < LONG) return null;
      const onwards = y.dot(ways[Math.round(along[k])]) > 0 ? 1 : -1;
      const far = Math.min(STRETCHES, Math.max(0, along[k] + (onwards * y.length() * STRETCHES) / length));
      return { along: far, offset: at[k].clone().add(y).sub(between(line, far)) };
    });
    const bare = curve(line[0], ways[0], line[STRETCHES], ways[STRETCHES], length);
    // The hose as drawn is never too tight.
    let least = own.length ? LEAST_RADIUS_OF_SHAPE[plain(path.skin)] : Math.min(...pieces.map((i) => LEAST_RADIUS[plain(parts[i].name)]));
    for (let k = 1; k < STRETCHES; k++) least = Math.min(least, 0.99 * radiusAt(line[k - 1], line[k], line[k + 1]));
    hoses.push({
      pieces, shapes: own, ends, along, long, line, ways, length, least,
      loaded: pieces.map((i) => parts[i].matrix.clone()),
      offset: at.map((p, k) => p.clone().sub(between(line, along[k]))),
      bow: line.map((p, k) => p.clone().sub(bare[k])),
    });
  }
  return hoses;
}

interface Bent {
  line: Vector3[];
  turns: Quaternion[]; // how far each point's surroundings have turned
}

// The hose's line with its second end moved by `by`, as seen from its first end.
export function bentLine(hose: Hose, by: Matrix4): Bent {
  const turn = new Quaternion().setFromRotationMatrix(by);
  const none = new Quaternion();
  // How much of the turn each point has made: none at the first end, all of it at the second.
  const turns = hose.line.map((_, k) => none.clone().slerp(turn, (k / STRETCHES) ** 2 * (3 - (2 * k) / STRETCHES)));
  const line = curve(hose.line[0], hose.ways[0], hose.line[STRETCHES].clone().applyMatrix4(by), hose.ways[STRETCHES].clone().applyQuaternion(turn), hose.length);
  line.forEach((p, k) => p.add(hose.bow[k].clone().applyQuaternion(turns[k])));
  round(line, hose.least);
  // The hose turned with its line, too.
  waysOf(line).forEach((way, k) => {
    if (k === 0 || k === STRETCHES) return;
    turns[k].premultiply(new Quaternion().setFromUnitVectors(hose.ways[k].clone().applyQuaternion(turns[k]), way));
  });
  return { line, turns };
}

// Where that takes what the hose was drawn with at each point of its line.
export function bentFrames(hose: Hose, { line, turns }: Bent): Matrix4[] {
  const one = new Vector3(1, 1, 1);
  return line.map((p, k) => new Matrix4().compose(p.clone().sub(hose.line[k].clone().applyQuaternion(turns[k])), turns[k], one));
}

// Each piece's place then.
function bentPieces(hose: Hose, { line, turns }: Bent): Matrix4[] {
  const one = new Vector3(1, 1, 1);
  const turnAt = (along: number) => {
    const k = Math.min(STRETCHES - 1, Math.floor(along));
    return turns[k].clone().slerp(turns[k + 1], along - k);
  };
  return hose.pieces.map((_, i) => {
    const turn = turnAt(hose.along[i]);
    const was = new Vector3().setFromMatrixPosition(hose.loaded[i]);
    const now = between(line, hose.along[i]).add(hose.offset[i].clone().applyQuaternion(turn));
    const long = hose.long[i];
    if (long) {
      // From its one end to its other, turned and stretched to reach.
      const far = between(line, long.along).add(long.offset.clone().applyQuaternion(turnAt(long.along)));
      const wasWay = between(hose.line, long.along).add(long.offset).sub(was);
      const way = far.sub(now);
      const stretch = way.length() / wasWay.length();
      turn.premultiply(new Quaternion().setFromUnitVectors(wasWay.normalize().applyQuaternion(turn), way.normalize()));
      return new Matrix4().compose(now, turn, one).multiply(hose.loaded[i].clone().setPosition(0, 0, 0)).scale(new Vector3(1, stretch, 1));
    }
    return new Matrix4().compose(now.sub(was.applyQuaternion(turn)), turn, one).multiply(hose.loaded[i]);
  });
}

const same = (a: Matrix4, b: Matrix4) => a.elements.every((x, k) => Math.abs(x - b.elements[k]) <= STILL);
const AS_BUILT = new Matrix4();

// The model's hoses as they are drawn from frame to frame.
export class Hoses {
  readonly hoses: Hose[];
  private from: { first: Matrix4; second: Matrix4 }[]; // the inverse of the places its ends' parts have as loaded
  private loaded: Matrix4[];
  // One part of each body a hose is drawn with, in the mechanism last read.
  private others: number[][] = [];
  // Each hose's last bend: how its second end stood to its first, its pieces' places as seen from the
  // first end, and where that end was when they were last drawn.
  private last: ({ by: Matrix4; places: Matrix4[]; at: Matrix4 | null } | null)[] = [];
  // The pieces drawn here, and not with their bodies, and the shapes.
  readonly bent = new Set<number>();
  readonly bentShapes = new Set<number>();
  private shapes: HoseShape[];

  constructor(parts: PlacedPart[], cylinders: WorldCylinder[], strung: Set<PlacedPath>, shapes: HoseShape[] = []) {
    this.hoses = findHoses(parts, cylinders, strung, shapes);
    this.shapes = shapes;
    this.loaded = parts.map((p) => p.matrix.clone());
    this.from = this.hoses.map(({ ends: [a, b] }) => ({ first: this.loaded[a].clone().invert(), second: this.loaded[b].clone().invert() }));
  }

  // The mechanism has been read, or the model put back: what was drawn last no longer holds.
  read(bodyOf: number[]) {
    this.others = this.hoses.map((h) => [...new Map([...h.pieces, ...h.shapes.map((k) => this.shapes[k].nearPart)].map((i) => [bodyOf[i], i])).values()]);
    this.last = this.hoses.map(() => null);
    this.bent.clear();
    this.bentShapes.clear();
  }

  // Before the parts are drawn where their bodies are: draws each hose that is bent (`draw`), and says by
  // `bent` which pieces that is. `placeOf`: where a part is by its body. `drawShape`: draws one of its
  // shapes, bent as the frames say (see bentFrames; null: as last time) and then placed.
  show(placeOf: (part: number) => Matrix4, draw: (piece: number, place: Matrix4) => void, drawShape: (shape: number, place: Matrix4, frames: Matrix4[] | null, hose: Hose) => void = () => {}) {
    this.hoses.forEach((hose, h) => {
      const moved = placeOf(hose.ends[0]).clone().multiply(this.from[h].first);
      const back = moved.clone().invert();
      const by = back.clone().multiply(placeOf(hose.ends[1])).multiply(this.from[h].second);
      const still = same(by, AS_BUILT);
      // Nothing to do where its pieces, too, stand as built: they are drawn with their bodies.
      if (still && this.others[h].every((i) => same(back.clone().multiply(placeOf(i)), this.loaded[i]))) {
        if (this.last[h]) {
          for (const i of hose.pieces) this.bent.delete(i);
          for (const k of hose.shapes) this.bentShapes.delete(k);
        }
        this.last[h] = null;
        return;
      }
      let last = this.last[h];
      let frames: Matrix4[] | null = null;
      if (!last || !same(last.by, by)) {
        const bent = still ? { line: hose.line, turns: hose.line.map(() => new Quaternion()) } : bentLine(hose, by);
        last = { by, places: still ? hose.loaded : bentPieces(hose, bent), at: null };
        if (hose.shapes.length) frames = bentFrames(hose, bent);
        this.last[h] = last;
        for (const i of hose.pieces) this.bent.add(i);
        for (const k of hose.shapes) this.bentShapes.add(k);
      }
      if (last.at?.equals(moved)) return;
      last.at = moved;
      hose.pieces.forEach((i, k) => draw(i, moved.clone().multiply(last.places[k])));
      for (const k of hose.shapes) drawShape(k, moved, frames, hose);
    });
  }
}
