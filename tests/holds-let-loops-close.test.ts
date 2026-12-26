// The 42063 BMW's two pistons stand at dead centre as built, so a drag of its rear wheel p334 held them for its
// whole length (see Kinematics.closeLoops): their rods stood up to 1.1 LDU open behind the crank, and with the
// fork turned the motorbike leaned 8 degrees on that play in five steps, and then stood up in one. Its front
// wheel p386, rolled from there, did so too after the rear wheel had turned the engine (3 to 8 degrees).
import { existsSync, readdirSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const bike = existsSync('omr') ? readdirSync('omr').filter((f) => f.startsWith('42063-1')).map((f) => `omr/${f}`)[0] : undefined;
// The fork turned by its handlebars, 0.21 radian about its raked steering axis: where the viewer left it.
const steered = new Matrix4().fromArray([0.9775133542794918, -0.09125603456450242, -0.19010517710155703, 0, 0.0912560345645021, 0.9957888204262079, -0.008772757248353228, 0, 0.19010517710155753, -0.008772757248353334, 0.9817245338532845, 0, 64.49763738651272, -2.976363529449841, -6.20038026617965, 1]);
describe.skipIf(!bike || !existsSync('ldraw/parts'))("the 42063's fork turned, then", async () => {
  const { mech, kin: loaded } = bike && existsSync('ldraw/parts') ? await loadModel(bike, true) : ({} as Awaited<ReturnType<typeof loadModel>>);
  // The fork's legs with the front wheel, the wheel, the handlebars and what turns on them.
  const bars = mech?.bodyOf[418];
  const fork = new Set(mech ? [mech.bodyOf[345], mech.bodyOf[386], bars, ...mech.joints.flatMap((j) => (j.bodyA === bars && j.kind === 'revolute' ? [j.bodyB] : []))] : []);
  const drag = (kin: Kinematics, part: number) => {
    const body = mech.bodyOf[part];
    const { joint } = kin.parentLink(body)!;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    return joint;
  };
  it.each([[334, 1], [334, -1], [386, 1], [386, -1]])('p%i turned (%i): it stays upright and its rods stay on the crank', (part, way) => {
    const down = new Kinematics(mech, { lifted: false });
    down.scrub = loaded.scrub;
    down.poseAs(down.poses.map((m, b) => (fork.has(b) ? steered.clone() : m.clone())), down.jointAngles.slice());
    expect(down.loopOpening().most).toBeLessThan(0.001);
    const joint = drag(down, part);
    let open = 0;
    let lean = 0;
    let turned = 0;
    for (let i = 0; i < 40; i++) {
      turned += down.turnJoint(joint, way * 0.026);
      open = Math.max(open, down.loopOpening().most);
      lean = Math.max(lean, Math.acos(Math.min(1, Math.abs(down.poses[0].elements[5]))));
    }
    expect(Math.abs(turned)).toBeGreaterThan(1);
    expect(open).toBeLessThan(0.001);
    expect((lean * 180) / Math.PI).toBeLessThan(0.1);
  });
});
