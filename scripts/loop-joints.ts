// How far the joints of a chain, track or belt stand open, and when that is a fault. One measure for the gate's two halves:
// scripts/loops.ts lays every loop for one whole round, in Node, and the Play test and the sweep read them on the page
// (LOOPS_ON_PAGE below). Found wanted on 31 December 2026, when Erik saw the 42055's tracks come apart on the site.

import { Matrix4, Vector3 } from 'three';
import { linkKind, treadSegment } from '../src/ldr.ts';
import { loopRiders, type Rider } from './loop-riders.ts';

type Point = [number, number, number];
// A joint: the point `p` of link `a` is where the point `q` of link `b` is, each in its own link's coordinates. A link's number is
// its place in the loop's list.
export type LinkJoint = [a: number, p: Point, b: number, q: Point];

// A loop fails where a joint comes open by more than this over the widest as the model file has it, and where a part that a link
// carries (loop-riders.ts) comes off its place on it by more (LDU)...
export const OPEN = 3;
// ... and where a link stands further than this from its place in the file, as the model opens.
export const OFF_PLACE = 0.5;
// Loops that open further for a fault of their model file, each held at its own figure: `over` is how far over its widest in the
// file it comes, and it fails at more than KNOWN_MORE above that. Off this list the day an erratum mends the file.
export const KNOWN_MORE = 1;
export const KNOWN: Record<string, { over: number; why: string }> = {
  '42095-1': { over: 4.3, why: 'its file lacks a link in each track and doubles two' },
};

// A placement without its stretch: LDCad draws some tracks' links a fifth longer than they are (the 42055's crawlers), and a pin
// so stretched would stand 6 LDU past the next link's hole in every joint.
function unstretched(m: Matrix4): Matrix4 {
  const [x, y, z] = [new Vector3(), new Vector3(), new Vector3()];
  m.extractBasis(x, y, z);
  return new Matrix4().makeBasis(x.normalize(), y.normalize(), z.normalize()).setPosition(new Vector3().setFromMatrixPosition(m));
}
export const pointOn = (m: Matrix4, p: Point) => new Vector3(...p).applyMatrix4(unstretched(m));
const originOf = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

// Where the links themselves hold the next one, for a part that is in no list (the 42036's treads, the 8868's rubber cylinders):
// the middle one of the places, in each link's own coordinates, of the next link's origin. Of the two ways round the loop, the
// one in which the links agree best.
function heldAt(places: Matrix4[]): Point {
  const left = new Set(places.map((_, i) => i).slice(1));
  const order = [0];
  while (left.size) {
    const from = originOf(places[order[order.length - 1]]);
    const next = [...left].reduce((a, b) => (originOf(places[b]).distanceTo(from) < originOf(places[a]).distanceTo(from) ? b : a));
    order.push(next);
    left.delete(next);
  }
  const n = order.length;
  const ways = [1, -1].map((way) => {
    const held = order.map((i, k) => originOf(places[order[(k + way + n) % n]]).applyMatrix4(unstretched(places[i]).invert()));
    const point = new Vector3(median(held.map((p) => p.x)), median(held.map((p) => p.y)), median(held.map((p) => p.z)));
    return { point, spread: median(held.map((p) => p.distanceTo(point))) };
  });
  return ways[ways[1].spread < ways[0].spread ? 1 : 0].point.toArray() as Point;
}

// The joints of a loop's links as the model file has them: each link's pin with the nearest other link's hole, a rubber tread's
// segments end to end. They stay these all the way round. `open`: the loop doesn't close up (PlacedPath.ends), so its widest
// joint, the gap, is none.
export function jointsOf(names: string[], places: Matrix4[], open = false): LinkJoint[] {
  const nearest = (from: number, at: Vector3, points: (b: number) => Point[]) => {
    let best: [number, Point] | null = null;
    let least = Infinity;
    places.forEach((m, b) => {
      if (b === from) return;
      for (const q of points(b)) {
        const far = pointOn(m, q).distanceTo(at);
        if (far < least) [least, best] = [far, [b, q]];
      }
    });
    return best!;
  };
  const ends = names.map((name) => treadSegment(name)?.ends.map((e) => e.toArray() as Point) ?? null);
  const pin = (linkKind(names[0])?.pin.toArray() as Point | undefined) ?? (ends[0] ? null : heldAt(places));
  const joints = places.flatMap((m, a): LinkJoint[] =>
    (pin ? [pin] : ends[a]!).map((p) => {
      const [b, q] = nearest(a, pointOn(m, p), pin ? () => [[0, 0, 0]] : (i) => ends[i]!);
      return [a, p, b, q];
    }),
  );
  if (!open) return joints;
  const wide = openings(joints, places);
  return joints.filter((_, k) => k !== wide.indexOf(Math.max(...wide)));
}

// How far open each joint is with the links so placed.
export function openings(joints: LinkJoint[], places: Matrix4[]): number[] {
  return joints.map(([a, p, b, q]) => pointOn(places[a], p).distanceTo(pointOn(places[b], q)));
}
export const widestOf = (joints: LinkJoint[], places: Matrix4[]) => Math.max(...openings(joints, places));

// How many links' pins are at the same hole as another's: links missing or doubled in the file. 0 in a whole loop.
export const shared = (joints: LinkJoint[]) => joints.length - new Set(joints.map(([, , b, q]) => `${b} ${q}`)).size;

// How a loop stood while it was watched. `widest`: its widest joint, `standing`: that in the model file, null where there is no
// path to lay it on. On the page also `off`, how far a link stood from its place in the file as the model opened; `rim`, how
// far one of its wheels has turned at its rim against its mount, and `went`, how far the furthest link went meanwhile; and
// `rider`, the part that came furthest off its place on the link that carries it.
export interface LoopSeen {
  standing: number;
  widest: number | null;
  pitch: number;
  off?: number;
  rim?: number;
  went?: number;
  rider?: { part: number; link: number; off: number };
}

// Why a loop fails, each ground in words, or [] where it holds together.
export function loopFaults(set: string, seen: LoopSeen): string[] {
  const { standing, widest, pitch, off = 0, rim = 0, went = 0, rider } = seen;
  const faults: string[] = [];
  const known = KNOWN[set];
  const most = standing + (known ? known.over + KNOWN_MORE : OPEN);
  if (widest === null) faults.push('it has no path');
  else if (widest > most) faults.push(`a joint comes open by ${widest.toFixed(1)} LDU, ${standing.toFixed(1)} in the model file${known ? `, held at ${known.over} over that: ${known.why}` : ''}`);
  if (rim > pitch && went < pitch / 2) faults.push(`its wheel turned ${rim.toFixed(0)} LDU at the rim and its links went ${went.toFixed(1)}`);
  if (off > OFF_PLACE) faults.push(`a link stands ${off.toFixed(1)} LDU off its place in the file as the model opens`);
  if (rider && rider.off > OPEN) faults.push(`p${rider.part} comes ${rider.off.toFixed(1)} LDU off its place on the link p${rider.link}`);
  return faults;
}

// The page's half, run in the page once (page.evaluate): window.kbLoops.
// - begin(loops): what to read, as loopsToRead gives it; true once it is there.
// - read(): every loop as it is drawn now, all its links from one moment. It keeps the widest joint so far, and how far the links
//   and the wheels have gone since the mechanism was last read afresh, where a loop's travel begins at 0 again.
// - start(ms): forgets what it has seen and reads every so many ms from now on; stop() ends that and gives seen().
// - seen(): what has been read: LoopSeen by loop, and its travel so far.
// Links and wheels are taken against the body that carries the loop (the mount of its first wheel): the whole model settles on
// the ground and its springs, and rolls. `off` is read by begin alone.
export const LOOPS_ON_PAGE = `(() => {
  const point = (e, [x, y, z]) => {
    const at = [e[12], e[13], e[14]];
    [x, y, z].forEach((v, c) => { if (v) { const n = Math.hypot(e[4 * c], e[4 * c + 1], e[4 * c + 2]); for (let k = 0; k < 3; k++) at[k] += (v * e[4 * c + k]) / n; } });
    return at;
  };
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const origin = (m) => [m.elements[12], m.elements[13], m.elements[14]];
  const all = (window.kbLoops = { loops: [] });
  // Where the links are, seen from the body that carries the loop, and its number in the mechanism as read now.
  const now = (loop, places) => {
    const k = window.kinebrick, mech = k.mech.loops.find((l) => l.links[0] === loop.links[0]);
    const carrier = mech && mech.wheels.length ? k.mech.bodies[mech.wheels[0].mount].parts.find((p) => !loop.links.includes(p)) : undefined;
    if (carrier === undefined) return { mech, at: loop.links.map((p) => origin(places[p])) };
    const back = places[carrier].clone().invert();
    return { mech, at: loop.links.map((p) => origin(back.clone().multiply(places[p]))) };
  };
  const afresh = (loop) => {
    const k = window.kinebrick, { mech, at } = now(loop, k.drawn());
    loop.mech = k.mech; loop.from = at; loop.turned = mech ? mech.wheels.map((w) => k.kin.jointAngles[w.joint]) : []; loop.part = 0;
    loop.along = mech ? k.kin.loopTravel(k.mech.loops.indexOf(mech)) : 0;
  };
  all.begin = (loops) => {
    const k = window.kinebrick, drawn = k.drawn(), file = k.parts.map((p) => p.matrix);
    all.loops = loops.map((loop) => ({ ...loop, widest: 0, rim: 0, went: 0, travel: 0, readings: 0, rider: undefined, off: Math.max(...((a, b) => a.map((p, i) => far(p, b[i])))(now(loop, drawn).at, now(loop, file).at)) }));
    all.loops.forEach(afresh);
    all.read();
  };
  all.read = () => {
    const k = window.kinebrick, drawn = k.drawn();
    for (const loop of all.loops) {
      if (loop.mech !== k.mech) { afresh(loop); loop.along = 0; }
      const { mech, at } = now(loop, drawn), places = loop.links.map((p) => drawn[p].elements);
      let widest = 0;
      for (const [a, p, b, q] of loop.joints) widest = Math.max(widest, far(point(places[a], p), point(places[b], q)));
      for (const [part, link, held] of loop.riders || []) {
        const off = far(point(drawn[link].elements, held), origin(drawn[part]));
        if (off > (loop.rider ? loop.rider.off : 0)) loop.rider = { part, link, off };
      }
      loop.now = widest; loop.widest = Math.max(loop.widest, widest); loop.readings++;
      if (!mech) continue;
      const went = Math.max(...at.map((p, i) => far(p, loop.from[i])));
      const rim = Math.max(0, ...mech.wheels.map((w, i) => Math.abs(k.kin.jointAngles[w.joint] - loop.turned[i]) * mech.path.points[w.point].radius));
      // The two belong together: the furthest that the links went in the stretch in which the wheel turned furthest.
      loop.part = Math.max(loop.part, went);
      if (rim >= loop.rim) [loop.rim, loop.went] = [rim, loop.part];
      // The way out and the way back both count: a row that turns about at an end is not one that stood still.
      const along = k.kin.loopTravel(k.mech.loops.indexOf(mech));
      loop.travel += Math.abs(along - loop.along); loop.along = along;
    }
  };
  all.start = (ms) => {
    all.stop();
    for (const loop of all.loops) { Object.assign(loop, { widest: 0, rim: 0, went: 0, travel: 0, readings: 0, rider: undefined }); afresh(loop); }
    all.timer = setInterval(all.read, ms);
  };
  all.stop = () => {
    if (all.timer) { clearInterval(all.timer); all.read(); }
    all.timer = null;
    return all.seen();
  };
  all.seen = () => all.loops.map(({ loop, standing, pitch, widest, now, off, rim, went, travel, readings, rider }) => ({ loop, standing, pitch, widest, now, off, rim, went, travel, readings, ...(rider ? { rider } : {}) }));
})()`;

// A loop as a stroke or a row moved it, for the function's record. `loop`: which, in words ("the loop of 66 links from p2772").
export interface LoopMoved {
  loop: string;
  standing: number;
  widest: number;
  travel: number; // LDU along its path, out and back together
  readings: number;
  carried?: number; // how far the furthest of the parts that its links carry came off its place, in LDU
  faults?: string[];
  tornBy?: number; // in a play after another row: that row, whose own plays fail by this loop already
}
// Those of the loops read that it moved, half a link at least, by their links or their wheels; and any whose joints came open.
export function movedLoops(set: string, loops: LoopToRead[], seen: (Required<Omit<LoopSeen, 'rider'>> & Pick<LoopSeen, 'rider'> & { loop: number; widest: number; travel: number; readings: number })[]): LoopMoved[] {
  const round = (v: number) => Math.round(v * 100) / 100;
  return loops.flatMap((l): LoopMoved[] => {
    const s = seen.find((x) => x.loop === l.loop);
    if (!s) return [];
    const moved = Math.max(s.went, s.rim, s.travel) >= l.pitch / 2;
    const faults = loopFaults(set, moved ? s : { ...s, off: 0 });
    if (!moved && !faults.length) return [];
    return [{ loop: `the loop of ${l.links.length} links from p${l.links[0]}`, standing: round(l.standing), widest: round(s.widest), travel: round(s.travel), readings: s.readings, ...(l.riders ? { carried: round(s.rider?.off ?? 0) } : {}), ...(faults.length ? { faults } : {}) }];
  });
}

// The loops of a play after another row: one that the earlier row's own plays tore is that row's failure, not this one's too.
export const ofThisRow = (loops: LoopMoved[], earlier: number, its: LoopMoved[]) => loops.map((l) => {
  if (!l.faults || !its.some((x) => x.loop === l.loop && x.faults)) return l;
  const { faults: _, ...rest } = l;
  return { ...rest, tornBy: earlier };
});
// What is wrong with the loops that moved, in words, each once.
export const loopWords = (loops: LoopMoved[]) => [...new Set(loops.flatMap((l) => (l.faults ? [`${l.loop}: ${l.faults.join('; ')}`] : [])))];

// What the page is to read of its loops: from the parts' names and their places in the file (kinebrick.parts), and the loops as
// read. Bands drawn without parts of their own have no joints and are left out.
export interface LoopToRead {
  loop: number;
  links: number[];
  joints: LinkJoint[];
  standing: number;
  pitch: number;
  riders?: [part: number, link: number, held: Point][]; // the parts its links carry, each at a point of its link
}
export const heldOn = ({ part, link }: Rider, places: Matrix4[]) => originOf(places[part]).applyMatrix4(unstretched(places[link]).invert()).toArray() as Point;
export function loopToRead(loop: number, links: number[], names: string[], places: Matrix4[], open: boolean): LoopToRead {
  const joints = jointsOf(names, places, open);
  // From a link's hole to its pin; a tread's segment, from one end to the other.
  const ends = treadSegment(names[0])?.ends;
  const pitch = ends ? ends[0].distanceTo(ends[1]) : new Vector3(...joints[0][1]).length();
  return { loop, links, joints, standing: widestOf(joints, places), pitch };
}
// The same, asked of an open page, with the parts that the links carry, read from the model's `file`.
export async function loopsToRead(page: { evaluate(script: string): Promise<unknown> }, file: string): Promise<LoopToRead[]> {
  const loops = (await page.evaluate(
    `window.kinebrick.mech.loops.map((l, loop) => ({ loop, links: l.links, open: !!l.path.ends, names: l.links.map((p) => window.kinebrick.parts[p].name), places: l.links.map((p) => [...window.kinebrick.parts[p].matrix.elements]), circles: l.path.points.map(({ center, axis }) => [center.toArray(), axis.toArray()]) })).filter((l) => l.links.length > 2)`,
  )) as { loop: number; links: number[]; open: boolean; names: string[]; places: number[][]; circles: [Point, Point][] }[];
  if (!loops.length) return [];
  const { riders, places } = loopRiders(file, loops.map(({ links, circles }) => ({ links, circles: circles.map(([center, axis]) => ({ center: new Vector3(...center), axis: new Vector3(...axis) })) })));
  return loops.map((l, i) => ({
    ...loopToRead(l.loop, l.links, l.names, l.places.map((e) => new Matrix4().fromArray(e)), l.open),
    ...(riders[i].length ? { riders: riders[i].map((r): [number, number, Point] => [r.part, r.link, heldOn(r, places)]) } : {}),
  }));
}
