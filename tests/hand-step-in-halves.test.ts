import { existsSync, readFileSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, keptFileName, pairNumber } from '../src/collisions.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { likeParts, neverStops, turnsWithAWheel } from '../src/mechanism.ts';

// A step of a hand's turn that only the whole of meets a contact, every half the solver closed on it by having gone, is
// tried again in two halves (turnOwed in src/interaction.ts). The 42022's steering knob on the floor, pulled to its end at
// -0.90 radian, let go and pulled back, met p61 on p200 a whole step on, closed on it and stood there for good. In two
// half steps it comes to the same place and meets nothing. Held at its middle and beside its axle.

const KNOB = 177;
const HOT_ROD = 'omr/42022-1 Hot Rod.mpd';
const [WIDTH, HEIGHT] = [1200, 900];
const page = globalThis as any;
const was = { document: page.document, window: page.window, requestAnimationFrame: page.requestAnimationFrame };
afterAll(() => Object.assign(page, was));

const there = existsSync(HOT_ROD) && existsSync('ldraw/parts');
it.skipIf(!there).each([['its middle', 0], ['a point 20 LDU beside its axle', 20]] as const)("the 42022's knob, held by %s and let go at its end, is pulled back", async (_, off) => {
  const { text, mech, kin, parts } = await loadModel(HOT_ROD, true);
  const nothing = () => {};
  const flashed: [number, number][] = []; // the parts shown as stopping the hand
  const listeners = new Map<string, ((e: any) => void)[]>();
  const frames: (() => void)[] = [];
  const element = () => ({ addEventListener: nothing, style: {}, textContent: '', offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }) });
  const canvas = { ...element(), setPointerCapture: nothing, releasePointerCapture: nothing, hasPointerCapture: () => false, addEventListener: (type: string, f: (e: any) => void) => listeners.set(type, [...(listeners.get(type) ?? []), f]) };
  page.document = { getElementById: element };
  page.window = { addEventListener: nothing, innerWidth: WIDTH, innerHeight: HEIGHT };
  page.requestAnimationFrame = (f: () => void) => frames.push(f);

  // Where on the knob the hand holds it, in the knob's own coordinates.
  const { joint } = kin.parentLink(mech.bodyOf[KNOB])!;
  const axis = mech.joints[joint].to.clone().sub(mech.joints[joint].from).normalize();
  const held = new Vector3().setFromMatrixPosition(parts[KNOB].matrix).addScaledVector(new Vector3(0, 1, 0).cross(axis).normalize(), off).applyMatrix4(parts[KNOB].matrix.clone().invert());
  // The model as drawn: only the knob has a shape, a small block there.
  const model = new Group();
  parts.forEach((_, i) => {
    const object = new Group();
    object.matrixAutoUpdate = false;
    object.userData.partIndex = i;
    if (i === KNOB) {
      const block = new Mesh(new BoxGeometry(2, 2, 2));
      block.position.copy(held);
      object.add(block);
    }
    model.add(object);
  });
  const ldrawSpace = new Group().add(model);
  ldrawSpace.rotation.x = Math.PI;
  const at = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  const place = () => {
    at().forEach((m, i) => model.children[i].matrix.copy(m));
    ldrawSpace.updateMatrixWorld(true);
  };
  place();
  const point = () => held.clone().applyMatrix4(model.children[KNOB].matrixWorld);
  const camera = new PerspectiveCamera(45, WIDTH / HEIGHT, 1, 1e5);
  camera.position.copy(point()).add(new Vector3(-0.9, 0.5, 1).normalize().multiplyScalar(900));
  camera.lookAt(point());
  camera.updateMatrixWorld(true);
  const onScreen = (v: Vector3) => {
    const q = v.clone().project(camera);
    return [((q.x + 1) / 2) * WIDTH, ((1 - q.y) / 2) * HEIGHT];
  };

  // What the parts run into, as the viewer has it.
  const shapes = await partShapes(HOT_ROD, text, parts);
  const [built, connected] = [at(), connectedPairs(mech)];
  const stop = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true);
  stop.like = likeParts(mech, parts.map((p, i) => ({ name: p.name, matrix: built[i] })));
  for (const key of stop.faceToFace(mech, built).keys()) connected.add(key);
  stop.ignored = neverStops(mech);
  stop.turning = turnsWithAWheel(mech, parts.map((p) => p.matrix));
  const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${keptFileName(HOT_ROD)}.json`, 'utf8')).near;
  stop.setNear(stop.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
  const s: InteractionSetup = {
    renderer: { domElement: canvas } as any, camera, controls: { addEventListener: nothing } as any, ldrawSpace, model,
    partNames: parts.map((p) => p.name), mech, kin, appearance: { update: nothing, flashBlocked: (pair: [number, number]) => void flashed.push(pair) } as any,
    partTitle: async (name) => name,
    onMoved: place, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
    // The tyres may scrub as far as the turn needs, up to half, as on the page.
    allowScrub: (needed) => (needed > 0.5 ? null : (kin.scrub = Math.ceil(needed * 100) / 100) * 100),
    scrubLimit: 50, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
    blockedBy: () => {
      const now = at();
      const pair = stop.check(now, kin.movedBy);
      const limit = pair ? null : kin.atLimit();
      const met = pair ?? (limit || kin.groundY === null ? null : stop.belowGround(now, (i) => kin.groundOf(mech.bodyOf[i]), built));
      kin.met = () => met;
      kin.grazes ??= { ...stop.grazes(at, () => kin.movedBy), stands: () => s.blockedBy() === null } as any;
      return met ?? limit;
    },
    pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
  };
  setUpInteraction(s);
  const send = (type: string, [x, y]: number[]) => {
    for (const f of listeners.get(type) ?? []) f({ clientX: x, clientY: y, pointerId: 1, button: 0, stopImmediatePropagation: nothing, preventDefault: nothing });
  };
  const angle = () => kin.jointAngles[joint];
  // A pull of 150 pixels the way the knob goes as its joint turns so, and the let-go.
  const pull = async (way: number) => {
    const start = onScreen(point());
    const at0 = point().applyMatrix4(ldrawSpace.matrixWorld.clone().invert());
    const motion = kin.jointMotion(joint, false)!;
    const speed = kin.pointVelocity(motion, mech.bodyOf[KNOB], at0).sub(kin.pointVelocity(motion, 0, at0)); // as seen from the frame, which rolls
    const to = onScreen(at0.addScaledVector(speed.normalize(), 30).applyMatrix4(ldrawSpace.matrixWorld));
    const long = Math.hypot(to[0] - start[0], to[1] - start[1]);
    const pointer = (k: number) => [0, 1].map((c) => start[c] + ((to[c] - start[c]) / long) * way * 7.5 * k);
    const work = async () => {
      for (let k = 0; frames.length && k < 200; k++) {
        frames.splice(0).forEach((f) => f());
        await new Promise((r) => setImmediate(r));
      }
    };
    send('pointerdown', start);
    for (let k = 1; k <= 20; k++) {
      send('pointermove', pointer(k));
      await work();
    }
    send('pointerup', pointer(20));
    await work();
  };
  await pull(-1);
  expect(angle()).toBeCloseTo(-0.903, 2); // its end: p200 meets p201
  expect(flashed.at(-1)).toEqual([200, 201]);
  flashed.length = 0;
  await pull(1);
  expect(angle()).toBeGreaterThan(0.5); // as far as the pointer went
  // p61 and p200, which the whole first step met, stopped nothing and are not shown.
  expect(flashed).not.toContainEqual([61, 200]);
}, 60_000);
