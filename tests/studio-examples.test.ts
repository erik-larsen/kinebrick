import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { type Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { findMeshes } from '../src/inference/gears.ts';
import { Kinematics } from '../src/kinematics.ts';
import { modelSettings } from '../src/ldr.ts';
import { type Mechanism, neverStops } from '../src/mechanism.ts';
import { placements } from '../src/placed.ts';
import { slidePart } from '../src/slide.ts';
import { drivenSide, slipClutchParts } from '../src/slip.ts';
import { hangOn, weightStop } from '../src/weigh.ts';

// Kinebrick Studio's example models (models/studio-examples/, see its README), each read and moved
// as our viewer would, and asked for what its own first line says it does. Where Kinebrick doesn't
// do that yet, the test is a known gap: written as it should be, and expected to fail (`gap` below),
// so the gap is counted, and the day it's mended its test says so. Nothing here is a reason for a
// rule in the solver: the official sets come first. Needs the library in ldraw/.
//
// Their files carry Studio's own `0 !KINEBRICK` lines (what is on the ground, what has weight, the
// timeline). Kinebrick reads none of them: each is passed over as a comment, and what a test
// needs from one (which part has weight) is written in the test.
const FOLDER = 'models/studio-examples/';
const ready = existsSync('ldraw/parts');
const works = it.skipIf(!ready);
const TURN = 2 * Math.PI;
const DEGREE = Math.PI / 180;

// A known gap: `measure` finds what Kinebrick does, and `wanted` says what it should be, which fails
// today. A fault in the measuring itself is no gap: then nothing fails here, and vitest reports that.
function gap(what: string, cause: string, measure: () => Promise<number>, wanted: (found: number) => void) {
  (ready ? it.fails : it.skip)(`${what} (known gap: ${cause})`, async () => {
    let found: number;
    try {
      found = await measure();
    } catch (error) {
      console.error(error);
      return;
    }
    wanted(found);
  }, 60_000);
}

type Loaded = Awaited<ReturnType<typeof loadModel>> & { shapes: { shape: import('../src/collisions.ts').PartMesh[] }[] };
const opened = new Map<string, Promise<Loaded>>();
function open(name: string): Promise<Loaded> {
  if (!opened.has(name)) {
    opened.set(name, (async () => {
      const file = `${FOLDER}${name}.ldr`;
      const read = readParts(file, true);
      const shapes = await partShapes(file, read.text, read.parts);
      return { ...(await loadModel(file, true, undefined, shapes)), shapes };
    })());
  }
  return opened.get(name)!;
}

// The model ready to move, with the collision test, the parts that give way to a push, and the
// bodies of the parts `hangs` hanging by their weight. Parts are numbered from 0, as in the file.
async function setUp(name: string, options: { hangs?: number[]; mech?: Mechanism } = {}) {
  const { parts, shapes, mech: asRead } = await open(name);
  const mech = options.mech ?? asRead;
  const kin = new Kinematics(mech);
  const built = parts.map((p) => p.matrix);
  const meshes = parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape));
  hangOn(kin, parts, meshes, (options.hangs ?? []).flatMap((p) => mech.bodies[mech.bodyOf[p]].parts));
  const connected = connectedPairs(mech);
  const collisions = new Collisions(meshes, mech.bodyOf, connected, built, false);
  for (const pair of collisions.faceToFace(mech, built).keys()) connected.add(pair);
  collisions.watch(mech.bodyOf, connected, built);
  collisions.ignored = neverStops(mech);
  const place = placements();
  const placed = () => place(kin.poses, mech.bodyOf, built).slice();
  const stop = options.hangs ? weightStop(mech, parts, meshes, built, null, new Set(mech.loose)) : null;
  const hanging = [...kin.weightBodies()].flatMap((b) => mech.bodies[b].parts);
  // Lets the parts that hang come to rest.
  const settle = (steps = 600) => {
    if (stop) kin.weightSettle(steps, () => stop(placed(), hanging) === null);
  };
  let met: ReturnType<Collisions['check']> = null;
  const allowed = () => {
    met = collisions.check(placed(), kin.movedBy);
    kin.met = () => met;
    return met === null && kin.atLimit() === null;
  };
  // Turns a part by its joint as the viewer drags it, in steps, until it stops; how far it went.
  // What hangs settles after each step, and `each` then sees it.
  const turn = (part: number, by: number, step = 0.02, each: () => void = () => {}) => {
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let went = 0;
    while (Math.abs(went) < Math.abs(by) - 1e-9) {
      const now = Math.sign(by) * Math.min(step, Math.abs(by) - Math.abs(went));
      const got = kin.turnJoint(joint, now, allowed);
      went += got;
      settle(10);
      each();
      if (Math.abs(got) < Math.abs(now) * 0.5) break;
    }
    kin.letGoAfterDrag();
    return went;
  };
  // How far a part's body has turned about `axis` in the model, right-handed, within half a turn:
  // against the body of the part `ground`, where that isn't the model's largest body.
  const angle = (part: number, axis: Vector3, ground?: number) => {
    const pose = kin.poses[mech.bodyOf[part]].clone();
    if (ground !== undefined) pose.premultiply(kin.poses[mech.bodyOf[ground]].clone().invert());
    const q = new Quaternion().setFromRotationMatrix(pose);
    const half = Math.atan2(new Vector3(q.x, q.y, q.z).dot(axis), q.w);
    return 2 * (half > Math.PI / 2 ? half - Math.PI : half < -Math.PI / 2 ? half + Math.PI : half);
  };
  const at = (part: number) => new Vector3().setFromMatrixPosition(placed()[part]);
  return { kin, mech, parts, turn, settle, angle, at };
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

// Each model: how many parts, bodies and joints, and how many of its parts are Studio's own
// generated ones, whose shapes are in its file.
const MODELS: [name: string, parts: number, own: number, bodies: number, joints: number][] = [
  ['9V speed regulator', 4, 1, 2, 1],
  ['Battery box and motor', 5, 1, 2, 1],
  ['Cam', 18, 0, 4, 3],
  ['Crank and rocker', 22, 0, 5, 5],
  ['Geneva drive', 18, 0, 3, 2],
  ['Linear actuator', 30, 0, 7, 8],
  ['Pendulum', 15, 0, 2, 1],
  ['Ratchet', 10, 0, 3, 2],
  ['Seesaw', 18, 0, 2, 1],
  ['Two cranks from one motor', 29, 0, 8, 9],
  ['wip/Band lever', 8, 1, 5, 4],
  ['wip/Chain', 30, 0, 3, 2],
  ['wip/Crown gear', 15, 0, 3, 2],
  ['wip/Flexible axle', 8, 1, 1, 0],
  ['wip/Friction drive', 5, 0, 3, 2],
  ['wip/Gear tensioner', 12, 1, 7, 6],
  ['wip/Knob wheels', 12, 0, 4, 3],
  ['wip/Latch', 22, 0, 4, 3],
  ['wip/Old turntable', 8, 0, 3, 2],
  ['wip/Sliding gearbox', 49, 0, 7, 6],
  ['wip/Slip clutch', 8, 0, 3, 2],
  ['wip/Steering link', 8, 0, 4, 4],
  ['wip/Tread', 23, 0, 3, 2],
  ['wip/Tripped ratchet', 19, 0, 4, 3],
  ['wip/Turntable', 9, 0, 3, 2],
  ['wip/Worm drive', 5, 0, 3, 2],
  ['conn/bevel-24014', 3, 0, 1, 0],
  ['conn/gears_8_24_half', 8, 0, 3, 2],
  ['conn/gears_tilted', 6, 0, 1, 0],
  ['conn/turntable-60-gears', 4, 0, 2, 1],
];

describe("Kinebrick Studio's example models", () => {
  const files = [['', FOLDER], ['wip/', `${FOLDER}wip/`], ['conn/', `${FOLDER}conn/`]].flatMap(([under, folder]) => readdirSync(folder).filter((f) => /\.(ldr|mpd)$/.test(f)).map((f) => under + f.replace(/\.ldr$/, '')));

  it('are all listed here', () => {
    expect(MODELS.map(([name]) => name).sort()).toEqual(files.sort());
  });

  it("keep Studio's own lines, and Kinebrick takes no setting from one", () => {
    for (const name of files) {
      const text = readFileSync(`${FOLDER}${name}.ldr`, 'utf-8');
      expect(text, name).toMatch(/0 !LICENSE Licensed under CC BY 4\.0/);
      expect(modelSettings(text), name).toEqual({});
    }
  });

  it.skipIf(!ready).each(MODELS)('%s reads, with every part found', async (name, count, own, bodies, joints) => {
    const { parts, mech, shapes, text } = await open(name);
    const notInLibrary = parts.filter((p) => !existsSync(`ldraw/parts/${p.name}`));
    for (const p of notInLibrary) expect(text).toMatch(new RegExp(`0 FILE ${p.name.replace('.', '\\.')}`, 'i'));
    parts.forEach((p, i) => expect(shapes[i].shape.length, p.name).toBeGreaterThan(0));
    expect([parts.length, notInLibrary.length, mech.bodies.length, mech.joints.length]).toEqual([count, own, bodies, joints]);
  });
});

// How far `driven` turns for each turn of `drive`, each about its own axis in the model.
async function ratio(name: string, [drive, driveAxis]: [number, Vector3], [driven, drivenAxis]: [number, Vector3], by = 0.6, ground?: number): Promise<number> {
  const { turn, angle } = await setUp(name);
  expect(turn(drive, by)).toBeCloseTo(by, 6);
  return angle(driven, drivenAxis, ground) / angle(drive, driveAxis, ground);
}

describe('gears, chains and links turn each other as their first lines say', () => {
  works('8 teeth turn 24 a third as fast, the other way', async () => {
    expect(await ratio('conn/gears_8_24_half', [7, Y], [5, Y])).toBeCloseTo(-1 / 3, 4);
  }, 60_000);

  works('the crown gear turns the 8-tooth gear at right angles to it, three times as fast', async () => {
    expect(Math.abs(await ratio('wip/Crown gear', [4, Z], [5, X]))).toBeCloseTo(3, 4);
  }, 60_000);

  works('the worm turns the 24-tooth gear one tooth a turn, and the gear never turns the worm', async () => {
    expect(Math.abs(await ratio('wip/Worm drive', [0, Z], [1, Y], 2.4))).toBeCloseTo(1 / 24, 4);
    const back = await setUp('wip/Worm drive');
    expect(back.turn(1, 0.3)).toBe(0);
    expect(back.kin.lockedBy(back.mech.bodyOf[1])).toBe('worm');
  }, 60_000);

  works('the turntables turn 20 to 28 and 24 to 56, the other way', async () => {
    expect(await ratio('wip/Turntable', [2, Y], [1, Y])).toBeCloseTo(-20 / 28, 4);
    expect(await ratio('wip/Old turntable', [2, Y], [1, Y])).toBeCloseTo(-24 / 56, 4);
  }, 60_000);

  works('the chain carries the turn from 16 teeth to 24, the same way at two thirds of the speed', async () => {
    expect(await ratio('wip/Chain', [1, Z], [2, Z])).toBeCloseTo(2 / 3, 3);
  }, 60_000);

  works('the tread carries the turn from one sprocket to the other, 1:1', async () => {
    // Both turn on the frame, whose axle is p20.
    expect(Math.abs(await ratio('wip/Tread', [1, Z], [0, Z], 0.6, 20))).toBeCloseTo(1, 3);
  }, 60_000);

  gap('the two sprockets in one tread turn the same way', "the reading takes one sprocket with its treads for the model's frame, and so the frame that carries both for a wheel in the tread", async () => ratio('wip/Tread', [1, Z], [0, Z], 0.6, 20), (turned) => expect(turned).toBeCloseTo(1, 3));

  works('the three knob wheels turn each other 1:1, the two side by side opposite ways', async () => {
    expect(await ratio('wip/Knob wheels', [6, Y], [7, Y])).toBeCloseTo(-1, 4);
    expect(Math.abs(await ratio('wip/Knob wheels', [6, Y], [8, Z]))).toBeCloseTo(1, 4);
  }, 60_000);

  works('the steering link takes the yellow arm along with the red one, to either side', async () => {
    // Studio swings the red arm 24 degrees (0.419 rad) either way. The beam both arms turn on is p0.
    expect(await ratio('wip/Steering link', [4, Y], [1, Y], 0.419, 0)).toBeCloseTo(1, 3);
    expect(await ratio('wip/Steering link', [4, Y], [1, Y], -0.419, 0)).toBeCloseTo(1, 3);
  }, 60_000);

  works("the 60-tooth turntable's 24-tooth gear and worm both mesh with it", async () => {
    // Nothing in the file holds the two gears, so which gears mesh is asked with each as a body of its own.
    const { mech, parts } = await open('conn/turntable-60-gears');
    const gears = mech.gears.map((g) => ({ ...g, body: g.part }));
    const found = findMeshes(gears).map((m) => [m.kind, parts[gears[m.gearA].part].name, gears[m.gearA].teeth, parts[gears[m.gearB].part].name, gears[m.gearB].teeth]);
    expect(found).toEqual([['spur', '18938.dat', 60, '3648b.dat', 24], ['worm', '4716.dat', 1, '18938.dat', 60]]);
  }, 60_000);

  gap('three pairs of gears mesh on axes a few degrees apart', 'side by side, gears mesh here only on parallel axes, and these are 14, 14 and 3 degrees apart', async () => {
    const { mech } = await open('conn/gears_tilted');
    expect(mech.gears).toHaveLength(6);
    return findMeshes(mech.gears.map((g) => ({ ...g, body: g.part }))).length;
  }, (meshes) => expect(meshes).toBe(3));

  gap('a double bevel gear with an axle extension (24014) turns the two beside it', 'our connection table has no gear for the part', async () => (await open('conn/bevel-24014')).mech.gears.length, (gears) => expect(gears).toBe(3));

  gap('one disk turns the other by rubbing on its rim', 'nothing here turns by friction between rims', async () => ratio('wip/Friction drive', [2, Z], [4, Z]), (turned) => expect(turned).toBeCloseTo(-1, 2));

  gap('the flexible axle carries the turn round the corner', 'a bent axle is drawn, not read as a shaft, so the two gears are on nothing', async () => (await open('wip/Flexible axle')).mech.joints.length, (joints) => expect(joints).toBe(2));
});

describe('cranks, cams and the actuator', () => {
  // The least and the most of `now` while `part` turns.
  const swing = (m: Awaited<ReturnType<typeof setUp>>, part: number, by: number, now: () => number, step = 0.05) => {
    const seen = [now()];
    const went = m.turn(part, by, step, () => seen.push(now()));
    return { went, low: Math.min(...seen), high: Math.max(...seen), seen };
  };

  works('the crank goes right round, and the long blue bar swings to and fro', async () => {
    const m = await setUp('Crank and rocker');
    // Three turns of the motor's 8-tooth gear are one of the crank.
    const { went, low, high } = swing(m, 6, 6 * TURN, () => m.angle(5, Z));
    expect(went).toBeCloseTo(6 * TURN, 6);
    expect((high - low) / DEGREE).toBeCloseTo(59.1, 1);
    // After two turns of the crank the bar is back where it was.
    expect(m.angle(5, Z)).toBeCloseTo(0, 2);
  }, 60_000);

  works('both cranks turn the same way from one motor, each swinging its bar', async () => {
    const m = await setUp('Two cranks from one motor');
    m.turn(13, 1.5, 0.05);
    expect(m.angle(1, Z)).toBeCloseTo(-0.5, 4);
    expect(m.angle(7, Z)).toBeCloseTo(-0.5, 4);
    for (const bar of [6, 12]) {
      const { went, low, high } = swing(await setUp('Two cranks from one motor').then((n) => Object.assign(m, n)), 13, 3 * TURN, () => m.angle(bar, Z));
      expect(went).toBeCloseTo(3 * TURN, 6);
      expect((high - low) / DEGREE).toBeCloseTo(59.1, 1);
    }
  }, 60_000);

  works('the lobe lifts the long blue arm and lets it fall back, once a turn, whichever way it turns', async () => {
    for (const way of [1, -1]) {
      const m = await setUp('Cam', { hangs: [6] });
      m.settle();
      const rest = m.angle(6, Z);
      const { went, seen } = swing(m, 1, way * 2 * TURN, () => Math.abs(m.angle(6, Z) - rest) / DEGREE);
      expect(Math.abs(went)).toBeCloseTo(2 * TURN, 6);
      expect(Math.max(...seen)).toBeCloseTo(25, 0);
      expect(seen.filter((lift, i) => i > 0 && lift > 5 && seen[i - 1] <= 5)).toHaveLength(2);
      expect(seen.filter((lift, i) => i > 0 && lift <= 5 && seen[i - 1] > 5)).toHaveLength(2);
    }
  }, 60_000);

  // The piston's end, as far from the cylinder's as the actuator is long.
  const length = (m: Awaited<ReturnType<typeof setUp>>) => m.at(2).distanceTo(m.at(4));

  works('three turns of the actuator push the piston out 9.11 LDU, and turned back they pull it in', async () => {
    for (const way of [1, -1]) {
      const m = await setUp('Linear actuator');
      const before = length(m);
      expect(Math.abs(m.turn(3, way * 3 * TURN))).toBeCloseTo(3 * TURN, 6);
      // 3.038 LDU a turn by Studio's data, and 3.017 by ours: within one in a hundred.
      expect(Math.abs(way * (length(m) - before) / 9.11 - 1)).toBeLessThan(0.01);
    }
  }, 60_000);

  works("the actuator's rocker doesn't move it", async () => {
    const m = await setUp('Linear actuator');
    expect(m.turn(1, 0.2)).toBe(0);
    expect(m.kin.lockedBy(m.mech.bodyOf[1])).toBe('actuator');
  }, 60_000);

  gap("at the end of its travel the actuator's own clutch slips, and its input turns on", "the solver has no clutch inside an actuator: the piston's end stops the input", async () => (await setUp('Linear actuator')).turn(3, 20 * TURN, 0.05) / TURN, (turns) => expect(turns).toBeCloseTo(20, 3));

  works("the crank's axle pushes the Geneva star round by a quarter turn", async () => {
    const m = await setUp('Geneva drive');
    const { went, low, high } = swing(m, 7, TURN, () => m.angle(3, Y), 0.02);
    expect(went).toBeCloseTo(TURN, 6);
    expect((high - low) / DEGREE).toBeCloseTo(90, -1);
  }, 60_000);

  gap('the star stays where the crank leaves it, a quarter turn on', 'a part that gives way to a push comes back once the push is over', async () => {
    const m = await setUp('Geneva drive');
    m.turn(7, TURN);
    return Math.abs(m.angle(3, Y)) / DEGREE;
  }, (turned) => expect(turned).toBeCloseTo(90, -1));
});

describe('weight, pawls and catches', () => {
  works('the pendulum, let go level, comes to rest hanging down', async () => {
    const m = await setUp('Pendulum', { hangs: [2] });
    m.settle();
    expect(Math.abs(m.angle(2, Z)) / DEGREE).toBeCloseTo(90, 1);
  }, 60_000);

  gap('the pendulum swings past the bottom, to and fro, before it rests', 'a part settles under its weight without momentum', async () => {
    const m = await setUp('Pendulum', { hangs: [2] });
    let most = 0;
    for (let i = 0; i < 200; i++) {
      m.settle(1);
      most = Math.max(most, Math.abs(m.angle(2, Z)) / DEGREE);
    }
    return most;
  }, (most) => expect(most).toBeGreaterThan(95));

  works('the seesaw tips to its heavy end and rests on the beam below', async () => {
    const m = await setUp('Seesaw', { hangs: [2] });
    m.settle();
    const tipped = Math.abs(m.angle(2, Z)) / DEGREE;
    expect(tipped).toBeCloseTo(45, 0);
    m.settle();
    expect(Math.abs(m.angle(2, Z)) / DEGREE).toBeCloseTo(tipped, 1);
  }, 60_000);

  works("the ratchet's pawl falls on the gear, and is lifted tooth by tooth", async () => {
    const m = await setUp('Ratchet', { hangs: [3] });
    m.settle();
    expect(Math.abs(m.angle(3, X)) / DEGREE).toBeCloseTo(12.7, 0);
    // Half a turn of the 16-tooth gear.
    const seen: number[] = [];
    expect(m.turn(0, Math.PI, 0.02, () => seen.push(m.angle(3, X)))).toBeCloseTo(Math.PI, 6);
    // It drops off a tooth's tip eight times.
    expect(seen.filter((now, i) => i > 0 && now - seen[i - 1] < -0.02)).toHaveLength(8);
  }, 60_000);

  gap('turned the other way, the pawl catches a tooth and holds the ratchet', 'a hanging part gives way to a push from either side, so the tooth lifts the pawl out', async () => {
    const ways: number[] = [];
    for (const way of [1, -1]) {
      const m = await setUp('Ratchet', { hangs: [3] });
      m.settle();
      ways.push(Math.abs(m.turn(0, way * Math.PI)));
    }
    return Math.min(...ways);
  }, (least) => expect(least).toBeLessThan(TURN / 16));

  works("the pawl holds the tripped ratchet's weighted wheel; the crank lifts it once a turn, and the wheel swings down until the pawl catches it again", async () => {
    const m = await setUp('wip/Tripped ratchet', { hangs: [1, 6] });
    m.settle();
    const held = Math.abs(m.angle(1, Z)) / DEGREE;
    expect(held).toBeGreaterThan(5);
    expect(held).toBeLessThan(15);
    expect(m.turn(7, 0.35 * TURN)).toBeCloseTo(0.35 * TURN, 6);
    expect(Math.abs(m.angle(1, Z)) / DEGREE).toBeCloseTo(held, 1);
    expect(m.turn(7, 0.65 * TURN)).toBeCloseTo(0.65 * TURN, 6);
    // Caught short of the 90 degrees at which it would hang.
    const down = Math.abs(m.angle(1, Z)) / DEGREE;
    expect(down).toBeGreaterThan(70);
    expect(down).toBeLessThan(85);
  }, 60_000);

  works("the hanging catch holds the latch's weighted lever level", async () => {
    const m = await setUp('wip/Latch', { hangs: [1, 9] });
    m.settle();
    expect(Math.abs(m.angle(1, Z)) / DEGREE).toBeLessThan(4);
  }, 60_000);

  gap("the crank turned away, the latch's lever drops until its weight hangs below the axle", "one hanging part stops at another it meets and doesn't push it aside", async () => {
    const falls: number[] = [];
    for (const way of [1, -1]) {
      const m = await setUp('wip/Latch', { hangs: [1, 9] });
      m.settle();
      m.turn(10, way * 60 * DEGREE);
      m.settle();
      falls.push(Math.abs(m.angle(1, Z)) / DEGREE);
    }
    return Math.max(...falls);
  }, (fall) => expect(fall).toBeGreaterThan(80));
});

describe('clutches, bands, a gearbox and electricity', () => {
  works('the clutch gear turns the gear beside it, slips where that stands at its limit, and grips again on the way back', async () => {
    const quarter = 90 * DEGREE;
    const m = await setUp('wip/Slip clutch');
    expect(m.turn(4, quarter)).toBeCloseTo(quarter, 6);
    expect(m.angle(7, Y)).toBeCloseTo(-quarter, 4);
    // The limit is a line of Studio's, which Kinebrick doesn't read: here the gear is held, as a part that met a stop is.
    const { parts, read } = await open('wip/Slip clutch');
    m.kin.toggleFreeze(m.mech.bodyOf[6]);
    expect(m.turn(4, quarter)).toBe(0);
    const clutch = slipClutchParts(m.kin, m.mech, parts.map((p) => p.name), m.mech.bodyOf[4]);
    expect(clutch).toEqual([5]);
    const freed = await setUp('wip/Slip clutch', { mech: read(parts, new Set(clutch)).mech });
    const driven = drivenSide(freed.kin, freed.mech, 5, freed.mech.bodyOf[4])!;
    freed.kin.toggleFreeze(driven);
    expect(freed.turn(4, quarter)).toBeCloseTo(quarter, 6);
    expect(freed.angle(7, Y)).toBeCloseTo(0, 6);
    freed.kin.toggleFreeze(driven);
    expect(freed.turn(4, -quarter)).toBeCloseTo(-quarter, 6);
    expect(freed.angle(7, Y)).toBeCloseTo(quarter, 4);
  }, 60_000);

  for (const [name, does] of [['Band lever', "snaps the arm over to the frame's end"], ['Gear tensioner', 'pulls the arm over until the teeth meet']]) {
    gap(`${name}: the rubber band ${does}`, 'a rubber band is drawn, and pulls nothing', async () => (await open(`wip/${name}`)).mech.bands?.length ?? 0, (bands) => expect(bands).toBe(1));
  }

  works("the gear tensioner's arm, swung over by hand, brings the two gears into mesh, 1:1", async () => {
    const { parts, read } = await open('wip/Gear tensioner');
    const m = await setUp('wip/Gear tensioner');
    expect(m.mech.meshes).toHaveLength(0);
    // Studio's own figure for where the teeth meet.
    expect(m.turn(3, 19.47 * DEGREE)).toBeCloseTo(19.47 * DEGREE, 6);
    const { mech, kin } = read(parts.map((p, i) => ({ ...p, matrix: m.kin.poses[m.mech.bodyOf[i]].clone().multiply(p.matrix) })));
    expect(mech.meshes).toHaveLength(1);
    const [arm, frame] = [4, 1].map((p) => mech.bodyOf[p]);
    kin.holdWhatTheDragDoesntNeed(arm, () => kin.jointMotion(kin.parentLink(arm)!.joint) !== null, kin.parentLink(arm)!.joint);
    expect(kin.turnJoint(kin.parentLink(arm)!.joint, 0.5)).toBeCloseTo(0.5, 6);
    expect(Math.abs(kin.jointAngles[kin.parentLink(frame)!.joint])).toBeCloseTo(0.5, 4);
  }, 60_000);

  works('the middle axle, slid either way, brings its 8-tooth gear into mesh: neutral between two speeds', async () => {
    const speeds: number[] = [];
    for (const by of [0, 10, -10]) speeds.push(await gearboxSpeed(42, by));
    expect(speeds[0]).toBe(0);
    expect(speeds[1]).toBeCloseTo(-1 / 9, 4);
    expect(speeds[2]).toBeCloseTo(1 / 27, 4);
  }, 60_000);

  gap('the 2 x 4 plate, dragged along, pushes the middle axle into mesh', "the plate's connector touches the bushes on either side of it as built, and parts that touch as built never stop each other", async () => gearboxSpeed(48, 10), (speed) => expect(Math.abs(speed)).toBeGreaterThan(0.01));

  works('the regulator and the battery box: the motor turns its gear either way', async () => {
    for (const [name, gear] of [['9V speed regulator', 3], ['Battery box and motor', 3]] as const) {
      for (const way of [1, -1]) expect((await setUp(name)).turn(gear, way * TURN)).toBeCloseTo(way * TURN, 6);
    }
  }, 60_000);

  for (const [name, part] of [['9V speed regulator', "the regulator's dial"], ['Battery box and motor', "the battery box's switch"]]) {
    gap(`${name}: ${part} can be turned, and runs the motor`, 'electricity is not read, and the part is drawn in one piece: Play turns the motor instead', async () => (await open(name)).mech.joints.length, (joints) => expect(joints).toBe(2));
  }
});

// The sliding gearbox with `part` dragged `by` LDU along its axle, as a drag on the page slides it: how far its output turns for a turn of its input.
async function gearboxSpeed(part: number, by: number): Promise<number> {
  const { parts, shapes, read } = await open('wip/Sliding gearbox');
  const [input, output] = [28, 21];
  let { mech, kin } = read(parts);
  let matrices: Matrix4[] = parts.map((p) => p.matrix);
  if (by) {
    const slid = new Set([part]);
    let collisions: Collisions;
    const now = () => parts.map((p, i) => ({ ...p, matrix: kin.poses[mech.bodyOf[i]].clone().multiply(matrices[i]) }) as typeof p);
    const reread = () => {
      const moved = now();
      matrices = moved.map((p) => p.matrix);
      ({ mech, kin } = read(moved, new Set(), slid));
      const connected = connectedPairs(mech);
      collisions = new Collisions(shapes.map((s) => s.shape), mech.bodyOf, connected, matrices, false);
      for (const pair of collisions.faceToFace(mech, matrices).keys()) connected.add(pair);
      collisions.watch(mech.bodyOf, connected, matrices);
      collisions.ignored = neverStops(mech);
    };
    const place = (i: number) => {
      const m = kin.poses[mech.bodyOf[i]].clone().multiply(matrices[i]);
      return { position: new Vector3().setFromMatrixPosition(m), axes: [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(m, k).normalize()) };
    };
    reread();
    const { went } = slidePart(() => ({ kin, mech, place }), reread, part, by, () => collisions.check(now().map((p) => p.matrix), kin.movedBy) === null && kin.atLimit() === null);
    expect(went).toBeCloseTo(Math.abs(by), 3);
    ({ mech, kin } = read(now(), new Set(), slid));
  }
  const joint = kin.parentLink(mech.bodyOf[input])!.joint;
  kin.holdWhatTheDragDoesntNeed(mech.bodyOf[input], () => kin.jointMotion(joint) !== null, joint);
  const went = kin.turnJoint(joint, 1.8);
  expect(went).toBeCloseTo(1.8, 6);
  return kin.jointAngles[kin.parentLink(mech.bodyOf[output])!.joint] / went;
}
