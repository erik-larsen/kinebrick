import { existsSync, readFileSync } from 'node:fs';
import { BoxGeometry, Group, Matrix4, Mesh, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { AirPlay } from '../src/airPlay.ts';
import { Collisions, connectedPairs, keptFileName, pairNumber } from '../src/collisions.ts';
import { pushSpeed, setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics, LEAST_TURN_STEP } from '../src/kinematics.ts';
import { likeParts, neverStops, turnsWithAWheel } from '../src/mechanism.ts';
import type { RowControl } from '../src/panel-rows.ts';
import { pointDirections, sparingDirections } from '../src/push.ts';
import { controlsInTurn, reachOf, type Stops } from '../src/row-controls.ts';

// Parts the viewer's motor keeps moving by pushing them (startPush and runPush in src/interaction.ts), on
// a page of stand-ins: what two rows of the Mechanisms card did in gate 757's tests.
const page = globalThis as any;
const was = { document: page.document, window: page.window };
// The clock goes on by a frame's time for each frame run, and stands still within one: the viewer cuts a
// frame's work short, and rests after a slow frame, by the clock, so on GitHub's slower machine the 42069's
// p1799 ended 8.07 LDU from where it began, on a Mac 1.71 (25 December 2026).
let clock = 0;
beforeAll(() => void vi.spyOn(performance, 'now').mockImplementation(() => clock));
afterAll(() => {
  vi.restoreAllMocks();
  Object.assign(page, was);
});

// `freed`: loose pins pulled first, as a row pulls them. `middles`: where a part's middle lies, by its own
// axes, for one whose origin is elsewhere (each part here is a cube round its origin).
async function viewer(file: string, lifted = true, freed: number[] = [], middles: Record<number, Vector3> = {}) {
  const loaded = await loadModel(file, true);
  const { parts } = loaded;
  const mech = freed.length ? loaded.read(parts, new Set(freed)).mech : loaded.mech;
  const element = () => ({ addEventListener: () => {}, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  page.document = { getElementById: element };
  page.window = { addEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
  const nothing = () => {};
  const ldrawSpace = new Group();
  ldrawSpace.rotation.x = Math.PI;
  const model = new Group();
  for (const i of parts.keys()) {
    const cube = new Mesh(new BoxGeometry(1, 1, 1));
    if (middles[i]) cube.position.copy(middles[i]);
    const object = new Group().add(cube);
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
    kin: new Kinematics(mech, { lifted }),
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
  // `frames` frames of the motor, the first `first` seconds long.
  const run = async (frames: number, each: () => void = () => {}, first = 1 / 60, then = 1 / 60) => {
    for (let i = 0; i < frames; i++) {
      const seconds = i ? then : first;
      clock += 1000 * seconds;
      interaction.runMotor(seconds);
      each();
      await new Promise((r) => setTimeout(r));
    }
  };
  // A part's pose against the frame's, and how far that has moved a point 20 LDU out.
  const pose = (part: number) => s.kin.poses[0].clone().invert().multiply(s.kin.poses[mech.bodyOf[part]]).elements.slice();
  const moved = (a: number[], b: number[]) => Math.max(...a.map((x, k) => Math.abs(x - b[k]) * (k >= 12 ? 1 : 20)));
  return { s, mech, interaction, seenFrom, run, pose, moved };
}

const CAFE_RACER = 'omr/8810-1 Cafe Racer.mpd';
const BMW = 'omr/42063-1 BMW R 1200 GS Adventure.mpd';
const INLINE_ENGINE = 'models/858-Auto Engines-Inline Engine.mpd';
const CRANE_TRUCK = 'omr/8258-1 Crane Truck.mpd';
const GRAND_PRIX = 'omr/42000-1 Grand Prix Racer.mpd';
const TELEHANDLER = 'omr/8283-1 Telehandler (Front End Loader).mpd';
const CRUISER = 'omr/8081-1 Extreme Cruiser.mpd';
const TOW_TRUCK = 'omr/8285-1 Tow Truck.mpd';
const SHOCK_CYCLE = 'omr/8838-1 Shock Cycle.mpd';
const ADVENTURE = 'omr/42069-1 Extreme Adventure.mpd';
const TEST_CAR = 'omr/8865-1 Test Car.mpd';
const TRACTOR = 'omr/8049-1 Tractor with Log Loader.mpd';
const CHARGER = "omr/42111-1 Dom's Dodge Charger.mpd";
const LOADER = 'omr/42094-1 Tracked Loader.mpd';
const BACKHOE = 'omr/42004-1 Mini Backhoe.mpd';
const PORSCHE = 'omr/42056-1 Porsche 911 GT3 RS.mpd';
const BUGATTI = 'omr/42083-1 Bugatti Chiron.mpd';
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

  // A pushed part that goes there and back once tells its row, which says it and goes on with the next.
  it.skipIf(missing(CAFE_RACER))('tells its row that it ran into something where every step of its push meets a part (the 8810)', async () => {
    const v = await viewer(CAFE_RACER);
    v.s.blockedBy = () => [0, 32];
    let ended: Stops = [];
    expect(v.interaction.startMotor(32, v.seenFrom, false, undefined, false, -1, [], true, false, { reach: [-1, 1], done: (stops) => (ended = stops) })).toBeNull();
    await v.run(20);
    expect(ended.map((stop) => stop?.met)).toEqual([[0, 32], [0, 32]]);
    expect(ended[0]!.at).toBeCloseTo(ended[1]!.at, 6);
    expect(v.interaction.motorEnded()).toBeNull();
  }, 60_000);

  // The 42111's rear axle (p0, function 6) ends in a ball: its box's middle, 49 LDU from the ball's
  // centre, is no place to push it from. Its loose pins p93 and p96 are pulled, as its row pulls them.
  it.skipIf(missing(CHARGER))('is grabbed as the check grabs it where no push from its middle moves it (the 42111)', async () => {
    const v = await viewer(CHARGER, true, [93, 96], { 0: new Vector3(0, 0, 49) });
    const axle = v.pose(471);
    let most = 0;
    let done = 0;
    expect(v.interaction.startMotor(0, v.seenFrom, false, undefined, false, -1, [], true, false, { reach: [-0.05, 0.05], done: () => done++ })).toBeNull();
    for (let i = 0; i < 400 && !done && v.interaction.motorRunning(); i++) await v.run(1, () => (most = Math.max(most, v.moved(axle, v.pose(471)))));
    expect(v.interaction.motorEnded()).toBeNull();
    expect(done).toBe(1);
    // (About 5 degrees each way.)
    expect(most).toBeGreaterThan(1.5);
    expect(v.moved(axle, v.pose(471))).toBeLessThan(0.1);
  }, 60_000);

  // The card gives a row of one control no round: there and back until it is stopped.
  it.skipIf(missing(CHARGER))('is grabbed again with no round too, as the card plays a row of one control (the 42111)', async () => {
    const v = await viewer(CHARGER, true, [93, 96], { 0: new Vector3(0, 0, 49) });
    const axle = v.pose(471);
    let most = 0;
    expect(v.interaction.startMotor(0, v.seenFrom, false, undefined, false, -1, [], true, false)).toBeNull();
    await v.run(200, () => (most = Math.max(most, v.moved(axle, v.pose(471)))));
    expect(v.interaction.motorEnded()).toBeNull();
    expect(most).toBeGreaterThan(1.5);
  }, 60_000);

  // At the turns a minute the page asks for, at its joint: at a tenth of the car's size a second the 42111's front
  // (p959, function 9) took 9.8 seconds there and back. A push by hand goes at that speed still.
  it.skipIf(missing(CHARGER))("turns its joint at the page's speed as a card row, and not as a part set going by hand (the 42111's front)", async () => {
    const fastest = async (row: boolean, rpm: number) => {
      const v = await viewer(CHARGER);
      const link = v.s.kin.parentLink(v.mech.bodyOf[959])!;
      v.interaction.setMotorRpm(rpm);
      expect(row ? v.interaction.startMotor(959, v.seenFrom, false, undefined, false, -1, [], true, false) : v.interaction.startMotor(959, v.seenFrom, false)).toBeNull();
      const at: number[] = [];
      await v.run(70, () => at.push(v.s.kin.jointAngles[link.joint]));
      return (Math.abs(at[69] - at[49]) / 20) * 60; // radians a second, once under way
    };
    expect(await fastest(true, 15)).toBeCloseTo(Math.PI / 2, 1);
    expect(await fastest(true, 5)).toBeCloseTo(Math.PI / 6, 1);
    expect(await fastest(false, 15)).toBeLessThan(0.8);
  }, 60_000);

  // The 42094's p1064 (function 5) turns 1.6 times as far as its joint; the 42004's p159 (function 9) turns while its
  // own joint stands.
  it.skipIf(missing(LOADER) || missing(BACKHOE))("goes by the part's own turn where that is more than its joint's (the 42094, the 42004)", async () => {
    const speed = async (file: string, part: number, freed: number[]) => {
      const v = await viewer(file, false, freed);
      const joint = v.s.kin.parentLink(v.mech.bodyOf[part])!.joint;
      const facing = () => new Quaternion().setFromRotationMatrix(new Matrix4().fromArray(v.pose(part)));
      expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, undefined, [], true, false)).toBeNull();
      await v.run(30);
      const [angle, faced] = [v.s.kin.jointAngles[joint], facing()];
      await v.run(1);
      return [Math.abs(v.s.kin.jointAngles[joint] - angle) * 60, facing().angleTo(faced) * 60];
    };
    for (const [file, part, freed, most] of [[LOADER, 1064, [1116], 1.2], [BACKHOE, 159, [153, 180], 0.01]] as const) {
      const [joint, turned] = await speed(file, part, [...freed]);
      expect(joint).toBeLessThan(most);
      expect(turned).toBeCloseTo(Math.PI / 2, 1);
    }
  }, 60_000);

  it('goes within bounds of the speed of a push by hand, both at the pace the page asks for', () => {
    const turn = Math.PI / 2; // 15 turns a minute
    expect(pushSpeed(50, turn, 0.01)).toBeCloseTo(50 * Math.PI);
    expect(pushSpeed(50, turn, 3)).toBeCloseTo(5); // the point stands nearly still
    expect(pushSpeed(50, turn, 1e-6)).toBeCloseTo(1000); // the part does
    expect(pushSpeed(50, turn, 0)).toBeCloseTo(50);
    expect(pushSpeed(50, turn, undefined)).toBeCloseTo(50); // its first step
    for (const each of [0.01, 3, 1e-6, undefined]) expect(pushSpeed(50, 3 * turn, each)).toBeCloseTo(3 * pushSpeed(50, turn, each));
  });

  // The 8838's p225, half a front shock absorber (function 2): pushed away from the camera with the shocks
  // held still, it steered the fork.
  it.skipIf(missing(SHOCK_CYCLE))("goes along its slide where it slides, and turns nothing aside (the 8838's front wheel)", async () => {
    const v = await viewer(SHOCK_CYCLE);
    const [wheel, fork] = [v.pose(219), v.pose(224)];
    const [slid, turned] = [[] as number[], [] as number[]];
    let done = 0;
    expect(v.interaction.startMotor(225, v.seenFrom, false, undefined, false, undefined, [], false, false, { reach: [-1, 20], done: () => done++ })).toBeNull();
    for (let i = 0; i < 600 && !done && v.interaction.motorRunning(); i++) {
      await v.run(1, () => {
        slid.push(v.moved(wheel, v.pose(219)));
        turned.push(v.moved(fork, v.pose(224)));
      });
    }
    expect(v.interaction.motorEnded()).toBeNull();
    expect(done).toBe(1);
    expect(Math.max(...slid)).toBeGreaterThan(10);
    expect(Math.max(...turned)).toBeLessThan(0.05);
    expect(slid.at(-1)).toBeLessThan(0.5);
  }, 60_000);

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

  // Every push refused: the row went from one control to the other for ever, marked as playing, and said nothing (the
  // 42124's front suspension after its steering).
  it.skipIf(missing(SHOCK_CYCLE))('stops and says so after a round in which nothing moved', async () => {
    const v = await viewer(SHOCK_CYCLE);
    v.s.blockedBy = () => [225, 167];
    expect(v.interaction.startSpring([225, 167], [225, 227, 162, 236])).toBeNull();
    for (let i = 0; i < 200 && v.interaction.motorPart() >= 0; i++) await v.run(1);
    expect(v.interaction.motorPart()).toBe(-1);
    expect(v.interaction.motorEnded()).toBe('Stopped: no push of these parts moves anything');
    expect(v.interaction.springAccount()!.rounds).toBe(1);
  }, 60_000);

  // A push goes on up to what bars it, by less than a step (pushAsFarAs), and the springs give that back: a round of
  // nothing else is one in which nothing moved, and one of more than a step is not.
  it.skipIf(missing(SHOCK_CYCLE))('stops so too where each push is barred within a step, and not where it goes further', async () => {
    for (const [gap, stops] of [[0.05, true], [0.9, true], [1.3, false]] as const) {
      const v = await viewer(SHOCK_CYCLE);
      const { parts } = await loadModel(SHOCK_CYCLE, true);
      const at = (i: number) => new Vector3().setFromMatrixPosition(v.s.kin.poses[v.mech.bodyOf[i]].clone().multiply(parts[i].matrix));
      const built = [225, 167].map(at);
      const off = () => Math.max(...[225, 167].map((i, k) => at(i).distanceTo(built[k])));
      v.s.blockedBy = () => (off() > gap ? [225, 167] : v.s.kin.atLimit());
      let far = 0;
      expect(v.interaction.startSpring([225, 167], [225, 227, 162, 236])).toBeNull();
      for (let i = 0; i < 3000 && v.interaction.motorPart() >= 0 && v.interaction.springAccount()!.rounds < 3; i++) await v.run(1, () => (far = Math.max(far, off())));
      expect(far).toBeGreaterThan(0.8 * gap);
      expect(v.interaction.motorEnded()).toBe(stops ? 'Stopped: no push of these parts moves anything' : null);
      expect(v.interaction.springAccount()!.rounds).toBe(stops ? 1 : 3);
    }
  }, 60_000);

  it.skipIf(missing(SHOCK_CYCLE))('goes on for as long as its pushes move something', async () => {
    const v = await viewer(SHOCK_CYCLE);
    expect(v.interaction.startSpring([225, 167], [225, 227, 162, 236])).toBeNull();
    for (let i = 0; i < 4000 && v.interaction.springAccount()!.rounds < 3; i++) await v.run(1);
    expect(v.interaction.springAccount()!.rounds).toBe(3);
    expect(v.interaction.motorEnded()).toBeNull();
  }, 60_000);
});

// A paddle played there and back once: at the end of a pull its wheel clicks a step on, as when a drag is
// let go (see src/steps.ts), and the motor brings the paddle home.
describe('a paddle on the card', () => {
  // `gears`: what each pull turns. How many degrees each stands from where it began, at the end of each frame.
  const play = async (v: Awaited<ReturnType<typeof viewer>>, paddle: number, way: number, reach: [number, number], gears: number[]) => {
    const start = [paddle, ...gears].map((p) => v.pose(p));
    const seen: number[][] = [];
    let done = 0;
    expect(v.interaction.startMotor(paddle, v.seenFrom, false, undefined, false, way, [], false, false, { reach, done: () => done++, paddle: true })).toBeNull();
    for (let i = 0; i < 400 && !done && v.interaction.motorRunning(); i++) {
      await v.run(1);
      seen.push([paddle, ...gears].map((p, k) => {
        const [a, b] = [start[k], v.pose(p)];
        const trace = [0, 1, 2, 4, 5, 6, 8, 9, 10].reduce((sum, n) => sum + a[n] * b[n], 0);
        return (Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180) / Math.PI;
      }));
    }
    expect(v.interaction.motorEnded()).toBeNull();
    expect(done).toBe(1);
    v.interaction.stopMotor();
    expect(v.s.kin.stepHeld.size).toBe(0);
    return seen;
  };

  // Its pawl, held, pushes the wheel round with the pull, and ratchets back over it on the way home.
  it.skipIf(missing(PORSCHE))("steps the 42056's wheel a quarter turn, and leaves it there", async () => {
    const seen = await play(await viewer(PORSCHE, false), 399, -1, [-0.5, 0], [340]);
    expect(seen.at(-1)![0]).toBeLessThan(0.01);
    expect(seen.at(-1)![1]).toBeCloseTo(90, 3);
  }, 60_000);

  // Its two pulls, one each way, strike the pin wheel's lobes, and each click is undone by the other. The
  // collisions are a stand-in, with the pairs of its record: after the first click, the lobe p1351 stands where
  // p1353 stood.
  it.skipIf(missing(BUGATTI))("clicks the 42083's wheel a quarter turn on and back, and rests at each click", async () => {
    const v = await viewer(BUGATTI, false);
    const joint = v.s.kin.parentLink(v.mech.bodyOf[1366])!.joint;
    let clicks = 0;
    v.s.onClicked = () => clicks++;
    v.s.blockedBy = () => {
      const turned = v.s.kin.jointAngles[joint];
      return turned > 0.06 ? [1351, 1375] : turned < -0.06 ? [clicks === 1 ? 1351 : 1353, 1380] : null;
    };
    const seen = await play(v, 1366, 1, [-0.06, 0.06], [1345]);
    expect(clicks).toBe(2);
    expect(Math.max(...seen.map((s) => s[1]))).toBeCloseTo(90, 3);
    // (A frame is a sixtieth of a second: the rest is 24 of them.) The paddle is home meanwhile.
    expect(seen.filter((s) => Math.abs(s[1] - 90) < 0.01 && s[0] < 0.01).length).toBeGreaterThan(20);
    for (const angle of seen.at(-1)!) expect(angle).toBeLessThan(0.01);
    // It rests at its stop too, before each click.
    expect(seen.filter((s) => s[0] > 3).length).toBeGreaterThan(40);
  }, 60_000);

  // Whatever else a control of such a model meets at its end, it is no paddle: asked what stops it a little further on,
  // the 42115's steering stood longer at each end.
  for (const [part, asked] of [[1351, true], [0, false]] as const) {
    it.skipIf(missing(BUGATTI))(`is ${asked ? 'asked what stops it where it meets a lobe' : 'not taken for one where it meets no lobe'}`, async () => {
      const v = await viewer(BUGATTI, false);
      const kin = v.s.kin;
      const joint = kin.parentLink(v.mech.bodyOf[1366])!.joint;
      v.s.blockedBy = () => (Math.abs(kin.jointAngles[joint]) > 0.06 ? [part, 1375] : null);
      const turnJoint = kin.turnJoint.bind(kin);
      let further = 0;
      kin.turnJoint = (j, by, allowed, maxStep) => {
        if (Math.abs(by) === 0.02) further++;
        return turnJoint(j, by, allowed, maxStep);
      };
      expect(v.interaction.startMotor(1366, v.seenFrom, false, undefined, false, 1, [], false, false)).toBeNull();
      await v.run(60);
      expect(further > 0).toBe(asked);
    }, 60_000);
  }

  // Nor one whose leg ends where its reach does, with nothing met: only a row that its check found to be a paddle's is
  // asked there (the 42083's front suspension was asked at each of its ends).
  for (const paddle of [true, false]) {
    it.skipIf(missing(BUGATTI))(`is ${paddle ? '' : 'not '}asked what stops it at the end of its reach, ${paddle ? "a paddle's row" : "another's"}`, async () => {
      const v = await viewer(BUGATTI, false);
      const kin = v.s.kin;
      const turnJoint = kin.turnJoint.bind(kin);
      let further = 0;
      kin.turnJoint = (j, by, allowed, maxStep) => {
        if (Math.abs(by) === 0.02) further++;
        return turnJoint(j, by, allowed, maxStep);
      };
      let done = 0;
      expect(v.interaction.startMotor(1366, v.seenFrom, false, undefined, false, 1, [], false, false, { reach: [-0.06, 0.06], done: () => done++, paddle })).toBeNull();
      for (let i = 0; i < 200 && !done; i++) await v.run(1);
      expect(done).toBe(1);
      expect(further).toBe(paddle ? 2 : 0);
    }, 60_000);
  }

  // So too in a model with a stepper, where the control carries no pawl: the 42056's rear suspension.
  it.skipIf(missing(PORSCHE))('is not taken for one where it carries no pawl and meets no lobe', async () => {
    const v = await viewer(PORSCHE, false);
    const kin = v.s.kin;
    const joint = kin.parentLink(v.mech.bodyOf[757])!.joint;
    const turnJoint = kin.turnJoint.bind(kin);
    let further = 0;
    kin.turnJoint = (j, by, allowed, maxStep) => {
      if (Math.abs(by) === 0.02) further++;
      return turnJoint(j, by, allowed, maxStep);
    };
    const seen: number[] = [];
    v.s.blockedBy = () => (Math.abs(kin.jointAngles[joint]) > 0.06 ? [0, 757] : null);
    expect(v.interaction.startMotor(757, v.seenFrom, false, undefined, false, 1, [], false, false)).toBeNull();
    await v.run(20, () => seen.push(kin.jointAngles[joint]));
    expect(Math.min(...seen)).toBeLessThan(-0.03);
    expect(Math.max(...seen)).toBeGreaterThan(0.03);
    expect(further).toBe(0);
  }, 60_000);

  // The same paddle with no round, as the card plays a row of one control (the 42115's function 2), and as this
  // row goes on once its first control has shown all there is (dropRound). Its stop lies a hair inside its round: at the round's
  // very end it depended on the last bit of an angle whether the paddle met it, and with that whether it clicked.
  for (const dropped of [false, true]) {
    it.skipIf(missing(BUGATTI))(`clicks on and back for as long as it plays, ${dropped ? 'its round dropped' : 'with no round'}`, async () => {
      const v = await viewer(BUGATTI, false);
      const joint = v.s.kin.parentLink(v.mech.bodyOf[1366])!.joint;
      const angle = () => v.s.kin.jointAngles[joint];
      let clicks = 0;
      v.s.onClicked = () => clicks++;
      v.s.blockedBy = () => (angle() > 0.0595 ? [1351, 1375] : angle() < -0.0595 ? [clicks % 2 ? 1351 : 1353, 1380] : null);
      const wheel = v.pose(1345);
      expect(v.interaction.startMotor(1366, v.seenFrom, false, undefined, false, 1, [], false, false, dropped ? { reach: [-0.06, 0.06], done: () => {} } : undefined)).toBeNull();
      const turned: number[] = [];
      await v.run(300, () => {
        if (dropped && clicks === 1) v.interaction.dropRound();
        turned.push(v.moved(wheel, v.pose(1345)));
      });
      expect(v.interaction.motorEnded()).toBeNull();
      expect(clicks).toBeGreaterThan(4);
      expect(Math.max(...turned)).toBeGreaterThan(15);
      expect(turned.filter((t) => t < 0.01).length).toBeGreaterThan(20);
    }, 60_000);
  }
});

// A part that turns both ways on a joint of its own, as the joint's second body (`sign` 1) or its first, and the joint.
const turning = (v: Awaited<ReturnType<typeof viewer>>, sign: 1 | -1) => {
  const { kin, mech } = v.s;
  for (let part = 0; part < mech.bodyOf.length; part++) {
    const body = mech.bodyOf[part];
    const link = kin.parentLink(body);
    if (!link || mech.bodies[body].parts[0] !== part || mech.joints[link.joint].kind !== 'revolute' || !kin.turnsLikeAKnob(body)) continue;
    if ((mech.joints[link.joint].bodyB === body ? 1 : -1) !== sign) continue;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
    const start = kin.snapshot();
    const free = [0.05, -0.05].every((by) => {
      const went = kin.turnJoint(link.joint, by, () => kin.atLimit() === null);
      kin.restore(start);
      return Math.abs(went - by) < 1e-6;
    });
    kin.letGoAfterDrag();
    if (free) return { part, joint: link.joint };
  }
  throw new Error(`no part turns with sign ${sign}`);
};

// A part kept turning on its joint (runMotorFrame), its stop a stand-in: the 8285's parts turn freely here.
describe('a part kept turning from a stop', () => {
  // The 42043's motor, left at its end by row 3 of the card, stopped at once when row 1 played ("it ran
  // into something, both ways"), where its other way was free.
  for (const free of [1, -1]) {
    it.skipIf(missing(TOW_TRUCK))(`tries the other way before it stops, its joint free ${free > 0 ? 'up' : 'down'}`, async () => {
      const v = await viewer(TOW_TRUCK);
      const { part, joint } = turning(v, 1);
      const angle = () => v.s.kin.jointAngles[joint] * free;
      v.s.blockedBy = () => (angle() < -1e-6 ? [0, part] : null);
      let most = 0;
      expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, -free)).toBeNull();
      await v.run(60, () => (most = Math.max(most, angle())));
      expect(v.interaction.motorRunning()).toBe(true);
      expect(most).toBeGreaterThan(0.1);
    }, 60_000);
  }

  it.skipIf(missing(TOW_TRUCK))('still stops where neither way is free', async () => {
    const v = await viewer(TOW_TRUCK);
    const { part, joint } = turning(v, 1);
    v.s.blockedBy = () => (Math.abs(v.s.kin.jointAngles[joint]) > 1e-9 ? [0, part] : null);
    expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, 1)).toBeNull();
    await v.run(20);
    expect(v.interaction.motorRunning()).toBe(false);
    expect(v.interaction.motorEnded()).toContain('both ways');
  }, 60_000);

  // A row's control goes there and back once: one that never moves says what stopped it. It said "it's jammed"
  // where it met something too, which sent whoever read it to the wrong cause (27 December 2026). One that ran into
  // something tells its row, which says it and goes on with the next (30 December 2026); one that is jammed stops.
  for (const meets of [true, false]) {
    it.skipIf(missing(TOW_TRUCK))(`${meets ? 'tells its row that it ran into something' : 'says that it is jammed'} where it can go neither way there and back`, async () => {
      const v = await viewer(TOW_TRUCK);
      const { part, joint } = turning(v, 1);
      if (meets) v.s.blockedBy = () => (Math.abs(v.s.kin.jointAngles[joint]) > 1e-9 ? [0, part] : null);
      let ended: Stops | null = null;
      expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, 1, [], false, false, { reach: [-1, 1], done: (stops) => (ended = stops) })).toBeNull();
      if (!meets) vi.spyOn(v.s.kin, 'turnJoint').mockReturnValue(0);
      await v.run(20);
      expect(ended).toEqual(meets ? [{ at: 0, met: [0, part] }, { at: 0, met: [0, part] }] : null);
      expect(v.interaction.motorEnded()).toBe(meets ? null : "Stopped: it's jammed");
    }, 60_000);
  }

  // The check's way is the joint's own: four bonnets and lids, the first body of their joint (the 42056's
  // p2132), started the other way, into the stop they stand at.
  for (const sign of [1, -1] as const) {
    for (const way of [1, -1]) {
      it.skipIf(missing(TOW_TRUCK))(`starts its joint the way given (${way}), as the joint's ${sign > 0 ? 'second' : 'first'} body`, async () => {
        const v = await viewer(TOW_TRUCK);
        const { part, joint } = turning(v, sign);
        expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, way)).toBeNull();
        await v.run(1);
        expect(v.s.kin.jointAngles[joint] * way).toBeGreaterThan(0);
      }, 60_000);
    }
  }
});

// Finding an end is the dearest thing a motor's frame does: the 8258's winch took 0.5 to 2.5 s in each frame it
// came to its end, up to 48 tries (see MotorEnds and MOTOR_TRIES).
describe('the ends a part kept turning finds', () => {
  // The tow truck's motor between stops of the test's own, 0.5 radians either way: how often each arrival
  // was refused, and where it turned back.
  const between = async (change: (v: Awaited<ReturnType<typeof viewer>>, stood: Matrix4[]) => void = () => {}) => {
    const v = await viewer(TOW_TRUCK);
    const { part, joint } = turning(v, 1);
    let stop = 0.5;
    const stood = v.s.kin.poses.map((pose) => pose.clone());
    let refused = 0;
    let inFrame = 0;
    let most = 0;
    v.s.blockedBy = () => {
      if (Math.abs(v.s.kin.jointAngles[joint]) <= stop) return null;
      refused++;
      inFrame++;
      return [0, part];
    };
    const ends: { at: number; refused: number; most: number }[] = [];
    let last = 0;
    let way = 1;
    expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, 1)).toBeNull();
    await v.run(600, () => {
      const now = v.s.kin.jointAngles[joint];
      [most, inFrame] = [Math.max(most, inFrame), 0];
      if (Math.abs(now - last) > 1e-9 && Math.sign(now - last) !== way) {
        ends.push({ at: last, refused, most });
        [way, refused, most] = [-way, 0, 0];
        if (ends.length === 2) {
          change(v, stood);
          stop = 0.8;
        }
      }
      last = now;
    });
    return ends;
  };

  it.skipIf(missing(TOW_TRUCK))('are found in few tries a frame, and kept: the next time it turns back there without a try', async () => {
    const ends = await between();
    expect(ends.length).toBeGreaterThanOrEqual(4);
    for (const end of ends.slice(0, 2)) {
      expect(Math.abs(end.at)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(end.at)).toBeGreaterThan(0.5 - 2 * LEAST_TURN_STEP);
      expect(end.most).toBeLessThanOrEqual(5);
      expect(end.refused).toBeLessThanOrEqual(10);
    }
    for (const k of [2, 3]) {
      expect(ends[k].refused).toBe(0);
      expect(ends[k].at).toBeCloseTo(ends[k - 2].at, 6);
    }
  }, 120_000);

  it.skipIf(missing(TOW_TRUCK))('are looked for again once another part is frozen', async () => {
    const ends = await between((v, stood) => {
      // One that the motor does not turn, so that it can go on to where the stop now is.
      const still = v.s.mech.bodies.findIndex((_, b) => b !== 0 && !v.s.kin.isFrozen(b) && v.s.kin.poses[b].elements.every((x, k) => Math.abs(x - stood[b].elements[k]) < 1e-9));
      expect(still).toBeGreaterThan(0);
      v.s.kin.frozen.add(still);
    });
    expect(ends.length).toBeGreaterThanOrEqual(4);
    expect(Math.abs(ends[2].at)).toBeGreaterThan(0.7);
    expect(Math.abs(ends[3].at)).toBeGreaterThan(0.7);
  }, 120_000);

  // A contact that is clear again within 0.05 radians is only brushed (see Kinematics.brushesPast), and one the
  // motor's frame has spent its tries on is no end either: it goes on past it. Judged only from beside it: a frame that gave up 0.02 radians before one
  // that never comes clear had it let by, as the look past it found the two clear before it had come to them.
  const past = async (from: number, to: number, seconds: number, deep: (into: number) => number, rpm = 15, endless?: boolean) => {
    const v = await viewer(TOW_TRUCK);
    const { kin } = v.s;
    const { part, joint } = turning(v, 1);
    kin.hookDrops = () => []; // the truck's own hook left out, which has the first frame taken in pieces (see hookRoom)
    const meets = () => kin.jointAngles[joint] > from && kin.jointAngles[joint] < to;
    const depth = () => (meets() ? deep(kin.jointAngles[joint] - from) : 0); // LDU
    let letBy = false;
    let limited = false; // whether a look past the contact had only so many tries
    v.s.blockedBy = () => {
      const met: [number, number] | null = depth() > (letBy ? 0.1 : 0) ? [0, part] : null;
      kin.met = () => met;
      return met;
    };
    kin.grazes = {
      let: () => (letBy = true),
      hold: () => (letBy = false),
      isLet: () => letBy,
      overlap: () => depth() > 0,
      deeper: (by: number) => depth() > by,
      stands: () => {
        limited ||= kin.triesLeft !== null;
        return depth() <= (letBy ? 0.1 : 0);
      },
      forgetClear: () => (letBy &&= depth() > 0),
    } as unknown as NonNullable<typeof kin.grazes>;
    // How far each frame asks the joint to turn at first: less where it looks for an end.
    const asked: number[] = [];
    let first = true;
    const turnJoint = kin.turnJoint;
    kin.turnJoint = function (this: typeof kin, ...args) {
      if (first) asked.push(Math.abs(args[1]));
      first = false;
      return turnJoint.apply(this, args);
    };
    let most = 0;
    let back = false;
    let after: number | null = null; // what the frame after the one that brushed past asked
    v.interaction.setMotorRpm(rpm);
    expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, 1, [], false, endless)).toBeNull();
    for (let frame = 0; frame < 200 && most < 1 && !back; frame++) {
      const brushed = kin.grazesPast > 0;
      first = true;
      await v.run(1, () => {}, seconds);
      if (brushed) after ??= asked.at(-1)!;
      const now = kin.jointAngles[joint];
      back = now < most - 1e-9;
      most = Math.max(most, now);
    }
    // Turned back, it goes on that way.
    for (let frame = 0; back && frame < 60 && v.interaction.motorRunning() && kin.jointAngles[joint] > most - 0.2; frame++) await v.run(1, () => {}, seconds);
    const home = back && v.interaction.motorRunning() && kin.jointAngles[joint] <= most - 0.2;
    return { back, home, most, grazed: kin.grazesPast, limited, slower: after !== null && after < asked[0] - 1e-9 };
  };

  for (const seconds of [1 / 120, 1 / 40]) {
    it.skipIf(missing(TOW_TRUCK))(`are not what it only brushes, in frames of ${Math.round(seconds * 1000)} ms`, async () => {
      // Never deeper than 0.05 LDU: brushed where it is clear again after 0.04 radians, a stop where it goes on.
      for (const from of [0.3, 0.32]) expect(await past(from, from + 0.04, seconds, () => 0.05)).toMatchObject({ back: false, grazed: 1, limited: false, slower: false });
      for (const from of [0.3, 0.32]) {
        // And one deeper with every radian, as a part that comes up against another 20 LDU out.
        for (const deep of [() => 0.05, (into: number) => 20 * into]) {
          const stopped = await past(from, from + 0.3, seconds, deep);
          expect.soft(stopped, `from ${from}, ${deep}`).toMatchObject({ back: true });
          expect.soft(stopped.most, `from ${from}, ${deep}`).toBeLessThanOrEqual(from);
        }
      }
    }, 120_000);
  }

  // As fast as the page lets it go, one frame's big step is refused 0.1 radians short of the contact, with tries left: from
  // there too the look found the two clear before they met. The 8275 Motorized Bulldozer's blade was let by the end of its
  // travel so, sank 0.1 LDU into it over the next half radian, and then stopped, "both ways".
  it.skipIf(missing(TOW_TRUCK))('are not what it only brushes, at 60 turns a minute', async () => {
    for (const from of [0.3, 0.32, 0.35, 0.38]) {
      const stopped = await past(from, from + 3, 0.05, (into) => 0.18 * into, 60);
      expect.soft(stopped, `from ${from}`).toMatchObject({ back: true, home: true, grazed: 0 });
      expect.soft(stopped.most, `from ${from}`).toBeLessThanOrEqual(from);
      expect(await past(from, from + 0.04, 0.05, () => 0.05, 60)).toMatchObject({ back: false }); // or stepped over whole
    }
  }, 120_000);

  // Nor does it take its frames in pieces from there on (see MOTOR_PIECE), as after an end.
  it.skipIf(missing(TOW_TRUCK))('are not what one that has none brushes: its frames stay whole', async () => {
    for (const from of [0.29, 0.3]) expect(await past(from, from + 0.04, 1 / 40, () => 0.05, 57, true)).toMatchObject({ back: false, grazed: 1, limited: false, slower: false });
  }, 120_000);

  // A part kept turning on the page's own small sets of moving parts: where it turned back, and the most closings
  // of the loops one of its frames asked for.
  const played = async (model: string, part: number, seconds: number) => {
    const v = await viewer(model);
    const { kin } = v.s;
    Object.assign(kin.options, { keepAhead: true, workingSet: true });
    const { joint } = kin.parentLink(v.mech.bodyOf[part])!;
    const inner = kin as unknown as { closeLoopsRounds: (...args: unknown[]) => unknown };
    const rounds = inner.closeLoopsRounds;
    let closings = 0;
    inner.closeLoopsRounds = function (...args) {
      closings++;
      return rounds.apply(this, args);
    };
    const ends: number[] = [];
    let most = 0;
    let last = kin.jointAngles[joint];
    let way = 1;
    v.interaction.setMotorRpm(57);
    expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, 1)).toBeNull();
    await v.run(seconds * 60, () => {
      const now = kin.jointAngles[joint];
      if (Math.abs(now - last) > 1e-9 && Math.sign(now - last) !== way) {
        ends.push(last);
        way = -way;
      }
      most = Math.max(most, closings);
      [closings, last] = [0, now];
    });
    return { ends, most, at: last, running: v.interaction.motorRunning() };
  };

  // Where a crank and its rod stand in line, the motor's hurried steps found no way on, with nothing met, and took
  // that for an end, both ways: the row rocked there for good, and the pistons stood still.
  it.skipIf(missing(INLINE_ENGINE))("are not where a turn's usual steps go on (the 858's camshaft)", async () => {
    const { ends, running, at } = await played(INLINE_ENGINE, 43, 5);
    expect(ends).toHaveLength(0);
    expect(at).toBeGreaterThan(20);
    expect(running).toBe(true);
  }, 120_000);

  // In the least steps it met something at once, which counts as no refused try; the rest, in one step four times that
  // size, was refused, its loops open. So each frame took the end as not yet looked for in the least steps, and began
  // again: a door of the 8466 stood at its end for good, at 4 frames a second, in 4 of 60 Plays with uneven frames.
  // Nor in steps a little bigger than those, where the next, of the usual size, was refused each time (the other door).
  for (const meetsBelow of [LEAST_TURN_STEP, 0.007]) {
    it.skipIf(missing(INLINE_ENGINE))(`are turned back from where steps of ${meetsBelow.toFixed(4)} meet something and a bigger one is refused`, async () => {
      const v = await viewer(INLINE_ENGINE);
      const kin = v.s.kin;
      const { joint } = kin.parentLink(v.mech.bodyOf[43])!;
      const [from, end] = [kin.jointAngles[joint], 0.3];
      let meets = false;
      v.s.blockedBy = () => (meets ? [1, 2] : null);
      const turnJoint = kin.turnJoint.bind(kin);
      kin.turnJoint = (j, by, allowed, maxStep = 0.035) => {
        const at = kin.jointAngles[j] - from;
        if (Math.abs(at + by) <= end) return turnJoint(j, by, allowed, maxStep);
        const step = Math.min(Math.abs(by), maxStep);
        if (step <= meetsBelow * (1 + 1e-6)) {
          meets = true;
          allowed!();
          meets = false;
        } else [kin.triesLeft, kin.triesEndedAt, kin.refusedAt] = [-1, step, step];
        return 0;
      };
      expect(v.interaction.startMotor(43, v.seenFrom, false, undefined, false, undefined, [], false, true)).toBeNull();
      const seen: number[] = [];
      await v.run(120, () => seen.push(kin.jointAngles[joint] - from));
      // It stands there for a frame or two, not until a short frame happens to come.
      let [stands, longest] = [0, 0];
      for (const [i, at] of seen.entries()) longest = Math.max(longest, (stands = at === seen[i - 1] ? stands + 1 : 0));
      expect(longest).toBeLessThanOrEqual(3);
      // To its end, and well back from there.
      const furthest = seen.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
      expect(Math.abs(furthest)).toBeGreaterThan(end - 0.1);
      expect(Math.abs(seen.at(-1)! - furthest)).toBeGreaterThan(0.1);
    });
  }

  // A hurried turn ends where the same turn in full goes on only by giving up a closing that came slowly. Asked about
  // each end, a motor stood for one more long frame at both ends of the 42115's scissor doors, for the same answer.
  for (const gaveUp of [false, true]) {
    it.skipIf(missing(INLINE_ENGINE))(`are ${gaveUp ? '' : 'not '}asked about in full where a closing was ${gaveUp ? '' : 'not '}given up`, async () => {
      const v = await viewer(INLINE_ENGINE);
      const kin = v.s.kin;
      const { joint } = kin.parentLink(v.mech.bodyOf[43])!;
      const from = kin.jointAngles[joint];
      const turnJoint = kin.turnJoint.bind(kin);
      const atEnd: boolean[] = [];
      kin.turnJoint = (j, by, allowed, maxStep) => {
        const at = kin.jointAngles[j] - from;
        if (Math.abs(at) < 0.3 || Math.sign(by) !== Math.sign(at)) return turnJoint(j, by, allowed, maxStep);
        atEnd.push(kin.inFull);
        if (gaveUp && !kin.inFull) kin.gaveUp = true;
        [kin.triesLeft, kin.triesEndedAt, kin.refusedAt] = [-1, LEAST_TURN_STEP, LEAST_TURN_STEP];
        return 0;
      };
      expect(v.interaction.startMotor(43, v.seenFrom, false, undefined, false, undefined, [], false, true)).toBeNull();
      const seen: number[] = [];
      await v.run(60, () => seen.push(kin.jointAngles[joint] - from));
      expect(atEnd.length).toBeGreaterThan(0);
      expect(atEnd.includes(true)).toBe(gaveUp);
      const furthest = seen.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
      expect(Math.abs(seen.at(-1)! - furthest)).toBeGreaterThan(0.1);
    });
  }

  // Asked again in full from where a hurried turn had stopped, the solver answered with that turn's dead point and
  // tried nothing: the 42113's nacelles stopped as jammed, both ways, where either way was free.
  it.skipIf(missing(INLINE_ENGINE))("are not taken from a hurried turn's word by one that is not hurried", async () => {
    const { mech } = await loadModel(INLINE_ENGINE, true);
    const kin = new Kinematics(mech) as any;
    const joint = kin.parentLink(mech.bodyOf[43]).joint;
    for (const [tries, stops] of [[null, false], [1, true]] as const) {
      kin.deadPoint = { joint, way: 1, angles: kin.jointAngles.slice(), hurried: true };
      kin.triesLeft = tries;
      expect(kin.turnJoint(joint, 0.01)).toBeCloseTo(stops ? 0 : 0.01, 6);
    }
    // In full, asked by the motor (see inFull).
    kin.deadPoint = { joint, way: 1, angles: kin.jointAngles.slice(), hurried: true };
    kin.inFull = true;
    expect(kin.turnJoint(joint, 0.01)).toBeCloseTo(0.01, 6);
  }, 60_000);

  // Each step past the end left its loops open and was refused: up to 102 closings in one frame.
  it.skipIf(missing(CRANE_TRUCK))("costs no frame more than a dozen closings of the loops (the 8258's winch)", async () => {
    const { ends, most, running } = await played(CRANE_TRUCK, 3966, 3);
    expect(ends).toHaveLength(1);
    expect(ends[0]).toBeCloseTo(9.8, 1);
    expect(most).toBeLessThanOrEqual(12);
    expect(running).toBe(true);
  }, 120_000);

  // The frame that turned back from an end had as many tries as it took: 14 closings here, and up to 131 on the
  // 8258's winch where a long frame had carried it past its dead point.
  it.skipIf(missing(TELEHANDLER))("costs the frame that turns back no more either (the 8283's steering)", async () => {
    const { ends, most, running } = await played(TELEHANDLER, 264, 5);
    expect(ends.length).toBeGreaterThanOrEqual(2);
    expect(most).toBeLessThanOrEqual(10);
    expect(running).toBe(true);
  }, 120_000);

  // Its check turns it 1.5 radians and finds no end, so its row says it has none, and a long frame took its hook past
  // what it hangs from, at 9.8 radians, in one step of up to 45 degrees. Further down it still takes such steps.
  it.skipIf(missing(CRANE_TRUCK))("are met in pieces of 6 degrees by a winch, whatever its row says (the 8258's)", async () => {
    const v = await viewer(CRANE_TRUCK);
    const { kin, mech } = v.s;
    const joint = kin.parentLink(mech.bodyOf[3966])!.joint;
    const turn = kin.turnJoint;
    const steps: { from: number; angle: number }[] = [];
    kin.turnJoint = function (j, angle, ...rest) {
      if (steps.length < 200) steps.push({ from: kin.jointAngles[joint], angle: Math.abs(angle) });
      return turn.call(this, j, angle, ...rest);
    };
    v.interaction.setMotorRpm(60);
    expect(v.interaction.startMotor(3966, v.seenFrom, false, undefined, false, 1, [], false, true)).toBeNull();
    let furthest = 0;
    await v.run(80, () => (furthest = Math.max(furthest, kin.jointAngles[joint])), 1 / 10, 1 / 10);
    const most = (from: number, to: number) => Math.max(...steps.filter((x) => x.from >= from && x.from < to).map((x) => x.angle));
    expect(most(1, 6)).toBeGreaterThan(0.2);
    expect(most(9, 11)).toBeLessThanOrEqual((6 * Math.PI) / 180 + 1e-9);
    expect(furthest).toBeGreaterThan(9.7);
    expect(furthest).toBeLessThan(9.85);
  }, 120_000);

  // A slide's end is not closed on by halves (see Kinematics.atLimit): the creep up to it is a drag's.
  it.skipIf(missing(GRAND_PRIX))("is no step short where a slide's end stops it (the 42000's steering)", async () => {
    const { ends } = await played(GRAND_PRIX, 706, 2);
    expect(ends.length).toBeGreaterThanOrEqual(2);
    for (const end of ends) expect(Math.abs(end)).toBeGreaterThan(1.56);
  }, 120_000);

  // Its ends are dead points, which it leaves from where its last whole frame began: a frame of the search
  // begins right beside one. Said to be stuck by the scrub of its tyres, it stopped at its third end.
  it.skipIf(missing(CRUISER))("never stops it for good (the 8081's steering)", async () => {
    const { ends, running } = await played(CRUISER, 410, 5);
    expect(ends.length).toBeGreaterThanOrEqual(6);
    for (const end of ends) expect(Math.abs(end)).toBeGreaterThan(1.7);
    expect(running).toBe(true);
  }, 120_000);
});

// The 42069's track units (p1799, p1834) stand on a pin that their loop locks, and turn on a joint above it.
// Measured on their own joint, which never turned, a round of one was said to be jammed (gate 759).
describe('a control pushed there and back', () => {
  for (const part of [1799, 1834]) {
    // Every so many frames one asks for close to a tenth of a second, the most a frame gives the motor, as
    // the one after a slow frame does. (With a tenth, six of the others, the way back is the way out.)
    for (const every of [2, 3, 5, 7]) {
      it.skipIf(missing(ADVENTURE))(`is measured on the joint that carries it, and comes home, one frame in ${every} slow (the 42069's p${part})`, async () => {
        const v = await viewer(ADVENTURE);
        const from = v.pose(part);
        let over = false;
        let most = 0;
        expect(v.interaction.startMotor(part, v.seenFrom, false, undefined, false, undefined, [], true, false, { reach: [-0.24, 0.24], done: () => (over = true) })).toBeNull();
        for (let i = 0; i < 150 && !over && v.interaction.motorRunning(); i++) await v.run(1, () => (most = Math.max(most, v.moved(from, v.pose(part)))), i % every ? 1 / 60 : 0.093);
        expect(over).toBe(true);
        expect(most).toBeGreaterThan(5);
        expect(v.moved(from, v.pose(part))).toBeLessThan(0.1);
      }, 60_000);
    }
  }

  // The 8865's rear arm (p21) stands at its end as built: refused its first leg, it moves in its second. Its
  // far end was then taken for home, and it ended out there.
  it.skipIf(missing(TEST_CAR))("comes home where it stands at its end as built (the 8865's p21)", async () => {
    const v = await viewer(TEST_CAR);
    const from = v.pose(21);
    let over = false;
    let most = 0;
    expect(v.interaction.startMotor(21, v.seenFrom, false, undefined, false, undefined, [], true, false, { reach: [-0.43, 0.02], done: () => (over = true) })).toBeNull();
    for (let i = 0; i < 300 && !over && v.interaction.motorRunning(); i++) await v.run(1, () => (most = Math.max(most, v.moved(from, v.pose(21)))), 1 / 10);
    expect(over).toBe(true);
    expect(most).toBeGreaterThan(20);
    expect(v.moved(from, v.pose(21))).toBeLessThan(0.1);
  }, 60_000);
});

// The 8049's worm (p466) works its log loader, and is held in every drag. With the tractor swung on its
// hitch (p3), its wheels turn only if the tyres may scrub a little more than usual.
describe('a part kept turning in a model with a worm', () => {
  const swung = async () => {
    const v = await viewer(TRACTOR, false);
    const { s } = v;
    const hitch = s.kin.whole(v.mech.bodyOf[3]);
    const { joint } = s.kin.parentLink(hitch)!;
    s.kin.scrub = 0.1;
    s.kin.holdWhatTheDragDoesntNeed(hitch, () => s.kin.jointMotion(joint) !== null, joint);
    expect(s.kin.turnJoint(joint, 0.72)).toBeCloseTo(0.72, 3);
    s.kin.letGoAfterDrag();
    s.scrubLimit = 30;
    s.allowScrub = (needed) => {
      s.kin.scrub = Math.min(0.3, needed + 0.05);
      return Math.round(s.kin.scrub * 100);
    };
    return v;
  };

  it.skipIf(missing(TRACTOR))('is a wheel whose tyres are let scrub, and no worm is to blame (the 8049)', async () => {
    const v = await swung();
    expect(v.interaction.startMotor(201, v.seenFrom, false, undefined, false, undefined, [], false, true)).toBeNull();
    expect(v.s.kin.scrub).toBeGreaterThan(0.1);
    const from = v.pose(201);
    let most = 0;
    await v.run(60, () => (most = Math.max(most, v.moved(from, v.pose(201)))));
    expect(most).toBeGreaterThan(20);
  }, 60_000);

  it.skipIf(missing(TRACTOR))('is the gear that the worm turns: refused for the worm, the scrub left as it was', async () => {
    const v = await swung();
    const { gears, meshes } = v.mech;
    const mesh = meshes.find((m) => gears[m.gearA].worm || gears[m.gearB].worm)!;
    const driven = gears[gears[mesh.gearA].worm ? mesh.gearB : mesh.gearA].part;
    expect(v.interaction.startMotor(driven, v.seenFrom, false)).toMatch(/a worm gear can only be turned from the worm/);
    expect(v.s.kin.scrub).toBe(0.1);
  }, 60_000);
});

// An outrigger of the 855 Mobile Crane goes two ways: out on its own slide, and along with the crane as that
// rolls. A card row pushes it on its slide; by hand it takes the crane along too, as before.
describe("a pushed card row's aim", () => {
  const crane = 'models/855-Mobile Crane.mpd';
  const outriggers = [99, 106, 113, 120];
  const play = async (part: number, row: boolean) => {
    const v = await viewer(crane, false);
    const at = v.s.kin.poses[0].clone();
    const from = v.pose(part);
    expect(row ? v.interaction.startMotor(part, v.seenFrom, false, undefined, false, undefined, [], false, true) : v.interaction.startMotor(part, v.seenFrom, false)).toBeNull();
    let slid = 0;
    let rolled = 0;
    await v.run(30, () => {
      slid = Math.max(slid, v.moved(from, v.pose(part)));
      rolled = Math.max(rolled, v.moved(at.elements.slice(), v.s.kin.poses[0].elements.slice()));
    });
    return { slid, rolled };
  };
  for (const part of outriggers)
    it.skipIf(!existsSync('ldraw/parts'))(`slides the 855's outrigger p${part} and leaves the crane standing`, async () => {
      const { slid, rolled } = await play(part, true);
      expect(slid).toBeGreaterThan(5);
      expect(rolled).toBeLessThan(0.01);
    });
  it.skipIf(!existsSync('ldraw/parts'))('takes the crane along by hand', async () => {
    expect((await play(99, false)).rolled).toBeGreaterThan(1);
  });
});

// A turn stopped at an end of travel, asked on from there: the slide stands right at its end, and held there it found
// another way on, on play. The page asks again at every frame, and a motor's frame a few times over. The function check
// can't see it, as it ends a way at the first turn that falls short.
describe('an end of travel, asked on again', () => {
  // The part turned, the way looked at, how far it goes at most that way (degrees), and how far apart the places may lie
  // where the motor turns back there. (The 42037's other way ends at a contact that wanders with its loose steering.)
  const ROWS: [string, string, number, 1 | -1, number, number][] = [
    ["the 42037's function 4", 'omr/42037-1 Formula Off-Roader.mpd', 58, 1, 2.3, 0.2],
    ["the 42115's function 7", 'omr/42115-1 Lamborghini Sián (Sian) FKP 37.mpd', 1468, -1, 29, 0.2],
    ["the 42056's function 6", PORSCHE, 757, 1, 7.2, 0.2],
    ["the 42000's function 6", GRAND_PRIX, 278, 1, 6, 0.2],
  ];
  const degrees = (x: number) => (x * 180) / Math.PI;
  for (const [name, file, part, way, end, apart] of ROWS) {
    it.skipIf(missing(file))(`stands under a hand (${name})`, async () => {
      const { mech, kin } = await loadModel(file, true);
      const body = mech.bodyOf[part];
      const { joint } = kin.parentLink(body)!;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const allowed = () => kin.atLimit() === null;
      while (Math.abs(kin.turnJoint(joint, way * 0.1, allowed) - way * 0.1) < 1e-9);
      const stopped = kin.jointAngles[joint];
      expect(Math.abs(degrees(stopped))).toBeLessThan(end);
      for (let k = 0; k < 3; k++) expect(kin.turnJoint(joint, way * 0.1, allowed)).toBe(0);
      expect(kin.jointAngles[joint]).toBe(stopped);
      expect(Math.abs(kin.turnJoint(joint, -way * 0.01, allowed))).toBeGreaterThan(0.009); // and turns back from there
    }, 60_000);

    // A motor's part goes on from there where it has an exact way on, the slide held at its end, but never on play, and
    // turns back at the same place each time: the end is remembered by the slide, whatever a loose part has done since.
    for (const frame of name.includes('42037') ? [0.012, 1 / 30, 0.04] : [1 / 30]) it.skipIf(missing(file))(`is where the motor turns back, each time (${name}, frames of ${Math.round(1000 * frame)} ms)`, async () => {
      const v = await viewer(file);
      const kin = v.s.kin;
      const { joint } = kin.parentLink(v.mech.bodyOf[part])!;
      v.interaction.setMotorRpm(20);
      expect(v.interaction.startMotor(part, v.seenFrom, false)).toBeNull();
      const seen: number[] = [];
      await v.run(200, () => seen.push(way * degrees(kin.jointAngles[joint])), frame, frame);
      expect(v.interaction.motorRunning()).toBe(true);
      expect(kin.onPlay).toBe(0);
      const back: number[] = [];
      let up = false;
      let [turnedAt, shortest] = [NaN, Infinity]; // where it last turned back, either way, and its shortest stroke since the first
      for (const [i, at] of seen.entries()) {
        const by = at - (seen[i - 1] ?? at);
        if (Math.abs(by) <= 1e-3) continue;
        if (by > 0 !== up && i > 1) {
          if (up) back.push(seen[i - 1]);
          if (!Number.isNaN(turnedAt)) shortest = Math.min(shortest, Math.abs(seen[i - 1] - turnedAt));
          turnedAt = seen[i - 1];
        }
        up = by > 0;
      }
      expect(back.length).toBeGreaterThan(2);
      expect(shortest).toBeGreaterThan(1); // it does not tremble at an end, both ways one step on
      expect(Math.max(...back) - Math.min(...back)).toBeLessThan(apart);
      // (Without the contacts the 42056's arm has an exact way on past its slide's end.)
      if (file !== PORSCHE) expect(Math.max(...back)).toBeLessThan(end);
    }, 120_000);
  }
});

// A row of two controls after a row whose parts it left in the way: the 8245's buggy rolls 106 LDU, up against
// the robot, and there the robot's first arm (p242) can swing only between its own stop and the buggy. The row
// said nothing of it, and showed the other arm alone.
describe('a control that the parts an earlier row moved stand in the way of', () => {
  const ROBOT = "omr/8245-1 Robot's Revenge.mpd";
  const arms: RowControl[] = [
    { part: 242, ref: 'p242 32009', reach: [-1.4, 1.5], open: [false, true], shows: [[244, -1], [248, -1]] },
    { part: 246, ref: 'p246 32009', reach: [-1.5, 1.4], open: [true, false], shows: [[244, -1], [248, -1]] },
  ];
  // Played as playInTurn in src/main.ts plays them, for one round and a control more: the note as each was done.
  const play = async (rolled: boolean) => {
    const v = await viewer(ROBOT, false);
    const { text, parts } = await loadModel(ROBOT, true);
    const { s, mech } = v;
    const shapes = await partShapes(ROBOT, text, parts);
    const at = (poses = s.kin.poses) => parts.map((p, i) => poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const built = at();
    const connected = connectedPairs(mech);
    const stop = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true);
    stop.like = likeParts(mech, parts.map((p, i) => ({ name: p.name, matrix: built[i] })));
    for (const key of stop.faceToFace(mech, built).keys()) connected.add(key);
    stop.ignored = neverStops(mech);
    stop.turning = turnsWithAWheel(mech, parts.map((p) => p.matrix));
    s.feel = true; // the motor's ramp, as on the page: at full speed at once the first arm pushes the other aside
    const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${keptFileName(ROBOT)}.json`, 'utf8')).near;
    stop.setNear(stop.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
    s.blockedBy = () => {
      const met = stop.check(at(), s.kin.movedBy);
      s.kin.met = () => met;
      s.kin.grazes ??= { ...stop.grazes(() => at(), () => s.kin.movedBy), stands: () => s.blockedBy() === null };
      return met ?? s.kin.atLimit();
    };
    if (rolled) {
      // Row 2, until the buggy has gone as far as it can and turns back.
      const place = () => new Vector3().setFromMatrixPosition(at()[38]).distanceTo(new Vector3().setFromMatrixPosition(built[38]));
      let most = 0;
      expect(v.interaction.startMotor(28, v.seenFrom, false, undefined, false, undefined, [], false, true)).toBeNull();
      for (let i = 0; i < 3000 && place() >= most; i++) {
        most = place();
        await v.run(1);
      }
      v.interaction.stopMotor();
      expect(most).toBeGreaterThan(100);
    }
    // Seen from the frame, as the page sees them.
    const place = (part: number, against: number) => at()[against < 0 ? mech.bodies[0].parts[0] : against].clone().invert().multiply(at()[part]);
    const far = (a: Matrix4, b: Matrix4) => new Vector3().setFromMatrixPosition(a).distanceTo(new Vector3().setFromMatrixPosition(b));
    const inTurn = controlsInTurn(arms, place, far);
    const angle = (part: number) => s.kin.jointAngles[s.kin.parentLink(mech.bodyOf[part])!.joint];
    const swings: number[] = [];
    const notes: string[] = [];
    let [least, most] = [0, 0];
    const work = (c: RowControl) => {
      least = most = angle(c.part);
      expect(v.interaction.startMotor(c.part, v.seenFrom, false, undefined, false, c.way, [], false, false, { reach: reachOf(c, false), done: (stops) => {
        inTurn.ended(0, stops);
        swings.push(most - least);
        const next = inTurn.next();
        notes.push(inTurn.note());
        work(next);
      } })).toBeNull();
    };
    work(arms[0]);
    for (let i = 0; i < 6000 && notes.length < 3; i++) {
      await v.run(1, () => {
        inTurn.look();
        const now = angle(v.interaction.motorPart());
        if (Number.isFinite(now)) [least, most] = [Math.min(least, now), Math.max(most, now)];
      });
    }
    return { notes, swings, account: inTurn.account() };
  };

  it.skipIf(missing(ROBOT))('is named on the row, with what it ran into, and the row goes on with the next (the 8245)', async () => {
    const { notes, swings, account } = await play(true);
    const said = ' playing. 1 of 2 ran into something, both ways';
    expect(notes).toEqual([`2 of 2${said}`, `1 of 2${said}`, `2 of 2${said}`]);
    expect(swings[0]).toBeLessThan(0.1);
    expect(swings[1]).toBeGreaterThan(1);
    expect(account.blocked).toEqual([{ part: 242, met: expect.arrayContaining([[244, 249], [38, 244]]) }]);
  }, 120_000);

  it.skipIf(missing(ROBOT))('is not named where nothing stands in its way', async () => {
    const { notes, swings } = await play(false);
    expect(notes).toEqual(['2 of 2', '1 of 2', '2 of 2']);
    for (const swing of swings) expect(swing).toBeGreaterThan(1);
  }, 120_000);
});

// A driving ring due at another place has the mechanism read afresh; while the page's helper still reads it (see
// shiftReads in main.ts), the motor waits, and is not stopped by that.
describe('a motor whose shift waits for its reading', () => {
  it.skipIf(missing(INLINE_ENGINE))('stands still until it is there, then shifts and goes on (the 858)', async () => {
    const v = await viewer(INLINE_ENGINE);
    let [due, reads] = [false, false];
    const shifts: number[] = [];
    let frame = 0;
    v.s.shiftDue = () => due;
    v.s.shiftReads = () => due && reads;
    v.s.onDragEnded = () => { shifts.push(frame); due = false; };
    expect(v.interaction.startMotor(43, v.seenFrom, false)).toBeNull();
    const go = (frames: number) => v.run(frames, () => frame++);
    await go(10);
    [due, reads] = [true, true];
    await go(1); // the frame in which the ring's place is found to be another
    const at = v.pose(43);
    await go(60);
    expect(v.moved(at, v.pose(43))).toBe(0);
    expect(shifts).toEqual([]);
    expect(v.interaction.motorRunning()).toBe(true);
    reads = false;
    await go(1);
    expect(shifts).toEqual([71]);
    // What it goes on by is a frame's turn: the time it stood is not made up for.
    const step = v.moved(at, v.pose(43));
    await go(10);
    expect(step).toBe(0);
    expect(v.moved(at, v.pose(43))).toBeGreaterThan(1);
    expect(v.interaction.motorRunning()).toBe(true);
  });
});
