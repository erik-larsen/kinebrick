import { Matrix4, Quaternion, Vector3 } from 'three';
import { whichTells } from '../../src/givesWay.ts';
import { EDGE_ON } from '../../src/turn.ts';
import { alsoOnFloor } from '../on-floor.ts';
import type { Viewer } from './drag.ts';
import { handLines } from './hand-way.ts';

// Whether a hand brings a control back (the orchestrator, 30 December 2026): the sweep pushed each control out and
// never pulled it back, so a control that went to its end and stayed there was seen by no test. After a way out the
// hand lets go, waits until the control stands still, takes it again and pulls it home. A report only: no verdict
// reads it.
//
// THE NATURAL PULL decides: straight back towards where the point now under the pointer was when the way out began, as a
// person makes it, or, where the control turned more than STRAIGHT, back along the path by which it came. A knob seen
// edge-on is pulled by its side nearest the camera, the way that side goes home: the page turns it so (turnTowards in
// interaction.ts), as a person sees no other side. The 42036's handlebars, held a little beyond that side and pulled to
// where that point had been, were turned further out, into their end. If the natural pull brings
// back less than half of the way out, the page has failed the person, whatever a cleverer pull would do. The other
// pulls are then made only to sort the failure: home when aimed afresh, or home by none.
//
// WHAT IS ASKED OF THE SOLVER, AND WHEN. Before the natural pull nothing: its way is worked out from where the parts are
// drawn, before the way out and now, and from the control's joints' angles, which are read and not worked out. From the
// press until the pointer lets go nothing either. The 42022's knob stayed at its end by a rounding right after the press
// (gate 764), and any motion asked of the solver just before the press hid that. What the hand held is read as the pointer lets
// go (keepAtRelease in drag.ts). Only the pulls that sort a failure ask, before their press, which way the joint goes home.
//
// Left out by right: a control for which the check found no end (a wheel), a motor, a stepper's wheel and paddles, what goes
// home by itself (on a spring, or by its weight), and what stands less than FAR from where the way began.

export const FAR = 2; // LDU or degrees: a control that stands nearer to home than this is home
export const HOME = 0.5; // the share of the way out that a pull must bring back (the orchestrator, 30 December 2026)
const STILL_MS = 6000; // the longest wait for the control to stand still: 2.6 s was the most in 326 ways
export const STRAIGHT = Math.PI / 2; // a control that turned further is pulled back along its path: the straight line to where it was would pass its axle on the wrong side
const SAME = 1; // LDU and degrees: two ways that end nearer than this end at the same place

// How far a control went: LDU, degrees, and the turn of the joint that tells its motion, with its sign; null where the
// mechanism was read afresh meanwhile, whose joints have other numbers then.
export type Went = [number, number, number | null];

// One pull, `by`: `straight`, `path` or `side` (a knob seen edge-on), the natural one first (see above), and `path` after a straight one that failed;
// `joint`, straight along the way that the grabbed point goes as the control's own joint turns home; `line`, the way out's own
// stroke backwards. `home`: how far it came, as a share of the way out (1 is home, 2 as far past it). `holds`: the part
// that the hand held, where that was not the control (-1: none): such a pull counts for nothing. `notMade`: why it could not be.
export interface Pull {
  by: 'straight' | 'path' | 'side' | 'joint' | 'line';
  home?: number;
  holds?: number;
  pinsAsked?: number[];
  notMade?: string;
}
// The pulls after one way out, kept with it in the record, `out` as it stood then. `same`: the way ended where an earlier
// one had, and is not pulled again; `atHome`: it stood at home by itself. `again`: the same way and its pulls once more, on a
// page opened afresh, where the natural pull failed.
export interface PullsHome {
  out: Went;
  same?: true;
  atHome?: true;
  pulls: Pull[];
  again?: PullsHome | null; // null: the control was not seen there, or did not go as far
}

// What the pulls say of a place: `home` by the natural one, home by another (`aimed`) or by none; null where the natural
// one was not made, or held another part.
export function sorted(pulls: Pull[]): 'home' | 'aimed' | 'none' | null {
  const comes = (p: Pull) => p.home !== undefined && p.holds === undefined && p.home >= HOME;
  const [natural] = pulls;
  if (!natural || natural.home === undefined || natural.holds !== undefined) return null;
  return comes(natural) ? 'home' : pulls.some(comes) ? 'aimed' : 'none';
}
// Whether the check found an end for a function's control `i` (from 0), or turned it less than its whole reach (1.5 radians)
// some way: only such a control has a place to be brought back from. `g`: what the check found.
export const hasEnd = (g: { stop?: (string | null)[][]; turned?: number[][] } | null | undefined, i: number): boolean =>
  !!g?.stop?.[i]?.some((end) => end) || !!g?.turned?.[i]?.some((x) => Math.abs(x) < 1.45);
// Whether a function is also played on the floor by sweep.ts --floor --all-lifted: a steering that the check runs there too
// (alsoOnFloor, which are all that --floor alone plays), or another whose list has the model lifted, where a hand works a
// control that has an end. A wheel without one is left out, as the floor holds it still by right.
export const onFloor = (fn: { lifted?: boolean; springBack?: boolean; hangs?: string[]; mechanisms?: string[]; skip?: string; control?: unknown }, g: Parameters<typeof hasEnd>[0]): boolean =>
  alsoOnFloor(fn) || (!!fn.lifted && !fn.springBack && !fn.hangs?.length && [fn.control ?? []].flat().some((_, i) => hasEnd(g, i)));
export const stayed = (pulls: Pull[]) => ['aimed', 'none'].includes(sorted(pulls) ?? '');

// How far a pull came home, as a share of the way out. By the joint's turn, where it tells both; else by the three
// distances: out, pulled, and left to home, taken as on one line. Not by what is left alone: a control pulled through
// home to its other end is as far off as before (the 42063's handlebars, 43 degrees back of 21.5 out).
export function shareHome(out: Went, pulled: Went, left: [number, number]): number {
  if (out[2] !== null && pulled[2] !== null && Math.abs(out[2]) >= 0.01) return -pulled[2] / out[2];
  const k = out[1] >= FAR ? 1 : 0;
  const ends = [out[k] - left[k], out[k] + left[k]].sort((a, b) => Math.abs(Math.abs(a) - pulled[k]) - Math.abs(Math.abs(b) - pulled[k]));
  return ends[0] / out[k];
}

// The part under the control's middle on the screen, by its number and name: what kept the hand from taking the control.
export const under = (v: Pick<Viewer, 'page'>, control: number): Promise<string> =>
  v.page.evaluate((control) => {
    const k = (window as any).kinebrick;
    const r = k.setup.renderer.domElement.getBoundingClientRect();
    const q = k.setup.camera.position.clone().setFromMatrixPosition(k.matrices()[control]).applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(k.setup.camera);
    const hit = k.interaction.hitAt(r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height);
    return hit ? `p${hit.part} ${String(k.parts[hit.part]?.name ?? '').replace(/\.dat$/, '')}`.trim() : 'no part';
  }, control);

// The hinges from the control up to the frame, with their angles now or, with `released`, as the pointer let go.
type Angles = [number, number][];
const anglesOf = (v: Pick<Viewer, 'page'>, control: number, released = false): Promise<Angles> =>
  v.page.evaluate(([control, released]) => {
    const { kin, mech } = (window as any).kinebrick;
    const kept = (window as any).atRelease;
    const angles: number[] = released && kept?.mech === mech ? kept.jointAngles : kin.jointAngles;
    const up: [number, number][] = [];
    for (let link = kin.parentLink(mech.bodyOf[control]); link; link = kin.parentLink(link.parent)) if (mech.joints[link.joint].kind === 'revolute') up.push([link.joint, angles[link.joint]]);
    return up;
  }, [control, released] as const);
const turnOf = (from: Angles, to: Angles, joint: number | null): [number, number] | null => {
  const now = new Map(to);
  const by = new Map(from.map(([j, angle]) => [j, (now.get(j) ?? NaN) - angle]));
  const tells = joint ?? whichTells([...by.keys()], (j) => Math.abs(by.get(j)!));
  return Number.isFinite(by.get(tells)) ? [tells, by.get(tells)!] : null;
};

// Where a way out began: the control's place, its joints' angles, and the mechanism these angles are of.
export interface Began {
  place: number[][];
  angles: Angles;
}
export async function began(v: Viewer, control: number): Promise<Began> {
  await v.page.evaluate(() => { (window as any).pullBegan = (window as any).kinebrick.mech; });
  return { place: await v.where([control]), angles: await anglesOf(v, control) };
}

// Waits until the control stands still, STILL_MS at most: the 8845's arms swing home on their shock absorbers for a
// second and a half, and were taken in the middle of that.
async function standsStill(v: Viewer, control: number) {
  const from = Date.now();
  for (let was = await v.where([control]), still = 0; still < 2 && Date.now() - from < STILL_MS; ) {
    await v.page.waitForTimeout(200);
    const [m] = await v.moved([control], was);
    still = m.ldu < 0.05 && m.degrees < 0.05 ? still + 1 : 0;
    was = await v.where([control]);
  }
}

// The motion that takes the control from where it is drawn now to where it was drawn before, against the frame. Each of
// the two: the places of the control and of a part of the frame (Viewer.where).
export function motionHome(before: number[][], now: number[][]): Matrix4 {
  const at = (elements: number[]) => new Matrix4().fromArray(elements);
  return at(now[1]).multiply(at(before[1]).invert()).multiply(at(before[0])).multiply(at(now[0]).invert());
}
// How far that motion turns, in radians, and the way of a point of the control on it, in 25 steps: round the axis and
// along it. `turned`: how far the control's joint turned (null: not known), as places alone don't tell a turn of more
// than half a round. `round`: the axis, about which the way home is a turn by the right hand, and a point on it.
export function pathHome(home: Matrix4, point: Vector3, turned: number | null): { turn: number; points: Vector3[]; round?: { axis: Vector3; centre: Vector3 } } {
  const q = new Quaternion().setFromRotationMatrix(home);
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const axis = new Vector3(q.x, q.y, q.z);
  const sine = axis.length();
  const steps = Array.from({ length: 25 }, (_, i) => (i + 1) / 25);
  const shift = new Vector3().setFromMatrixPosition(home);
  if (sine < 1e-4) return { turn: 0, points: steps.map((t) => point.clone().addScaledVector(shift, t)) };
  axis.divideScalar(sine);
  const least = 2 * Math.atan2(sine, q.w);
  const rounds = turned === null ? [0] : [0, -1, 1, -2, 2, -3, 3];
  const off = (k: number) => Math.abs(Math.abs(least + 2 * Math.PI * k) - Math.abs(turned ?? least));
  const turn = least + 2 * Math.PI * rounds.reduce((a, b) => (off(b) < off(a) - 1e-3 ? b : a));
  const along = shift.dot(axis);
  const across = shift.clone().addScaledVector(axis, -along);
  const centre = across.clone().add(axis.clone().cross(across).divideScalar(Math.tan(least / 2))).divideScalar(2);
  return { turn: Math.abs(turn), round: { axis: turn < 0 ? axis.clone().negate() : axis, centre }, points: steps.map((t) => point.clone().sub(centre).applyAxisAngle(axis, turn * t).add(centre).addScaledVector(axis, along * t)) };
}

// The point of the control under the pointer, and points in the model on the screen, in pixels.
const pointUnder = (v: Viewer) => v.page.evaluate(([x, y]) => (window as any).kinebrick.interaction.hitAt(x, y)?.point.toArray() ?? null, v.pointer()) as Promise<[number, number, number] | null>;
const onScreen = (v: Viewer, points: Vector3[]): Promise<[number, number][]> =>
  v.page.evaluate((points) => {
    const { camera, ldrawSpace, renderer } = (window as any).kinebrick.setup;
    const r = renderer.domElement.getBoundingClientRect();
    return points.map((p) => {
      const q = camera.position.clone().fromArray(p).applyMatrix4(ldrawSpace.matrixWorld).project(camera);
      return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height] as [number, number];
    });
  }, points.map((p) => p.toArray()));

// The way home on the screen of a knob seen edge-on: that of its side nearest the camera, in pixels, for the whole turn, as the
// page takes it (turnTowards). Null where it isn't seen edge-on.
async function sideHome(v: Viewer, point: Vector3, back: ReturnType<typeof pathHome>): Promise<[number, number] | null> {
  if (!back.round) return null;
  const { axis, centre } = back.round;
  const eye = new Vector3(...(await v.page.evaluate(() => { const { camera, ldrawSpace } = (window as any).kinebrick.setup; return ldrawSpace.worldToLocal(camera.position.clone()).toArray() as [number, number, number]; })));
  if (Math.abs(point.clone().sub(eye).normalize().dot(axis)) >= EDGE_ON) return null;
  const hub = centre.clone().addScaledVector(axis, point.clone().sub(centre).dot(axis));
  const near = eye.sub(hub);
  near.addScaledVector(axis, -near.dot(axis)).setLength(point.distanceTo(hub));
  const side = hub.add(near);
  const [a, b] = await onScreen(v, [side, side.clone().add(axis.clone().cross(near))]);
  return [(b[0] - a[0]) * back.turn, (b[1] - a[1]) * back.turn];
}

// Which way the grabbed point goes on the screen as the control's own joint turns back to where it stood, as a unit vector in
// pixels: asked of the solver. Null where that joint has no way back to go, or the pointer is not on the control.
const homeward = (v: Viewer, control: number, angles: Angles) =>
  v.page.evaluate(({ control, angles, x, y }) => {
    const k = (window as any).kinebrick;
    const { kin, mech } = k;
    const body = mech.bodyOf[control];
    const link = kin.parentLink(body);
    const hit = k.interaction.hitAt(x, y);
    const was = link && angles.find(([joint]) => joint === link.joint);
    if (!was || !hit || mech.bodyOf[hit.part] !== body) return null;
    const home = was[1] - kin.jointAngles[link.joint];
    const motion = Math.abs(home) < 1e-3 ? null : kin.jointMotion(link.joint, false);
    if (!motion) return null;
    const going = kin.pointVelocity(motion, body, hit.point).sub(kin.pointVelocity(motion, 0, hit.point));
    const r = k.setup.renderer.domElement.getBoundingClientRect();
    const px = (p: any) => { const q = p.clone().applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(k.setup.camera); return [((q.x + 1) / 2) * r.width, ((1 - q.y) / 2) * r.height]; };
    const [a, b] = [px(hit.point), px(hit.point.clone().addScaledVector(going.clone().normalize(), 30 * Math.sign(home)))];
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return going.length() > 1e-6 && far > 1 ? ([(b[0] - a[0]) / far, (b[1] - a[1]) / far] as [number, number]) : null;
  }, { control, angles, x: v.pointer()[0], y: v.pointer()[1] });

// The place where the way out left the model, put back exactly; false where the mechanism was read afresh since, which it fits no more.
const keepStanding = (v: Viewer) => v.page.evaluate(() => { const k = (window as any).kinebrick; (window as any).pullStands = { snap: k.kin.snapshot(), mech: k.mech }; });
const putBack = (v: Viewer) =>
  v.page.evaluate(() => {
    const k = (window as any).kinebrick;
    const stands = (window as any).pullStands;
    if (k.mech !== stands.mech) return false;
    k.kin.restore(stands.snap);
    k.setup.onMoved();
    return new Promise<boolean>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))));
  });

// The pulls home after a way out that began at `start`: the natural one from where the sweep's own motion left the control,
// with nothing put back before it; the others, only where that failed and until one brings it home, each from that same
// place. `stroke` is the way out's own: how far round (radians), or how far across the screen; `far`, how many pixels a
// straight pull goes, at least as far as home. `stood`: where earlier ways ended, to which this one's place is added.
// `knob`: the page turns the control like a knob (Kinematics.turnsLikeAKnob). Afterwards the model stands where the way out left it; `changed` where it can't, as a pull had the mechanism read afresh
// (it freed pins, or shifted a ring).
export async function pullHome(v: Viewer, control: number, start: Began, stroke: { round: number } | { dx: number; dy: number }, far: number, stood: number[][][], knob = false): Promise<{ home: PullsHome; changed: boolean }> {
  await standsStill(v, control);
  await v.letGoDone();
  const [gone] = await v.moved([control], start.place);
  const readAfresh = await v.page.evaluate(() => (window as any).pullBegan !== (window as any).kinebrick.mech);
  const out = readAfresh ? null : turnOf(start.angles, await anglesOf(v, control), null);
  const home: PullsHome = { out: [gone.ldu, gone.degrees, out && out[1]], pulls: [] };
  if (gone.ldu < FAR && gone.degrees < FAR && !(out && (Math.abs(out[1]) * 180) / Math.PI >= FAR)) return { home: { ...home, atHome: true }, changed: false };
  const place = await v.where([control]);
  for (const one of stood) {
    const [apart] = await v.moved([control], one);
    if (apart.ldu < SAME && apart.degrees < SAME) return { home: { ...home, same: true }, changed: false };
  }
  stood.push(place);
  await keepStanding(v);
  v.measures = false; // no frame figure counts a pull
  let stands = true;
  for (const kind of ['natural', 'path', 'joint', 'line'] as const) {
    if (home.pulls.length && !(stands = await putBack(v))) break;
    let by: Pull['by'] = kind === 'natural' ? 'straight' : kind;
    if (!(await v.aim(control))) {
      home.pulls.push({ by, notMade: `${await under(v, control)} in the way` });
      break;
    }
    const from = await v.where([control]);
    let points: [number, number][] = [];
    if (kind === 'natural' || kind === 'path') {
      const point = await pointUnder(v);
      const back = point && pathHome(motionHome(start.place, from), new Vector3(...point), out && out[1]);
      if (kind === 'path' && home.pulls[0].by === 'path') continue;
      const side = kind === 'natural' && knob && back ? await sideHome(v, new Vector3(...point!), back) : null;
      if (side) by = 'side';
      else if (kind === 'path' || (back && back.turn > STRAIGHT)) by = 'path';
      points = side ? [[v.pointer()[0] + side[0], v.pointer()[1] + side[1]]] : back ? await onScreen(v, back.points) : [];
      if (by === 'straight' || by === 'side') {
        const [x, y] = v.pointer();
        const last = points.at(-1) ?? [x, y];
        const long = Math.hypot(last[0] - x, last[1] - y);
        const reach = Math.max(far, long);
        points = long < 1 ? [] : Array.from({ length: 20 }, (_, i) => [x + ((last[0] - x) / long) * reach * ((i + 1) / 20), y + ((last[1] - y) / long) * reach * ((i + 1) / 20)]);
      }
      if (!points.length) {
        home.pulls.push({ by, notMade: 'its way home does not show on the screen' });
        break;
      }
    } else if (kind === 'joint') {
      const way = readAfresh ? null : await homeward(v, control, start.angles);
      if (!way) continue;
      points = Array.from({ length: 20 }, (_, i) => [v.pointer()[0] + (way[0] * far * (i + 1)) / 20, v.pointer()[1] + (way[1] * far * (i + 1)) / 20]);
    }
    const angles = await anglesOf(v, control);
    const freed = await freedPins(v);
    const centre = kind === 'line' && 'round' in stroke ? await v.centreOf(control) : undefined;
    // From here until the pointer lets go nothing is asked of the solver (see the head of this file).
    await v.press();
    if (kind !== 'line') await v.follow(points);
    else if ('round' in stroke) await v.turn(control, -stroke.round, centre);
    else await v.push(-stroke.dx, -stroke.dy);
    const holds = await v.page.evaluate((control) => {
      const { bodyOf } = (window as any).kinebrick.mech;
      const kept = (window as any).atRelease;
      return !kept || (kept.held !== null && bodyOf[kept.held] === bodyOf[control]) ? null : (kept.held ?? -1);
    }, control);
    const [pulled] = await v.moved([control], from, -1, 'release');
    const [left] = await v.moved([control], start.place, -1, 'release');
    const turned = out && turnOf(angles, await anglesOf(v, control, true), out[0]);
    const asked = (await freedPins(v)).filter((p) => !freed.includes(p));
    home.pulls.push({ by, home: Math.round(shareHome(home.out, [pulled.ldu, pulled.degrees, turned && turned[1]], [left.ldu, left.degrees]) * 100) / 100, ...(holds !== null ? { holds } : {}), ...(asked.length ? { pinsAsked: asked } : {}) });
    if (home.pulls.at(-1)!.holds === undefined && home.pulls.at(-1)!.home! >= HOME) break;
  }
  stands = stands && (await putBack(v));
  await v.letGoDone();
  await v.stops(); // what a pull met is no stop of a way out
  v.measures = true;
  return { home, changed: !stands };
}
const freedPins = (v: Viewer): Promise<number[]> => v.page.evaluate(() => (new URLSearchParams(location.search).get('free') ?? '').split(',').filter((s) => s).map(Number));

// What a function's record says of its pulls, control by control, in places where a control ended. `places`: where the
// natural pull was made; of these, by it on both pages the control stayed, and `none`: came home by no pull, `aimed`: by another;
// `second`: it came home by it on the page opened afresh; `once`: it could not be made there.
interface Control { control: string; places: number; none: number; aimed: number; second: number; once: number; notMade: string[] }
type Way = { kind: string; amount: number; n?: number; notMade?: string; cut?: string; home?: PullsHome };
export function pullsOf(fn: { B?: unknown[] } | undefined): Control[] {
  return ((fn?.B ?? []) as { control?: unknown; drags?: Way[] }[]).filter((b) => b.drags).map((b) => {
    const c: Control = { control: String(b.control), places: 0, none: 0, aimed: 0, second: 0, once: 0, notMade: [] };
    for (const w of b.drags!) {
      const over = w.notMade ?? w.cut;
      if (over) c.notMade.push(`push ${w.kind} ${w.n ?? w.amount}: ${over} in the way`);
      for (const p of w.home?.pulls ?? []) {
        if (p.notMade) c.notMade.push(`pull after ${w.kind} ${w.n ?? w.amount}: ${p.notMade}`);
        if (p.holds !== undefined) c.notMade.push(`pull after ${w.kind} ${w.n ?? w.amount}: the hand held ${p.holds < 0 ? 'nothing' : `p${p.holds}`}`);
      }
      const first = sorted(w.home?.pulls ?? []);
      if (first) c.places++;
      if (first !== 'aimed' && first !== 'none') continue;
      const again = sorted(w.home!.again?.pulls ?? []);
      if (again === 'home') c.second++;
      else if (again === null) c.once++;
      else if (first === 'none' && again === 'none') c.none++;
      else c.aimed++;
    }
    return c;
  });
}

// The report of the pulls: this record's against an earlier one's (which may have none). `none` and `aimed` are the lines that
// become "worse:" lines on the orchestrator's word; until then they are a report, as the others.
export interface PullLines { none: string[]; aimed: string[]; second: string[]; notMade: string[]; against: string[]; otherWay: string[] }
export const noLines = (): PullLines => ({ none: [], aimed: [], second: [], notMade: [], against: [], otherWay: [] });
type SweepRecord = { functions?: { function: number; B?: unknown[] }[] } | null | undefined;
export function pullLines(set: string, now: SweepRecord, then: SweepRecord): PullLines {
  const lines = noLines();
  for (const f of now?.functions ?? []) {
    const earlier = then?.functions?.find((g) => g.function === f.function);
    const hand = handLines(`${set} function ${f.function}`, f, earlier);
    lines.against.push(...hand.against);
    lines.otherWay.push(...hand.otherWay);
    const was = pullsOf(earlier);
    for (const c of pullsOf(f)) {
      const [part, before] = [`${set} function ${f.function}: ${c.control.split(' ')[0]}`, was.find((w) => w.control === c.control)];
      const had = (n: number | undefined) => (before?.places ? `had ${n}` : 'not pulled back before');
      if (c.none) lines.none.push(`${part} does not come back from ${c.none} of ${c.places} places, ${had(before?.none)}`);
      if (c.aimed) lines.aimed.push(`${part} comes back only when aimed afresh from ${c.aimed} of ${c.places} places, ${had(before?.aimed)}`);
      if (c.second) lines.second.push(`${part} came back the second time, from ${c.second} of ${c.places} places`);
      if (c.once) lines.second.push(`${part} did not come back from ${c.once} of ${c.places} places, and could not be pulled a second time`);
      for (const one of c.notMade) lines.notMade.push(`${part}, ${one}`);
    }
  }
  return lines;
}
export const PULL_TITLES: Record<keyof PullLines, string> = {
  none: 'Controls that a hand does not bring back by any pull (a report only)',
  aimed: 'Controls that do not come back by the natural pull, but when aimed afresh (a report only)',
  second: 'Did not come back the first time, but the second, on a page opened afresh (a report only)',
  notMade: 'Pushes and pulls not made, and pulls that held another part (a report only)',
  against: 'Controls that go against the hand (a report only; see hand-way.ts)',
  otherWay: 'Controls that the same stroke turns the other way than before (a report only)',
};
