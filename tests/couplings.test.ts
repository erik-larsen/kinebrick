// A train uncoupled and coupled by clicks on its magnets (gap 9 of decision 451, its fourth step), and
// by themselves where two magnets meet (its fifth; see
// src/couplings.ts): what a click would do, and what the mechanism then is.

import { existsSync, readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { CLICK_REACH, type Click, Couplings, MEETS_AT } from '../src/couplings.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import { magnetsOf } from '../src/inference/trains.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { Mechanism } from '../src/mechanism.ts';
import { couplingsOf, drawbarsOf, magnetsNear, outerFace } from '../src/track.ts';

describe("a click on a train's magnet", () => {
  const record = 'data/trains/4563-1.json';
  const model = existsSync(record) ? JSON.parse(readFileSync(record, 'utf-8')).curated.model : null;
  // It reads the LDraw parts library, which GitHub's checkout doesn't have: skipped there.
  it.skipIf(!model || !existsSync('ldraw/LDConfig.ldr'))('the 4563: lets go, says when it is too far off to couple, and draws the cars together from near', async () => {
    const { parts, mech, kin } = await loadModel(model, true);
    const couplings = new Couplings(magnetsOf(mech.roles, worldCylinders(parts, readParts(model, true).table)));
    const [a, b] = [69, 170]; // the locomotive's and the first wagon's (see uncouple.test.ts)
    const pairs = (m: Mechanism) => couplingsOf(m, parts).map((c) => [c.a, c.b].sort((x, y) => x - y).join(' '));
    // The solver on `m`, posed as another, as the viewer makes one.
    const posed = (m: Mechanism, poses: Matrix4[]) => {
      const k = new Kinematics(m);
      k.scrub = kin.scrub;
      k.poseAs(poses);
      return k;
    };
    const gap = (m: Mechanism, k: Kinematics) => {
      const c = couplingsOf(m, parts).find((x) => [x.a, x.b].includes(a) && [x.a, x.b].includes(b))!;
      const j = m.joints[c.joint];
      return j.from.clone().applyMatrix4(k.poses[j.bodyA]).distanceTo((j.onB ?? j.from).clone().applyMatrix4(k.poses[j.bodyB]));
    };

    // As its file has it: nothing changed, and either magnet of a coupling lets go.
    expect(couplings.applied(mech, parts)).toBe(mech);
    expect(couplings.click(mech, parts, kin.poses, 74)).toBeNull(); // a wheel
    expect([a, b].map((p) => couplings.click(mech, parts, kin.poses, p)?.does)).toEqual(['uncouple', 'uncouple']);
    expect(couplings.click(mech, parts, kin.poses, 68)).toEqual({ does: 'uncouple', a, b }); // the beam that holds p69
    expect(couplings.carsWith(mech, parts, a)).toBe(4);
    couplings.open(a, b);
    const open = couplings.applied(mech, parts);
    expect(pairs(open)).toEqual(pairs(mech).filter((p) => p !== `${a} ${b}`));
    expect(couplings.carsWith(open, parts, a) + couplings.carsWith(open, parts, b)).toBe(4);

    // The first wagon's side moved off along the straight track by `by` LDU, away from the locomotive (below
    // 0: into it, the magnets through each other).
    const joint = open.joints.findIndex((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(open.bodyOf[74]));
    const moved = (by: number) => {
      const k = posed(open, kin.poses);
      k.holdWhatTheDragDoesntNeed(open.bodyOf[74], () => k.jointMotion(joint) !== null, joint);
      k.turnJoint(joint, by / 22);
      return k;
    };
    // Which way the wheel turns to go away: the way that leaves the magnets' own middles farther apart.
    const middles = (k: Kinematics) => {
      const [p, q] = [a, b].map((part) => couplings.magnets.find((m) => m.part === part)!.ends).map((ends, i) => ends[0].clone().lerp(ends[1], 0.5).applyMatrix4(k.poses[open.bodyOf[[a, b][i]]]));
      return p.distanceTo(q);
    };
    const away = middles(moved(30)) > middles(moved(-30)) ? 1 : -1;
    expect(middles(moved(30 * away)) - middles(moved(-30 * away))).toBeGreaterThan(20);
    const off = (by: number) => moved(by * away);
    const does = (k: Kinematics): Click => couplings.click(open, parts, k.poses, a)!;
    expect(does(off(60)).does).toBe('nothing');
    const k = off(15);
    const click = does(k);
    if (click.does !== 'couple') throw new Error(`a click there would do ${click.does}`);
    expect(click.b).toBe(b);
    expect(click.meeting.apart).toBeGreaterThan(5);
    expect(click.meeting.apart).toBeLessThanOrEqual(CLICK_REACH);

    couplings.close(open, parts, k.poses, a, b, click.meeting);
    const again = couplings.applied(mech, parts);
    expect(pairs(again).sort()).toEqual(pairs(mech).sort());
    expect(couplings.carsWith(again, parts, b)).toBe(4);
    const c = posed(again, k.poses.map((p, i) => (click.meeting.swings.find((s) => s.body === i)?.turn.clone() ?? new Matrix4()).multiply(p)));
    expect(gap(again, c)).toBeGreaterThan(5);
    expect(c.drawTogether()).toBe(true);
    expect(gap(again, c)).toBeLessThan(0.1);
    // By themselves: not a pair just let go, though it stands as near; once it has been a stud
    // apart and comes back within MEETS_AT.
    couplings.open(a, b);
    const apart = couplings.applied(mech, parts);
    const meets = (by: number) => couplings.meets(apart, parts, off(by).poses);
    expect(meets(5)).toBeNull();
    expect(meets(15)).toBeNull();
    expect(meets(5)).toBeNull();
    // Nor by going the other way, into the car, its magnet through the other.
    expect(magnetsNear(apart, [outerFace(apart, couplings.magnets.find((m) => m.part === a)!), outerFace(apart, couplings.magnets.find((m) => m.part === b)!)], off(-40).poses).apart).toBeGreaterThan(CLICK_REACH);
    expect(meets(-40)).toBeNull();
    expect(meets(5)).toBeNull();
    expect(meets(60)).toBeNull();
    expect(meets(15)).toBeNull();
    const met = meets(5);
    expect(met && [met.a, met.b]).toEqual([a, b]);
    expect(met!.meeting.apart).toBeLessThanOrEqual(MEETS_AT);
    couplings.close(apart, parts, off(5).poses, a, b, met!.meeting);
    expect(couplings.carsWith(couplings.applied(mech, parts), parts, a)).toBe(4);
    expect(couplings.meets(couplings.applied(mech, parts), parts, off(5).poses)).toBeNull();
    // And it lets go again; Reset forgets it all.
    couplings.open(a, b);
    expect(pairs(couplings.applied(mech, parts))).toEqual(pairs(open));
    couplings.clear();
    expect(couplings.applied(mech, parts)).toBe(mech);
  }, 60_000);

  // Its train going round, the 7735's locomotive meets the far end of the cars it left (p300 to p197). Both
  // holders swing there, and the magnets stay on the line between their hinges: neither is held, so no car is.
  const far = 'data/trains/7735-1.json';
  const round = existsSync(far) ? JSON.parse(readFileSync(far, 'utf-8')).curated.model : null;
  it.skipIf(!round || !existsSync('ldraw/LDConfig.ldr'))('the 7735: coupled at its far end, both its holders swing, and it can go on', async () => {
    const { parts, mech, kin } = await loadModel(round, true);
    const couplings = new Couplings(magnetsOf(mech.roles, worldCylinders(parts, readParts(round, true).table)));
    const [a, b] = [43, 119]; // the locomotive's and the first car's
    couplings.open(a, b);
    const open = couplings.applied(mech, parts);
    const faces = [197, 300].map((p) => outerFace(open, couplings.magnets.find((m) => m.part === p)!));
    couplings.close(open, parts, kin.poses, 197, 300, magnetsNear(open, [faces[0], faces[1]], kin.poses));
    const now = couplings.applied(mech, parts);
    const k = new Kinematics(now);
    expect(drawbarsOf(now).map((d) => d.joint)).toContain(now.joints.length - 1);
    expect(k.frozenBodies()).toEqual([]);
    k.scrub = kin.scrub;
    k.poseAs(kin.poses);
    const wheel = JSON.parse(readFileSync(far, 'utf-8')).curated.functions.find((f: { kind?: string }) => f.kind === 'run').control;
    const body = now.bodyOf[Number(/^p(\d+)/.exec(wheel)![1])];
    expect(k.jointMotion(now.joints.findIndex((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(body)))).not.toBeNull();
  }, 60_000);

  // Its magnets a few LDU apart there, no wheel of its train could turn, so drawn together by the least turn of
  // one the cars stayed apart, and the next turn turned the track under the train.
  const night = 'data/trains/10194-1.json';
  const second = existsSync(night) ? JSON.parse(readFileSync(night, 'utf-8')).curated.model : null;
  it.skipIf(!second || !existsSync('ldraw/LDConfig.ldr'))('the 10194: its cars are drawn together on the curve, the track still, and the train then rolls', async () => {
    const { parts, mech, kin } = await loadModel(second, true);
    const magnets = magnetsOf(mech.roles, worldCylinders(parts, readParts(second, true).table));
    const [a, b, wheel] = [33, 770, 36]; // the tender's magnet and the coach's, and a wheel ahead of them
    const wheelJoint = (m: Mechanism) => m.joints.findIndex((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(m.bodyOf[wheel]));
    const turn = (m: Mechanism, k: Kinematics, by: number) => {
      const joint = wheelJoint(m);
      k.holdWhatTheDragDoesntNeed(m.bodyOf[wheel], () => k.jointMotion(joint) !== null, joint);
      k.turnJoint(joint, by);
      k.letGoAfterDrag();
    };
    const couplings = new Couplings(magnets);
    couplings.open(a, b);
    const open = couplings.applied(mech, parts);
    const k = new Kinematics(open);
    k.scrub = kin.scrub;
    turn(open, k, 14 / 22);
    const meeting = magnetsNear(open, [outerFace(open, magnets.find((m) => m.part === a)!), outerFace(open, magnets.find((m) => m.part === b)!)], k.poses);
    expect(meeting.apart).toBeGreaterThan(1);
    couplings.close(open, parts, k.poses, a, b, meeting);
    const again = couplings.applied(mech, parts);
    const c = new Kinematics(again);
    c.scrub = kin.scrub;
    c.poseAs(k.poses.map((p, i) => (meeting.swings.find((s) => s.body === i)?.turn.clone() ?? new Matrix4()).multiply(p)));
    const j = again.joints.at(-1)!;
    const gap = () => j.from.clone().applyMatrix4(c.poses[j.bodyA]).distanceTo(j.onB!.clone().applyMatrix4(c.poses[j.bodyB]));
    expect(gap()).toBeGreaterThan(0.5);
    expect(c.drawTogether()).toBe(true);
    expect(gap()).toBeLessThan(1e-6);
    // The wheel turned half a radian takes the train half its radius of 22 LDU along.
    const middle = () => again.riders!.find((r) => r.body === again.bodyOf[wheel])!.center.clone().applyMatrix4(c.poses[again.bodyOf[wheel]]);
    const was = middle();
    turn(again, c, 0.5);
    expect(Math.abs(middle().distanceTo(was) - 11)).toBeLessThan(0.2);
    expect(Math.max(...c.poses[0].elements.map((x, i) => Math.abs(x - new Matrix4().elements[i])))).toBeLessThan(1e-6);
  });
});
