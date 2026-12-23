// Train track as a path: each piece of track gives its centre lines, the pieces' ends are
// joined into a graph, and a train's wheelsets follow it, each keeping to the line it is on.
// A switch has two lines that share one end, and its state picks which of them a train takes
// from that end. A crossing has two lines that cross, and a train keeps to the one it is on.
//
// The 9V track and the plastic track after it (6 studs wide, for RC and Power Functions) share
// one geometry: a straight is 16 studs long, a curve is a sixteenth of a circle of 40 studs
// radius, a switch is 32 studs long with its branch ending 16 studs to the side after one more
// curve, and a crossing is 16 studs each way.

import { Matrix4, Vector3 } from 'three';
import { ALIGN_TOLERANCE } from './inference/shared.ts';
import type { Joint, Mechanism, Rail, Rider, Tread } from './mechanism.ts';

const UP = new Vector3(0, -1, 0);
// The rail heads' height in a 9V piece, above the sleepers' base (LDraw y, which points down).
// The older 4.5V and 12V track has the same geometry, its rails drawn with their heads at the
// piece's origin.
export const HEAD = -16;
// How close two pieces' ends must come to join (LDU): half a stud, since a layout's pieces are
// laid by hand and an oval may not quite close.
const JOIN = 10;
// A wheelset found this far (LDU) from the line it was on has jumped (the model was reset), and
// takes the nearest line afresh.
const JUMP = 40;
// The 9V curve's radius, and the angle each curve turns.
const RADIUS = 800;
const CURVE = Math.PI / 8;

// A piece of centre line in a part's own coordinates, as [x, z] at the rail heads: straight from
// `from` to `to`, or an arc that also passes through `mid`. A straight that climbs or falls (a
// monorail ramp's) has `y`: how far above or below the rail heads (LDraw y) it starts and ends.
interface Segment {
  from: [number, number];
  to: [number, number];
  mid?: [number, number];
  y?: [number, number];
}

// A kind of track piece: its centre lines, each a run of segments from one end to the other.
// For a switch, the first line is the straight one and the second the branch, both starting at
// the same end; its state is 0 for straight and 1 for the branch, as the part's file draws it.
export interface PieceShape {
  system: string;
  head: number; // the rail heads' height in the part (LDraw y)
  kind: 'straight' | 'curve' | 'switch' | 'crossing';
  lines: Segment[][];
  state?: number;
  stop?: boolean; // a monorail's stop/go piece (see Track.stops)
}

// An arc of the 9V curve's circle in one segment: from `start`, heading `heading` (the direction
// (cos, -sin) in x and z), turning `angle` (towards -z for a positive angle at heading 0).
function arc(start: [number, number], heading: number, angle: number, radius = RADIUS): Segment {
  const turn = Math.sign(angle);
  // The circle's centre is to the side the arc turns to.
  const cx = start[0] - Math.sin(heading) * radius * turn;
  const cz = start[1] - Math.cos(heading) * radius * turn;
  const at = (h: number): [number, number] => [cx + Math.sin(h) * radius * turn, cz + Math.cos(h) * radius * turn];
  return { from: at(heading), mid: at(heading + angle / 2), to: at(heading + angle) };
}

// A smooth line from one end to another in two arcs (a biarc), each end with its heading: for a
// switch's branch, whose exact shape matters less than where it ends and which way it heads.
function biarc(p0: [number, number], h0: number, p1: [number, number], h1: number): Segment[] {
  const t0 = [Math.cos(h0), -Math.sin(h0)];
  const t1 = [Math.cos(h1), -Math.sin(h1)];
  const v = [p1[0] - p0[0], p1[1] - p0[1]];
  const t = [t0[0] + t1[0], t0[1] + t1[1]];
  const vt = v[0] * t[0] + v[1] * t[1];
  const vv = v[0] * v[0] + v[1] * v[1];
  const k = 2 * (1 - (t0[0] * t1[0] + t0[1] * t1[1]));
  const d = (-vt + Math.sqrt(vt * vt + k * vv)) / k;
  const m: [number, number] = [(p0[0] + d * t0[0] + p1[0] - d * t1[0]) / 2, (p0[1] + d * t0[1] + p1[1] - d * t1[1]) / 2];
  return [arcTo(p0, t0, m), arcTo(m, [-t1[0], -t1[1]], p1, true)];
}

// The arc that leaves `p` along `t` and reaches `q`; with `back`, the arc that arrives at `q`
// along -t (its tangent at q is t reversed), given from p to q.
function arcTo(p: [number, number], t: number[], q: [number, number], back = false): Segment {
  const [a, b] = back ? [q, p] : [p, q];
  const n = [-t[1], t[0]];
  const d = [b[0] - a[0], b[1] - a[1]];
  const r = (d[0] * d[0] + d[1] * d[1]) / (2 * (n[0] * d[0] + n[1] * d[1]));
  const c = [a[0] + n[0] * r, a[1] + n[1] * r];
  // The arc's middle: halfway round from a to b, on the side the arc runs.
  const half = [(a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1]];
  const len = Math.hypot(half[0], half[1]);
  const mid: [number, number] = [c[0] + (half[0] / len) * Math.abs(r), c[1] + (half[1] / len) * Math.abs(r)];
  return { from: p, mid, to: q };
}

const straight = (length: number): Segment => ({ from: [-length / 2, 0], to: [length / 2, 0] });
const curve = (): Segment => arc([-RADIUS * Math.sin(CURVE / 2), RADIUS * Math.cos(CURVE / 2) - RADIUS], -CURVE / 2, CURVE);
// A 9V switch's lines: straight from (-320, 0) to (320, 0), and the branch to its end 16 studs
// to the side after one more curve (z negative for a right switch, as LDraw draws it).
const switchLines = (side: number): Segment[][] => [[straight(640)], biarc([-320, 0], 0, [333.853, -259.104 * side], CURVE * side)];

// The monorail's pieces: a beam whose wheels run on its top at its origin's height, its curves
// all of one radius (28 studs), 45 or 90 degrees.
const MONORAIL_RADIUS = 560;
// A monorail point's lines: straight from (-320, 0) to (320, 0), and the branch, curving 45
// degrees off it from the same end (to +z for a left point, -z for a right one).
const monorailPoint = (side: number): Segment[][] => [[straight(640)], [arc([-320, 0], 0, (-side * Math.PI) / 4, MONORAIL_RADIUS)]];
// A monorail ramp section: 640 long, climbing (`rise` negative, LDraw y up) or falling 120 LDU,
// level at its start and steepest at its end (as a parabola, which it is to within 1 LDU), in 32
// straight steps (short, so that the slope changes little from one to the next, as a wheelset
// rolls across; see project for how the slope is smoothed across them).
function monorailRamp(rise: number): Segment[] {
  const height = (x: number) => (rise * x * x) / (640 * 640);
  return Array.from({ length: 32 }, (_, i): Segment => ({ from: [i * 20, 0], to: [(i + 1) * 20, 0], y: [height(i * 20), height((i + 1) * 20)] }));
}

// Every kind of track piece Kinebrick knows, by part name (without .dat).
const SHAPES: Record<string, () => Omit<PieceShape, 'system' | 'head'>> = {
  straight: () => ({ kind: 'straight', lines: [[straight(320)]] }),
  curve: () => ({ kind: 'curve', lines: [[curve()]] }),
  quarter: () => ({ kind: 'curve', lines: [[arc([0, 0], 0, Math.PI / 2)]] }),
  right: () => ({ kind: 'switch', lines: switchLines(1) }),
  left: () => ({ kind: 'switch', lines: switchLines(-1) }),
  crossing: () => ({ kind: 'crossing', lines: [[straight(320)], [{ from: [0, -160], to: [0, 160] }]] }),
  'monorail short': () => ({ kind: 'straight', lines: [[straight(160)]] }),
  'monorail long': () => ({ kind: 'straight', lines: [[straight(640)]] }),
  'monorail stop': () => ({ kind: 'straight', lines: [[straight(320)]] }),
  'monorail quarter': () => ({ kind: 'curve', lines: [[arc([160, -400], -Math.PI / 2, -Math.PI / 2, MONORAIL_RADIUS)]] }),
  'monorail short right': () => ({ kind: 'curve', lines: [[arc([0, 0], -Math.PI / 4, Math.PI / 4, MONORAIL_RADIUS)]] }),
  'monorail short left': () => ({ kind: 'curve', lines: [[arc([0, 0], Math.PI / 4, -Math.PI / 4, MONORAIL_RADIUS)]] }),
  'monorail right point': () => ({ kind: 'switch', lines: monorailPoint(-1) }),
  'monorail left point': () => ({ kind: 'switch', lines: monorailPoint(1) }),
  'monorail ramp up': () => ({ kind: 'straight', lines: [monorailRamp(-120)] }),
  'monorail ramp down': () => ({ kind: 'straight', lines: [monorailRamp(120)] }),
};
const PIECES: Record<string, [string, string, number?]> = {
  '74746': ['9V', 'straight'],
  '2865': ['9V', 'straight'],
  '74747': ['9V', 'curve'],
  '2867': ['9V', 'curve'],
  '74747c04': ['9V', 'quarter'],
  '75541-f1': ['9V', 'right', 0],
  '75541-f2': ['9V', 'right', 1],
  '75541c01-f1': ['9V', 'right', 0],
  '75541c01-f2': ['9V', 'right', 1],
  '2859c00': ['9V', 'right', 0],
  '2859': ['9V', 'right', 0],
  '75542-f1': ['9V', 'left', 0],
  '75542-f2': ['9V', 'left', 1],
  '75542c01-f1': ['9V', 'left', 0],
  '75542c01-f2': ['9V', 'left', 1],
  '2861c00': ['9V', 'left', 0],
  '2861': ['9V', 'left', 0],
  '32087': ['9V', 'crossing'],
  '53401': ['plastic', 'straight'],
  '53400': ['plastic', 'curve'],
  '53400c04': ['plastic', 'quarter'],
  // 4.5V and 12V: straights and curves, whole (a piece's rails and sleepers in one part), or a
  // single rail of one (see railPieces).
  '3228ac01': ['4.5V', 'straight'],
  '3228ac02': ['4.5V', 'straight'],
  '3228bc01': ['4.5V', 'straight'],
  '3228bc02': ['4.5V', 'straight'],
  '304c03': ['4.5V', 'straight'],
  '304c04': ['4.5V', 'straight'],
  '304c07': ['4.5V', 'straight'],
  '304c08': ['4.5V', 'straight'],
  '813c02-f1': ['4.5V', 'straight'],
  '813c02-f2': ['4.5V', 'straight'],
  '3229ac01': ['4.5V', 'curve'],
  '3229bc01': ['4.5V', 'curve'],
  '3229ac04': ['4.5V', 'quarter'],
  '3229bc04': ['4.5V', 'quarter'],
  '861c01': ['12V', 'straight'],
  '861c02': ['12V', 'straight'],
  '3240ac01': ['12V', 'straight'],
  '3240ac02': ['12V', 'straight'],
  '3240bc01': ['12V', 'straight'],
  '3240bc02': ['12V', 'straight'],
  '862ac01': ['12V', 'straight'],
  '862ac02': ['12V', 'straight'],
  '813c03-f1': ['12V', 'straight'],
  '813c03-f2': ['12V', 'straight'],
  '866c01': ['12V', 'curve'],
  '3241ac01': ['12V', 'curve'],
  '866c04': ['12V', 'quarter'],
  '3241ac04': ['12V', 'quarter'],
  // The monorail: straights (and the stop/go switch's), curves, points and ramps (a ramp's lower
  // section climbs from its start, its upper section falls from its start, as placed in a set).
  '2670': ['monorail', 'monorail short'],
  '2671': ['monorail', 'monorail long'],
  '74013': ['monorail', 'monorail stop'],
  '2774c01': ['monorail', 'monorail stop'],
  '2672': ['monorail', 'monorail quarter'],
  '2891': ['monorail', 'monorail short right'],
  '2892': ['monorail', 'monorail short left'],
  '74780-f1': ['monorail', 'monorail right point', 0],
  '74780-f2': ['monorail', 'monorail right point', 1],
  '74781-f1': ['monorail', 'monorail left point', 0],
  '74781-f2': ['monorail', 'monorail left point', 1],
  '2677': ['monorail', 'monorail ramp up'],
  '2678': ['monorail', 'monorail ramp down'],
};

// The single rails of 4.5V and 12V track, as some sets build it: a straight rail (3228), or a
// curve's outer (3229) or inner (3230) rail. Each lies 50 LDU to one side of its piece's centre
// line: a curve's outer rail to +z, its inner to -z; a straight's either way.
const RAILS: Record<string, 'straight' | 'outer' | 'inner'> = {
  '3228a': 'straight',
  '3228b': 'straight',
  '3228c': 'straight',
  '3229a': 'outer',
  '3229b': 'outer',
  '3230a': 'inner',
  '3230b': 'inner',
};
const railKind = (name: string) => RAILS[name.toLowerCase().replace(/\.dat$/, '').replace(/^.*[\\/]/, '')];

// The pieces that single rails make (see RAILS), as whole pieces (3228bc01, 3229bc01) placed
// where they'd be, each with one of its rails' parts: two straight rails side by side, 100 LDU
// apart, make a straight; a curve's rail makes its curve (the curve's other rail makes the same
// one again, and only one is kept).
export function railPieces(parts: { name: string; matrix: Matrix4 }[]): { part: number; name: string; matrix: Matrix4 }[] {
  const pieces: { part: number; name: string; matrix: Matrix4 }[] = [];
  const at = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
  const taken = new Set<number>();
  parts.forEach((p, i) => {
    const kind = railKind(p.name);
    if (!kind || taken.has(i)) return;
    if (kind === 'straight') {
      // Its partner: a straight rail 100 LDU along its z, either way, lying the same way.
      for (const side of [1, -1]) {
        const other = new Vector3(0, 0, 100 * side).applyMatrix4(p.matrix);
        const j = parts.findIndex((q, k) => k !== i && !taken.has(k) && railKind(q.name) === 'straight' && at(q.matrix).distanceTo(other) < 4);
        if (j < 0) continue;
        taken.add(i).add(j);
        pieces.push({ part: i, name: '3228bc01.dat', matrix: p.matrix.clone().multiply(new Matrix4().makeTranslation(0, 0, 50 * side)) });
        return;
      }
    } else {
      const matrix = p.matrix.clone().multiply(new Matrix4().makeTranslation(0, 0, kind === 'outer' ? -50 : 50));
      if (pieces.some((q) => at(q.matrix).distanceTo(at(matrix)) < 4 && q.name === '3229bc01.dat')) return;
      pieces.push({ part: i, name: '3229bc01.dat', matrix });
    }
  });
  return pieces;
}

// A part's shape as track, or null if it isn't track Kinebrick knows.
// A system's own straight piece (the first the pieces list has), for what is the same on every
// piece of it: its rails' section (see train-play.ts), where a layout has no straight piece.
export function straightPiece(system: string): string | null {
  for (const [key, [sys, shape]] of Object.entries(PIECES)) if (sys === system && shape === 'straight') return `${key}.dat`;
  return null;
}

export function trackPiece(name: string): PieceShape | null {
  const key = name.toLowerCase().replace(/\.dat$/, '').replace(/^.*[\\/]/, '');
  const known = PIECES[key];
  if (!known) return null;
  const [system, shape, state] = known;
  return { system, head: system === '9V' || system === 'plastic' ? HEAD : 0, ...SHAPES[shape](), ...(state !== undefined ? { state } : {}), ...(shape === 'monorail stop' ? { stop: true } : {}) };
}

// ---------------------------------------------------------------------------
// The track as a graph

// A centre line placed in the model: its rails (straights and arcs, see Rail) end to end, how
// long each is, and its two ends.
export interface TrackLine {
  part: number;
  rails: Rail[];
  lengths: number[];
  length: number;
  ends: { point: Vector3; out: Vector3 }[]; // its start and end, each with the way out of the line there (level)
}

// One end of a line: the line, and 0 for its start or 1 for its end.
type End = [number, number];

// A switch: its part, its two lines (straight and branch, sharing their starts), and its state
// (0 straight, 1 branch).
export interface TrackSwitch {
  part: number;
  lines: [number, number];
  state: number;
}

// Where a wheelset is on the track: the line, and how far along it.
interface Place {
  line: number;
  s: number;
}

// A monorail stop/go piece's lever, where the 74013 places its lever assembly (2772c02, moved to
// 2772-f2): "1 16 -80 0 0 1 0 0 0 1 0 0 0 1 2772c02.dat", 80 LDU from the piece's middle along it.
export const STOP_LEVER = new Vector3(-80, 0, 0);

export class Track {
  lines: TrackLine[] = [];
  switches: TrackSwitch[] = [];
  // Called when a wheelset sets a switch by running through it from a branch (see trail): the
  // viewer draws its blades and marks again.
  static onSwitched: ((part: number) => void) | null = null;
  // A monorail's stop/go pieces (74013): each one's part and line, and whether its lever is set
  // to stop, which switches a train's motor off as its slide meets the motor (set to go, a train
  // runs through, as the file draws it). A click sets it the other way (see flipSwitch).
  stops: { part: number; line: number; stop: boolean }[] = [];
  // For each line's start and end, the ends of other pieces' lines it meets.
  links: End[][][] = [];
  // Where each wheelset was last found, by its key (see near).
  places = new Map<number, Place>();

  // Every rail of every line: the track's centreline piece by piece (see Rail).
  rails(): Rail[] {
    return this.lines.flatMap((l) => l.rails);
  }

  // The rail heads' height (LDraw y), where most of the track is.
  head(): number {
    const ys = this.lines.map((l) => l.rails[0].from.y).sort((a, b) => a - b);
    return ys[Math.floor(ys.length / 2)];
  }

  // The stop/go piece set to stop that a monorail's motor has come to, or null. Come to it: its
  // lever (STOP_LEVER, in the piece) lies under the motor, as `under` says (the caller's test, of
  // the lever's place against the motor's own extent along and across the track, from its shape,
  // where it is now). The motor's switch, which the lever's slide pushes, isn't drawn (the 2684
  // has no part for it, and as drawn the slide passes several LDU below the motor's underside), so
  // the motor standing over the lever stands in for it (decision 488).
  stopReached(under: (part: number, lever: Vector3) => boolean): number | null {
    for (const stop of this.stops) if (stop.stop && under(stop.part, STOP_LEVER)) return stop.part;
    return null;
  }

  // The switch whose part this is, or undefined.
  switchOf(part: number): TrackSwitch | undefined {
    return this.switches.find((s) => s.part === part);
  }

  // Flips a switch to its other state: a train taking it from its shared end then goes the
  // other way. A wheelset already on one of its lines stays on it.
  flip(part: number) {
    const s = this.switchOf(part);
    if (s) s.state = 1 - s.state;
  }

  // Where along a line a point is nearest, measured level, with the line's direction there, as
  // `s` beyond the line's ends if the point lies past them (along the end's tangent).
  // (Past its ends only if `open`: else the nearest point is on the line itself.)
  private project(line: number, point: Vector3, frame: Matrix4, open = true) {
    const l = this.lines[line];
    let best = { s: 0, q: new Vector3(), t: new Vector3(), curvature: 0, rise: 0, share: 0, distance: Infinity };
    let before = 0;
    let at = 0;
    let share = 0;
    for (let i = 0; i < l.rails.length; i++) {
      const found = onRail(l.rails[i], point, frame, open && i === 0, open && i === l.rails.length - 1);
      const off = new Vector3().subVectors(point, found.q);
      off.addScaledVector(UP, -off.dot(UP));
      const distance = off.length();
      if (distance < best.distance - 1e-9) [best, at, share] = [{ ...found, s: before + found.s, distance }, i, found.share];
      before += l.lengths[i];
    }
    // On a ramp's steps, the slope changes smoothly from step to step, as on the ramp itself: at
    // each end of a step, halfway between its slope and the next one's, and in between, in
    // proportion. (A wheel's height on a slope depends on the slope: see railLift.)
    const rise = (i: number) => (i >= 0 && i < l.rails.length ? onRail(l.rails[i], point, frame, false, false).rise : null);
    if (best.rise !== 0) {
      const start = (best.rise + (rise(at - 1) ?? best.rise)) / 2;
      const end = (best.rise + (rise(at + 1) ?? best.rise)) / 2;
      best.rise = start + (end - start) * share;
    }
    return best;
  }

  // The point at `s` along a line (on the rail heads), and the direction along it there.
  pointAt(line: number, s: number): { point: Vector3; t: Vector3 } {
    const l = this.lines[line];
    let left = Math.max(0, Math.min(l.length, s));
    for (let i = 0; i < l.rails.length; i++) {
      const rail = l.rails[i];
      if (left > l.lengths[i] && i < l.rails.length - 1) {
        left -= l.lengths[i];
        continue;
      }
      if (rail.center === undefined) {
        const t = new Vector3().subVectors(rail.to, rail.from).normalize();
        return { point: rail.from.clone().addScaledVector(t, left), t };
      }
      const a = new Vector3().subVectors(rail.from, rail.center);
      const b = new Vector3().subVectors(rail.to, rail.center);
      const turn = Math.sign(new Vector3().crossVectors(a, b).dot(UP)) || 1;
      const radial = a.clone().applyAxisAngle(UP, (turn * left) / rail.radius!);
      const t = new Vector3().crossVectors(UP, radial).multiplyScalar(turn).normalize();
      return { point: rail.center.clone().add(radial), t };
    }
    return { point: l.ends[0].point.clone(), t: l.ends[0].out.clone().negate() };
  }

  // Goes `distance` along the track from `s` along a line, forwards (along the line) or back if
  // `distance` is negative, on through the lines that meet its ends (taking each switch the way
  // its state picks). Where it ends up: the line, how far along it, and which way along it is
  // still forwards (1 or -1). Stops at a buffer, `short` of the distance by what it couldn't go.
  walk(line: number, s: number, distance: number): { line: number; s: number; dir: number; short: number } {
    let dir = Math.sign(distance) || 1;
    let left = Math.abs(distance);
    for (let hop = 0; hop < 1000; hop++) {
      const length = this.lines[line].length;
      const room = dir > 0 ? length - s : s;
      if (left <= room) return { line, s: s + dir * left, dir, short: 0 };
      const next = this.beyond(line, dir > 0 ? 1 : 0);
      if (!next) return { line, s: dir > 0 ? length : 0, dir, short: left - room };
      left -= room;
      line = next[0];
      // Entering a line at its start goes along it; at its end, back along it.
      dir = next[1] === 0 ? 1 : -1;
      s = dir > 0 ? 0 : this.lines[line].length;
    }
    return { line, s, dir, short: 0 };
  }

  // A wheelset leaving one of a switch's two lines by the end they share (running through the
  // switch from a branch, the way the switch doesn't send a train coming from that end) sets the
  // switch to that line, and it stays. A wheelset coming back then takes the line it came by. This is
  // the viewer's rule, so that a car dragged back returns the way it came, as a hand expects (the
  // orchestrator's ruling of 2026-12-12); it is no claim about each real switch (a monorail's switch
  // doesn't let a car through that way at all), and a function list must not take it as LEGO's
  // behaviour. Otherwise, of a car run through a switch set the
  // other way and dragged back, the bogie that had passed it took the switch's line and the one that
  // hadn't kept to the other, and the car straddled the two: the 6991's monorail car, its base
  // turned 94 degrees against its bogies (a run turns it 21), ran into its motor (the train check's
  // long drag, 2026-12-12).
  private trail(line: number, end: number) {
    const sw = this.switches.find((s) => s.lines.includes(line));
    if (!sw) return;
    const ends = this.links[line][end];
    if (ends.length !== 1) return;
    const [m, f] = ends[0];
    const other = sw.lines[sw.lines[0] === line ? 1 : 0];
    if (!this.links[m][f].some(([l]) => l === other)) return;
    const state = sw.lines.indexOf(line);
    if (sw.state === state) return;
    sw.state = state;
    Track.onSwitched?.(sw.part);
  }

  // The switch a train going from `s` along `line`, the way `dir` says (1 or -1, as walk gives it),
  // comes to next within `most` (LDU): the part of the first switch whose lines it enters, or that
  // sends it on at a line's end. Not one it stands on now. Null at a buffer, or none so near.
  nextSwitch(line: number, s: number, dir: number, most: number): number | null {
    let left = most;
    for (let hop = 0; hop < 1000; hop++) {
      if (hop > 0) {
        const on = this.switches.find((x) => x.lines.includes(line));
        if (on) return on.part;
      }
      const length = this.lines[line].length;
      left -= dir > 0 ? length - s : s;
      if (left < 0) return null;
      const end = dir > 0 ? 1 : 0;
      const ends = this.links[line][end];
      const at = ends.length > 1 ? this.switches.find((x) => x.lines.includes(ends[0][0])) : undefined;
      if (at) return at.part;
      const next = this.beyond(line, end);
      if (!next) return null;
      line = next[0];
      dir = next[1] === 0 ? 1 : -1;
      s = dir > 0 ? 0 : this.lines[line].length;
    }
    return null;
  }

  // The line a train goes on to past one end of a line, or null at a buffer (a dead end): the
  // other piece's line that meets it there, or of a switch's two, the one its state picks.
  beyond(line: number, end: number): [number, number] | null {
    const ends = this.links[line][end];
    if (ends.length === 0) return null;
    if (ends.length === 1) return ends[0];
    const sw = this.switches.find((s) => s.lines.includes(ends[0][0]));
    return ends.find(([l]) => sw && l === sw.lines[sw.state]) ?? ends[0];
  }

  // Where the track's centreline passes nearest a wheelset's middle (see nearestRail in
  // kinematics.ts), with the track placed by `frame`: the wheelset keeps to the line it was on,
  // going on to the next where it passes an end. `key` names the wheelset; the first time, it
  // takes the nearest line.
  near(point: Vector3, frame: Matrix4, key: number): { t: Vector3; n: Vector3; offset: number; curvature: number } | null {
    if (this.lines.length === 0) return null;
    let place = this.places.get(key);
    let found = place ? this.project(place.line, point, frame) : null;
    // The first time, or after a jump (the model reset), the nearest line; where a switch's two
    // lines lie together, the one its state picks.
    if (!place || !found || found.distance > JUMP) {
      let best: { line: number; distance: number } | null = null;
      for (let line = 0; line < this.lines.length; line++) {
        const sw = this.switches.find((s) => s.lines.includes(line));
        // (Measured in 3D, so that a wheelset takes the line at its own level, where one runs above another.)
        const distance = this.project(line, point, frame, false).q.distanceTo(point) + (!sw || sw.lines[sw.state] === line ? 0 : 0.5);
        if (!best || distance < best.distance) best = { line, distance };
      }
      place = { line: best!.line, s: 0 };
      found = this.project(place.line, point, frame);
    }
    // Past an end, on to the next line, as many times as it takes (a step may cross a short
    // piece). At a buffer (a dead end), the line runs on along its end's tangent.
    for (let hop = 0; hop < 8; hop++) {
      const end = found.s < 0 ? 0 : found.s > this.lines[place.line].length ? 1 : -1;
      if (end < 0) break;
      this.trail(place.line, end);
      const next = this.beyond(place.line, end);
      if (!next) break;
      place = { line: next[0], s: 0 };
      found = this.project(place.line, point, frame);
    }
    place.s = found.s;
    this.places.set(key, place);
    const n = new Vector3().crossVectors(UP, found.t).normalize();
    const off = new Vector3().subVectors(point, found.q);
    off.addScaledVector(UP, -off.dot(UP));
    return { t: found.t, n, offset: off.dot(n), curvature: found.curvature };
  }

  // Whether any of these wheelsets (each its key and middle) has gone past a buffer: the end of
  // a line that meets no other.
  pastBuffer(wheelsets: [number, Vector3][], frame: Matrix4): boolean {
    return wheelsets.some(([key, point]) => {
      this.near(point, frame, key);
      const place = this.places.get(key)!;
      return (place.s < 0 && !this.beyond(place.line, 0)) || (place.s > this.lines[place.line].length && !this.beyond(place.line, 1));
    });
  }

  // Where a wheelset is now, as last found (see near): its line and how far along it.
  // The track under a point, with the track placed by `frame`: the height of its rail heads
  // (LDraw y) at the nearest point of the nearest line (the line at its own level, where one
  // runs above another), and how the height changes along it there (`rise`, for each LDU level
  // along `t`).
  // (Quick on a big layout: a line whose ball, see bounds, lies farther off than the line
  // nearest the point's ball can't be nearest, so it isn't measured. The answer is the same.)
  under(point: Vector3, frame: Matrix4): { y: number; rise: number; t: Vector3 } | null {
    const reach = this.lines.map((_, line) => {
      const ball = this.bounds(line);
      return ball.center.clone().applyMatrix4(frame).distanceTo(point) - ball.radius;
    });
    const nearest = reach.indexOf(Math.min(...reach));
    const within = nearest < 0 ? Infinity : this.project(nearest, point, frame, false).q.distanceTo(point);
    let best: { y: number; rise: number; t: Vector3; distance: number } | null = null;
    for (let line = 0; line < this.lines.length; line++) {
      if (reach[line] > within) continue;
      const found = this.project(line, point, frame, false);
      const distance = found.q.distanceTo(point);
      if (!best || distance < best.distance) best = { y: found.q.y, rise: found.rise, t: found.t, distance };
    }
    return best;
  }

  // A ball round all of a line, in model coordinates (an arc's whole circle, seen from above).
  private balls = new Map<TrackLine, { center: Vector3; radius: number }>();
  private bounds(line: number): { center: Vector3; radius: number } {
    const l = this.lines[line];
    let ball = this.balls.get(l);
    if (!ball) {
      const points = l.rails.flatMap((r) => [r.from, r.to, ...(r.center ? [-1, 1].flatMap((k) => [new Vector3(r.center!.x + k * r.radius!, r.from.y, r.center!.z), new Vector3(r.center!.x, r.from.y, r.center!.z + k * r.radius!)]) : [])]);
      const lo = new Vector3(Infinity, Infinity, Infinity);
      const hi = new Vector3(-Infinity, -Infinity, -Infinity);
      for (const q of points) {
        lo.min(q);
        hi.max(q);
      }
      ball = { center: lo.clone().lerp(hi, 0.5), radius: lo.distanceTo(hi) / 2 };
      this.balls.set(l, ball);
    }
    return ball;
  }

  placeOf(key: number): { line: number; s: number } | undefined {
    return this.places.get(key);
  }

  // Forgets where the wheelsets were, so each takes the nearest line again (after the model is
  // reset or reloaded).
  forget() {
    this.places.clear();
  }
}

// Where on one rail a point is nearest, measured level: how far along it (`s`, beyond its ends
// along their tangents if `openStart` or `openEnd`, else clamped), the point on it, its
// direction there (from `from` to `to`) and its curvature (turning to the left of the direction,
// positive).
function onRail(rail: Rail, point: Vector3, frame: Matrix4, openStart: boolean, openEnd: boolean) {
  const from = rail.from.clone().applyMatrix4(frame);
  const to = rail.to.clone().applyMatrix4(frame);
  const level = (v: Vector3) => v.clone().addScaledVector(UP, -v.dot(UP));
  if (rail.center === undefined) {
    // (A straight that climbs or falls is measured by the share of its level length: `s` along
    // it as it slopes, and `rise`, how far it falls (LDraw y) for each LDU level.)
    const d = level(new Vector3().subVectors(to, from));
    const length = d.length();
    d.divideScalar(length);
    let along = level(new Vector3().subVectors(point, from)).dot(d);
    if (!openStart) along = Math.max(0, along);
    if (!openEnd) along = Math.min(length, along);
    const share = along / length;
    return { s: share * from.distanceTo(to), q: from.clone().lerp(to, share), t: d, curvature: 0, rise: (to.y - from.y) / length, share };
  }
  const center = rail.center.clone().applyMatrix4(frame);
  const r = level(new Vector3().subVectors(point, center));
  const a = level(new Vector3().subVectors(from, center));
  const b = level(new Vector3().subVectors(to, center));
  const turn = Math.sign(new Vector3().crossVectors(a, b).dot(UP)) || 1;
  const angle = (u: Vector3, v: Vector3) => Math.atan2(new Vector3().crossVectors(u, v).dot(UP) * turn, u.dot(v));
  const sweep = angle(a, b);
  const radius = rail.radius!;
  let at = angle(a, r);
  // Past an end, along its tangent.
  const tangentAt = (radial: Vector3) => new Vector3().crossVectors(UP, radial).multiplyScalar(turn).normalize();
  const middle = sweep / 2;
  // The angle measured from the arc's middle, so a point behind the start reads as before it.
  if (at - middle > Math.PI) at -= 2 * Math.PI;
  if (at - middle < -Math.PI) at += 2 * Math.PI;
  if (at < 0) {
    const t = tangentAt(a.clone().normalize());
    const q = center.clone().addScaledVector(a.clone().normalize(), radius);
    q.y = from.y;
    const s = level(new Vector3().subVectors(point, q)).dot(t);
    return openStart ? { s: Math.min(0, s), q: q.clone().addScaledVector(t, Math.min(0, s)), t, curvature: 0, rise: 0, share: 0 } : { s: 0, q, t, curvature: turn / radius, rise: 0, share: 0 };
  }
  if (at > sweep) {
    const t = tangentAt(b.clone().normalize());
    const q = center.clone().addScaledVector(b.clone().normalize(), radius);
    q.y = from.y;
    const s = level(new Vector3().subVectors(point, q)).dot(t);
    const length = radius * sweep;
    return openEnd ? { s: length + Math.max(0, s), q: q.clone().addScaledVector(t, Math.max(0, s)), t, curvature: 0, rise: 0, share: 0 } : { s: length, q, t, curvature: turn / radius, rise: 0, share: 0 };
  }
  const radial = r.clone().normalize();
  const q = center.clone().addScaledVector(radial, radius);
  q.y = from.y;
  return { s: radius * at, q, t: tangentAt(radial), curvature: turn / radius, rise: 0, share: 0 };
}

// The circle through three points, seen from above (in x and z), at the first point's height.
function circleThrough(a: Vector3, b: Vector3, c: Vector3): { center: Vector3; radius: number } {
  const d = 2 * (a.x * (b.z - c.z) + b.x * (c.z - a.z) + c.x * (a.z - b.z));
  const [a2, b2, c2] = [a.x * a.x + a.z * a.z, b.x * b.x + b.z * b.z, c.x * c.x + c.z * c.z];
  const x = (a2 * (b.z - c.z) + b2 * (c.z - a.z) + c2 * (a.z - b.z)) / d;
  const z = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { center: new Vector3(x, a.y, z), radius: Math.hypot(a.x - x, a.z - z) };
}

// The track of a model's parts: every piece of track Kinebrick knows, its lines placed, their
// ends joined. Ends that come within JOIN of each other, facing each other, are moved to meet
// halfway, so the centreline runs on without a step (a bogie's two axles, one each side of a
// step, couldn't both keep to it); then each arc is the circle through its ends and middle as
// placed (a layout often places a curve with its rotation rounded, which stretches it a little).
// Null if the model has no track.
// Whether the model is a train layout: some part of it is a rail, as buildTrack reads the track.
// Known before the mechanism is worked out, so the collision shapes are pulled in as a layout's
// from the first (LAYOUT_INSET in collisions.ts). `roles` by part name, as data/roles.json.
export function isLayout(parts: { name: string }[], roles: Record<string, string>): boolean {
  return parts.some((p) => (roles[p.name] ?? roles[p.name.replace(/(?:p[0-9a-z]+|pb[0-9a-z]+)\.dat$/, '.dat')]) === 'rail');
}

// Whether a mechanism is a train on its track: a track read from the rails, and wheels riding it
// (the riders a layout's run is made of, see trainFunctions in scripts/train-checks.ts). The
// viewer gives such a model its own default speed (TRAIN_RPM in main.ts).
export function trainOnTrack(mech: { track?: unknown; riders?: unknown[] }): boolean {
  return !!mech.track && (mech.riders?.length ?? 0) > 0;
}

// A train's cars: the bodies joined by joints other than a ball (a coupling's magnets), as in
// layoutPairs (collisions.ts), the track's body (0) apart. For each body, its car's leader.
export function trainCars(mech: { joints: Joint[]; bodies: unknown[] }): (body: number) => number {
  const lead = mech.bodies.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  for (const j of mech.joints) if (j.kind !== 'ball' && j.bodyA !== 0 && j.bodyB !== 0) lead[find(j.bodyA)] = find(j.bodyB);
  return find;
}

// Whether a body is a car's own on a train on its track: of a car with wheels on the rails, the
// body with most parts other than its wheelsets (a bogie has fewer than its car; a wagon's base
// may hold its wheels itself). A drag turns
// a part like a knob where it hangs on a joint of its own (see turnsLikeAKnob in kinematics.ts),
// but a car hangs on its bogie's pivot, or on a coupling's, and turning that moves the train only
// where the pivot must turn, on a curve: on the 7740, a drag of either coach went some 280 LDU
// round a curve, and no further either way, while the pointer went on (Erik, 2026-12-11). A car's
// own body is pushed along the track instead, as the one that hung on nothing was. (A door on a
// hinge, or a coupling, is not: it turns as before.)
// (Where the body with most parts holds no wheelset and is joined to exactly one body that does, that
// body is the car's: the 4525's excavator stands on its turntable on the road-rail truck that holds
// the wheels, and a drag of the excavator turned it on its turntable, the truck hardly moving; the
// 7936's top likewise. A coach's body is joined to two bogies, and stays the car's.)
// (A path's parts (a rope's segments) are not counted, and where the body with most parts is joined to
// no wheelset's holder but to exactly one body that is joined to one, that body is the car's: the
// 7817's crane, 1,004 parts of which 942 are its rope's segments, stands on the wagon's base, which
// holds the two wheel blocks; a drag of the crane turned it on its turntable.)
export function carBody(mech: { track?: unknown; riders?: Rider[]; joints: Joint[]; bodies: { parts: number[] }[]; roles?: string[] }, body: number): boolean {
  if (!trainOnTrack(mech) || body === 0) return false;
  return [...carBodies(mech).values()].includes(body);
}

// Each car's own body (see carBody), by car (see trainCars).
export function carBodies(mech: { riders?: Rider[]; joints: Joint[]; bodies: { parts: number[] }[]; roles?: string[] }): Map<number, number> {
  const riders = new Set((mech.riders ?? []).map((r) => r.body));
  const find = trainCars(mech);
  const cars = new Set([...riders].map(find));
  const main = new Map<number, number>();
  const size = (b: number) => mech.bodies[b].parts.filter((p) => mech.roles?.[p] !== 'path').length;
  mech.bodies.forEach((_, i) => {
    if (i === 0 || riders.has(i) || !cars.has(find(i))) return;
    const was = main.get(find(i));
    if (was === undefined || size(i) > size(was)) main.set(find(i), i);
  });
  const near = new Map<number, Set<number>>();
  for (const j of mech.joints) {
    if (j.kind === 'ball' || j.bodyA === 0 || j.bodyB === 0) continue;
    near.set(j.bodyA, (near.get(j.bodyA) ?? new Set()).add(j.bodyB));
    near.set(j.bodyB, (near.get(j.bodyB) ?? new Set()).add(j.bodyA));
  }
  const carriers = new Set<number>();
  for (const r of riders) for (const b of near.get(r) ?? []) if (!riders.has(b)) carriers.add(b);
  for (const [car, b] of main) {
    if (carriers.has(b)) continue;
    const on = [...(near.get(b) ?? [])].filter((x) => carriers.has(x));
    if (on.length === 1) main.set(car, on[0]);
    if (on.length) continue;
    const holders = [...(near.get(b) ?? [])].filter((x) => !riders.has(x) && [...(near.get(x) ?? [])].some((y) => carriers.has(y)));
    if (holders.length === 1) main.set(car, holders[0]);
  }
  return main;
}

// A model's couplings: the ball joints between two magnets' bodies on two cars (see magnetCouplings
// in inference/trains.ts), each with its two magnets: on each side, the magnet nearest where
// the faces meet (a car fixed to its holder holds its two ends' magnets in one body).
export function couplingsOf(mech: Mechanism, parts: { matrix: Matrix4 }[]): { joint: number; a: number; b: number }[] {
  const find = trainCars(mech);
  const magnets = mech.roles.flatMap((role, i) => (role === 'magnet' ? [i] : []));
  const bodies = new Set(magnets.map((p) => mech.bodyOf[p]));
  const place = (p: number) => new Vector3().setFromMatrixPosition(parts[p].matrix);
  const nearest = (body: number, at: Vector3) => magnets.filter((p) => mech.bodyOf[p] === body).sort((p, q) => place(p).distanceTo(at) - place(q).distanceTo(at))[0];
  return mech.joints.flatMap((j, joint) => (j.kind === 'ball' && bodies.has(j.bodyA) && bodies.has(j.bodyB) && find(j.bodyA) !== find(j.bodyB) ? [{ joint, a: nearest(j.bodyA, j.from), b: nearest(j.bodyB, j.onB ?? j.to) }] : []));
}

export const UPRIGHT_HINGE = 0.9; // the cosine of how far off upright a holder's hinge may lie

// The couplings whose two magnets both swing: a ball joint between two bodies with a magnet each, each
// hanging on one hinge about the upright and on nothing else. Each by its joint and its two hinges
// (bodyA's, then bodyB's). The solver keeps the magnets' meeting point on the line between the hinges
// (see constraints/drawbars.ts); where only one side swings there is nothing to keep.
export function drawbarsOf(mech: Mechanism): { joint: number; hinges: [number, number] }[] {
  const magnets = new Set(mech.roles.flatMap((role, i) => (role === 'magnet' ? [mech.bodyOf[i]] : [])));
  if (!magnets.size) return [];
  const hinge = (body: number, but: number) => {
    if (!magnets.has(body)) return -1;
    const on = mech.joints.flatMap((j, k) => (k !== but && (j.bodyA === body || j.bodyB === body) ? [k] : []));
    if (on.length !== 1 || mech.joints[on[0]].kind !== 'revolute') return -1;
    const { from, to } = mech.joints[on[0]];
    return Math.abs(to.clone().sub(from).normalize().y) > UPRIGHT_HINGE ? on[0] : -1;
  };
  return mech.joints.flatMap((j, joint) => {
    if (j.kind !== 'ball') return [];
    const hinges: [number, number] = [hinge(j.bodyA, joint), hinge(j.bodyB, joint)];
    return hinges[0] >= 0 && hinges[1] >= 0 ? [{ joint, hinges }] : [];
  });
}

// A train uncoupled (gap 9 of decision 451): the mechanism without one coupling's joint (the ball
// joint between two cars' magnets, see magnetCouplings in inference/trains.ts), so that the cars
// on either side of it go apart. Nothing is read afresh: the joint is taken out, and the loops'
// own joints (their wheels' and hooks', indices into the joints) are numbered past it. Both its
// holders are then free to swing.
export function uncoupled(mech: Mechanism, joint: number): Mechanism {
  const at = (j: number) => (j > joint ? j - 1 : j);
  return {
    ...mech,
    joints: mech.joints.filter((_, k) => k !== joint),
    loops: mech.loops.map((l) => ({ ...l, wheels: l.wheels.map((w) => ({ ...w, joint: at(w.joint) })), ...(l.hooks ? { hooks: l.hooks.map((h) => ({ ...h, joint: at(h.joint) })) } : {}) })),
  };
}

// How near two magnets on two cars are to coupling, with the bodies at `poses` (one for each): each
// given by its body and the point of it that meets the other (the middle of its face), as built.
// How far apart (LDU) the points are once the holders have swung to face each other, as real ones
// are pulled round; and those swings: the body, the turn that takes it there, and how far its point
// goes. A holder swings where it hangs on one turning joint and nothing else but `but` (a joint to
// leave out). A side that swings on nothing is measured as it stands.
export interface Face {
  body: number;
  point: Vector3;
}
export interface Meeting {
  apart: number;
  level: number; // the same seen from above, whatever the two differ in height (8 LDU on the 7722's locomotive and its first car)
  swings: { body: number; turn: Matrix4; by: number }[];
}
export function magnetsNear(mech: { joints: Joint[] }, faces: [Face, Face], poses: Matrix4[], but = -1): Meeting {
  const at = faces.map((f) => f.point.clone().applyMatrix4(poses[f.body]));
  const hinges = faces.map((f) => {
    const on = mech.joints.filter((j, k) => k !== but && (j.bodyA === f.body || j.bodyB === f.body));
    if (on.length !== 1 || on[0].kind !== 'revolute') return null;
    return { pivot: on[0].from.clone().applyMatrix4(poses[f.body]), axis: on[0].to.clone().sub(on[0].from).transformDirection(poses[f.body]) };
  });
  const swings: Meeting['swings'] = [];
  const swung = at.map((point, k) => {
    const hinge = hinges[k];
    if (!hinge) return point;
    // To face the other's hinge, if it swings too, else the other's point.
    const { pivot, axis } = hinge;
    const to = (hinges[1 - k]?.pivot ?? at[1 - k]).clone().sub(pivot).projectOnPlane(axis);
    const out = point.clone().sub(pivot).projectOnPlane(axis);
    const angle = Math.atan2(out.clone().cross(to).dot(axis), out.dot(to));
    const turn = new Matrix4().makeTranslation(pivot).multiply(new Matrix4().makeRotationAxis(axis, angle)).multiply(new Matrix4().makeTranslation(pivot.clone().negate()));
    const there = point.clone().applyMatrix4(turn);
    swings.push({ body: faces[k].body, turn, by: there.distanceTo(point) });
    return there;
  });
  const off = swung[1].clone().sub(swung[0]);
  const down = new Vector3(0, 1, 0).transformDirection(poses[0]);
  return { apart: off.length(), level: off.clone().addScaledVector(down, -off.dot(down)).length(), swings };
}

// The face a magnet meets another car's with: the one farther from its car's middle (that of the
// car's wheelsets), as built. By its body and the face's middle (see Face).
export function outerFace(mech: Mechanism, magnet: { part: number; ends: Vector3[] }): Face {
  const find = trainCars(mech);
  const body = mech.bodyOf[magnet.part];
  const wheels = (mech.riders ?? []).filter((r) => find(r.body) === find(body)).map((r) => r.center);
  const middle = wheels.reduce((sum, c) => sum.add(c), new Vector3()).divideScalar(wheels.length || 1);
  const [one, two] = magnet.ends;
  return { body, point: one.distanceTo(middle) > two.distanceTo(middle) ? one : two };
}

// The same for a coupling that was opened: `mech` has its joint in it.
export function couplingNear(mech: { joints: Joint[] }, joint: number, poses: Matrix4[]): Meeting {
  const { bodyA, bodyB, from, onB } = mech.joints[joint];
  return magnetsNear(mech, [{ body: bodyA, point: from }, { body: bodyB, point: onB ?? from }], poses, joint);
}

// Two cars coupled where their magnets met, with the bodies at `poses` (gap 9 of decision 451, its
// third step): the mechanism with a ball joint more, last of its joints, so that no other's number
// changes. Nothing is read afresh. The joint holds the two faces' middles together, but at the
// height midway between them: the rails keep each car at its own height, and two cars' magnets may
// differ in theirs (1 LDU on the 10205's locomotive and its last car).
export function coupled(mech: Mechanism, faces: [Face, Face], poses: Matrix4[]): Mechanism {
  const down = new Vector3(0, 1, 0).transformDirection(poses[0]);
  const at = faces.map((f) => f.point.clone().applyMatrix4(poses[f.body]));
  const lower = at[1].clone().sub(at[0]).dot(down) / 2;
  const [from, onB] = at.map((p, k) => p.addScaledVector(down, k ? -lower : lower).applyMatrix4(poses[faces[k].body].clone().invert()));
  return { ...mech, joints: [...mech.joints, { kind: 'ball', bodyA: faces[0].body, bodyB: faces[1].body, from, to: from.clone(), onB, stiff: false }] };
}

export function buildTrack(parts: { name: string; matrix: Matrix4 }[]): Track | null {
  const track = new Track();
  // Each line's segments as placed: start, middle (for an arc) and end points.
  const placed: { part: number; points: { from: Vector3; mid?: Vector3; to: Vector3 }[] }[] = [];
  const pieces = [...parts.map((p, part) => ({ part, name: p.name, matrix: p.matrix })), ...railPieces(parts)];
  for (const { part, name, matrix } of pieces) {
    const shape = trackPiece(name);
    if (!shape) continue;
    const at = ([x, z]: [number, number], y = 0) => new Vector3(x, shape.head + y, z).applyMatrix4(matrix);
    const first = placed.length;
    for (const line of shape.lines) placed.push({ part, points: line.map((seg) => ({ from: at(seg.from, seg.y?.[0]), ...(seg.mid ? { mid: at(seg.mid) } : {}), to: at(seg.to, seg.y?.[1]) })) });
    if (shape.kind === 'switch') track.switches.push({ part, lines: [first, first + 1], state: shape.state ?? 0 });
    if (shape.stop) track.stops.push({ part, line: first, stop: false });
  }
  if (placed.length === 0) return null;
  // Each line's ends, with the way out of the line there.
  const endOf = (line: number, end: number) => {
    const pts = placed[line].points;
    const seg = end === 0 ? pts[0] : pts[pts.length - 1];
    const point = end === 0 ? seg.from : seg.to;
    const inner = end === 0 ? (seg.mid ?? seg.to) : (seg.mid ?? seg.from);
    const out = new Vector3().subVectors(point, inner);
    out.addScaledVector(UP, -out.dot(UP)).normalize();
    // For an arc, the way out is along its tangent there.
    if (seg.mid) out.copy(tangentOut(seg.from, seg.mid, seg.to, end));
    return { point, out };
  };
  track.links = placed.map(() => [[], []]);
  const ends: { line: number; end: number; point: Vector3; out: Vector3 }[] = [];
  placed.forEach((_, line) => [0, 1].forEach((end) => ends.push({ line, end, ...endOf(line, end) })));
  // Ends that meet: other pieces', near, facing each other. Shared ends of a switch's lines are
  // moved together, as one.
  for (let i = 0; i < ends.length; i++) {
    for (let j = i + 1; j < ends.length; j++) {
      const [a, b] = [ends[i], ends[j]];
      if (placed[a.line].part === placed[b.line].part) continue;
      if (a.point.distanceTo(b.point) >= JOIN || a.out.dot(b.out) > -0.9) continue;
      track.links[a.line][a.end].push([b.line, b.end]);
      track.links[b.line][b.end].push([a.line, a.end]);
    }
  }
  // Meet halfway: each end goes to the middle of every end it meets (once each way round).
  for (const e of ends) {
    const others = track.links[e.line][e.end].map(([l, k]) => ends.find((x) => x.line === l && x.end === k)!.point);
    if (others.length === 0) continue;
    const meet = others.reduce((sum, p) => sum.add(p), e.point.clone()).multiplyScalar(1 / (others.length + 1));
    for (const p of others) p.copy(meet);
    e.point.copy(meet);
  }
  // A switch's lines share their start: wherever it moved, both go there.
  for (const s of track.switches) placed[s.lines[1]].points[0].from.copy(placed[s.lines[0]].points[0].from);
  track.lines = placed.map(({ part, points }, line) => {
    const rails: Rail[] = points.map(({ from, mid, to }) => {
      if (!mid) return { part, from, to };
      const circle = circleThrough(from, mid, to);
      return { part, from, to, center: circle.center, radius: circle.radius };
    });
    const lengths = rails.map((r) => {
      if (r.center === undefined) return r.from.distanceTo(r.to);
      const a = new Vector3().subVectors(r.from, r.center);
      const b = new Vector3().subVectors(r.to, r.center);
      return r.radius! * a.angleTo(b);
    });
    return { part, rails, lengths, length: lengths.reduce((a, b) => a + b, 0), ends: [0, 1].map((end) => ({ point: (end === 0 ? rails[0].from : rails[rails.length - 1].to).clone(), out: endOf(line, end).out })) };
  });
  return track;
}

// The way out of an arc through three points at one of its ends (0: `from`, 1: `to`), level.
function tangentOut(from: Vector3, mid: Vector3, to: Vector3, end: number): Vector3 {
  const { center } = circleThrough(from, mid, to);
  const point = end === 0 ? from : to;
  const radial = new Vector3().subVectors(point, center);
  radial.addScaledVector(UP, -radial.dot(UP));
  const t = new Vector3().crossVectors(UP, radial).normalize();
  // Of the two ways along the tangent, the one leading away from the arc's middle.
  const away = new Vector3().subVectors(point, mid);
  return t.dot(away) < 0 ? t.negate() : t;
}

// ---------------------------------------------------------------------------
// Laying track out

// A turn about the upright by `angle` (a heading: x turns towards -z), then a shift.
function levelMove(angle: number, shift: Vector3): Matrix4 {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return new Matrix4().set(c, 0, s, shift.x, 0, 1, 0, shift.y, -s, 0, c, shift.z, 0, 0, 0, 1);
}
const heading = (v: Vector3) => Math.atan2(-v.z, v.x);

// Lays track pieces out end to end, from the origin along x, for a set whose file gives its
// track as a pile of pieces: each piece's placement (part -> model), in the order given. With 16
// curves or more (a full circle), an oval: half the curves at each end, the switches (their
// straight way) and crossings on one side with straights, and as much straight on the other.
// With fewer, a line: straights, the switches and crossings, the curves, then straights. What
// doesn't fit (a straight left over from an odd number) runs on from the first switch's branch,
// as a siding, or if there is none, lies beside the layout.
export function layOutTrack(names: string[]): Matrix4[] {
  const shapes = names.map((n) => trackPiece(n)!);
  const of = (kind: string) => shapes.flatMap((s, i) => (s.kind === kind ? [i] : []));
  const [straights, curves] = [of('straight'), of('curve')];
  const others = [...of('switch'), ...of('crossing')];
  const turnsOf = (i: number) => (/c04(\.dat)?$/i.test(names[i]) ? 4 : 1);
  const turns = curves.reduce((n, i) => n + turnsOf(i), 0);
  const placed: Matrix4[] = names.map(() => new Matrix4());
  // The open end: where the next piece goes, and the way out of the track there.
  let at = new Vector3();
  let out = new Vector3(1, 0, 0);
  const place = (i: number) => {
    const ends = buildTrack([{ name: names[i], matrix: new Matrix4() }])!.lines[0].ends;
    // Turned so that its start faces back the way the open end faces out, and moved onto it.
    const angle = heading(out.clone().negate()) - heading(ends[0].out);
    const start = ends[0].point.clone().setY(0).applyMatrix4(levelMove(angle, new Vector3()));
    placed[i] = levelMove(angle, at.clone().sub(start));
    at = ends[1].point.clone().setY(0).applyMatrix4(placed[i]);
    out = ends[1].out.clone().transformDirection(placed[i]);
  };
  // How long each piece's straight way is, in straights: a switch is two, a crossing one.
  const units = others.reduce((n, i) => n + (shapes[i].kind === 'switch' ? 2 : 1), 0);
  let left: number[] = [];
  if (turns >= 16) {
    // The sides: one with the switches and crossings, each as long as the other.
    const S = straights.length;
    const onA = S >= units ? Math.floor((S + units) / 2) - units : Math.floor(S / 2);
    const onB = S >= units ? onA + units : onA;
    const sideA = [...(S >= units ? others : []), ...straights.slice(0, onA)];
    const sideB = straights.slice(onA, onA + onB);
    left = [...(S >= units ? [] : others), ...straights.slice(onA + onB)];
    // The curves, half at each end of the oval.
    let half = 0;
    const firstEnd = curves.filter((i) => (half += turnsOf(i)) <= turns / 2);
    const secondEnd = curves.filter((i) => !firstEnd.includes(i));
    for (const i of [...sideA, ...firstEnd, ...sideB, ...secondEnd]) place(i);
  } else {
    const half = Math.floor(straights.length / 2);
    for (const i of [...straights.slice(0, half), ...others, ...curves, ...straights.slice(half)]) place(i);
  }
  // What's left: on from the first switch's branch, or beside the layout.
  const sw = others.find((i) => shapes[i].kind === 'switch' && !left.includes(i));
  if (sw !== undefined) {
    const branch = buildTrack([{ name: names[sw], matrix: placed[sw] }])!.lines[1].ends[1];
    [at, out] = [branch.point.clone().setY(0), branch.out.clone()];
  } else [at, out] = [new Vector3(0, 0, 400), new Vector3(1, 0, 0)];
  for (const i of left) place(i);
  return placed;
}

// ---------------------------------------------------------------------------
// Wheelsets

// Pairs of train wheels that findRiders (in mechanism.ts) leaves out, as wheelsets: two wheels
// each turning on a pin of its own, on one line a gauge apart (the 4.5V and 12V trains' wheel
// block, 4180c02), or a train motor's wheels set a little wider apart (the 12V motor's, 108 LDU).
// Only train wheels and motors (by their roles) count.
// The wheelset's body is the first wheel's: its middle lies on that wheel's axis, so it moves
// with the block, whichever way the wheel turns.
export function wheelPairs(treads: Tread[], riders: Rider[], roles: string[]): Rider[] {
  const used = new Set(riders.map((r) => r.body));
  // Only train wheels' and motors' (not a road vehicle's, crossing the track).
  treads = treads.filter((t) => roles[t.part] === 'train wheel' || roles[t.part] === 'train motor');
  const pairs: Rider[] = [];
  const paired = new Set<number>();
  treads.forEach((a, i) => {
    if (used.has(a.body) || paired.has(i)) return;
    treads.forEach((b, j) => {
      if (j <= i || paired.has(i) || paired.has(j) || used.has(b.body)) return;
      if (new Vector3().crossVectors(a.axis, b.axis).length() > 0.035) return;
      const offset = new Vector3().subVectors(b.center, a.center);
      const along = offset.dot(a.axis);
      if (Math.abs(along) < 96 || Math.abs(along) > 112 || offset.clone().addScaledVector(a.axis, -along).length() > 1) return;
      paired.add(i).add(j);
      pairs.push({ body: a.body, center: a.center.clone().lerp(b.center, 0.5), axis: a.axis.clone(), rolls: !a.fixed && !b.fixed });
    });
  });
  return pairs;
}

// Of the wheelsets one rigid body carries (a car's wheel blocks and its motor, all fixed in its
// frame, or a motor's three axles), only the two outermost are held to the track's line: on a
// curve no rigid body can keep three or more axles on it (two 120 LDU apart on a 40-stud curve
// put a third between them 9 LDU off), and on a real train the others have play. A wheelset's
// body is the one it turns in (its axle's joint: about a level axis, through the wheelset's
// middle, within ALIGN_TOLERANCE), or its own if it's fixed. Not the first joint along its axle:
// a driver's side rod turns on its crank pin about a parallel axis, and the 10194's drivers were
// each taken to be carried by their side rod, so that its frame's three axles were never seen
// together (decision 489).
export function outermostRiders(riders: Rider[], joints: Joint[]): Rider[] {
  const carrier = (r: Rider) => {
    const axle = joints.find((j) => {
      if (j.kind !== 'revolute' || (j.bodyA !== r.body && j.bodyB !== r.body)) return false;
      const d = j.to.clone().sub(j.from).normalize();
      if (Math.abs(d.dot(r.axis)) <= 0.9) return false;
      const off = r.center.clone().sub(j.from);
      return off.addScaledVector(d, -off.dot(d)).length() <= ALIGN_TOLERANCE;
    });
    return axle ? (axle.bodyA === r.body ? axle.bodyB : axle.bodyA) : r.body;
  };
  const groups = new Map<number, Rider[]>();
  for (const r of riders) groups.set(carrier(r), [...(groups.get(carrier(r)) ?? []), r]);
  const kept = new Set<Rider>();
  for (const mine of groups.values()) {
    if (mine.length < 3) {
      mine.forEach((r) => kept.add(r));
      continue;
    }
    let ends = [mine[0], mine[1]];
    for (const a of mine) for (const b of mine) if (a.center.distanceTo(b.center) > ends[0].center.distanceTo(ends[1].center)) ends = [a, b];
    ends.forEach((r) => kept.add(r));
  }
  return riders.filter((r) => kept.has(r));
}
