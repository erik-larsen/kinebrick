import { existsSync } from 'node:fs';
import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';

// A springs row stopped at any moment leaves the next row a car it can play. The 8865 Test Car's front wheels each hang on
// two arms joined twice, and go by a coarser cut alone (Kinematics.passLock), whose steps are to leave the loops closed. Stopped as
// the springs come home, the car stands 0.002 to 0.008 LDU open, which was counted against the next push: its function 5 after its
// function 7 said "This part can't move: it's jammed". Stopped while it pushed, the row left its holds to the next.
const CAR = 'models/8865-Test Car.mpd';
const there = existsSync(CAR) && existsSync('ldraw/parts');
const PUSHED = [37, 38, 21, 22]; // the springs' row: the front axles, then the rear
const SHOCKS = [246, 247, 248, 249, 257, 258, 259, 260];
const FRAME = 1 / 60;

const page = globalThis as any;
const was = { now: performance.now, document: page.document, window: page.window };
afterAll(() => {
  performance.now = was.now;
  Object.assign(page, { document: was.document, window: was.window });
});

describe.skipIf(!there)('the 8865, its springs row stopped', () => {
  let play: ReturnType<typeof setUpInteraction>;
  let s: InteractionSetup;
  let parts: Awaited<ReturnType<typeof loadModel>>['parts'];
  let collisions: Collisions;
  let clock = 0;
  const from = new Vector3(900, 700, 1100);

  beforeAll(async () => {
    const loaded = await loadModel(CAR, true);
    parts = loaded.parts;
    const { mech } = loaded;
    const read = readParts(CAR, true);
    const shapes = await partShapes(CAR, read.text, read.parts);
    const built = parts.map((p) => p.matrix);
    const joined = connectedPairs(mech);
    collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), mech.bodyOf, joined, built);
    for (const pair of collisions.faceToFace(mech, built).keys()) joined.add(pair);
    collisions.watch(mech.bodyOf, joined, built);
    collisions.ignored = new Set(mech.loose);
    performance.now = () => clock;
    const nothing = () => {};
    const element = () => ({ addEventListener: nothing, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
    page.document = { getElementById: element };
    const model = new Group();
    for (const { shape } of shapes) {
      const part = new Group();
      for (const c of shape) {
        const mesh = new Mesh(c.geometry);
        mesh.applyMatrix4(c.matrix);
        part.add(mesh);
      }
      part.matrixAutoUpdate = false;
      model.add(part);
    }
    const place = () => {
      model.children.forEach((o, i) => o.matrix.multiplyMatrices(s.kin.poses[s.mech.bodyOf[i]], parts[i].matrix));
      model.updateMatrixWorld(true);
    };
    page.window = { addEventListener: nothing, innerWidth: 800, innerHeight: 600 };
    s = {
      renderer: { domElement: element() } as any,
      camera: new PerspectiveCamera(),
      controls: { addEventListener: nothing } as any,
      ldrawSpace: new Group(),
      model,
      partNames: parts.map((p) => p.name),
      mech,
      kin: Object.assign(new Kinematics(mech, { lifted: true }), { scrub: loaded.kin.scrub }),
      appearance: { update: nothing, flashBlocked: nothing } as any,
      partTitle: async (name) => name,
      onMoved: place,
      onFreezeChanged: nothing,
      onMotorChanged: nothing,
      onTurned: nothing,
      onDragEnded: nothing,
      onMotionStarted: nothing,
      allowScrub: () => null,
      scrubLimit: 0,
      blockedBy: () => collisions.check(parts.map((p, i) => s.kin.poses[s.mech.bodyOf[i]].clone().multiply(p.matrix))) ?? s.kin.atLimit(),
      slideOf: () => null,
      stickOf: () => null,
      shiftStick: nothing,
      shift: nothing,
      pinsToFree: async () => [],
      pinsToShift: async () => ({ pins: [], why: null }),
      freePins: nothing,
    } as InteractionSetup;
    place();
    play = setUpInteraction(s);
  }, 120_000);

  const frame = async () => {
    clock += 1000 * FRAME;
    play.runMotor(FRAME);
    await new Promise((done) => setTimeout(done));
  };

  // After so many frames of the springs' row: the front springs on their way home, the rear ones (as they are pushed too), and a
  // push of the rear.
  it.each([20, 60, 100, 120, 160])('after %i frames, a front wheel pushed goes', async (frames) => {
    const built = s.kin.snapshot();
    expect(play.startSpring(PUSHED, SHOCKS)).toBeNull();
    for (let i = 0; i < frames; i++) await frame();
    play.stopMotor();
    const body = s.mech.bodyOf[PUSHED[0]];
    const stood = s.kin.poses[body].clone().invert();
    expect(play.startMotor(PUSHED[0], from, false, () => {}, false, undefined, [], true, false)).toBeNull();
    let went = 0;
    for (let i = 0; i < 30; i++) {
      await frame();
      went = Math.max(went, new Vector3().setFromMatrixPosition(stood.clone().multiply(s.kin.poses[body])).length());
    }
    play.stopMotor();
    expect(went).toBeGreaterThan(20);
    s.kin.restore(built);
  }, 60_000);
});
