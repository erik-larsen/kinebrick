import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A tyre that hangs within 20 LDU of the ground once its model has settled, on a body with no complete
// footing of its own, bears as if on the ground (Kinematics.bearHangingTyres, the orchestrator's rule of
// 2026-12-17). Needs the library in ldraw/ and the models in omr/.
const tractor = 'omr/8063-1 Tractor with Trailer.mpd';
const hauler = 'omr/42114-1 6x6 Volvo Articulated Hauler.mpd';
const ready = existsSync('ldraw/parts');

describe('hanging tyres that bear', () => {
  it.skipIf(!ready || !existsSync(tractor))("the 8063 Tractor's front tyres, 16 LDU up, bear; a rear wheel turned once rolls it on, turning it a few degrees where it turned 60", async () => {
    const { mech } = await loadModel(tractor, true);
    const kin = new Kinematics(mech, { lifted: false });
    const tread = (part: number) => mech.treads.findIndex((t) => t.part === part);
    expect(kin.hangingBears.map((i) => mech.treads[i].part).sort()).toEqual([702, 705]);
    for (const p of [702, 705, 703, 707]) expect(kin.contactTreads).toContain(tread(p));
    const body = mech.bodyOf[703];
    const link = kin.parentLink(body)!;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
    const heading = () => {
      const x = new Vector3(1, 0, 0).transformDirection(kin.poses[0]);
      return (Math.atan2(x.z, x.x) * 180) / Math.PI;
    };
    const h0 = heading();
    let went = 0;
    for (let k = 0; k < 126; k++) went += kin.turnJoint(link.joint, 0.05, () => true);
    expect(went).toBeCloseTo(6.3, 6);
    expect(Math.abs(heading() - h0)).toBeLessThan(10);
  });

  it.skipIf(!ready || !existsSync(tractor))("the 8063's steering knob steers its front tyres without rocking the front axle: they stay 16 LDU up, as no rolling drag bears them", async () => {
    const { mech } = await loadModel(tractor, true);
    const kin = new Kinematics(mech, { lifted: false });
    const gap = (part: number) => kin.groundOf(mech.bodyOf[part])! - kin.contactPoint(mech.treads.findIndex((t) => t.part === part))!.y;
    const body = mech.bodyOf[499];
    const link = kin.parentLink(body)!;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
    let went = 0;
    for (let k = 0; k < 15; k++) went += kin.turnJoint(link.joint, 0.1, () => true);
    expect(went).toBeCloseTo(1.5, 6);
    for (const p of [702, 705]) expect(gap(p)).toBeCloseTo(16, 0);
  });

  it.skipIf(!ready || !existsSync(hauler))("the 42114 Hauler's rear tyre p4626, 1.9 LDU up, doesn't: its unit stands on its other three", async () => {
    const { mech } = await loadModel(hauler, true);
    const kin = new Kinematics(mech, { lifted: false });
    expect(kin.hangingBears).toEqual([]);
    expect(kin.contactTreads).not.toContain(mech.treads.findIndex((t) => t.part === 4626));
  });

  // On a track nothing but a train's own wheels and motors stands on the rails: the tyres of a road
  // vehicle beside it (the 7735's, the 7823's) also come within 20 LDU of the lowest.
  const layouts = [['7735', 'models/trains/7735-Freight Train.mpd', 467], ['7823', 'models/trains/7823-Container Crane Depot.mpd', 51]] as const;
  for (const [set, model, tyre] of layouts) it.skipIf(!ready || !existsSync(model))(`the ${set}'s road tyres don't bear on the rails`, async () => {
    const { mech, kin } = await loadModel(model, true);
    expect(mech.roles[tyre]).toBe('tyre');
    expect(mech.treads.some((t) => t.part === tyre)).toBe(true);
    for (const i of [...kin.hangingBears, ...kin.contactTreads]) expect(['train wheel', 'train motor']).toContain(mech.roles[mech.treads[i].part]);
  });
});
