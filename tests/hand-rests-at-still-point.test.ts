import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Matrix4, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { nearestShare, setUpInteraction, type InteractionSetup } from '../src/interaction.ts';

// A hand that pulls a part on past the place nearest the pointer leaves it resting there (nearestShare in
// src/interaction.ts). A step of 1 LDU of the grabbed point is a wide swing where the point hardly moves, at a linkage's
// still point: the 42056 Porsche's wing, pulled on past its own at about -1 radian, jumped to and fro by up to half a
// radian at every move of the pointer, until a jump that ran into the wing's end happened to leave it standing.

describe('the share of a step that ends nearest the pointer', () => {
  it('is where a parabola through the step turns', () => {
    // Nearer by 4x - 6x^2 pixels at the share x: nearest at a third.
    expect(nearestShare(4, -2)).toBeCloseTo(1 / 3, 12);
    // As far on the other side as it began.
    expect(nearestShare(4, 0)).toBeCloseTo(1 / 2, 12);
  });

  it('is none where the place is no nearer to speak of, or the step was not to come nearer', () => {
    expect(nearestShare(0.1, -5)).toBeNull();
    expect(nearestShare(0, -1)).toBeNull();
    expect(nearestShare(-1, -2)).toBeNull();
  });
});

const PORSCHE = 'omr/42056-1 Porsche 911 GT3 RS.mpd';
const WING = 2530;
const JOINT = 300;
const [LEAST, MOST] = [-1.24, 1.52]; // where the wing runs into something
const [WIDTH, HEIGHT] = [1000, 700];

// A drag made on the page on 29 December 2026: its camera, the point grabbed (in LDraw's coordinates) and where the pointer went.
const SPACE = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
const VIEW = [-0.70711, 0.39926, -0.5836, 0, 0, 0.82534, 0.56464, 0, 0.70711, 0.39926, -0.5836, 0, 325.13898, 16.40305, -872.18236, 1];
const PROJECTION = [2.22011636, 0, 0, 0, 0, 3.1715948, 0, 0, 0, 0, -1.00020002, -1, 0, 0, -2.00020002, 0];
const GRABBED = [-103.806, -308.883, 576.269] as const;
const POINTER = [[469, 349], [472, 347], [474, 346], [477, 344], [478, 343], [480, 342], [482, 341], [485, 339], [487, 338], [487, 338], [490, 337], [490, 336], [491, 336], [492, 335], [494, 334], [497, 333], [501, 332], [502, 332], [503, 331], [503, 331], [503, 331], [513, 328], [522, 324], [532, 320], [541, 317], [550, 313], [560, 310], [569, 306], [578, 303], [588, 299], [597, 296], [606, 292], [616, 289], [625, 285], [635, 282], [644, 278], [653, 275], [663, 271], [672, 268], [681, 264], [691, 261], [700, 257], [709, 254], [719, 250], [728, 247], [737, 243], [747, 240], [756, 236], [766, 233], [775, 229], [784, 225]];

const page = globalThis as any;
const was = { document: page.document, window: page.window, requestAnimationFrame: page.requestAnimationFrame };
afterAll(() => Object.assign(page, was));

// The viewer's own hand on one part of a model, with no page: what it hears (`send`), its next frame (`frame`), and where
// the point grabbed (in LDraw's coordinates) is on the screen at first.
type Loaded = Awaited<ReturnType<typeof loadModel>>;
function handOn({ mech, kin, parts }: Loaded, part: number, grabbed: Vector3, camera: PerspectiveCamera, blockedBy: InteractionSetup['blockedBy']) {
  const nothing = () => {};
  const listeners = new Map<string, ((e: any) => void)[]>();
  const frames: (() => void)[] = [];
  const element = () => ({ addEventListener: nothing, style: {}, textContent: '', offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }) });
  const canvas = { ...element(), setPointerCapture: nothing, releasePointerCapture: nothing, hasPointerCapture: () => false, addEventListener: (type: string, f: (e: any) => void) => listeners.set(type, [...(listeners.get(type) ?? []), f]) };
  page.document = { getElementById: element };
  page.window = { addEventListener: nothing, innerWidth: WIDTH, innerHeight: HEIGHT };
  page.requestAnimationFrame = (f: () => void) => frames.push(f);
  const model = new Group();
  parts.forEach((p, i) => {
    const object = new Group();
    object.userData.partIndex = i;
    object.applyMatrix4(kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    // Only the part grabbed has a shape, a speck at the point grabbed.
    if (i === part) {
      const speck = new Mesh(new BoxGeometry(0.02, 0.02, 0.02));
      speck.position.copy(grabbed).applyMatrix4(object.matrix.clone().invert());
      object.add(speck);
    }
    model.add(object);
  });
  const ldrawSpace = new Group().add(model);
  ldrawSpace.matrixAutoUpdate = false;
  ldrawSpace.matrix.fromArray(SPACE);
  ldrawSpace.updateMatrixWorld(true);
  const s: InteractionSetup = {
    renderer: { domElement: canvas } as any, camera, controls: { addEventListener: nothing } as any, ldrawSpace, model,
    partNames: parts.map((p) => p.name), mech, kin, appearance: { update: nothing, flashBlocked: nothing } as any,
    partTitle: async (name) => name,
    onMoved: nothing, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
    allowScrub: () => null, scrubLimit: 0, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
    blockedBy,
    pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
  };
  setUpInteraction(s);
  const send = (type: string, x: number, y: number) => {
    for (const f of listeners.get(type) ?? []) f({ clientX: x, clientY: y, pointerId: 1, button: 0, stopImmediatePropagation: nothing, preventDefault: nothing });
  };
  const at = grabbed.clone().applyMatrix4(ldrawSpace.matrixWorld).project(camera);
  return { send, frame: () => frames.splice(0).forEach((f) => f()), at: [((at.x + 1) / 2) * WIDTH, ((1 - at.y) / 2) * HEIGHT] as const };
}

it.skipIf(!existsSync(PORSCHE) || !existsSync('ldraw/parts'))("the 42056's wing rests at its still point while the hand pulls on", async () => {
  const model = await loadModel(PORSCHE, true);
  const { kin } = model;
  const camera = new PerspectiveCamera();
  camera.matrixAutoUpdate = false;
  new Matrix4().fromArray(VIEW).invert().decompose(camera.position, camera.quaternion, camera.scale);
  camera.updateMatrix();
  camera.updateMatrixWorld(true);
  camera.projectionMatrix.fromArray(PROJECTION);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const { send, frame, at } = handOn(model, WING, new Vector3(...GRABBED), camera, () => (kin.jointAngles[JOINT] < LEAST || kin.jointAngles[JOINT] > MOST || kin.atLimit() !== null ? [WING, WING] : null));
  send('pointerdown', ...at);
  const stood: number[] = [];
  // The pointer goes a quarter of the way at each frame, as it was recorded.
  POINTER.slice(1).forEach(([x, y], k) => {
    for (let q = 1; q <= 4; q++) {
      send('pointermove', POINTER[k][0] + ((x - POINTER[k][0]) * q) / 4, POINTER[k][1] + ((y - POINTER[k][1]) * q) / 4);
      frame();
      stood.push(kin.jointAngles[JOINT]);
    }
  });
  // It gets there, and for the last half of the drag, all of it past the still point, it stands.
  const rest = stood.slice(-100);
  expect(Math.min(...rest)).toBeGreaterThan(-1.1);
  expect(Math.max(...rest)).toBeLessThan(-0.9);
  expect(Math.max(...rest) - Math.min(...rest)).toBeLessThan(0.02);
}, 60_000);

const EXCAVATOR = 'omr/42121-1 Heavy Duty Excavator.mpd';
const CAB = 64;

// A part of the cab, by which the whole excavator rolls: near the end of its way the hand's steps come to nothing for a
// while, and one that ended 0.00001 pixels farther from the pointer than it began made the part rest there. It ended 27.6
// pixels from the pointer, and 21.1 where the hand goes on.
it.skipIf(!existsSync(EXCAVATOR) || !existsSync('ldraw/parts'))("the 42121's cab goes on where a step ends a hair farther from the pointer", async () => {
  const model = await loadModel(EXCAVATOR, true);
  const { mech, kin, parts } = model;
  const point = () => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[CAB]].clone().multiply(parts[CAB].matrix));
  const camera = new PerspectiveCamera(45, WIDTH / HEIGHT, 1, 1e5);
  camera.position.set(-118.48648, 455.61954, 987.00378);
  camera.lookAt(0, 313.940687, 88.3);
  camera.updateMatrixWorld(true);
  const { send, frame, at } = handOn(model, CAB, point(), camera, () => (kin.atLimit() !== null ? [CAB, CAB] : null));
  // A clock of its own, half a millisecond for each step of the solver, so that no frame's steps hang on the machine.
  let clock = 0;
  const clockWas = performance.now;
  performance.now = () => clock;
  for (const name of ['advance', 'advanceOnMoved'] as const) {
    const step = (kin as any)[name].bind(kin);
    (kin as any)[name] = (...args: unknown[]) => ((clock += 0.5), step(...args));
  }
  try {
    send('pointerdown', ...at);
    const way = 1.82512361;
    let to = [0, 0];
    for (let k = 1; k <= 60; k++) {
      const far = Math.min(k, 40) * 5 + Math.max(0, k - 40) * 0.5;
      to = [WIDTH / 2 + far * Math.cos(way), HEIGHT / 2 + far * Math.sin(way)];
      clock += 16;
      send('pointermove', to[0], to[1]);
      for (let q = 0; q < 3; q++) frame();
    }
    const end = point().applyMatrix4(new Matrix4().fromArray(SPACE)).project(camera);
    expect(Math.hypot(((end.x + 1) / 2) * WIDTH - to[0], ((1 - end.y) / 2) * HEIGHT - to[1])).toBeLessThan(23);
  } finally {
    performance.now = clockWas;
  }
}, 120_000);
