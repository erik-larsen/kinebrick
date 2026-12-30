import { whichTells } from '../../src/givesWay.ts';
import type { Viewer } from './drag.ts';

// Whether a hand brings a control back (the orchestrator, 30 December 2026): the sweep pushed each control out and
// never pulled it back, so a control that went to its end and stayed there was seen by no test. After a way out the
// hand lets go, waits until the control stands still, takes it again and pulls it towards home. A report only: no
// verdict reads it.
//
// Left out by right: a control for which the check found no end (a wheel), a motor, a stepper's wheel and paddles, what goes home by itself (on a
// spring, or by its weight), and what stands less than FAR from where the way began.
//
// WHERE THE MEASURE ASKS: everything it asks of the page (where the control stands, its joints' angles, which way
// is home) it asks before the press; from the press until the pointer lets go it asks nothing of the solver, as a hand
// does not. The 42022's knob stayed at its end by a rounding right after the press (gate 764), and a question in
// between would have been a motion of its own there. The part that the hand held is read as the pointer lets go
// (keepAtRelease in drag.ts).

export const FAR = 2; // LDU or degrees: a control that stands nearer to home than this is home
export const HOME = 0.5; // the share of the way out that a pull must bring back (the orchestrator, 30 December 2026)
const STILL_MS = 6000; // the longest wait for the control to stand still: 2.6 s was the most in 326 ways
const SAME = 1; // LDU and degrees: two ways that end nearer than this end at the same place

// How far a control went: LDU, degrees, and the turn of the joint that tells its motion, with its sign; null where the
// mechanism was read afresh meanwhile, whose joints have other numbers then.
export type Went = [number, number, number | null];

// One pull. `by`: `joint`, straight along the way that the grabbed point goes as the control's own joint turns home;
// `line`, against the way out's own stroke; `arc`, back along the circle by which the grabbed point came. `home`: how far
// it came, as a share of the way out (1 is home, 2 as far past it). `holds`: the part that the hand held, where that
// was not the control (-1: none): such a pull counts for nothing. `notMade`: what lay over the control, which could not be taken.
export interface Pull {
  by: 'joint' | 'line' | 'arc';
  home?: number;
  holds?: number;
  pinsAsked?: number[];
  notMade?: string;
}
// The pulls after one way out, kept with it in the record. `same`: the way ended where an earlier one had, and is not pulled again.
// `again`: the same way and its pulls once more, on a page opened afresh, where every pull made here failed.
export interface PullsHome {
  out: Went;
  same?: true;
  pulls: Pull[];
  again?: PullsHome | null; // null: the control was not seen there, or did not go as far
}

const made = (pulls: Pull[]) => pulls.filter((p) => p.home !== undefined && p.holds === undefined);
export const cameHome = (pulls: Pull[]) => made(pulls).some((p) => p.home! >= HOME);
export const stayed = (pulls: Pull[]) => made(pulls).length > 0 && !cameHome(pulls);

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

// Which way the grabbed point goes home on the screen, as the control's own joint turns back to where it stood: as a
// unit vector in pixels, and as points on its circle. Null where that joint has no way back to go, or the pointer is not on the control.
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
    const px = (p: any): [number, number] => { const q = p.clone().applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(k.setup.camera); return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height]; };
    const [a, b] = [px(hit.point), px(hit.point.clone().addScaledVector(going.clone().normalize(), 30 * Math.sign(home)))];
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // The circle about the joint's axis, in the sense in which the point goes as the joint turns on.
    const joint = mech.joints[link.joint];
    const P = kin.poses[joint.bodyA === body ? joint.bodyB : joint.bodyA];
    const from = joint.from.clone().applyMatrix4(P);
    const axis = joint.to.clone().applyMatrix4(P).sub(from).normalize();
    const out = hit.point.clone().sub(from);
    const sense = Math.sign(axis.clone().cross(out).dot(going));
    const arc = Array.from({ length: 25 }, (_, i) => px(out.clone().applyAxisAngle(axis, (sense * home * (i + 1)) / 25).add(from)));
    return { way: going.length() > 1e-6 && far > 1 ? ([(b[0] - a[0]) / far, (b[1] - a[1]) / far] as [number, number]) : null, arc };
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

// The pulls home after a way out that began at `start`, the first from where the sweep's own motion left the control,
// with nothing put back before it; each later one, only after a pull that failed, from that same place. `stroke` is
// the way out's own: how far round (radians), or how far across the screen. `stood`: where earlier ways ended, to
// which this one's place is added. Afterwards the model stands where the way out left it; `changed` where it can't, as a pull
// had the mechanism read afresh (it freed pins, or shifted a ring).
export async function pullHome(v: Viewer, control: number, start: Began, stroke: { round: number } | { dx: number; dy: number }, far: number, stood: number[][][]): Promise<{ home: PullsHome | null; changed: boolean }> {
  await standsStill(v, control);
  await v.letGoDone();
  const [gone] = await v.moved([control], start.place);
  const readAfresh = await v.page.evaluate(() => (window as any).pullBegan !== (window as any).kinebrick.mech);
  const out = readAfresh ? null : turnOf(start.angles, await anglesOf(v, control), null);
  if (gone.ldu < FAR && gone.degrees < FAR && !(out && (Math.abs(out[1]) * 180) / Math.PI >= FAR)) return { home: null, changed: false };
  const home: PullsHome = { out: [gone.ldu, gone.degrees, out && out[1]], pulls: [] };
  const place = await v.where([control]);
  for (const one of stood) {
    const [apart] = await v.moved([control], one);
    if (apart.ldu < SAME && apart.degrees < SAME) return { home: { ...home, same: true }, changed: false };
  }
  stood.push(place);
  await keepStanding(v);
  v.measures = false; // no frame figure counts a pull
  let stands = true;
  for (const by of ['joint', 'line', 'arc'] as const) {
    if (home.pulls.length && !(stands = await putBack(v))) break;
    if (!(await v.aim(control))) {
      home.pulls.push({ by, notMade: await under(v, control) });
      break;
    }
    const to = by === 'line' || readAfresh ? null : await homeward(v, control, start.angles);
    if (by === 'joint' ? !to?.way : by === 'arc' ? !to : false) continue;
    const from = await v.where([control]);
    const angles = await anglesOf(v, control);
    const freed = await freedPins(v);
    const centre = 'round' in stroke ? await v.centreOf(control) : undefined;
    // From here until the pointer lets go nothing is asked of the solver (see the head of this file).
    await v.press();
    if (by === 'joint') await v.push(far * to!.way![0], far * to!.way![1]);
    else if (by === 'arc') await v.follow(to!.arc);
    else if ('round' in stroke) await v.turn(control, -stroke.round, centre);
    else await v.push(-stroke.dx, -stroke.dy);
    // Null where it held the control, or a part of one body with it; nothing is kept of a valve's lever (endStroke).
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
    if (cameHome(home.pulls)) break;
  }
  stands = stands && (await putBack(v));
  await v.letGoDone();
  await v.stops(); // what a pull met is no stop of a way out
  v.measures = true;
  return { home, changed: !stands };
}
const freedPins = (v: Viewer): Promise<number[]> => v.page.evaluate(() => (new URLSearchParams(location.search).get('free') ?? '').split(',').filter((s) => s).map(Number));

// What a function's record says of its pulls, control by control.
// `places`: where a pull was made; of these `stay`: the control came home by none, here and on the page opened afresh;
// `second`: by none here, by one there; `once`: by none here, and there no pull could be made; `later`: by the second or third pull.
interface Control { control: string; places: number; stay: number; second: number; once: number; later: number; notMade: string[] }
type Way = { kind: string; amount: number; notMade?: string; cut?: string; home?: PullsHome };
export function pullsOf(fn: { B?: unknown[] } | undefined): Control[] {
  return ((fn?.B ?? []) as { control?: unknown; drags?: Way[] }[]).filter((b) => b.drags).map((b) => {
    const pulled = b.drags!.flatMap((w) => (w.home && !w.home.same ? [w.home] : []));
    const failed = pulled.filter((h) => stayed(h.pulls));
    const [stay, second] = [failed.filter((h) => h.again && stayed(h.again.pulls)), failed.filter((h) => h.again && cameHome(h.again.pulls))];
    return {
      control: String(b.control),
      places: pulled.filter((h) => made(h.pulls).length).length,
      stay: stay.length,
      second: second.length,
      once: failed.length - stay.length - second.length,
      later: pulled.filter((h) => cameHome(h.pulls) && made(h.pulls)[0].home! < HOME).length,
      notMade: [
        ...b.drags!.flatMap((w) => (w.notMade ?? w.cut ? [`push ${w.kind} ${w.amount}: ${w.notMade ?? w.cut} in the way`] : [])),
        ...b.drags!.flatMap((w) => (w.home?.pulls ?? []).flatMap((p) => (p.notMade ? [`pull after ${w.kind} ${w.amount}: ${p.notMade} in the way`] : []))),
      ],
    };
  });
}

// The report of the pulls: this record's against an earlier one's (which may have none). `stay` are the lines that become
// "worse:" lines on the orchestrator's word; until then they are a report, as the others.
export interface PullLines { stay: string[]; second: string[]; later: string[]; notMade: string[] }
type SweepRecord = { functions?: { function: number; B?: unknown[] }[] } | null | undefined;
export function pullLines(set: string, now: SweepRecord, then: SweepRecord): PullLines {
  const lines: PullLines = { stay: [], second: [], later: [], notMade: [] };
  for (const f of now?.functions ?? []) {
    const was = pullsOf(then?.functions?.find((g) => g.function === f.function));
    for (const c of pullsOf(f)) {
      const [part, name] = [`${set} function ${f.function}: ${c.control.split(' ')[0]}`, was.find((w) => w.control === c.control)];
      const had = name && name.places ? `had ${name.stay}` : 'not pulled back before';
      if (c.stay) lines.stay.push(`${part} does not come back from ${c.stay} of ${c.places} places, ${had}`);
      if (c.second) lines.second.push(`${part} came back the second time, from ${c.second} of ${c.places} places`);
      if (c.once) lines.second.push(`${part} did not come back from ${c.once} of ${c.places} places, and could not be pulled a second time`);
      if (c.later) lines.later.push(`${part} came back, but not by the first pull, from ${c.later} of ${c.places} places`);
      for (const one of c.notMade) lines.notMade.push(`${part}, ${one}`);
    }
  }
  return lines;
}
export const PULL_TITLES: Record<keyof PullLines, string> = {
  stay: 'Controls that a hand does not bring back (a report only)',
  second: 'Did not come back the first time, but the second, on a page opened afresh (a report only)',
  later: 'Came back, but not by the first pull (a report only)',
  notMade: 'Pushes and pulls not made, with what lay over the control (a report only)',
};
