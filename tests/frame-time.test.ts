import { BoxGeometry, Group, Matrix4, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { FrameTime } from '../src/frame-time.ts';
import { setUpInteraction } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { Joint, Mechanism } from '../src/mechanism.ts';

// A part that Play pushes takes 6 ms of a frame, and more only in the time that is lost in a frame that has missed its first
// refresh anyway (src/frame-time.ts, and runPush in src/interaction.ts).

const REFRESH = 16.5;

describe("a frame's time", () => {
  const shown = (time: FrameTime, every: number, frames: number, from = 0) => {
    for (let k = 0; k < frames; k++) time.begin(from + k * every);
    return from + (frames - 1) * every;
  };

  it("reads the screen's rate off the frames, and keeps it while every frame takes two refreshes", () => {
    for (const refresh of [16.5, 8.5]) {
      const time = new FrameTime();
      shown(time, refresh, 5);
      expect(time.refresh).toBeNull(); // not by a few frames
      const at = shown(time, refresh, 30, 1000);
      expect(time.refresh).toBe(refresh);
      shown(time, 2 * refresh, 500, at + 2 * refresh);
      expect(time.refresh).toBe(refresh);
    }
  });

  it('has nothing left before its first refresh, and the rest of the second after it', () => {
    const time = new FrameTime();
    const at = shown(time, REFRESH, 30);
    expect(time.left(at + 20)).toBeNull(); // how long the drawing takes isn't known yet
    time.pushed(at + 6);
    time.end(at + 10);
    time.begin(at + REFRESH);
    const now = at + REFRESH;
    expect(time.left(now + 12)).toBeNull(); // drawn by 16
    expect(time.left(now + 13)).toBeCloseTo(33 - 4 - 2 - 13); // the drawing, and a margin
    expect(time.left(now + 28)).toBe(0);
    expect(time.left(now + 30)).toBeCloseTo(49.5 - 4 - 2 - 30); // the second missed too: shown at the third
  });
});

describe('a part that is pushed', () => {
  const page = globalThis as any;
  const was = { now: performance.now, document: page.document, window: page.window };
  afterEach(() => {
    performance.now = was.now;
    Object.assign(page, { document: was.document, window: was.window });
  });

  // A lever on a pin through the frame, pushed for 40 frames, its steps and the drawing taking so long: its steps in a frame
  // and the refreshes each frame took, once the page knows its times.
  const play = (stepMs: number, drawMs: number, known = true) => {
    const pin: Joint = { kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(0, 0, 3), to: new Vector3(0, 0, -3), stiff: false };
    const mech: Mechanism = { roles: ['structure', 'structure'], bodyOf: [0, 1], bodies: [0, 1].map((i) => ({ name: `body ${i}`, parts: [i] })), joints: [pin], connections: [], treads: [], gears: [], meshes: [], loose: [], couplings: [], loops: [], strings: [], screws: [], rests: [] };
    const kin = new Kinematics(mech);
    kin.turnsLikeAKnob = () => false; // pushed, not turned
    let clock = 0;
    let steps = 0;
    performance.now = () => clock;
    const nothing = () => {};
    const element = () => ({ addEventListener: nothing, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
    page.document = { getElementById: element };
    page.window = { addEventListener: nothing, innerWidth: 800, innerHeight: 600 };
    const model = new Group();
    for (const part of [0, 1]) {
      const object = new Group();
      object.userData.partIndex = part;
      object.userData.startMatrix = new Matrix4();
      const block = new Mesh(part ? new BoxGeometry(2, 2, 2) : new BoxGeometry(4000, 4000, 2));
      if (part) block.position.set(200, 0, 0);
      object.add(block);
      model.add(object);
    }
    const frameTime = new FrameTime();
    const play = setUpInteraction({
      frameTime: known ? frameTime : undefined,
      renderer: { domElement: element() }, camera: new PerspectiveCamera(), controls: { addEventListener: nothing }, ldrawSpace: new Group().add(model), model,
      partNames: ['a.dat', 'b.dat'], mech, kin, appearance: { update: nothing, flashBlocked: nothing }, partTitle: async (name: string) => name,
      onMoved: nothing, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
      allowScrub: () => null, scrubLimit: 50, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
      blockedBy: () => {
        clock += stepMs;
        steps++;
        return null;
      },
      pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
    } as any);
    for (let k = 0; k < 30; k++) frameTime.begin(k * REFRESH);
    let at = (clock = 30 * REFRESH);
    expect(play.startMotor(1, new Vector3(0, 0, 100), false, undefined, false, 1, [], true)).toBeNull();
    play.setMotorRpm(3000);
    const each: { steps: number; refreshes: number }[] = [];
    for (let k = 0; k < 40; k++) {
      frameTime.begin(at);
      steps = 0;
      play.runMotor(REFRESH / 1000);
      clock += drawMs;
      frameTime.end(clock);
      const refreshes = Math.ceil((clock - at) / REFRESH);
      each.push({ steps, refreshes });
      at = clock = at + refreshes * REFRESH;
    }
    const last = each.slice(-20);
    expect(new Set(last.map((f) => JSON.stringify(f))).size).toBe(1);
    return { ...last[0], account: play.pushAccount() };
  };

  it('takes its 6 ms and no more where the frame is shown at its first refresh', () => {
    expect(play(4, 4)).toMatchObject({ steps: 2, refreshes: 1, account: { more: 0, late: 0 } });
    expect(play(1, 2)).toMatchObject({ steps: 6, refreshes: 1, account: { more: 0 } });
  });

  it('goes on in the time that is lost where the first refresh is missed, and is shown no later for it', () => {
    expect(play(5, 10, false)).toMatchObject({ steps: 2, refreshes: 2 });
    const { steps, refreshes, account } = play(5, 10);
    expect({ steps, refreshes }).toEqual({ steps: 4, refreshes: 2 });
    expect(account.more).toBeGreaterThan(70);
  });

  it('starts no step that would not fit, a single long one among them', () => {
    expect(play(40, 8)).toMatchObject({ steps: 1, refreshes: 3, account: { more: 0 } });
    expect(play(31, 1)).toMatchObject({ steps: 1, refreshes: 2, account: { more: 0 } });
  });

  // The drawing comes with every frame: one step of 12 ms and 20 ms of it show 1 step in two refreshes, three steps 3 in four.
  it('takes as many steps as its speed needs where a single one misses the first refresh, and no more', () => {
    expect(play(12, 20)).toMatchObject({ steps: 3, refreshes: 4 });
    expect(play(9, 14)).toMatchObject({ steps: 2, refreshes: 2 }); // three in three refreshes and four in four go no faster
  });
});
