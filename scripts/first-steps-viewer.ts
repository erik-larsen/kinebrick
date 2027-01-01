// The viewer as far as a row's first steps need it (src/first-steps.ts), in Node: for the tests, and for
// scripts/perf/first-steps-time.ts. It does what main.ts does round the steps (readAsBuilt, readWhereItIs,
// meshAfresh, afterSlide, slideOnAxle), without the drawing. What a set's list names as standing in the model's
// way (src/obstacles.ts) stops nothing here, unlike on the page: read again, the model is not carried back to
// where it had come (see readWhereItIs), so such a thing would stand elsewhere before it.

import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { Collisions, connectedPairs, keptFileName, pairNumber } from '../src/collisions.ts';
import { forgetTurnedHome, goesHomeSteps, holesInLineSteps, makesRoomSteps, shiftOrTurnFirstSteps, slideFirstSteps, turnToUpright, uprightSteps } from '../src/first-steps.ts';
import { pinOf } from '../src/inference/pins.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { inferMechanism, jointLeftOpen, likeParts, meshedOtherwise, meshNames, neverStops, turnsWithAWheel } from '../src/mechanism.ts';
import { NextSlide } from '../src/next-slide.ts';
import { turnFar } from '../src/pieces.ts';
import { placements } from '../src/placed.ts';
import { pointDirections, pushDirections, pushStep } from '../src/push.ts';
import { catchesOff, catchShifts, findCatches, findSliders, sliderMovedTo, sliderPosition } from '../src/shift.ts';
import { whereSlid } from '../src/slide.ts';
import { turnedBefore } from '../src/turned-before.ts';
import { hungOn, waysAsBuilt } from '../src/way-as-built.ts';
import { loadModel, readParts } from './load-model.ts';
import { partShapes } from './part-shapes.ts';

export interface FirstStep {
  part: number;
  by: number;
  slide?: boolean;
  place?: number | null;
}

// This thread's own processor time, in ms: other work on the machine does not count.
export const clock = () => {
  const { user, system } = (process as any).threadCpuUsage();
  return (user + system) / 1000;
};
const partOf = (ref: string) => Number(/^p(\d+)/.exec(ref)![1]);

// A function's first steps and its controls, from its set's list.
export function rowOf(set: string, number: number): { file: string; steps: FirstStep[]; controls: number[] } {
  const { curated } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const fn = curated.functions[number - 1];
  return { file: fn.model ?? curated.model, steps: fn.first.map((f: any) => ({ ...f, part: partOf(f.control) })), controls: [fn.control].flat().map(partOf) };
}

// The pairs of a model's parts that touch, or nearly, as built, from its kept file. With no such file it stops: taken for
// no pairs, those parts would count as run into, and a row could stop where it need not.
export function keptNear(model: string): [number, number][] {
  const file = `data/collisions/${keptFileName(model)}.json`;
  if (!existsSync(file)) throw new Error(`no kept collision pairs for ${model}: ${file} is missing`);
  return JSON.parse(readFileSync(file, 'utf-8')).near;
}

// `within`: only the parts whose middles are so near, in LDU, to a part of `steps` or `controls` are read
// (a test's time: the 42082 has 4,000), and those given are then numbered afresh.
export async function firstStepsViewer(row: { file: string; steps: FirstStep[]; controls: number[] }, within = Infinity) {
  let { file, steps, controls } = row;
  const whole = within === Infinity;
  const model = whole ? await loadModel(file, true) : readParts(file, true);
  const { table, text } = model;
  const all: PlacedPart[] = model.parts;
  let kept = all.map((_, i) => i);
  if (!whole) {
    const middle = (i: number) => new Vector3().setFromMatrixPosition(all[i].matrix);
    const about = [...steps.map((s) => s.part), ...controls].map(middle);
    kept = kept.filter((i) => !all[i].path && !all[i].flexible && !all[i].removed && about.some((a) => a.distanceTo(middle(i)) < within));
    const now = (part: number) => kept.indexOf(part);
    steps = steps.map((s) => ({ ...s, part: now(s.part) }));
    controls = controls.map(now);
  }
  const start = whole ? all : kept.map((i) => ({ ...all[i] }));
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  const freed = new Set<number>(); // the friction pins freed (see freePins)
  const readModel = (placed: PlacedPart[], slid: Set<number>, built: Set<string> | null = null) => {
    if (whole) return (model as any).read(placed, new Set(freed), new Set(slid), built);
    const mech = inferMechanism(placed, table, roles, [], new Set(), false, null, new Set(slid), null, built);
    return { parts: placed, mech, kin: new Kinematics(mech) };
  };
  let { mech, kin, parts } = whole ? (model as any) : readModel(start, new Set());
  const hungAsBuilt = hungOn(mech, kin);
  const wayAsBuilt = waysAsBuilt(start, () => hungAsBuilt);
  const builtMeshes = meshNames(mech.gears, mech.meshes); // these three as main.ts's
  let lasting = builtMeshes;
  const lastingNow = () => new Set([...builtMeshes, ...meshNames(mech.gears, mech.meshes)]);
  // A few parts' shapes are read from a text of their own, under a name no packed file has: partShapes
  // reads the packed file of a set that has one, and that holds the whole model.
  const line = ({ color, name, matrix: { elements: e } }: PlacedPart) => ['1', color, e[12], e[13], e[14], e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10], name].join(' ');
  const shapes = await (whole ? partShapes(file, text, start) : partShapes(file.replace(/\.(ldr|mpd)$/i, ', a few parts.$1'), start.map(line).join('\n'), start));

  const spent: Record<string, number> = { read: 0, collide: 0, watch: 0 };
  // `holes`: the readings at a hole's end, on the way of a slide (setup.slidOut); not in `read`.
  const count: Record<string, number> = { read: 0, collide: 0, watch: 0, holes: 0 };
  const timed = <T>(what: string, f: () => T): T => {
    const t = clock();
    try {
      return f();
    } finally {
      spent[what] += clock() - t;
      count[what]++;
    }
  };

  let before: number[] = [];
  const slid = new Set<number>();
  const slides = whole ? (model as any).slides : [];
  let sliders = findSliders(parts, mech, table, slides);
  let catches = findCatches(parts, sliders, mech.roles, []);
  const built = start.map((p) => p.matrix);
  const joined = () => {
    const connected = connectedPairs(mech);
    for (const c of catches) for (const ring of c.ring.riders ?? [c.ring.part]) connected.add(c.part < ring ? `${c.part},${ring}` : `${ring},${c.part}`);
    return connected;
  };
  const placeMoved = placements();
  const matrices = (): Matrix4[] => placeMoved(kin.poses, mech.bodyOf, parts.map((p: PlacedPart) => p.matrix));
  const connected0 = joined();
  const collisions = new Collisions(start.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected0, built, true);
  collisions.like = likeParts(mech, start);
  for (const key of collisions.faceToFace(mech, built).keys()) connected0.add(key);
  collisions.ignored = neverStops(mech);
  collisions.turning = turnsWithAWheel(mech, start.map((p) => p.matrix));
  const near = keptNear(file);
  const place = new Map(kept.map((i, k) => [i, k]));
  const nearNow = near.flatMap(([a, b]) => (place.has(a) && place.has(b) ? [pairNumber(place.get(a)!, place.get(b)!, start.length)] : []));
  collisions.setNear(collisions.candidates(mech.bodyOf, connected0, built), new Set(nearNow), built, matrices());
  collisions.prepare(1e9);

  const read = (placed: PlacedPart[], shifted = new Set<number>(), geared: [number, Set<number>][] = []) => {
    timed('read', () => ({ mech, kin, parts } = readModel(placed, slid, lasting)));
    sliders = findSliders(parts, mech, table, slides);
    catches = findCatches(parts, sliders, mech.roles, catches);
    timed('watch', () => {
      const connected = joined();
      collisions.ignored = neverStops(mech);
      collisions.turning = turnsWithAWheel(mech, parts.map((p: PlacedPart) => p.matrix));
      for (const key of collisions.faceToFace(mech, matrices()).keys()) connected.add(key);
      collisions.watch(mech.bodyOf, connected, matrices(), mech.bodyOf.map((b: number) => kin.whole(b)), null, shifted, geared);
    });
  };
  const partsNow = (): PlacedPart[] => {
    const back = kin.poses[0].clone().invert();
    return parts.map((p: PlacedPart, i: number) => ({ ...p, matrix: back.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(p.matrix) }));
  };
  // As main.ts's readAsBuilt and readWhereItIs (the frame carried back is left out).
  const readAsBuilt = (moves: Map<number, Matrix4>, posedAs = new Map<number, number>()) => {
    const back = kin.poses[0].clone().invert();
    const [was, wasKin, wasBefore] = [mech, kin, before];
    read(parts.map((p: PlacedPart, i: number) => {
      if (!moves.has(i)) return p;
      const body = back.clone().multiply(wasKin.poses[was.bodyOf[i]]);
      return { ...p, matrix: body.clone().invert().multiply(moves.get(i)!).multiply(body).multiply(p.matrix) };
    }), new Set(moves.keys()));
    before = turnedBefore(mech, was, was.joints.map((_: unknown, j: number) => wasBefore[j] ?? 0));
    kin.poseAsRead(was, wasKin.poses, wasKin.jointAngles, posedAs);
  };
  const readWhereItIs = (shifted = new Set<number>(), geared: [number, Set<number>][] = []) => {
    const [was, turns, places] = [mech, kin.jointAngles.map((a: number, j: number) => a + (before[j] ?? 0)), kin.poses.map((pose: Matrix4) => kin.poses[0].clone().invert().multiply(pose))];
    collisions.keepNearAsLoaded = true;
    lasting = lastingNow();
    read(partsNow(), shifted, geared);
    before = turnedBefore(mech, was, turns, (body) => places[body]);
  };
  // As main.ts's afterSlide.
  const afterSlide = (stays: number) => {
    const { moves, posedAs } = whereSlid(mech, kin);
    if (stays >= 0) slid.delete(stays);
    if (stays >= 0 || moves.size) readAsBuilt(moves, posedAs);
  };
  const meshAfresh = (firstStep: boolean) => {
    const now = partsNow();
    const shifts = catchShifts(now, table, catches);
    const moves = new Map<number, Matrix4>();
    if (shifts.size) {
      for (const [ring, to] of shifts) {
        const s = sliderOf(ring)!;
        const by = sliderMovedTo(now, table, s, to).multiply(now[ring].matrix.clone().invert());
        for (const i of s.riders ?? [ring]) moves.set(i, by);
      }
      readAsBuilt(moves);
    }
    const geared = meshedOtherwise(mech, kin.poses, lastingNow());
    if (geared.length || (firstStep && jointLeftOpen(mech, kin.poses))) readWhereItIs(new Set(moves.keys()), geared);
  };
  const sliderOf = (part: number) => sliders.find((s) => s.part === part || s.riders?.includes(part));
  const nextSlide = new NextSlide(slid, () => mech, (part) => turnToUpright(k, part) === null, () => readAsBuilt(new Map()), () => {});
  const setup = {
    camera: new PerspectiveCamera(),
    slideOf: (part: number) => {
      const s = sliderOf(part);
      return s ? { position: sliderPosition(partsNow(), table, s), built: sliderPosition(start, table, s), positions: s.positions } : null;
    },
    slideOnAxle: (part: number) => {
      nextSlide.begin(part);
      if (mech.slid?.includes(part)) return true;
      slid.add(part);
      readAsBuilt(new Map());
      return !!mech.slid?.includes(part);
    },
    slidOut: () => {
      const reads = count.read;
      afterSlide(-1);
      count.holes += count.read - reads;
      count.read = reads;
    },
    blockedBy: () => timed('collide', () => collisions.check(matrices())) ?? kin.atLimit(),
    // As main.ts's shift.
    shift: (part: number, position: number) => {
      const s = sliderOf(part)!;
      const now = partsNow();
      const by = sliderMovedTo(now, table, s, position).multiply(now[s.part].matrix.clone().invert());
      readAsBuilt(new Map((s.riders ?? [s.part]).map((i) => [i, by])));
    },
    onDragEnded: (firstStep = false, stays = -1) =>
      nextSlide.during(() => {
        meshAfresh(firstStep);
        if (slid.size) afterSlide(stays);
      }),
  };
  const interaction = {
    // As interaction.ts's turnSense: 1 where the part, turned counter-clockwise as seen from there, turns as its joint counts.
    turnSense(part: number, seenFrom: Vector3): number {
      const body = kin.whole(mech.bodyOf[part]);
      const { from, to, bodyB } = mech.joints[kin.parentLink(body)!.joint];
      return (bodyB === body ? 1 : -1) * (to.clone().sub(from).dot(seenFrom.clone().sub(from)) < 0 ? -1 : 1);
    },
    *turnPartSteps(part: number, by: number, seenFrom: Vector3, slice: number) {
      const body = kin.whole(mech.bodyOf[part]);
      const { joint } = kin.parentLink(body)!;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      yield* turnFar(kin, joint, by * interaction.turnSense(part, seenFrom), () => setup.blockedBy() === null, slice, matrices);
      kin.letGoAfterDrag();
    },
  };
  // The steps, one after another as main.ts's prepareRow does them. `early`: each slide asked for in the
  // reading of the step before (see next-slide.ts), or at its own step. `did` is told each step's result.
  function* run(early: boolean, did: (step: FirstStep, what: unknown) => void = () => {}): Generator<void, void> {
    for (const [i, f] of steps.entries()) {
      if (i) yield; // the page draws a frame between two steps, and a row can be stopped there
      const next = steps[i + 1];
      nextSlide.wants(early && next?.slide ? next.part : -1);
      if (f.slide) {
        yield* uprightSteps(k, f.part, 0.035);
        did(f, yield* slideFirstSteps(k, f.part, f.by, controls));
      } else did(f, yield* shiftOrTurnFirstSteps(k, f.part, f.by, f.place ?? null, 0.035));
      nextSlide.wants(-1);
    }
  }
  // The steps undone, the last first, as main.ts's prepareRow does it for the row played next (`putBack` and
  // `unslide` there, and unslideOnAxle). Whether each went back, or what kept one.
  function* putBack(worked: number[], held: number[]): Generator<void, boolean | string> {
    forgetTurnedHome(k);
    for (const [control, by] of yield* makesRoomSteps(k, [...steps].reverse().map(({ part, slide }) => ({ control: part, slide, worked, held })), 0.035)) k.madeRoom.set(control, by);
    for (const { part, by, slide } of [...steps].reverse()) {
      if (!slide) {
        const kept = yield* goesHomeSteps(k, part, worked, held, 0.035);
        if (kept !== null) return kept;
        continue;
      }
      yield* uprightSteps(k, part, 0.035, -by);
      const kept = yield* holesInLineSteps(k, loaded, part, worked, held, 0.035);
      if (kept !== null) return kept;
      if (!slid.has(part) && !setup.slideOnAxle(part)) return false;
      slid.delete(part);
      const back = kin.poses[0].clone().invert();
      const moves = new Map<number, Matrix4>();
      for (const i of mech.bodies[mech.bodyOf[part]].parts) {
        const toBuilt = start[i].matrix.clone().multiply(parts[i].matrix.clone().invert());
        const onFrame = back.clone().multiply(kin.poses[mech.bodyOf[i]]);
        if (!toBuilt.equals(new Matrix4())) moves.set(i, onFrame.clone().multiply(toBuilt).multiply(onFrame.clone().invert()));
      }
      readAsBuilt(moves);
    }
    return true;
  }
  const loaded = mech;
  // The friction pins of a row's `shift` freed, as the card frees them before the row's motor starts, with those that
  // turn as the model is loaded.
  const freePins = (pins: number[]) => {
    for (const c of loaded.connections) if (c.freed) freed.add(pinOf(c));
    for (const pin of pins) freed.add(pin);
    readAsBuilt(new Map());
  };
  const k = {
    get mech() { return mech; },
    get kin() { return kin; },
    matrices, setup, interaction, pushStep, pointDirections, pushDirections,
    turnsBefore: (joint: number) => before[joint] ?? 0,
    wayAsBuilt,
    catchOf: (ring: number) => catches.find((c) => c.ring.part === ring || c.ring.riders?.includes(ring))?.part ?? null,
    catchShiftsNow: () => [...catchShifts(partsNow(), table, catches)],
    catchesOff: () => catchesOff(partsNow(), start, table, catches),
    parts: start, steps, controls, kept, spent, count, slid, nextSlide, run, putBack, freePins, turnedHome: new Set<number>(), madeRoom: new Map<number, number>(),
  };
  return k;
}

// What a mechanism is, in words that hold for another reading of the same parts: its bodies, joints,
// meshes and connections by their parts.
export function mechanismInWords(mech: any): string[] {
  const parts = (b: number) => [...mech.bodies[b].parts].sort((x: number, y: number) => x - y).join('+');
  return [
    ...mech.bodies.map((_: unknown, b: number) => `body ${parts(b)}`),
    ...mech.joints.map((j: any) => `${j.asked ? 'asked ' : ''}${j.kind} ${[parts(j.bodyA), parts(j.bodyB)].sort().join(' | ')}`),
    ...mech.meshes.map((m: any) => `${m.kind} mesh ${mech.gears[m.gearA].part} ${mech.gears[m.gearB].part}`),
    ...mech.connections.map((c: any) => `${c.kind} connection ${c.male} ${c.female}`),
    `slid ${[...(mech.slid ?? [])].sort().join(' ')}`,
  ].sort();
}
