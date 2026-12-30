// Reads the parts of an LDraw model file: which part, which colour, and where.
//
// A model file is either a plain .ldr, or a multi-part file (.mpd) of several files one after
// another, each starting with "0 FILE <name>". The first is the main model. The others are
// submodels (a gearbox, a wheel assembly), placed by type 1 lines like parts, or parts that
// aren't in the LDraw library (the official model repository embeds unofficial parts this
// way). Submodels are flattened: each part they hold is placed where the submodel puts it.

import { CubicBezierCurve3, Matrix4, Vector3 } from 'three';
import { normalizePartName } from './connections.ts';
import type { Join } from './joins.ts';

export interface PlacedPart {
  name: string; // normalized file name, e.g. "3701.dat"
  color: number; // LDraw colour code
  matrix: Matrix4; // part coordinates -> model coordinates, in LDU
  // What its matrix is short of where it stands with the file's rounded turns made exact (see
  // exactTurn): matrix x hair is that place. The part's own, so it holds wherever the part is moved.
  // Not given where nothing is rounded.
  hair?: Matrix4;
  built?: Matrix4; // its matrix as the file has it, kept where the part is moved
  submodel?: string; // the submodel it's in (the innermost one), if not the main model
  within?: string[]; // the submodels it's in, outermost (the one the main model places) first, if not the main model itself
  path?: PlacedPath; // the path it's a link (or segment) of, if a path's submodel placed it
  removed?: boolean; // removed by an erratum (see REMOVED): it keeps its number, but isn't there
  flexible?: boolean; // a flexible part drawn as one part (see isFlexible in connections.ts): no collision shape, as a path's part
  carrier?: number; // a part with no connection data: the part it's fixed to in the real set (see carriers.ts), which it rides on
  joins?: Join[]; // the parts it is joined to by hand (see joins.ts)
}

// Something flexible drawn along a path, as the LDCad program generates it: a chain or track
// looped round its wheels, a rubber band, a string, a hose bent to fit. The path's submodel
// says where it runs ("0 !LDCAD PATH_POINT" lines) and what it's made of ("PATH_SKIN"), and
// places the links (or segments) LDCad made of it.
export interface PlacedPath {
  looped: boolean; // round and back to its start, as a chain is
  skin: string; // the part it's made of, e.g. "3873.dat"
  points: PathPoint[]; // in order along the path
  byHand?: boolean; // its links placed one by one, not along a path (see chainPaths): its circles are only roughly where its wheels are
  pitch?: number; // placed by hand: how far apart its links' pins are, in LDU (see BY_HAND_LINKS)
  halfWidth?: number; // a track placed by hand: how far each side of its middle its links reach along their pins, in LDU (see BY_HAND_LINKS)
  middle?: Vector3; // where the path runs through the middle of each link, in the link's coordinates, where that isn't its origin (a rubber tread's segment, see TREAD_SEGMENTS)
  ends?: [Vector3, Vector3]; // a chain placed by hand that doesn't close up: its last link's pin and its first link's end, either side of the gap
  radius?: number; // a rope LDCad draws with round segments: their radius, in LDU (see pathOf)
  rope?: boolean; // its submodel's keywords call it a rope (see pathOf)
}

export interface PathPoint {
  circle: boolean; // round a circle (a wheel, say), or through a point (a bend in a string)
  center: Vector3; // model coordinates
  axis: Vector3; // the circle's axis (unit, model coordinates)
  radius: number; // LDU
  // Which way the path goes round the circle, about `axis`: 1 or -1. (LDCad's "xyCW", with
  // LDraw's y pointing down, goes round anticlockwise about its +z, as the links it places
  // show.)
  turn: number;
  along?: Vector3; // which way the path runs through a point it bends at, where the file says (unit, model coordinates)
}

// A path's points the other way round, from its end to its start.
export const backwards = (points: PathPoint[]): PathPoint[] => [...points].reverse().map((q) => ({ ...q, turn: q.circle ? -q.turn : q.turn, ...(q.along ? { along: q.along.clone().negate() } : {}) }));

// A path's points from its submodel's lines, placed by `placement` (submodel coordinates ->
// model coordinates), or null if the submodel isn't a path.
function pathOf(lines: string[], placement: Matrix4): PlacedPath | null {
  const param = (line: string, key: string) => new RegExp(`\\[${key}=([^\\]]*)\\]`).exec(line)?.[1].trim();
  const content = lines.find((line) => /^\s*0\s+!LDCAD\s+CONTENT\b/.test(line));
  if (!content || param(content, 'type') !== 'path') return null;
  const skin = lines.find((line) => /^\s*0\s+!LDCAD\s+PATH_SKIN\b/.test(line));
  const points = lines
    .filter((line) => /^\s*0\s+!LDCAD\s+PATH_POINT\b/.test(line))
    .map((line): PathPoint => {
      const [x, y, z, , b, c, , e, f, , h, i] = (param(line, 'posOri') ?? '').split(/\s+/).map(Number);
      return {
        circle: param(line, 'type') === 'circle',
        center: new Vector3(x, y, z).applyMatrix4(placement),
        axis: new Vector3(c, f, i).transformDirection(placement),
        radius: Number(param(line, 'cirR') ?? 0),
        turn: param(line, 'cirDir') === 'xyCCW' ? -1 : 1,
        // LDCad's curve leaves a point towards y less than nought (see pathCurve).
        ...(param(line, 'type') === 'bezier' ? { along: new Vector3(-b, -e, -h).transformDirection(placement) } : {}),
      };
    });
  // A rope LDCad draws with round segments (its fallback lines, 4-4cyli.dat scaled across by the
  // rope's radius): its radius, from the first of them.
  const segment = lines.find((line) => /^\s*1\s.*\s4-4cyli\.dat\s*$/i.test(line));
  let radius: number | undefined;
  if (segment) {
    const e = segment.trim().split(/\s+/).slice(5, 14).map(Number);
    radius = Math.min(Math.hypot(e[0], e[3], e[6]), Math.hypot(e[2], e[5], e[8]));
  }
  // LDCad's own rope template says "0 !KEYWORDS flexible, string, rope". The 8110's winch rope is skinned
  // with a plain cylinder (4-4cyli.dat), which says nothing by its name: others draw rubber bands with it
  // (the 8002, the 8844) and a cable (the 8245).
  const rope = lines.some((line) => /^\s*0\s+!KEYWORDS\b.*\brope\b/i.test(line));
  return { looped: param(content, 'looped') === 'true', skin: normalizePartName(skin ? param(skin, 'donPart') ?? '' : ''), points, ...(radius ? { radius } : {}), ...(rope ? { rope } : {}) };
}

// The parts a path's submodel names on its lines of one kind: its caps (PATH_CAP) or what it is drawn with (PATH_SKIN).
function namedOn(lines: string[], kind: string): string[] {
  const its = lines.filter((line) => new RegExp(`^\\s*0\\s+!LDCAD\\s+${kind}\\b`).test(line));
  return its.flatMap((line) => [...line.matchAll(/part=([^\]]*)\]/gi)].map((m) => normalizePartName(m[1])));
}

// The line a path that isn't looped was drawn along, from its submodel's lines: LDCad's curve
// through its points, which leaves each along its y (going up, so towards y less than nought) as far as
// the point says. Empty where the lines aren't such a path's.
const CURVE_STEPS = 24; // points from one of the path's points to the next
export function pathCurve(lines: string[]): Vector3[] {
  const param = (line: string, key: string) => new RegExp(`\\[${key}=([^\\]]*)\\]`).exec(line)?.[1].trim() ?? '';
  const points = lines
    .filter((line) => /^\s*0\s+!LDCAD\s+PATH_POINT\b/.test(line))
    .map((line) => {
      const e = param(line, 'posOri').split(/\s+/).map(Number);
      const at = new Vector3(e[0], e[1], e[2]);
      const up = new Vector3(e[4], e[7], e[10]);
      const before = at.clone().addScaledVector(up, Number(param(line, 'prevCPDist')));
      const after = at.clone().addScaledVector(up, -Number(param(line, 'nextCPDist')));
      return { curved: param(line, 'type') === 'bezier', at, before, after };
    });
  if (points.length < 2 || !points.every((p) => p.curved)) return [];
  const line = [points[0].at.clone()];
  for (let k = 1; k < points.length; k++) {
    const curve = new CubicBezierCurve3(points[k - 1].at, points[k - 1].after, points[k].before, points[k].at);
    for (let j = 1; j <= CURVE_STEPS; j++) line.push(curve.getPoint(j / CURVE_STEPS));
  }
  return line;
}

// The paths LSynth drew: runs of its segments, one after another in a submodel (a crane's rope,
// a hose, a cable), which the official model repository's files place as parts (embedded as
// "<set> - LS60.dat"), with nothing to say where the path runs but the segments themselves.
// Each run becomes a path its segments are links of. A rope's (LS60's) turns round a drum or a
// pulley become its circles: each stretch where it keeps turning the same way through at least
// MIN_TURN, as the circle that fits it best. Other paths (hoses, cables) only show where they run.
const LSYNTH_SEGMENT = /(^|[ /])ls([2-9]\d)[a-z]?\.dat$/;
const LSYNTH_STRING = '60';
const LSYNTH_GAP = 6; // LDU: segments further apart than this are on different paths
const MIN_TURN = Math.PI / 6;
function lsynthPaths(parts: PlacedPart[]) {
  const at = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
  // The runs: segments of one kind one after another in a submodel, each within LSYNTH_GAP of the
  // one before.
  const runs: { kind: string; segments: number[] }[] = [];
  let start = 0;
  while (start < parts.length) {
    const kind = LSYNTH_SEGMENT.exec(parts[start].name)?.[2];
    let end = start + 1;
    while (kind && end < parts.length && parts[end].name === parts[start].name && parts[end].submodel === parts[start].submodel && !parts[end].path && at(end).distanceTo(at(end - 1)) < LSYNTH_GAP) end++;
    if (kind && !parts[start].path) runs.push({ kind, segments: Array.from({ length: end - start }, (_, k) => start + k) });
    start = end;
  }
  for (const segments of joinStringRuns(runs, at)) {
    if (segments.length < 2) continue;
    const kind = LSYNTH_SEGMENT.exec(parts[segments[0]].name)![2];
    const points = segments.map(at);
    const looped = points.length > 8 && points[0].distanceTo(points[points.length - 1]) < LSYNTH_GAP;
    const path: PlacedPath = { looped, skin: parts[segments[0]].name, points: kind === LSYNTH_STRING ? stringPoints(points) : points.map(throughPoint) };
    for (const i of segments) parts[i].path = path;
  }
}

// A string's runs joined where they meet end to end (decision 580): a file that places a string's
// segments one by one breaks its run where other lines come between them (the 7817 Crane Wagon's,
// at its arm's tip), or goes on in another submodel (its arm's string, on down into the crane's
// house). Two runs of LS60 join where an end of one lies within LSYNTH_GAP of an end of the other,
// and of no other run's end; an end that two or more others meet is a branch, and the runs there
// are left apart, each read on its own. Other kinds (hoses, cables) are left as their runs are.
export function joinStringRuns(runs: { kind: string; segments: number[] }[], at: (i: number) => Vector3): number[][] {
  const strings = runs.filter((r) => r.kind === LSYNTH_STRING);
  const out = runs.filter((r) => r.kind !== LSYNTH_STRING).map((r) => r.segments);
  // Each run's two ends: 2k its first segment, 2k + 1 its last.
  const endAt = (e: number) => at(e % 2 ? strings[e >> 1].segments[strings[e >> 1].segments.length - 1] : strings[e >> 1].segments[0]);
  const ends = strings.flatMap((_, k) => [2 * k, 2 * k + 1]);
  const meets = ends.map((e) => ends.filter((o) => o >> 1 !== e >> 1 && endAt(o).distanceTo(endAt(e)) < LSYNTH_GAP));
  // A run of one segment has one place for both its ends: it joins nothing (a stub).
  const joinOf = (e: number) => (strings[e >> 1].segments.length > 1 && meets[e].length === 1 && meets[meets[e][0]].length === 1 && strings[meets[e][0] >> 1].segments.length > 1 ? meets[e][0] : -1);
  const used = new Set<number>();
  strings.forEach((_, k) => {
    if (used.has(k)) return;
    // Back to the chain's first run, then along it.
    let first = 2 * k;
    const seen = new Set([k]);
    for (let j = joinOf(first); j >= 0; j = joinOf(first)) {
      if (seen.has(j >> 1)) break; // round in a loop: started anywhere
      seen.add(j >> 1);
      first = j ^ 1;
    }
    const segments: number[] = [];
    for (let e = first; ; ) {
      const run = strings[e >> 1];
      used.add(e >> 1);
      segments.push(...(e % 2 ? [...run.segments].reverse() : run.segments));
      const j = joinOf(e ^ 1);
      if (j < 0 || used.has(j >> 1)) break;
      e = j;
    }
    out.push(segments);
  });
  return out;
}

// The radius in LDU of a rope whose file gives its points but draws nothing of it, nor says how thick it is:
// LDCad's strings are 1.5. The 8854 Power Crane's winch rope has 18 points, and all 274 of its pieces came
// out empty when the file was saved.
const UNDRAWN_ROPE = 1.5;

const throughPoint = (center: Vector3): PathPoint => ({ circle: false, center, axis: new Vector3(0, 0, 1), radius: 0, turn: 1 });

// The chains and tracks placed link by link, as older models place them, with no path to say
// where they run: each run of more than 8 links of one kind (see BY_HAND_LINKS), one's pin in the
// next's end, becomes a looped path its links are links of, if it closes up, or if its ends are
// within two pitches of each other (a forklift's chain, both ends hooked to the carriage it
// lifts, which closes it). Its circles are where it goes round a wheel: each stretch where it
// keeps turning the same way, at least LINK_STRAIGHT at each link (a chain placed by hand bends a
// little along its straight runs), through at least MIN_TURN, as the circle that best fits the
// links turning at least a LINK_BEND share of its tightest turn. Each circle's radius is how far
// the chain moves as the wheel turns a radian, so the wheels it wraps turn at the ratio of their
// teeth. Placed by hand, its circles are only roughly where its wheels are (see PlacedPath's
// byHand).
//
// Each kind of link, by where the next link's end sits on it, in its own coordinates (its pin):
// the link's pitch is that point's distance from its own end (its origin). Measured from the
// parts' shapes:
// - 3711 (Technic Chain Link): the pin is the cylinder at (5, 0, 16) along -x in its shape
//   (4-4cylo, radius 2.13, the next link's hole goes round it): a pitch of 16.
// - 3873 (Technic Chain Tread 2.5 Wide): the same cylinder at (5, 0, 16), and LDCad's shadow
//   library gives it 3711's snap points (SNAP_INCL 3711): a pitch of 16.
// - 15379: LDraw's alias of 3873 ("=Technic Chain Tread 2.5 Wide"), drawn as it: its pin.
// - 57518 (Technic Chain Tread 5 Wide) and 88323 (the same, reinforced): both are drawn round the
//   subpart s/57518s01, whose shadow puts the link's own pin across its origin (SNAP_CYL, male,
//   28 long, along x) and the two clips that take the next link's pin at (-8, 0, -30) and
//   (14, 0, -30) (SNAP_CLP): a pitch of 30, the next link's end at z -30.
// - 69900 (2 Wide with Central Divider): two s/57518s02, the half link s/57518s01 is made of,
//   placed as s/57518s01 places them: the same pin and clips, a pitch of 30.
// - 69910 (7 Wide with Cleat): its shadow puts its pin across its origin and its clip at
//   (-14, 0, -30) (s/69910s01's SNAP_CLP): a pitch of 30.
// - A link with feet (57518c01, 88323c01 to 88323c06) places its plain link at its own origin,
//   unturned: the plain link's pin.
// A track's links, unlike a chain's, are wide (halfWidth: how far each side of its middle a link
// reaches along its pin, from its shape: 3873 26 LDU, 57518 and 88323 48, 69900 18, 69910 68), and
// the wheels it runs on may be anywhere across it (see findLoops). Placed in a set's file as its
// own part ("42069 - 88323.dat"), a link is read by its library name.
const BY_HAND_LINKS: Record<string, { pin: Vector3; halfWidth?: number }> = {
  '3711.dat': { pin: new Vector3(0, 0, 16) },
  '3873.dat': { pin: new Vector3(0, 0, 16), halfWidth: 26 },
  '15379.dat': { pin: new Vector3(0, 0, 16), halfWidth: 26 },
  '57518.dat': { pin: new Vector3(0, 0, -30), halfWidth: 48 },
  '88323.dat': { pin: new Vector3(0, 0, -30), halfWidth: 48 },
  '69900.dat': { pin: new Vector3(0, 0, -30), halfWidth: 18 },
  '69910.dat': { pin: new Vector3(0, 0, -30), halfWidth: 68 },
};
export const LINK_FIT = 4; // LDU: how far a link's end may be from the pin it's on
const LINK_BEND = 1 / 1.5;
const LINK_STRAIGHT = Math.PI / 18;
// A link's kind (see BY_HAND_LINKS), from its name, or null if it isn't a link.
export function linkKind(name: string): { kind: string; pin: Vector3; halfWidth?: number } | null {
  const plain = name.replace(/^.* - /, '').replace(/^(57518|88323)c\d+\.dat$/, '$1.dat');
  const link = BY_HAND_LINKS[plain];
  return link ? { kind: plain === '15379.dat' ? '3873.dat' : plain, ...link } : null;
}
function chainPaths(parts: PlacedPart[]) {
  const kinds = parts.map((p) => (p.path ? null : linkKind(p.name)));
  const pins = kinds.map((k) => k?.pin ?? null);
  const links = parts.flatMap((_, i) => (pins[i] ? [i] : []));
  const pitch = (i: number) => pins[i]!.length();
  const end = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
  const pin = (i: number) => pins[i]!.clone().applyMatrix4(parts[i].matrix);
  // The link on each link's pin (of the same kind: the 8835 Forklift's one 3873, a step, sits on
  // its chain), and the link whose pin it's on.
  const next = new Map<number, number>();
  const before = new Map<number, number>();
  for (const i of links) {
    for (const j of links) {
      if (j === i || before.has(j) || kinds[j]!.kind !== kinds[i]!.kind || end(j).distanceTo(pin(i)) > LINK_FIT) continue;
      next.set(i, j);
      before.set(j, i);
      break;
    }
  }
  const done = new Set<number>();
  for (const first of links) {
    if (done.has(first)) continue;
    // Back to the chain's first link (or round to this one, if it closes up), then along it.
    let start = first;
    while (before.has(start) && before.get(start) !== first) start = before.get(start)!;
    if (before.get(start) === first) start = first;
    const chain = [start];
    while (next.has(chain[chain.length - 1]) && next.get(chain[chain.length - 1]) !== start) chain.push(next.get(chain[chain.length - 1])!);
    for (const i of chain) done.add(i);
    const points = chain.map(end);
    if (chain.length <= 8 || points[0].distanceTo(pin(chain[chain.length - 1])) > 2 * pitch(start)) continue;
    const circles = chainCircles(points, pitch(start));
    if (!circles.length) continue;
    const path: PlacedPath = { looped: true, skin: parts[start].name, points: circles, byHand: true, pitch: pitch(start) };
    if (kinds[start]!.halfWidth) path.halfWidth = kinds[start]!.halfWidth;
    const last = pin(chain[chain.length - 1]);
    if (last.distanceTo(points[0]) > LINK_FIT) path.ends = [last, points[0]];
    for (const i of chain) parts[i].path = path;
  }
}

// The rubber treads (71372, LDraw's "Technic Tread"), which LDraw draws of three segments: 71372k01
// straight, 71372k02 from straight to curved, 71372k03 curved (680, 681 and 682, as the 8257 places
// them, are their earlier names). A tread drawn as one part (71372-f1 to f4) is read as its segments
// (role "pieces"). Told by name: no tyre is made of these. A segment is one pitch of the tread, 20 LDU
// long, as one tooth of its sprocket wheel (32007, 10 teeth) moves it, so the tread moves
// 10 * 20 / (2 pi) LDU for a radian of the sprocket. Its origin is the middle of the sprocket it bends
// round, or would (a straight one's is below its middle), and its two ends are on the circle or the
// line at that radius. A curved segment turns the tread 36 degrees, the one before it half of that.
const TREAD_PITCH = 20;
const TREAD_RADIUS = (10 * TREAD_PITCH) / (2 * Math.PI);
const TREAD_HALF_WIDTH = 25;
const BEND = Math.PI / 10; // half a curved segment's turn
const straightEnd = (side: number) => new Vector3((side * TREAD_PITCH) / 2, TREAD_RADIUS, 0);
const curvedEnd = (side: number) => new Vector3(side * TREAD_RADIUS * Math.sin(BEND), TREAD_RADIUS * Math.cos(BEND), 0);
const TREAD_SEGMENTS: Record<string, { ends: [Vector3, Vector3]; curved: boolean }> = {
  '71372k01.dat': { ends: [straightEnd(-1), straightEnd(1)], curved: false },
  '71372k02.dat': { ends: [curvedEnd(-1), straightEnd(1)], curved: false },
  '71372k03.dat': { ends: [curvedEnd(-1), curvedEnd(1)], curved: true },
};
const TREAD_NAMES: Record<string, string> = { '680.dat': '71372k01.dat', '681.dat': '71372k02.dat', '682.dat': '71372k03.dat' };
export function treadSegment(name: string): { ends: [Vector3, Vector3]; curved: boolean } | null {
  const plain = name.replace(/^.* - /, '');
  return TREAD_SEGMENTS[TREAD_NAMES[plain] ?? plain] ?? null;
}

// Each rubber tread becomes a looped path, its segments the path's links: from one segment to the one
// whose end is at its other end, round to the first. It goes round a circle where its curved segments
// are, their origins' middle.
function treadPaths(parts: PlacedPart[]) {
  const segments = parts.flatMap((p, i) => (!p.path && treadSegment(p.name) ? [i] : []));
  const ends = new Map(segments.map((i) => [i, treadSegment(parts[i].name)!.ends.map((e) => e.clone().applyMatrix4(parts[i].matrix))]));
  const done = new Set<number>();
  for (const first of segments) {
    if (done.has(first)) continue;
    const tread = [first];
    done.add(first);
    let at = ends.get(first)![1];
    for (;;) {
      const next = segments.find((i) => !done.has(i) && ends.get(i)!.some((e) => e.distanceTo(at) <= LINK_FIT));
      if (next === undefined) break;
      const [a, b] = ends.get(next)!;
      at = a.distanceTo(at) < b.distanceTo(at) ? b : a;
      tread.push(next);
      done.add(next);
    }
    // Not closed: no track.
    if (at.distanceTo(ends.get(first)![0]) > LINK_FIT) continue;
    const axis = new Vector3(0, 0, 1).transformDirection(parts[first].matrix);
    const middles = tread.map((i) => ends.get(i)![0].clone().add(ends.get(i)![1]).multiplyScalar(0.5));
    const points: PathPoint[] = [];
    // The curved segments in a row round one sprocket, from the first after a straight one.
    const curved = tread.map((i) => treadSegment(parts[i].name)!.curved);
    const from = curved.findIndex((c, k) => c && !curved[(k + tread.length - 1) % tread.length]);
    let row: number[] = [];
    for (let k = 0; from >= 0 && k <= tread.length; k++) {
      const at = (from + k) % tread.length;
      if (k < tread.length && curved[at]) row.push(at);
      else if (row.length) {
        const center = row.reduce((sum, m) => sum.add(new Vector3().setFromMatrixPosition(parts[tread[m]].matrix)), new Vector3()).divideScalar(row.length);
        const way = middles[(row[0] + 1) % tread.length].clone().sub(middles[row[0]]);
        const turn = Math.sign(new Vector3().crossVectors(middles[row[0]].clone().sub(center), way).dot(axis));
        points.push({ circle: true, center, axis: axis.clone(), radius: TREAD_RADIUS, turn });
        row = [];
      }
    }
    if (points.length < 2) continue;
    const path: PlacedPath = { looped: true, skin: parts[first].name, points, byHand: true, pitch: TREAD_PITCH, halfWidth: TREAD_HALF_WIDTH, middle: new Vector3(0, TREAD_RADIUS, 0) };
    for (const i of tread) parts[i].path = path;
  }
}

// The circles a looped chain goes round (see chainPaths), from where its links are, in order.
function chainCircles(points: Vector3[], pitch: number): PathPoint[] {
  const n = points.length;
  const dirs = points.map((p, i) => points[(i + 1) % n].clone().sub(p).normalize());
  // Its axis: the way it turns, all the way round.
  const axis = new Vector3();
  dirs.forEach((d, i) => axis.add(new Vector3().crossVectors(dirs[(i + n - 1) % n], d)));
  if (axis.length() < 1e-6) return [];
  axis.normalize();
  // How far it turns at each link (about its axis, from the way into it to the way out).
  const turns = dirs.map((d, i) => {
    const before = dirs[(i + n - 1) % n];
    return Math.atan2(new Vector3().crossVectors(before, d).dot(axis), before.dot(d));
  });
  // Start where it turns least, so no stretch of turning is split between its end and start.
  let from = 0;
  turns.forEach((t, i) => Math.abs(t) < Math.abs(turns[from]) && (from = i));
  const order = turns.map((_, k) => (from + k) % n);
  const bends = (k: number, sign: number) => k < n && Math.abs(turns[order[k]]) >= LINK_STRAIGHT && Math.sign(turns[order[k]]) === sign;
  const result: PathPoint[] = [];
  let k = 0;
  while (k < n) {
    const sign = Math.sign(turns[order[k]]);
    if (!bends(k, sign)) {
      k++;
      continue;
    }
    let j = k + 1;
    while (bends(j, sign)) j++;
    const stretch = order.slice(k, j);
    const angle = Math.abs(stretch.reduce((sum, i) => sum + turns[i], 0));
    k = j;
    if (angle < MIN_TURN) continue;
    const tightest = Math.max(...stretch.map((i) => Math.abs(turns[i])));
    const core = stretch.filter((i) => Math.abs(turns[i]) >= tightest * LINK_BEND);
    // The links' ends where it turns are on the circle; where it runs straight, they aren't.
    const near = (core.length >= 3 ? core : [...new Set(core.flatMap((i) => [i - 1, i, i + 1]))]).map((i) => points[(i + n) % n]);
    const circle = fitCircle(near, axis.clone().multiplyScalar(sign));
    // Each link turns it 2 asin(pitch / 2 r) and moves it a pitch on.
    const step = 2 * Math.asin(Math.min(1, pitch / (2 * circle.radius)));
    result.push({ ...circle, axis: axis.clone(), radius: pitch / step, turn: sign });
  }
  return result;
}

// A string's points from its segments' middles: where it starts, the circles it goes round (see
// lsynthPaths), and where it ends. A string that starts on a circle (wound on a drum) starts
// with it. All its circles' axes point the same way, the first's, as a string's layout needs
// (see stringLayout), each turn saying which way it goes round.
function stringPoints(points: Vector3[]): PathPoint[] {
  const dirs = points.slice(1).map((p, i) => p.clone().sub(points[i]).normalize());
  // How it turns at each point between two segments.
  const turns = dirs.slice(1).map((d, i) => new Vector3().crossVectors(dirs[i], d));
  const bend = (k: number) => Math.asin(Math.min(1, turns[k].length()));
  const circles: { from: number; point: PathPoint }[] = [];
  let i = 0;
  while (i < turns.length) {
    if (turns[i].length() < 0.003) {
      i++;
      continue;
    }
    const sum = turns[i].clone();
    let angle = bend(i);
    let j = i + 1;
    while (j < turns.length && turns[j].length() >= 0.003 && turns[j].dot(sum) > 0) {
      sum.add(turns[j]);
      angle += bend(j);
      j++;
    }
    // Turns i to j - 1 are where it turned (turn k is at point k + 1). Where it goes round less
    // than a whole turn, only the tightest stretch counts: LSynth eases a string into and out of
    // each circle.
    if (angle >= MIN_TURN) {
      let tightest = 0;
      for (let k = i; k < j; k++) tightest = Math.max(tightest, bend(k));
      // Wound round more than once (a drum), it's whole turns that count: a part turn would pull
      // the circle's middle its way.
      const whole = Math.floor(angle / (2 * Math.PI)) * 2 * Math.PI;
      const core = [];
      let wound = 0;
      for (let k = i; k < j; k++) {
        wound += bend(k);
        if (whole ? wound <= whole : bend(k) >= tightest / 1.5) core.push(k);
      }
      // Its axis: the way it turns, leaving out where it steps across (from one winding of a
      // drum to the next).
      const along = new Vector3();
      for (const k of core) along.add(turns[k]);
      for (let pass = 0; pass < 2; pass++) {
        const axis = along.clone().normalize();
        along.set(0, 0, 0);
        for (const k of core) if (turns[k].clone().normalize().dot(axis) > 0.98) along.add(turns[k]);
      }
      const near = [...new Set(core.flatMap((k) => [k, k + 1, k + 2]))].map((k) => points[k]);
      circles.push({ from: i, point: fitCircle(near, along.normalize()) });
    }
    i = j;
  }
  const result: PathPoint[] = [];
  if (!circles.length || circles[0].from > 2) result.push(throughPoint(points[0]));
  const axis = circles[0]?.point.axis;
  for (const c of circles) {
    if (c.point.axis.dot(axis) < 0) [c.point.axis, c.point.turn] = [axis.clone(), -1];
    result.push(c.point);
  }
  result.push(throughPoint(points[points.length - 1]));
  return result;
}

// The circle through points that best fits them, seen along `axis` (the way they turn round it,
// anticlockwise): its middle in the plane through their middle.
function fitCircle(points: Vector3[], axis: Vector3): PathPoint {
  const mid = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);
  let u = new Vector3(1, 0, 0).cross(axis);
  if (u.length() < 0.1) u = new Vector3(0, 1, 0).cross(axis);
  u.normalize();
  const v = new Vector3().crossVectors(axis, u);
  // Least squares: x² + y² + a x + b y + c = 0, solved by its normal equations.
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const r = [0, 0, 0];
  for (const p of points) {
    const d = p.clone().sub(mid);
    const row = [d.dot(u), d.dot(v), 1];
    const rhs = -(row[0] * row[0] + row[1] * row[1]);
    for (let a = 0; a < 3; a++) {
      r[a] += row[a] * rhs;
      for (let b = 0; b < 3; b++) m[a][b] += row[a] * row[b];
    }
  }
  const [a, b, c] = solve3(m, r);
  const x = -a / 2;
  const y = -b / 2;
  const center = mid.clone().addScaledVector(u, x).addScaledVector(v, y);
  return { circle: true, center, axis: axis.clone(), radius: Math.sqrt(Math.max(0, x * x + y * y - c)), turn: 1 };
}

// Solves the 3 x 3 linear equations m x = r (Cramer's rule).
function solve3(m: number[][], r: number[]): number[] {
  const det = (k: number[][]) => k[0][0] * (k[1][1] * k[2][2] - k[1][2] * k[2][1]) - k[0][1] * (k[1][0] * k[2][2] - k[1][2] * k[2][0]) + k[0][2] * (k[1][0] * k[2][1] - k[1][1] * k[2][0]);
  const d = det(m) || 1e-12;
  return [0, 1, 2].map((col) => det(m.map((row, i) => row.map((x, j) => (j === col ? r[i] : x)))) / d);
}

// Colour 16 means "the colour of whatever placed me".
const INHERIT = 16;

// The files in a model file, by normalized name, in order; the first is the main model. A
// file with no "0 FILE" lines is one file, named "".
export function modelFiles(text: string): Map<string, string[]> {
  const files = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of text.split(/\r?\n/)) {
    const tokens = line.trim().split(/\s+/);
    if (tokens[0] === '0' && tokens[1] === 'FILE') {
      current = [];
      const name = normalizePartName(tokens.slice(2).join(' '));
      if (!files.has(name)) files.set(name, current);
      continue;
    }
    // Ends a file, or starts embedded data (a texture), which isn't part of any file.
    if (tokens[0] === '0' && (tokens[1] === 'NOFILE' || tokens[1] === '!DATA')) {
      current = null;
      continue;
    }
    if (!current && files.size === 0) files.set('', (current = []));
    current?.push(line);
  }
  return files;
}

// Whether a file in a model file is a part (or subpart or primitive), which its header says
// with "0 !LDRAW_ORG Unofficial_Part" and the like, rather than a submodel.
function isPart(lines: string[]): boolean {
  return lines.some((line) => /^\s*0\s+!LDRAW_ORG\s+(Unofficial_)?(Part|Subpart|Primitive|8_Primitive|48_Primitive|Shortcut)\b/i.test(line));
}

// The parts a model file brings with it (not submodels), by normalized name.
export function embeddedParts(text: string): Map<string, string> {
  const parts = new Map<string, string>();
  for (const [name, lines] of modelFiles(text)) if (name && isPart(lines)) parts.set(name, lines.join('\n'));
  return parts;
}

// Kinebrick's own settings for a model, from "0 !KINEBRICK" lines in its main file (LDraw
// programs skip meta-commands they don't know, so the file still opens anywhere), e.g.
//   0 !KINEBRICK SCRUB [percent=10]   tyres may scrub sideways by up to 10% of how far they roll
//   0 !KINEBRICK SQUARE               the main file's placements are squared up on import (see
//                                     squaredUp): a layout whose trains and curved track are
//                                     turned with their cosines rounded to 1
//   0 !KINEBRICK SLIDE [part=3737.dat] [at=0 -147.6 -108.5] [dir=0 0 -1] [positions=0,20]
//                                      the part of that name whose middle is there (within 1 LDU,
//                                      in the model's coordinates) slides that way, with what
//                                      turns on it, into those positions (LDU from there): a shaft
//                                      a gear lever slides back and forth, meshing its gear with
//                                      one gear or another (the 956 Auto Chassis's two speeds)
export interface ModelSettings {
  scrub?: number; // percent
  slides?: ModelSlide[];
}

export interface ModelSlide {
  part: string;
  at: Vector3;
  dir: Vector3;
  positions: number[];
}

export function modelSettings(text: string): ModelSettings {
  const settings: ModelSettings = {};
  for (const line of [...modelFiles(text).values()][0] ?? []) {
    const scrub = /^\s*0\s+!KINEBRICK\s+SCRUB\b.*\[percent=([\d.]+)\]/.exec(line);
    if (scrub) settings.scrub = Number(scrub[1]);
    if (/^\s*0\s+!KINEBRICK\s+SLIDE\b/.test(line)) {
      const field = (name: string) => new RegExp(`\\[${name}=([^\\]]*)\\]`).exec(line)?.[1] ?? '';
      const numbers = (text: string) => text.split(/[\s,]+/).filter(Boolean).map(Number);
      const [at, dir, positions] = [numbers(field('at')), numbers(field('dir')), numbers(field('positions'))];
      if (at.length === 3 && dir.length === 3 && positions.length > 0) {
        (settings.slides ??= []).push({ part: normalizePartName(field('part')), at: new Vector3(...at), dir: new Vector3(...dir).normalize(), positions });
      }
    }
  }
  return settings;
}

// A real LEGO set's file from the LDraw Official Model Repository, as Kinebrick keeps it in
// models/: the files in it drop the spaces round the dash after the set number ("956 - main.ldr"
// becomes "956-main.ldr", wherever it's named), and its main file gets Kinebrick's own lines for
// it (from data/sets/) straight after its "0 !LICENSE" line, in place of any "0 !KINEBRICK"
// or "0 // Kinebrick" lines it had. Doing it again changes nothing.
export function importSet(text: string, set: string, lines: string[]): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const out: string[] = [];
  let files = 0;
  let added = false;
  // With a "0 !KINEBRICK SQUARE" line among the set's, the main file's placements (of its
  // submodels, and of a layout's track) are squared up (see squaredUp); a submodel's own lines
  // are left as the set's author drew them, and so is every line of a set without it, whose
  // author may have scaled a part on purpose.
  const square = lines.some((l) => /^\s*0\s+!KINEBRICK\s+SQUARE\b/.test(l));
  for (const line of text.split(/\r?\n/)) {
    let renamed = line.replace(new RegExp(`\\b${set} - `, 'g'), `${set}-`);
    if (/^\s*0\s+FILE\b/.test(renamed)) files++;
    const inMain = files <= 1;
    if (inMain && square) renamed = squaredUp(renamed);
    if (inMain && /^\s*0\s+(!KINEBRICK\b|\/\/\s*Kine[Bb]rick\b)/.test(renamed)) continue;
    out.push(renamed);
    if (inMain && !added && /^\s*0\s+!LICENSE\b/.test(renamed)) {
      out.push(...lines);
      added = true;
    }
  }
  if (lines.length && !added) throw new Error(`set ${set}: no "0 !LICENSE" line in its main file to put Kinebrick's lines after`);
  return out.join(eol);
}

// A placement whose rotation isn't one: a file may write a rotation with its cosines rounded
// to 1 (a train turned 15 degrees on a curve as "1 0 0.259 / 0 1 0 / -0.259 0 1"), which also
// stretches what it places, by 3% here, so that its parts' connections no longer meet and its
// drawn parts aren't where their connections are. Such a line is written again with the nearest
// rotation (by the polar decomposition, which keeps a mirror image mirrored), to 6 decimals. A
// placement that's a rotation but for the file's rounding (0.391 and 0.921, to three decimals)
// is left as it is, and so is a deliberate scale (a part drawn at 0.8 of its size, or a shape
// stretched to fit: a matrix further from a rotation than a cosine rounded to 1 takes it).
export function squaredUp(line: string): string {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== '1' || tokens.length < 15) return line;
  const m = tokens.slice(5, 14).map(Number);
  if (m.some((x) => !Number.isFinite(x))) return line;
  // Gram's matrix: the identity for a rotation.
  let off = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) off = Math.max(off, Math.abs(m[r] * m[c] + m[3 + r] * m[3 + c] + m[6 + r] * m[6 + c] - (r === c ? 1 : 0)));
  if (off < 1e-2 || off > 0.3) return line;
  const q = nearestRotation(m);
  if (!q) return line;
  const num = (x: number) => (Math.abs(x) < 5e-7 ? '0' : String(Number(x.toFixed(6))));
  return [...tokens.slice(0, 5), ...q.map(num), ...tokens.slice(14)].join(' ');
}

// The rotation nearest nine numbers in rows (the polar decomposition's, by Newton's iteration
// Q <- (Q + Q^-T) / 2), or null for numbers that flatten space.
function nearestRotation(m: number[]): number[] | null {
  let q = m.slice();
  for (let n = 0; n < 30; n++) {
    const [a, b, c, d, e, f, g, h, i] = q;
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (Math.abs(det) < 1e-9) return null;
    // The inverse transpose: the cofactors over the determinant.
    const it = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d].map((x) => x / det);
    const next = q.map((x, k) => (x + it[k]) / 2);
    const change = Math.max(...next.map((x, k) => Math.abs(x - q[k])));
    q = next;
    if (change < 1e-15) break;
  }
  return q;
}

// A placement whose turn is a rotation but for the file's rounding, with the nearest rotation in its
// place (by the polar decomposition, as squaredUp's); any other as it is. A file writes a turn with
// three decimals, which also stretches what it places, by up to 0.0005 of its length: links that make
// a parallelogram miss it by a hair, and nothing moves (the 42077 Rally Car's front suspension).
// Rounded: each two columns' product is off by no more than half a unit in the third decimal of each
// of their numbers can put it. Further off, the numbers are no rotation rounded, and making them one
// would move the submodel against its neighbours (the 42113 Osprey's right engine, one of whose numbers
// is a unit out: 0.12 LDU, and its rotor stood still).
const HALF_UNIT = 0.0005;
export function exactTurn(placement: Matrix4): Matrix4 {
  const e = placement.elements;
  const columns = [0, 4, 8].map((k) => [e[k], e[k + 1], e[k + 2]]);
  const size = (c: number[]) => c.reduce((sum, x) => sum + Math.abs(x), 0);
  let off = 0;
  for (let r = 0; r < 3; r++) for (let c = r; c < 3; c++) {
    const [p, q] = [columns[r], columns[c]];
    const miss = Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] - (r === c ? 1 : 0));
    if (miss > HALF_UNIT * (size(p) + size(q)) + 3 * HALF_UNIT * HALF_UNIT) return placement;
    off = Math.max(off, miss);
  }
  if (off < 1e-13) return placement;
  const q = nearestRotation([e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]]);
  return q ? new Matrix4().set(q[0], q[1], q[2], e[12], q[3], q[4], q[5], e[13], q[6], q[7], q[8], e[14], 0, 0, 0, 1) : placement;
}

// What `matrix` is short of `exact` (see PlacedPart.hair), if anything.
function hairOf(matrix: Matrix4, exact: Matrix4): { hair?: Matrix4 } {
  if (exact.elements.every((x, k) => Math.abs(x - matrix.elements[k]) < 1e-9) || Math.abs(matrix.determinant()) < 1e-9) return {};
  return { hair: matrix.clone().invert().multiply(exact) };
}

// Shapes a submodel draws directly, with lines of types 2 to 5, rather than with parts: a hose
// or a spring bent to fit, as CAD programs generate them. They have no connections, so they
// don't take part in the mechanism, but they're drawn.
export interface PlacedShape {
  submodel: string; // the submodel whose lines they are
  lines: string[]; // those lines, in the submodel's coordinates
  color: number;
  matrix: Matrix4; // submodel coordinates -> model coordinates
  nearPart: number; // a part placed by the same submodel line (it moves with that part), or else the part nearest where it's drawn; -1 only in a model with no parts
  path?: PlacedPath; // the path they're drawn along, if their submodel is a path's
  curve?: Vector3[]; // the line that path runs along in the file (see pathCurve), in model coordinates
}

// Every part in the model, with submodels flattened, in the order their lines come (a
// submodel's parts where the submodel's line is), and the shapes drawn without parts.
// `isPrimitive` says which referenced files are LDraw primitives (pieces of shape, such as a
// cylinder, rather than parts): a submodel that places them is drawing a shape, as CAD
// programs draw a string or a hose. Only the LDraw library knows for sure, so the caller says.
// `piecesOf` gives the lines of a part that's read as the parts it's made of (a 4x4 turntable,
// one LDraw file, is a base and a top that turns on it), or null for any other part.
// The line that marks a part's pieces as numbered after the model's other parts (role "pieces",
// see parseModel): the first piece takes the part's own place in the order, the rest come after
// the model's last part, so no part number another part, a function list or a test holds moves.
export const PIECES_AFTER = '0 !KINEBRICK PIECES AFTER';
// The same, but numbered after the pieces numbered after too (a valve's lever, decision 460): read
// so, a part newly read as its pieces moves no part number another part holds. Only the parts an
// erratum adds come after them (see ADDED).
export const PIECES_LAST = '0 !KINEBRICK PIECES LAST';
// The line after which the main model's lines are parts an erratum adds (see errata.ts): placed
// after every other part, the pieces numbered after or last and the hidden lines' parts included,
// so no part number another part holds moves (decision 746: placed before the pieces numbered last
// and the hidden lines, the 8110's crane shaft and left front joint moved its four valve levers).
// In a submodel it marks the lines added there: placed with each placement of the submodel, and
// numbered after those of the main model, in the order the submodels are placed.
export const ADDED = '0 !KINEBRICK ADDED';
// A line an erratum removes (see errata.ts) is commented out behind this, so a drawing program
// skips it, while the parts it placed keep their numbers here, marked removed.
export const REMOVED = '0 !KINEBRICK REMOVED';

// A line a drawing program hides ("0 MLCAD HIDE 1 …", or behind "0 GHOST 0"): hidden in the editor
// only, it places its part or submodel as any other line does (decision 600: the 8258 Crane Truck
// hides its eight wheels and twelve of its assemblies, its hook's and string's among them, and
// places them nowhere else). Its parts are numbered after every other part but those an erratum adds
// (see ADDED), so no part number another part holds moves. Three things stay out, as the editor's and not the model's:
//   - an LSynth constraint part (see LSYNTH_CONSTRAINT): a marker LSynth hides, which bends the
//     band, string or hose it draws (the 8273's 216 LS04s);
//   - a line inside a "0 SYNTH BEGIN … 0 SYNTH END" block: LSynth's input, the parts it draws a
//     band round (the 8245's target, its two 3713s and two 2736s);
//   - a double: a part placed where a part of the same name already is, turned the same way (the
//     8257's rubber treads, the 8848's 3673s).
const HIDDEN = /^\s*0\s+(?:GHOST\s+0\s+)?MLCAD\s+HIDE\s+(1\s.*)$/;
// LSynth's constraint parts (LS01 to LS09, LS100 and up: "LSynth Constraint Part"), as against
// the segments and cross sections it draws with (LS20 to LS99).
const LSYNTH_CONSTRAINT = /(^|[ /])ls(0\d|1\d\d)\.dat$/;

export function parseModel(
  text: string,
  isPrimitive: (name: string) => boolean = () => false,
  piecesOf: (name: string) => string[] | null = () => null,
): { parts: PlacedPart[]; shapes: PlacedShape[]; paths: PlacedPath[] } {
  const files = modelFiles(text);
  const submodels = new Map([...files].filter(([name, lines]) => name && !isPart(lines)));
  const referenced = (line: string) => normalizePartName(line.trim().split(/\s+/).slice(14).join(' '));
  const drawn = (line: string) => /^\s*[2-5]\s/.test(line) || (/^\s*1\s/.test(line) && isPrimitive(referenced(line)));
  const shapeLines = new Map([...submodels].map(([name, lines]) => [name, lines.filter(drawn)]));
  const parts: PlacedPart[] = [];
  // Where each placement stands with the turns on the way to it made exact (see PlacedPart.hair).
  const exactly = new Map<Matrix4, Matrix4>();
  // The pieces numbered after the model's other parts (see PIECES_AFTER), placed at the end.
  const after: { lines: string[]; matrix: Matrix4; color: number; submodel: string | undefined; depth: number; within: string[]; removed: boolean }[] = [];
  // Those numbered last (see PIECES_LAST).
  const last: typeof after = [];
  // The lines a drawing program hides (see HIDDEN), placed after all of these.
  const hidden: typeof after = [];
  // The lines an erratum adds to a submodel (see ADDED), for each time it is placed.
  const addedIn: typeof after = [];
  const shapes: PlacedShape[] = [];
  // Ropes their file draws nothing of (see UNDRAWN_ROPE).
  const undrawn: PlacedPath[] = [];
  // A path's caps (a cable's plugs, or the receiver it comes out of) are parts in their own
  // right, not links of it: by path, the parts its submodel names as caps.
  const capsOf = new Map<PlacedPath, Set<string>>();
  const curveOf = new Map<PlacedPath, Vector3[]>();
  // `pieces`: the lines are a part's pieces, which go in the submodel the part is in. `path`:
  // the lines are a path's (see PlacedPath). `within`: the submodels they're in, outermost first.
  const place = (lines: string[], placement: Matrix4, color: number, submodel: string | undefined, depth: number, pieces = false, path: PlacedPath | null = null, within: string[] = [], removed = false) => {
    if (depth > 64) throw new Error(`Submodels nested too deep (does one place itself?): ${submodel}`);
    const first = parts.length;
    const caps = (path && capsOf.get(path)) ?? new Set<string>();
    let synth = 0; // inside how many "0 SYNTH BEGIN" blocks
    for (const [at, line] of lines.entries()) {
      if (line.trim() === ADDED) {
        addedIn.push({ lines: lines.slice(at + 1), matrix: placement, color, submodel, depth, within, removed });
        break;
      }
      if (/^\s*0\s+SYNTH\s+BEGIN\b/.test(line)) synth++;
      else if (/^\s*0\s+SYNTH\s+END\b/.test(line)) synth = Math.max(0, synth - 1);
      const shown = HIDDEN.exec(line)?.[1];
      if (shown !== undefined) {
        if (!synth && !LSYNTH_CONSTRAINT.test(normalizePartName(shown.trim().split(/\s+/).slice(14).join(' ')))) hidden.push({ lines: [shown], matrix: placement, color, submodel, depth, within, removed });
        continue;
      }
      const cut = line.trim().startsWith(REMOVED) ? line.trim().slice(REMOVED.length) : null;
      const gone = removed || cut !== null;
      const tokens = (cut ?? line).trim().split(/\s+/);
      if (tokens[0] !== '1' || tokens.length < 15) continue;
      const [x, y, z, a, b, c, d, e, f, g, h, i] = tokens.slice(2, 14).map(Number);
      const own = new Matrix4().set(a, b, c, x, d, e, f, y, g, h, i, z, 0, 0, 0, 1);
      const matrix = placement.clone().multiply(own);
      const exact = (exactly.get(placement) ?? placement).clone().multiply(exactTurn(own));
      exactly.set(matrix, exact);
      const ownColor = Number(tokens[1]);
      const partColor = ownColor === INHERIT ? color : ownColor;
      const name = normalizePartName(tokens.slice(14).join(' '));
      if (isPrimitive(name)) continue; // drawn with the submodel's shapes
      const sub = submodels.get(name);
      const ownPieces = sub ? null : piecesOf(name);
      // A submodel inside a path's is more of the path: LDCad puts the links it gives a colour
      // of their own in a subpart (the 42131 Cat D11's tracks).
      const subPath = sub ? pathOf(sub, matrix) : null;
      if (subPath && !subPath.looped) curveOf.set(subPath, pathCurve(sub!).map((p) => p.applyMatrix4(matrix)));
      // Not a cap: a part the path itself is drawn with, one more bit of it at its end (the 42131's
      // function motors' cables, whose 2,611 segments all have the name of such a cap).
      if (subPath) capsOf.set(subPath, new Set(namedOn(sub!, 'PATH_CAP').filter((cap) => !namedOn(sub!, 'PATH_SKIN').includes(cap))));
      if (sub) {
        const placed = parts.length + shapes.length;
        place(sub, matrix, partColor, name, depth + 1, false, subPath ?? path, [...within, name], gone);
        if (subPath?.rope && !gone && parts.length + shapes.length === placed) undrawn.push({ ...subPath, radius: subPath.radius ?? UNDRAWN_ROPE });
      } else if (ownPieces && ownPieces.some((piece) => piece.trim() === PIECES_AFTER || piece.trim() === PIECES_LAST)) {
        const pieceLines = ownPieces.filter((piece) => /^\s*1\s/.test(piece));
        place(pieceLines.slice(0, 1), matrix, partColor, submodel, depth + 1, true, null, within, gone);
        (ownPieces.some((piece) => piece.trim() === PIECES_LAST) ? last : after).push({ lines: pieceLines.slice(1), matrix, color: partColor, submodel, depth: depth + 1, within, removed: gone });
      } else if (ownPieces) place(ownPieces, matrix, partColor, submodel, depth + 1, true, null, within, gone);
      else parts.push({ name, color: partColor, matrix, built: matrix.clone(), ...hairOf(matrix, exact), ...(submodel ? { submodel } : {}), ...(within.length ? { within } : {}), ...(path && !caps.has(name) ? { path } : {}), ...(gone ? { removed: true } : {}) });
    }
    const drawnHere = submodel && !pieces ? shapeLines.get(submodel)! : [];
    if (drawnHere.length) shapes.push({ submodel: submodel!, lines: drawnHere, color, matrix: placement, nearPart: parts.length > first ? first : -1, ...(path ? { path } : {}), ...(path && curveOf.get(path)?.length ? { curve: curveOf.get(path) } : {}) });
  };
  const main = [...files.values()][0] ?? [];
  const addedAt = main.findIndex((line) => line.trim() === ADDED);
  place(addedAt < 0 ? main : main.slice(0, addedAt), new Matrix4(), INHERIT, undefined, 0);
  for (let i = 0; i < after.length; i++) place(after[i].lines, after[i].matrix, after[i].color, after[i].submodel, after[i].depth, true, null, after[i].within, after[i].removed);
  for (let i = 0; i < last.length; i++) place(last[i].lines, last[i].matrix, last[i].color, last[i].submodel, last[i].depth, true, null, last[i].within, last[i].removed);
  // The hidden lines, each placed as its file places it (a hidden submodel's own hidden lines after).
  const shownFrom = parts.length;
  for (let i = 0; i < hidden.length; i++) {
    const h = hidden[i];
    place(h.lines, h.matrix, h.color, h.submodel, h.depth, false, null, h.within, h.removed);
  }
  // A double: a hidden line's part where a shown part of the same name is, turned the same way.
  if (parts.length > shownFrom) {
    const same = (a: Matrix4, b: Matrix4) => a.elements.every((x, k) => Math.abs(x - b.elements[k]) < (k >= 12 ? 0.5 : 0.01));
    const byName = new Map<string, PlacedPart[]>();
    for (const p of parts.slice(0, shownFrom)) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
    const kept = parts.slice(shownFrom).filter((p) => !(byName.get(p.name) ?? []).some((q) => same(p.matrix, q.matrix)));
    parts.length = shownFrom;
    parts.push(...kept);
  }
  // The parts an erratum adds (see ADDED), after every other part, the hidden lines' included, and
  // any pieces such a part is read as right after them: the main model's first, then each submodel's.
  if (addedAt >= 0) addedIn.unshift({ lines: main.slice(addedAt + 1), matrix: new Matrix4(), color: INHERIT, submodel: undefined, depth: 0, within: [], removed: false });
  for (let i = 0; i < addedIn.length; i++) {
    const a = addedIn[i];
    const [afterFrom, lastFrom] = [after.length, last.length];
    // (As pieces are placed: the submodel's own shapes are there from its first placing.)
    place(a.lines, a.matrix, a.color, a.submodel, a.depth, true, null, a.within, a.removed);
    for (const piece of [...after.slice(afterFrom), ...last.slice(lastFrom)]) place(piece.lines, piece.matrix, piece.color, piece.submodel, piece.depth, true, null, piece.within, piece.removed);
  }
  // A shape whose submodel places no part (a sticker sheet's stickers, drawn in a file of their
  // own) moves with the part nearest where it's drawn.
  for (const shape of shapes) {
    if (shape.nearPart >= 0 || parts.length === 0) continue;
    const at = new Vector3().setFromMatrixPosition(shape.matrix);
    let best = 0;
    let least = Infinity;
    parts.forEach((p, i) => {
      const d = new Vector3().setFromMatrixPosition(p.matrix).distanceTo(at);
      if (d < least) [least, best] = [d, i];
    });
    shape.nearPart = best;
  }
  lsynthPaths(parts);
  chainPaths(parts);
  treadPaths(parts);
  // Every path placed, whether drawn with parts (a chain's links) or shapes (a string's), or a rope drawn with nothing.
  const paths = [...new Set([...parts.flatMap((p) => (p.path ? [p.path] : [])), ...shapes.flatMap((s) => (s.path ? [s.path] : [])), ...undrawn])];
  return { parts, shapes, paths };
}

// Every part in the model (see parseModel).
export function parseLdr(text: string, isPrimitive?: (name: string) => boolean, piecesOf?: (name: string) => string[] | null): PlacedPart[] {
  return parseModel(text, isPrimitive, piecesOf).parts;
}

// A part as a type 1 line, as the model would have it if it had no submodels.
export function partLine(p: PlacedPart): string {
  const m = p.matrix.elements; // column by column
  const n = (v: number) => {
    const s = (Math.abs(v) < 1e-9 ? 0 : v).toFixed(6).replace(/\.?0+$/, '');
    return s === '-0' ? '0' : s;
  };
  const numbers = [m[12], m[13], m[14], m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  return `1 ${colourCode(p.color)} ${numbers.map(n).join(' ')} ${p.name}`;
}

// A colour code as a line writes it: a direct colour (an RGB value, LDraw's 0x2RRGGBB) in hex,
// the only form three's LDrawLoader knows. Written in decimal, as one line of the OMR's 8110
// Unimog has it (its axle p1365, 44278436: 0x2A3A2A4), the loader finds no colour of that code,
// and the part's conditional edges get no material at all (null): every frame that sees them
// throws, and nothing is drawn. Read back, both forms give the same number.
export function colourCode(color: number): string {
  return color >= 0x2000000 && color < 0x3000000 ? `0x${color.toString(16).toUpperCase()}` : String(color);
}
