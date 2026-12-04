import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep, stillCandidates } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pointDirections } from '../src/push.ts';

// The push-ends rule (decisions 517 and 518; see Kinematics.pushStepHoldingEnds). The 8862 Backhoe's boom
// (p264) is raised by a pneumatic cylinder (p233 in p232), and the stick it carries by another (p319
// in p318); both are built fully in. Read as slides (B2a), a push up on the boom, as the viewer's free
// push takes it (a least-squares mix of the boom's own motions), turned the stick's cylinder in by
// 1.6e-3 LDU, past its end, and every step was refused: the boom never moved. With the rule, the
// stick's cylinder is held at its end for the step, and the boom goes up to its own cylinder's end.
// Pushed down, the boom's cylinder would go past its own end: the push stays refused.
// Until the cylinders are read as slides (B2a), there is nothing to test: skipped.
const backhoe = 'models/8862-Backhoe.mpd';
const loaded = await loadModel(backhoe, false);
const { mech } = loaded;
const slideOf = (a: number, b: number) => mech.joints.findIndex((j) => j.kind === 'slide' && j.range && j.sliding && [mech.bodyOf[a], mech.bodyOf[b]].every((x) => x === j.bodyA || x === j.bodyB));
const boomCylinder = slideOf(233, 232);
const stickCylinder = slideOf(319, 318);
const read = boomCylinder >= 0 && stickCylinder >= 0;

describe('the push-ends rule', () => {
  // Pushes the boom by hand, as the viewer's free push does (pushTowards), the screen taken as the
  // model's own space: each step towards a point 1,000 LDU off the way the grabbed point first goes
  // (`way` 1 up, -1 down), until a step is refused or has nowhere to go, at most 400 steps. Returns
  // how far the boom's joint turned and where both cylinders end.
  const push = (way: number, rule: boolean) => {
    const kin = new Kinematics(mech);
    kin.scrub = loaded.kin.scrub;
    const part = 264;
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    const own = kin.jointMotion(joint, false)!;
    // The point grabbed: 20 LDU from the part's origin along one of its own axes, where its joint
    // moves it fastest (as the sweep's hand test finds it).
    const m = loaded.parts[part].matrix;
    const origin = new Vector3().setFromMatrixPosition(m);
    const local = [0, 1, 2]
      .flatMap((c) => [1, -1].map((s) => origin.clone().addScaledVector(new Vector3().setFromMatrixColumn(m, c).normalize(), 20 * s)))
      .reduce((a, b) => (kin.pointVelocity(own, body, b).length() > kin.pointVelocity(own, body, a).length() ? b : a));
    const grab = () => local.clone().applyMatrix4(kin.poses[body]);
    const directions = pointDirections(kin, body, grab());
    kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, grab()) === directions);
    // Up: the way the boom's own motion slides its cylinder out.
    const sense = (() => {
      const before = kin.snapshot();
      kin.advance(own, 1e-3);
      const s = Math.sign(kin.slideOffset(boomCylinder));
      kin.restore(before);
      return s >= 0 ? 1 : -1;
    })();
    const target = grab().addScaledVector(kin.pointVelocity(own, body, grab()).normalize(), 1000 * way * sense);
    const start = kin.jointAngles[joint];
    const still = stillCandidates(kin, body);
    let mode: 'try' | 'still' | 'all' = 'try';
    for (let i = 0; i < 400; i++) {
      const g = grab();
      let tries = 0;
      const take = (allowed: () => boolean) => {
        const free = kin.freeMotions();
        const ownMotions = kin.ownMotions(free, body, g);
        const step = freePushStep(kin, body, g, ownMotions.length ? ownMotions : free, target.clone().sub(g), (v) => v, still, mode);
        tries++;
        if (!step) return 'none';
        if (mode === 'try') mode = step.still ? 'still' : 'all';
        const before = kin.snapshot();
        kin.advance(step.motion, 1);
        if (allowed()) return 'moved';
        kin.restore(before);
        return 'blocked';
      };
      const allowed = () => kin.atLimit() === null;
      const how = rule ? kin.pushStepHoldingEnds(body, take, allowed, (h) => h === 'moved') : take(allowed);
      if (how !== 'moved') break;
    }
    return { turned: kin.jointAngles[joint] - start, boom: kin.slideOffset(boomCylinder), stick: kin.slideOffset(stickCylinder), range: mech.joints[boomCylinder].range! };
  };
  // The stick's cylinder never goes past its end. It is not kept at it: the hold lasts a step
  // (decision 518), and from about the 40th step the free push's mix takes a share of the stick's
  // loop outward, the way it may go: the stick's cylinder (p319 in p318) ends 2.2 LDU out when the
  // boom reaches its end (on the B2a reading of 2026-12-03, claude/air-cylinders 7b30c87f). That is
  // not an end's matter: B2b's air-held slides hold a cylinder that nothing drives, and its proof
  // should show these 2.2 LDU gone.
  it.skipIf(!read)('the 8862 Backhoe\'s boom, pushed up: it goes up to its cylinder\'s end, and the stick\'s cylinder never goes past its own', () => {
    const up = push(1, true);
    expect(Math.abs(up.turned)).toBeGreaterThan(0.5);
    expect(up.stick).toBeGreaterThan(mech.joints[stickCylinder].range![0] - 1e-6);
    // At the boom's cylinder's other end (its stroke out), within a step.
    expect(Math.min(Math.abs(up.boom - up.range[0]), Math.abs(up.boom - up.range[1]))).toBeLessThan(1);
    expect(Math.abs(up.boom)).toBeGreaterThan(1);
    // Without the rule, the first step is refused.
    expect(Math.abs(push(1, false).turned)).toBeLessThan(1e-9);
  });
  it.skipIf(!read)('the 8862 Backhoe\'s boom, pushed down: it stays where it was built', () => {
    const down = push(-1, true);
    expect(Math.abs(down.turned)).toBeLessThan(1e-9);
    expect(Math.abs(down.stick)).toBeLessThan(1e-6);
  });
});
