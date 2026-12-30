import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Matrix4, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { nearestShare, setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { LEAST_SLIDE_STEP } from '../src/kinematics.ts';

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

// The page with the wing on it: what the hand does, and a frame.
async function wingOnThePage(least: number) {
  const { mech, kin, parts } = await loadModel(PORSCHE, true);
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
    // Only the wing has a shape, a speck at the point grabbed.
    if (i === WING) {
      const speck = new Mesh(new BoxGeometry(0.02, 0.02, 0.02));
      speck.position.set(...GRABBED).applyMatrix4(object.matrix.clone().invert());
      object.add(speck);
    }
    model.add(object);
  });
  const ldrawSpace = new Group().add(model);
  ldrawSpace.matrixAutoUpdate = false;
  ldrawSpace.matrix.fromArray(SPACE);
  ldrawSpace.updateMatrixWorld(true);
  const camera = new PerspectiveCamera();
  camera.matrixAutoUpdate = false;
  new Matrix4().fromArray(VIEW).invert().decompose(camera.position, camera.quaternion, camera.scale);
  camera.updateMatrix();
  camera.updateMatrixWorld(true);
  camera.projectionMatrix.fromArray(PROJECTION);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const s: InteractionSetup = {
    renderer: { domElement: canvas } as any, camera, controls: { addEventListener: nothing } as any, ldrawSpace, model,
    partNames: parts.map((p) => p.name), mech, kin, appearance: { update: nothing, flashBlocked: nothing } as any,
    partTitle: async (name) => name,
    onMoved: nothing, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
    allowScrub: () => null, scrubLimit: 0, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
    blockedBy: () => (kin.jointAngles[JOINT] < least || kin.jointAngles[JOINT] > MOST || kin.atLimit() !== null ? [WING, WING] : null),
    pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
  };
  const blockedBy = vi.spyOn(s, 'blockedBy');
  setUpInteraction(s);
  const send = (type: string, x: number, y: number) => {
    for (const f of listeners.get(type) ?? []) f({ clientX: x, clientY: y, pointerId: 1, button: 0, stopImmediatePropagation: nothing, preventDefault: nothing });
  };
  // How far the wing turns (radians) in the last half of a closing, where it now stands: it hangs on a linkage, which
  // decides how far the point grabbed goes as it turns.
  const grabbed = new Vector3(...GRABBED).applyMatrix4(kin.poses[mech.bodyOf[WING]].clone().invert());
  const half = () => {
    const body = mech.bodyOf[WING];
    const motion = kin.jointMotion(JOINT, false)!;
    return LEAST_SLIDE_STEP / kin.pointVelocity(motion, body, grabbed.clone().applyMatrix4(kin.poses[body])).length();
  };
  const at = new Vector3(...GRABBED).applyMatrix4(ldrawSpace.matrixWorld).project(camera);
  send('pointerdown', ((at.x + 1) / 2) * WIDTH, ((1 - at.y) / 2) * HEIGHT);
  return { send, blockedBy, frame: () => frames.splice(0).forEach((f) => f()), angle: () => kin.jointAngles[JOINT], waits: () => frames.length > 0, half };
}

const there = existsSync(PORSCHE) && existsSync('ldraw/parts');
afterEach(() => void vi.restoreAllMocks());

it.skipIf(!there)("the 42056's wing rests at its still point while the hand pulls on", async () => {
  const { send, frame, angle } = await wingOnThePage(LEAST);
  const stood: number[] = [];
  // The pointer goes a quarter of the way at each frame, as it was recorded.
  POINTER.slice(1).forEach(([x, y], k) => {
    for (let q = 1; q <= 4; q++) {
      send('pointermove', POINTER[k][0] + ((x - POINTER[k][0]) * q) / 4, POINTER[k][1] + ((y - POINTER[k][1]) * q) / 4);
      frame();
      stood.push(angle());
    }
  });
  // It gets there, and for the last half of the drag, all of it past the still point, it stands.
  const rest = stood.slice(-100);
  expect(Math.min(...rest)).toBeGreaterThan(-1.1);
  expect(Math.max(...rest)).toBeLessThan(-0.9);
  expect(Math.max(...rest) - Math.min(...rest)).toBeLessThan(0.02);
}, 60_000);

// A push that meets something closes on it by halves of its step, six more pushes. On the 8110's axles each takes 20 to
// 40 ms, and all in one frame the page stood for a quarter of a second at every stop.
describe.skipIf(!there)("the 42056's wing pushed onto a stop half a radian on", () => {
  const STOP = -0.5;
  // The wing pulled as recorded, every test of a step taking so long (ms): where it stands after each frame, and how many steps the frame tried.
  const pulled = async (takes: number, stop: number) => {
    const { send, frame, angle, blockedBy, half } = await wingOnThePage(stop);
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now + takes * blockedBy.mock.calls.length);
    const at: { angle: number; tried: number }[] = [];
    for (const [x, y] of POINTER.slice(1)) {
      send('pointermove', x, y);
      for (let k = 0; k < 4; k++) {
        const before = blockedBy.mock.calls.length;
        frame();
        now += 17;
        at.push({ angle: angle(), tried: blockedBy.mock.calls.length - before });
      }
    }
    return { at, half: half() };
  };

  it('is closed on to the end where the hand lets go in the midst of it', async () => {
    const { send, frame, angle, blockedBy } = await wingOnThePage(STOP);
    vi.spyOn(performance, 'now').mockImplementation(() => 30 * blockedBy.mock.calls.length);
    let last = POINTER[0];
    for (const point of POINTER.slice(1)) {
      if (angle() < STOP + 0.02) break;
      send('pointermove', point[0], point[1]);
      frame();
      last = point;
    }
    const before = angle();
    send('pointerup', last[0], last[1]);
    expect(angle()).toBeLessThan(before - 1e-3);
    expect(angle()).toBeCloseTo(STOP, 2);
  }, 60_000);

  // The closing's last half is 1/64 LDU of the point grabbed, a thousandth of a radian here: it is taken where it still
  // goes, so that a push ends within it of its stop, and where within it hangs on where the step it closes on began. Over
  // frames the pointer goes on meanwhile and that is another place: two ends can lie as far apart as that half, and no less
  // may be asked of them. Three stops, a tenth of the half apart: at -0.5 the one-frame pull's last half ends within a
  // millionth of the stop, on one side of it or on the other as the machine rounds.
  it.each([-0.5, -0.5001, -0.4999])('closes on it over frames where a step takes long, one step in each, and ends as near (%f)', async (stop) => {
    const [quick, slow] = [await pulled(0, stop), await pulled(30, stop)];
    // Where a step takes no time, a frame does all there is to do.
    expect(Math.max(...quick.at.map((a) => a.tried))).toBeGreaterThan(6);
    expect(Math.max(...slow.at.map((a) => a.tried))).toBe(1);
    // It creeps to its stop: nowhere past it and never back.
    const near = slow.at.map((a) => a.angle).filter((a) => a < stop + 0.05);
    expect(new Set(near).size).toBeGreaterThan(2);
    expect(near.every((a, k) => a >= stop && (k === 0 || a <= near[k - 1] + 1e-9))).toBe(true);
    // Each ends within the last half of the stop.
    for (const { at, half } of [quick, slow]) {
      expect(at.at(-1)!.angle).toBeGreaterThanOrEqual(stop);
      expect(at.at(-1)!.angle - stop).toBeLessThan(1.05 * half);
    }
  }, 60_000);

  it('ends at the very same place over frames as in one, from one place with the pointer at rest', async () => {
    const ends: { angle: number; frames: number }[] = [];
    for (const takes of [0, 30]) {
      const { send, frame, angle, blockedBy, waits } = await wingOnThePage(STOP);
      let [each, now] = [0, 0];
      vi.spyOn(performance, 'now').mockImplementation(() => now + each * blockedBy.mock.calls.length);
      let k = 0;
      while (angle() > STOP + 0.2) {
        send('pointermove', POINTER[++k][0], POINTER[k][1]);
        for (let q = 0; q < 4; q++) frame();
      }
      each = takes;
      send('pointermove', POINTER.at(-1)![0], POINTER.at(-1)![1]);
      let frames = 0;
      for (; waits() && frames < 200; frames++) {
        frame();
        now += 17;
      }
      ends.push({ angle: angle(), frames });
    }
    expect(ends[0].frames).toBeLessThan(ends[1].frames - 6);
    expect(ends[0].angle).toBeCloseTo(STOP, 2);
    expect(ends[1].angle).toBeCloseTo(ends[0].angle, 9); // each half worked out afresh from where the last one ended, it is 5e-7 off
  }, 60_000);
});
