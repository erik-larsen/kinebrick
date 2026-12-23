import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { AirPlay } from '../src/airPlay.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pointDirections, sparingDirections } from '../src/push.ts';

// Parts the viewer's motor keeps moving by pushing them (startPush and runPush in src/interaction.ts), on
// a page of stand-ins: what two rows of the Mechanisms card did in gate 757's tests.
const page = globalThis as any;
const was = { document: page.document, window: page.window };
afterAll(() => Object.assign(page, was));

async function viewer(file: string) {
  const { mech, parts } = await loadModel(file, true);
  const element = () => ({ addEventListener: () => {}, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  page.document = { getElementById: element };
  page.window = { addEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
  const nothing = () => {};
  const ldrawSpace = new Group();
  ldrawSpace.rotation.x = Math.PI;
  const model = new Group();
  for (const _ of parts) {
    const object = new Group().add(new Mesh(new BoxGeometry(1, 1, 1)));
    object.matrixAutoUpdate = false;
    model.add(object);
  }
  ldrawSpace.add(model);
  const place = () => {
    parts.forEach((p, i) => model.children[i].matrix.copy(s.kin.poses[mech.bodyOf[i]]).multiply(p.matrix));
    ldrawSpace.updateMatrixWorld(true);
  };
  const s: InteractionSetup = {
    renderer: { domElement: element() } as any,
    camera: new PerspectiveCamera(),
    controls: { addEventListener: nothing } as any,
    ldrawSpace,
    model,
    partNames: parts.map((p) => p.name),
    mech,
    kin: new Kinematics(mech, { lifted: true }),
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
    blockedBy: () => s.kin.atLimit(),
    slideOf: () => null,
    stickOf: () => null,
    shiftStick: nothing,
    shift: nothing,
    pinsToFree: async () => [],
    pinsToShift: async () => ({ pins: [], why: null }),
    freePins: nothing,
  };
  place();
  const interaction = setUpInteraction(s);
  // Seen from where the viewer's camera starts: to the right, above and in front.
  const seenFrom = new Vector3(0.9, 0.7, 1.1).multiplyScalar(1000);
  // `frames` frames of the motor, the first `first` seconds long; it rests after a slow one, by the clock.
  const run = async (frames: number, each: () => void = () => {}, first = 1 / 60) => {
    for (let i = 0; i < frames; i++) {
      interaction.runMotor(i ? 1 / 60 : first);
      each();
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  // A part's pose against the frame's, and how far that has moved a point 20 LDU out.
  const pose = (part: number) => s.kin.poses[0].clone().invert().multiply(s.kin.poses[mech.bodyOf[part]]).elements.slice();
  const moved = (a: number[], b: number[]) => Math.max(...a.map((x, k) => Math.abs(x - b[k]) * (k >= 12 ? 1 : 20)));
  return { s, mech, interaction, seenFrom, run, pose, moved };
}

const CAFE_RACER = 'omr/8810-1 Cafe Racer.mpd';
const BMW = 'omr/42063-1 BMW R 1200 GS Adventure.mpd';
const TOW_TRUCK = 'omr/8285-1 Tow Truck.mpd';
const SHOCK_CYCLE = 'omr/8838-1 Shock Cycle.mpd';
const missing = (file: string) => !existsSync(file) || !existsSync('ldraw/parts');

describe('a part kept moving by a push', () => {
  // The 8810's swinging arm (p32) stands at the end of its shock absorbers' travel as built, and its
  // push starts on into that end: a first frame long enough for a whole step was refused, and the motor
  // stopped for good, having tried one way only.
  for (const first of [1 / 60, 1 / 20]) {
    it.skipIf(missing(CAFE_RACER))(`goes the other way where it starts at an end, its first frame ${Math.round(first * 1000)} ms (the 8810)`, async () => {
      const v = await viewer(CAFE_RACER);
      const from = v.pose(32);
      let most = 0;
      expect(v.interaction.startMotor(32, v.seenFrom, false, undefined, false, -1, [], true, false)).toBeNull();
      await v.run(120, () => (most = Math.max(most, v.moved(from, v.pose(32)))), first);
      expect(v.interaction.motorRunning()).toBe(true);
      expect(most).toBeGreaterThan(5);
    }, 60_000);
  }

  // The 42063's handlebars (p418), on ball joints, with its front suspension (p157's arm, the shock
  // absorber's rod p164) left part of the way in: steered, they pumped the suspension too.
  it.skipIf(missing(BMW))('works no spring where it can go without (the 42063)', async () => {
    const v = await viewer(BMW);
    const rod = v.mech.joints.findIndex((j) => j.kind === 'slide' && !!j.spring && [j.bodyA, j.bodyB].includes(v.mech.bodyOf[164]));
    const built = v.s.kin.slideOffset(rod);
    v.interaction.startMotor(157, v.seenFrom, false, undefined, false, 1, [], true, false);
    for (let i = 0; i < 100 && Math.abs(v.s.kin.slideOffset(rod) - built) < 4; i++) await v.run(1);
    v.interaction.stopMotor();
    const left = v.s.kin.slideOffset(rod);
    expect(Math.abs(left - built)).toBeGreaterThan(4);
    const bars = v.pose(418);
    let steered = 0;
    let slid = 0;
    expect(v.interaction.startMotor(418, v.seenFrom, false, undefined, false, undefined, [], false, false)).toBeNull();
    await v.run(40, () => {
      steered = Math.max(steered, v.moved(bars, v.pose(418)));
      slid = Math.max(slid, Math.abs(v.s.kin.slideOffset(rod) - left));
    });
    expect(steered).toBeGreaterThan(20);
    expect(slid).toBeLessThan(0.05);
  }, 60_000);

  // The 8285's wheel forks (p2060) tilt on their shock absorber: held still, it left the push only the
  // whole truck to roll along, which it did, the forks as built.
  it.skipIf(missing(TOW_TRUCK))('works its own spring rather than roll the whole model (the 8285)', async () => {
    const { mech, parts } = await loadModel(TOW_TRUCK, true);
    const kin = new Kinematics(mech, { lifted: false });
    new AirPlay(mech, parts).set(kin); // the air shut in its cylinders, as in the viewer
    const [forks, g] = [mech.bodyOf[2060], new Vector3(-120, -182, 672.4)];
    expect(sparingDirections(kin, forks, g)).toBe(2);
    kin.drag.springs = true;
    expect(pointDirections(kin, forks, g)).toBe(1);
  }, 60_000);
});

// A spring row's control may be a body that no joint holds to a parent: the 8838's p225, half a shock
// absorber, slides in the arm and carries the front hub on its other end, so it stands at the root of a
// tree of its own (see buildTree in src/kinematics.ts). The page asks which way round the part kept
// turning goes as soon as a row starts (showMotor in src/main.ts), and the row stopped there with an error.
describe('a spring row', () => {
  it.skipIf(missing(SHOCK_CYCLE))('plays where its control has no joint to a parent, and has no way round (the 8838)', async () => {
    const v = await viewer(SHOCK_CYCLE);
    expect(v.s.kin.parentLink(v.mech.bodyOf[225])).toBeNull();
    let clockwise: boolean | null = null;
    v.s.onMotorChanged = () => (clockwise = v.interaction.motorClockwiseFrom(v.seenFrom));
    expect(v.interaction.startSpring([225, 167], [225, 227, 162, 236], true)).toBeNull();
    expect(clockwise).toBe(false);
    for (let i = 0; i < 2000 && v.interaction.springAccount()!.rounds < 1; i++) await v.run(1);
    const account = v.interaction.springAccount()!;
    expect(account.rounds).toBe(1);
    for (const shock of account.shocks) expect(shock.most).toBeGreaterThan(0.45);
  }, 60_000);
});
