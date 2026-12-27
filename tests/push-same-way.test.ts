import { existsSync } from 'node:fs';
import { Vector2, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep, stillCandidates, takePushStep } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { Joint, Mechanism } from '../src/mechanism.ts';
import { holdForPush } from '../src/push.ts';

// A push refused at a slide's end is tried again with the slide held there, and the later try stands only if
// it goes the way the refused one did (see Kinematics.pushStepHoldingEnds). Which way is told by the joint the
// pushed part hangs on, but only where the refused try turned it: a joint that stands still has no way, only
// its rounding.

const slide = (bodyA: number, bodyB: number, along: Vector3, range?: [number, number]): Joint =>
  ({ kind: 'slide', bodyA, bodyB, from: new Vector3(), to: along.clone().multiplyScalar(10), stiff: false, ...(range ? { range, sliding: [bodyA, bodyB] } : {}) }) as Joint;

// A tray (1) that slides on the frame (0) along x; on it a lever (2) that turns, and a rod (3) that slides along
// y and rests at one end of its travel.
function tray(): Mechanism {
  return {
    roles: ['structure', 'structure', 'structure', 'structure'],
    bodyOf: [0, 1, 2, 3],
    bodies: [0, 1, 2, 3].map((i) => ({ name: `body ${i}`, parts: [i] })),
    joints: [slide(0, 1, new Vector3(1, 0, 0)), { kind: 'revolute', bodyA: 1, bodyB: 2, from: new Vector3(0, 0, 3), to: new Vector3(0, 0, -3), stiff: false } as Joint, slide(1, 3, new Vector3(0, 1, 0), [0, 20])],
    connections: [],
    treads: [],
    gears: [],
    meshes: [],
    loose: [],
    couplings: [],
    loops: [],
    strings: [],
    screws: [],
    rests: [],
  };
}

// The lever pushed one step: the first try carries the tray 1 LDU along and the rod 0.1 past its end; the
// second, the rod held, carries the tray `second` LDU. The lever turns on the tray by `turns` in each.
function pushLever(second: number, turns: [number, number]) {
  const kin = new Kinematics(tray());
  let tries = 0;
  const stood = kin.pushStepHoldingEnds(2, (allowed) => {
    const before = kin.snapshot();
    const along = tries === 0 ? 1 : second;
    const motion = new Array(24).fill(0);
    for (const b of [1, 2, 3]) motion[6 * b + 3] = along;
    motion[6 * 2 + 2] = turns[tries];
    if (tries === 0) motion[6 * 3 + 4] = kin.slideOffset(2) + 0.1 > 20 ? 0.1 : -0.1;
    tries++;
    kin.advance(motion, 1);
    if (allowed()) return true;
    kin.restore(before);
    return false;
  }, () => kin.atLimit() === null, (ok) => ok);
  return { stood, tries, went: kin.poses[2].elements[12], turned: kin.jointAngles[1] };
}

describe('a push tried again goes the way the refused try did', () => {
  it('told by where the part goes, where its own joint only shows rounding', () => {
    for (const turns of [[0, 0], [1e-15, -1e-15], [-1e-15, 1e-15], [1e-15, 1e-16]] as [number, number][]) {
      const out = pushLever(1, turns);
      expect(out.tries).toBe(2);
      expect(out.stood).toBe(true);
      expect(out.went).toBeCloseTo(1, 9);
    }
  });

  it('and not where the part would go back, or less than half as far', () => {
    for (const second of [-1, 0, 0.4]) {
      const out = pushLever(second, [1e-15, 1e-15]);
      expect(out.tries).toBe(2);
      expect(out.stood).toBe(false);
      expect(out.went).toBe(0);
    }
  });

  it('told by its own joint, where that turns: the other way is refused though the part goes along', () => {
    expect(pushLever(1, [0.001, 0.001]).stood).toBe(true);
    expect(pushLever(1, [0.001, -0.001]).stood).toBe(false);
  });

  // The 42094's gear on the side of its grab (p1064), which a worm holds: pushed, it goes with the whole
  // loader. One of twelve ways on the screen stopped after 14 LDU, when a track's shock absorber came to its
  // end: the try with the shock absorber held went the same way, but the gear's joint read a turn of
  // some 1e-15 the other way, and the try was refused.
  const loader = 'omr/42094-1 Tracked Loader.mpd';
  const missing = !existsSync(loader) || !existsSync('ldraw/parts');
  // Pushed 40 LDU `way` degrees round on the screen, seen from `view` thirds of a turn: the path it went.
  const pushGear = async (view: number, way: number) => {
    const { mech, parts } = await loadModel(loader, true);
    const kin = new Kinematics(mech);
    const body = mech.bodyOf[1064];
    const grab = new Vector3().setFromMatrixPosition(parts[1064].matrix);
    // The screen, seen a little from above.
    const az = 0.5 + (view * 2 * Math.PI) / 3;
    const eye = new Vector3(Math.cos(az) * Math.cos(0.4), -Math.sin(0.4), Math.sin(az) * Math.cos(0.4));
    const right = new Vector3(0, 1, 0).cross(eye).normalize();
    const up = eye.clone().cross(right).normalize();
    const flat = (v: Vector3) => new Vector2(v.dot(right), v.dot(up));
    holdForPush(kin, body, grab);
    const now = () => grab.clone().applyMatrix4(kin.poses[body]);
    const target = flat(now()).add(new Vector2(40, 0).rotateAround(new Vector2(), (way * Math.PI) / 180));
    const still = stillCandidates(kin, body);
    let mode: 'try' | 'still' | 'all' = 'try';
    let path = 0;
    for (let k = 0; k < 60; k++) {
      const gap = target.clone().sub(flat(now()));
      const was = now();
      const ok = gap.length() >= 0.5 && kin.pushStepHoldingEnds(body, (allowed) => {
        const before = kin.snapshot();
        const free = kin.freeMotions();
        const own = kin.ownMotions(free, body, now());
        const step = takePushStep(kin, body, now, (whole) => freePushStep(kin, body, now(), own.length ? own : free, gap, flat, still, mode, 1, whole, gap));
        if (!step) return false;
        if (mode === 'try') mode = step.still ? 'still' : 'all';
        if (allowed()) return true;
        kin.restore(before);
        return false;
      }, () => kin.atLimit() === null, (stood) => stood);
      if (!ok) break;
      path += now().distanceTo(was);
    }
    expect(Math.abs(kin.jointAngles[kin.parentLink(body)!.joint])).toBeLessThan(1e-9);
    return path;
  };
  it.skipIf(missing)("the 42094's grab gear, pushed, goes on past the end of a track's shock absorber", async () => {
    expect(await pushGear(2, 150)).toBeGreaterThan(30);
  }, 60_000);
});
