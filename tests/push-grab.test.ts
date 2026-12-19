import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { grabOffAxle, holdForPush, PUSH_GRAB, pushStep, wayOnJoint } from '../src/push.ts';

// A Mechanisms card row that pushes its control grabs it off its middle where the middle is on the
// part's own axle (grabOffAxle in src/push.ts), as the check grabs a pushed control. Each part is
// asked as the viewer asks: its middle where it now is, and its own axes.
describe("a pushed card row's grab", () => {
  const ask = async (model: string, part: number, lifted: boolean) => {
    const loaded = await loadModel(model, true);
    const kin = new Kinematics(loaded.mech, lifted ? { lifted: true } : {});
    kin.scrub = loaded.kin.scrub;
    const body = loaded.mech.bodyOf[part];
    const placed = kin.poses[body].clone().multiply(loaded.parts[part].matrix);
    const middle = new Vector3().setFromMatrixPosition(placed);
    const axes = [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(placed, k).normalize());
    return { loaded, kin, body, middle, grab: grabOffAxle(kin, body, middle, axes) };
  };
  const offRoader = 'omr/42037-1 Formula Off-Roader.mpd';
  it.skipIf(!existsSync(offRoader))("takes the 42037 Formula Off-Roader's lifted rear wheel off its axle, and the push from there turns it and the other wheel", async () => {
    const { loaded, kin, body, middle, grab } = await ask(offRoader, 489, true);
    expect(grab).not.toBeNull();
    expect(grab!.grab.distanceTo(middle)).toBeCloseTo(PUSH_GRAB, 6);
    // Pushed as the card's motor pushes (runPush in src/interaction.ts): held for the push, then
    // steps of 1 LDU, each the way the wheel's own joint now carries the grabbed point.
    const joint = kin.parentLink(body)!.joint;
    const other = kin.parentLink(loaded.mech.bodyOf[493])!.joint;
    const start = [kin.jointAngles[joint], kin.jointAngles[other]];
    const grabStart = grab!.grab.clone().applyMatrix4(kin.poses[body].clone().invert());
    const dir = grab!.dir.clone();
    holdForPush(kin, body, grabStart);
    for (let step = 0; step < 15; step++) {
      const way = wayOnJoint(kin, body, grabStart.clone().applyMatrix4(kin.poses[body]));
      if (way) dir.copy(way.dot(dir) >= 0 ? way : way.negate());
      expect(pushStep(kin, body, grabStart, dir, 1)).toBe('moved');
    }
    // 15 LDU at 10 LDU from the axle: about 1.5 rad, and the other wheel the other way through the differential.
    expect(Math.abs(kin.jointAngles[joint] - start[0])).toBeGreaterThan(1);
    expect(Math.abs(kin.jointAngles[other] - start[1])).toBeGreaterThan(0.3);
  });
  // A part whose middle moves as its joint turns is grabbed by its middle, as before.
  const others: [string, string, number, boolean][] = [
    ["the 8862 Backhoe's beam", 'omr/8862-1 Backhoe.mpd', 264, false],
    ["the 8845 Dune Buggy's beam", 'omr/8845-1 Dune Buggy.mpd', 0, true],
  ];
  for (const [what, model, part, lifted] of others)
    it.skipIf(!existsSync(model))(`leaves ${what} to be pushed by its middle`, async () => {
      expect((await ask(model, part, lifted)).grab).toBeNull();
    });
});
