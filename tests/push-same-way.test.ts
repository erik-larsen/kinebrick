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
// y, `range` its travel; as built it rests at one end of it.
function tray(range: [number, number] = [0, 20]): Mechanism {
  return {
    roles: ['structure', 'structure', 'structure', 'structure'],
    bodyOf: [0, 1, 2, 3],
    bodies: [0, 1, 2, 3].map((i) => ({ name: `body ${i}`, parts: [i] })),
    joints: [slide(0, 1, new Vector3(1, 0, 0)), { kind: 'revolute', bodyA: 1, bodyB: 2, from: new Vector3(0, 0, 3), to: new Vector3(0, 0, -3), stiff: false } as Joint, slide(1, 3, new Vector3(0, 1, 0), range)],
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

  // A slide that the refused step carried past its end from further along its travel: a stray share of the mix where
  // the push moves the whole model, and the push's own stop where the frame stands still.
  function pushFrom(frame: number, turns: number) {
    const kin = new Kinematics(tray([-20, 20]));
    let tries = 0;
    const stood = kin.pushStepHoldingEnds(2, (allowed) => {
      const before = kin.snapshot();
      const motion = new Array(24).fill(0);
      motion[3] = frame;
      for (const b of [1, 2, 3]) motion[6 * b + 3] = 1;
      motion[6 * 2 + 2] = turns;
      if (tries === 0) motion[6 * 3 + 4] = 25;
      tries++;
      kin.advance(motion, 1);
      if (allowed()) return true;
      kin.restore(before);
      return false;
    }, () => kin.atLimit() === null, (ok) => ok);
    return { stood, tries };
  }
  it('goes on past the end of a slide elsewhere, where the frame carries the part', () => {
    expect(pushFrom(1, 0)).toEqual({ stood: true, tries: 2 });
    expect(pushFrom(0.6, 0)).toEqual({ stood: true, tries: 2 });
  });
  it('and stops at it, where the frame stands still, or the part turns on its own joint', () => {
    expect(pushFrom(0, 0)).toEqual({ stood: false, tries: 1 });
    expect(pushFrom(0.4, 0)).toEqual({ stood: false, tries: 1 });
    expect(pushFrom(1, 0.001)).toEqual({ stood: false, tries: 1 });
  });

  // The lever pushed 1 LDU along in both tries, the rod 0.1 past its end in the first. `frames`: how far the frame goes in
  // each. A wheel-less body (4) hangs on the tray too, and turns in the first try.
  function carriedBy(frames: [number, number]) {
    const mech = tray();
    mech.roles.push('structure');
    mech.bodyOf.push(4);
    mech.bodies.push({ name: 'body 4', parts: [4] } as Mechanism['bodies'][number]);
    mech.joints.push({ kind: 'revolute', bodyA: 1, bodyB: 4, from: new Vector3(5, 0, 3), to: new Vector3(5, 0, -3), stiff: false } as Joint);
    const kin = new Kinematics(mech);
    const strayHeld: boolean[] = [];
    const stood = kin.pushStepHoldingEnds(2, (allowed) => {
      const before = kin.snapshot();
      const tries = strayHeld.length;
      strayHeld.push(kin.drag.held.has(4));
      const motion = new Array(30).fill(0);
      motion[3] = frames[tries];
      for (const b of [1, 2, 3, 4]) motion[6 * b + 3] = 1;
      if (tries === 0) [motion[6 * 3 + 4], motion[6 * 4 + 2]] = [kin.slideOffset(2) + 0.1 > 20 ? 0.1 : -0.1, 0.01];
      kin.advance(motion, 1);
      if (allowed()) return true;
      kin.restore(before);
      return false;
    }, () => kin.atLimit() === null, (ok) => ok);
    return { stood, strayHeld, after: kin.drag.held.has(4) };
  }
  it('is refused where something else carries the part than in the refused try', () => {
    expect(carriedBy([0, 0]).stood).toBe(true);
    expect(carriedBy([1, 1]).stood).toBe(true);
    // The tray carried it, and then the whole model would; and the other way round.
    expect(carriedBy([0, 1]).stood).toBe(false);
    expect(carriedBy([1, 0]).stood).toBe(false);
    expect(carriedBy([0.3, 0.9]).stood).toBe(false);
    // A small shift is the same push, on whichever side of a half the two shares fall.
    for (const [first, second] of [[0.51, 0.49], [0.49, 0.51], [0.3, 0.7]]) expect(carriedBy([first, second]).stood).toBe(true);
  });
  it('holds what turned idly in the refused try, for that try, where the whole model carries the part', () => {
    expect(carriedBy([1, 1])).toEqual({ stood: true, strayHeld: [false, true], after: false });
    expect(carriedBy([0, 0])).toEqual({ stood: true, strayHeld: [false, false], after: false });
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
  const truck = 'omr/8285-1 Tow Truck.mpd';
  // Pushed 40 LDU `way` degrees round on the screen, seen from `view` thirds of a turn: the path it went.
  const pushPart = async (model: string, part: number, view: number, way: number) => {
    const { mech, parts } = await loadModel(model, true);
    const kin = new Kinematics(mech);
    const body = mech.bodyOf[part];
    const grab = new Vector3().setFromMatrixPosition(parts[part].matrix);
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
    return { path, short: target.distanceTo(flat(now())) };
  };
  const pushGear = (view: number, way: number) => pushPart(loader, 1064, view, way);
  it.skipIf(missing)("the 42094's grab gear, pushed, goes on past the end of a track's shock absorber", async () => {
    expect((await pushGear(2, 150)).path).toBeGreaterThan(30);
  }, 60_000);
  // The shock absorber comes to its end from further along its travel too, a few steps later: it is the loader's own,
  // and the push moves the loader. Twelve ways of three views stopped after 11 to 49 LDU, and all 36 now come to the pointer.
  it.skipIf(missing)("and comes all the way to the pointer", async () => {
    expect((await pushGear(0, 0)).short).toBeLessThan(0.6);
  }, 60_000);
  // The fork of the 8285's wheel lift hangs on an axle that turns with it, a loose pin, so its own joint stands still.
  // Refused as its arm swung, with a slide at its end held it rolled the whole truck 43 LDU, and the way back stuck there.
  it.skipIf(!existsSync(truck) || !existsSync('ldraw/parts'))("the 8285's fork, refused as its arm swings, doesn't roll the truck instead", async () => {
    expect((await pushPart(truck, 2060, 0, 0)).path).toBeLessThan(1);
  }, 60_000);
});
