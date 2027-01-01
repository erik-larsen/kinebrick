import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { AIR_RATE, AirPlay } from '../src/airPlay.ts';
import { Kinematics } from '../src/kinematics.ts';
import { turnTo } from '../src/valves.ts';

// The air at work in the viewer (decision 574, its first piece): each valve's lever place sets the
// drive, a step each frame. The 8049's right valve p290 feeds the boom-top cylinder p450: its lever
// p506 down drives it out to its end at AIR_RATE, the post cylinder p420 held; back in the middle,
// p450 holds where it stopped. Read from the OMR file, which a checkout on GitHub does not have.
const FILE = 'omr/8049-1 Tractor with Log Loader.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts/4694c04.dat'))("the 8049's lever setting the air's drive", async () => {
  const ok = existsSync(FILE) && existsSync('ldraw/parts/4694c04.dat');
  const { parts, mech } = ok ? await loadModel(FILE, true) : ({} as Awaited<ReturnType<typeof loadModel>>);
  const d = ok ? JSON.parse(readFileSync('data/sets/8049-1.json', 'utf-8')) : null;
  const slideOf = (cylinder: number) => mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[cylinder]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[cylinder === 450 ? 452 : 422]));
  const leverJoint = (lever: number, casing: number) => mech.joints.findIndex((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(mech.bodyOf[lever]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[casing]));
  it('holds both cylinders with both levers in the middle, and drives none', () => {
    const kin = new Kinematics(mech);
    const play = new AirPlay(mech, parts, d.curated.airPairings);
    expect(play.set(kin)).toEqual([]);
    expect(kin.airHeldSlides().sort()).toEqual([slideOf(420), slideOf(450)].sort());
  });
  it('drives the boom-top cylinder out to its end with the right lever down, a step each frame, then holds it there with the lever back in the middle', () => {
    const kin = new Kinematics(mech);
    const play = new AirPlay(mech, parts, d.curated.airPairings);
    play.set(kin);
    const right = play.levers.find((v) => v.casing === 290)!;
    const joint = leverJoint(right.lever, right.casing);
    // The lever turned to its down place, as a hand does (turnTo: from where it is built).
    kin.turnJoint(joint, Math.sign(kin.mech.joints[joint].bodyB === mech.bodyOf[right.lever] ? 1 : -1) * turnTo(right, 'down'));
    expect(play.places(kin).get(290)).toBe('down');
    const p450 = slideOf(450);
    const p420 = slideOf(420);
    const post = kin.slideOffset(p420);
    // One frame of a tenth of a second goes AIR_RATE / 10 LDU.
    const first = play.frame(kin, 0.1);
    expect(first).toBeCloseTo(AIR_RATE / 10, 2); // a hair short: the loops closed after each step
    let frames = 1;
    while (play.driving() && frames < 100) {
      play.frame(kin, 0.1);
      frames++;
    }
    expect(play.driving()).toBe(false);
    const range = mech.joints[p450].range!;
    const at = kin.slideOffset(p450);
    expect(Math.min(Math.abs(at - range[0]), Math.abs(at - range[1]))).toBeLessThan(1e-2);
    expect(Math.abs(kin.slideOffset(p420) - post)).toBeLessThan(1e-6);
    // Back in the middle: held where it stopped, frame after frame.
    kin.turnJoint(joint, -Math.sign(kin.mech.joints[joint].bodyB === mech.bodyOf[right.lever] ? 1 : -1) * turnTo(right, 'down'));
    expect(play.places(kin).get(290)).toBe('middle');
    for (let k = 0; k < 5; k++) expect(play.frame(kin, 0.1)).toBe(0);
    expect(Math.abs(kin.slideOffset(p450) - at)).toBeLessThan(1e-6);
    expect(kin.airHeldSlides()).toContain(p450);
  });
  // The model with the right lever down, its air just begun to drive p450.
  const driven = () => {
    const kin = new Kinematics(mech);
    const play = new AirPlay(mech, parts, d.curated.airPairings);
    play.set(kin);
    const right = play.levers.find((v) => v.casing === 290)!;
    const joint = leverJoint(right.lever, right.casing);
    kin.turnJoint(joint, Math.sign(kin.mech.joints[joint].bodyB === mech.bodyOf[right.lever] ? 1 : -1) * turnTo(right, 'down'));
    expect(play.frameOrBack(kin, 0.1)).toBeCloseTo(AIR_RATE / 10, 2);
    // Its next step goes part of the way and throws, what `then` sets throwing after it.
    const { driveSlides } = kin;
    const throwing = (then: () => void = () => {}) => (kin.driveSlides = function (this: Kinematics, ...a) {
      driveSlides.apply(this, a);
      then();
      throw new TypeError('a step that throws');
    });
    return { kin, play, throwing };
  };
  it('notes where the model stands only as a step is to run', () => {
    const kin = new Kinematics(mech);
    const play = new AirPlay(mech, parts, d.curated.airPairings);
    play.set(kin);
    const noted = vi.spyOn(kin, 'snapshot');
    for (let k = 0; k < 3; k++) expect(play.frameOrBack(kin, 0.1)).toBe(0);
    expect(noted).not.toHaveBeenCalled(); // the air rests, as on nearly every frame of a model with air
  });
  it('puts the model back where it stood where a step throws', () => {
    const { kin, play, throwing } = driven();
    const at = kin.slideOffset(slideOf(450));
    throwing();
    expect(() => play.frameOrBack(kin, 0.1)).toThrow('a step that throws');
    expect(kin.slideOffset(slideOf(450))).toBeCloseTo(at, 9);
  });
  it('lets the cause be heard where the putting back throws too', () => {
    const { kin, play, throwing } = driven();
    throwing(() => (kin.restore = () => {
      throw new RangeError('the putting back throws too');
    }));
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    let out: unknown;
    try {
      play.frameOrBack(kin, 0.1);
    } catch (err) {
      out = err;
    }
    said.mockRestore();
    expect(out).toBeInstanceOf(TypeError);
  });
  it("runs the drive to its end at once, as the sweep's part A asks after it turns a lever", () => {
    const kin = new Kinematics(mech);
    const play = new AirPlay(mech, parts, d.curated.airPairings);
    play.set(kin);
    const right = play.levers.find((v) => v.casing === 290)!;
    const joint = leverJoint(right.lever, right.casing);
    kin.turnJoint(joint, Math.sign(kin.mech.joints[joint].bodyB === mech.bodyOf[right.lever] ? 1 : -1) * turnTo(right, 'down'));
    const went = play.runToStop(kin);
    expect(play.driving()).toBe(false);
    // From where it is built (mid-stroke) out to its end: 26.71 LDU (the solver owner's probe).
    expect(went).toBeGreaterThan(26);
    expect(went).toBeLessThan(27.5);
  });
  it('takes the drive afresh after a drag (again), where a drive begun under the drag stopped where it stood', () => {
    const kin = new Kinematics(mech);
    const play = new AirPlay(mech, parts, d.curated.airPairings);
    play.set(kin);
    const right = play.levers.find((v) => v.casing === 290)!;
    const joint = leverJoint(right.lever, right.casing);
    kin.turnJoint(joint, Math.sign(kin.mech.joints[joint].bodyB === mech.bodyOf[right.lever] ? 1 : -1) * turnTo(right, 'down'));
    // A drive begun and stopped at once (as under a drag's holds: every step refused).
    play.frame(kin, 0.1, () => false);
    expect(play.driving()).toBe(false);
    expect(play.frame(kin, 0.1)).toBe(0);
    // The drag ended: the drive taken afresh, and it goes.
    play.again();
    expect(play.frame(kin, 0.1)).toBeGreaterThan(1);
    expect(play.driving()).toBe(true);
  });
});


// A first step that works a valve (see airOfFirst in scripts/check-functions.ts): the 8862's bucket
// stands on the ground as built, so its boom is raised by the bottom valve's lever p660 before the middle
// valve's p661 works the dipper arm. With p660 back in the middle the air holds the boom up, and the
// dipper's cylinder goes its whole way out.
const BACKHOE = 'omr/8862-1 Backhoe.mpd';
describe.skipIf(!existsSync(BACKHOE) || !existsSync('ldraw/parts/4694c04.dat'))("the 8862's boom raised before its dipper arm", () => {
  it('holds the boom where its own valve put it while the next valve works', async () => {
    const { parts, mech } = await loadModel(BACKHOE, true);
    const kin = new Kinematics(mech);
    const play = new AirPlay(mech, parts, JSON.parse(readFileSync('data/sets/8862-1.json', 'utf-8')).curated.airPairings);
    play.set(kin);
    const slideOf = (cylinder: number, rod: number) => mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[cylinder]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[rod]));
    const [boom, dipper] = [slideOf(232, 233), slideOf(280, 281)];
    const [boomBuilt, dipperBuilt] = [kin.slideOffset(boom), kin.slideOffset(dipper)];
    const turnLever = (lever: number, by: number) => kin.turnJoint(kin.parentLink(mech.bodyOf[lever])!.joint, by);
    turnLever(660, -0.5236);
    play.runToStop(kin);
    turnLever(660, 0.5236);
    const raised = kin.slideOffset(boom);
    expect(Math.abs(raised - boomBuilt)).toBeCloseTo(68, 1);
    expect(play.set(kin)).toEqual([]);
    turnLever(661, 0.5236);
    play.runToStop(kin);
    expect(Math.abs(kin.slideOffset(boom) - raised)).toBeLessThan(1e-6);
    expect(Math.abs(kin.slideOffset(dipper) - dipperBuilt)).toBeCloseTo(53, 1);
  });
});
