import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { endsBehind, setUpInteraction, type InteractionSetup } from '../src/interaction.ts';

// A hand's step that ends behind where it began is no step past the pointer (endsBehind in src/interaction.ts): closing the
// loops took the model back by more than the step. The 4565's train, dragged along its track, was rolled back 1 to 2 LDU so
// by a coupling open by 0.003 LDU, and its car stopped for good in 8 of 25 drags, as every next step was undone too.
// Here a car on a floor stands in for the train, and at one place on its way the solver puts it back by 1.3 LDU.

describe('a step that ends behind where it began', () => {
  it('is told by the way it was aimed', () => {
    expect(endsBehind(new Vector3(-0.3, 0, 0), new Vector3(1, 0, 0))).toBe(true);
    expect(endsBehind(new Vector3(1, 0, 0), new Vector3(1, 0, 0))).toBe(false);
    expect(endsBehind(new Vector3(0.1, 2, 0), new Vector3(1, 0, 0))).toBe(false); // it swung past, to the side
  });
});

const CAR = 'models/geared-car.ldr';
const [WIDTH, HEIGHT] = [1200, 900];
const page = globalThis as any;
const was = { document: page.document, window: page.window, requestAnimationFrame: page.requestAnimationFrame };
afterAll(() => Object.assign(page, was));

// The car's chassis dragged 60 LDU along the way it rolls. From `place` LDU on, the first step kept is put back by `back` LDU.
// Returns how far the chassis went.
async function dragged(place: number, back: number) {
  const { mech, kin, parts } = await loadModel(CAR, false);
  const nothing = () => {};
  const listeners = new Map<string, ((e: any) => void)[]>();
  const frames: (() => void)[] = [];
  const element = () => ({ addEventListener: nothing, style: {}, textContent: '', offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }) });
  const canvas = { ...element(), setPointerCapture: nothing, releasePointerCapture: nothing, hasPointerCapture: () => false, addEventListener: (type: string, f: (e: any) => void) => listeners.set(type, [...(listeners.get(type) ?? []), f]) };
  page.document = { getElementById: element };
  page.window = { addEventListener: nothing, innerWidth: WIDTH, innerHeight: HEIGHT };
  page.requestAnimationFrame = (f: () => void) => frames.push(f);
  const body = kin.standingBody(0);
  const held = mech.bodies[body].parts[0];
  const model = new Group();
  parts.forEach((_, i) => {
    const object = new Group();
    object.matrixAutoUpdate = false;
    object.userData.partIndex = i;
    if (i === held) object.add(new Mesh(new BoxGeometry(2, 2, 2)));
    model.add(object);
  });
  const ldrawSpace = new Group().add(model);
  ldrawSpace.rotation.x = Math.PI;
  const draw = () => {
    parts.forEach((p, i) => model.children[i].matrix.copy(kin.poses[mech.bodyOf[i]]).multiply(p.matrix));
    ldrawSpace.updateMatrixWorld(true);
  };
  draw();
  const at = () => new Vector3().setFromMatrixPosition(parts[held].matrix).applyMatrix4(kin.poses[body]);
  const from = at();
  // The way it rolls: the fastest its free motions take the point over the floor.
  const roll = kin.freeMotions().map((m) => kin.pointVelocity(m, body, from)).reduce((a, b) => (b.length() > a.length() ? b : a)).normalize();
  const went = () => at().sub(from).dot(roll);
  const camera = new PerspectiveCamera(45, WIDTH / HEIGHT, 1, 1e5);
  const centre = from.clone().applyMatrix4(ldrawSpace.matrixWorld);
  camera.position.copy(centre).add(new Vector3(300, 500, 400));
  camera.lookAt(centre);
  camera.updateMatrixWorld(true);
  const onScreen = (v: Vector3) => {
    const q = v.clone().applyMatrix4(ldrawSpace.matrixWorld).project(camera);
    return [((q.x + 1) / 2) * WIDTH, ((1 - q.y) / 2) * HEIGHT];
  };
  // The solver's stand-in for a coupling that closes: a step begun within 1 LDU of `place` ends `back` behind where it was to.
  const advance = kin.advance;
  kin.advance = function (motion, amount, keep) {
    const before = went();
    const gap = advance.call(this, motion, amount, keep);
    if (Math.abs(before - place) < 0.5 && went() > before) advance.call(this, motion, (-amount * back) / (went() - before), keep);
    return gap;
  };
  const s: InteractionSetup = {
    renderer: { domElement: canvas } as any, camera, controls: { addEventListener: nothing } as any, ldrawSpace, model,
    partNames: parts.map((p) => p.name), mech, kin, appearance: { update: nothing, flashBlocked: nothing } as any,
    partTitle: async (name) => name,
    onMoved: draw, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
    allowScrub: () => null, scrubLimit: 0, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
    blockedBy: () => null,
    pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
  };
  setUpInteraction(s);
  const send = (type: string, [x, y]: number[]) => {
    for (const f of listeners.get(type) ?? []) f({ clientX: x, clientY: y, pointerId: 1, button: 0, stopImmediatePropagation: nothing, preventDefault: nothing });
  };
  send('pointerdown', onScreen(from));
  for (let k = 1; k <= 60; k++) {
    send('pointermove', onScreen(from.clone().addScaledVector(roll, k)));
    for (let n = 0; frames.length && n < 20; n++) frames.splice(0).forEach((f) => f());
  }
  return went();
}

describe.skipIf(!existsSync('ldraw/parts'))('a car dragged along', () => {
  it('goes as far as the pointer', async () => expect(await dragged(0, 0)).toBeGreaterThan(55), 60_000);
  it('goes on where the solver put it back by more than a step', async () => expect(await dragged(20, 1.3)).toBeGreaterThan(55), 60_000);
});
