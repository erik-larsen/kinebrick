// Every state the page took down as another arm of the 8880 strayed (8880-states-pc.txt), played from there in Node with the turns the page
// asked: does p1408 stray? old: 399fec596's rule, new: ebddfdaed's. A measure. Usage: zz-states.ts <the file of states>
import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { loadModel } from './load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
const { mech, parts, kin: loaded } = await loadModel('models/8880-Super Car.mpd', false);
const states = readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('STATE {')).map((l) => JSON.parse(l.slice(l.indexOf('STATE {') + 6)));
for (const [i, s] of states.entries()) for (const rule of ['old', 'new']) {
  const kin: any = new Kinematics(mech, { ...loaded.options, lifted: true }); kin.scrub = loaded.scrub;
  if (rule === 'old') { const f = kin.standingOpen; kin.standingOpen = function (among?: Set<number>) { return among ? new Map() : f.call(this); }; }
  const state = kin.snapshot();
  for (const [b, m] of s.roots) state.roots.set(b, new Matrix4().fromArray(m));
  state.jointAngles.fill(0); for (const [j, a] of s.angles) state.jointAngles[j] = a;
  kin.restore(state);
  const at = () => new Matrix4().copy(kin.poses[0]).invert().multiply(kin.poses[mech.bodyOf[1408]]).multiply(parts[1408].matrix).elements.slice(12, 15);
  const far = (a: number[], b: number[]) => Math.hypot(...a.map((x, k) => x - b[k]));
  const was = at(); const gap = kin.loopOpening(); let most = 0; let less = 0; let first = -1;
  kin.holdWhatTheDragDoesntNeed(s.grabbed, () => kin.jointMotion(s.joint) !== null, s.joint);
  for (const [n, [angle, maxStep, tries, full, went]] of s.turns.entries()) {
    kin.triesLeft = tries; kin.inFull = full;
    const w = kin.turnJoint(s.joint, angle, () => kin.atLimit() === null, maxStep ?? undefined);
    if (Math.abs(w - went) > 1e-6) less++;
    const d = far(at(), was); if (d > 0.05 && first < 0) first = n; most = Math.max(most, d);
  }
  kin.triesLeft = null; kin.letGoAfterDrag();
  console.log(`state ${i + 1}, j${s.joint}, open ${gap.most.toExponential(1)} at j${gap.joint} (page ${s.open.toExponential(1)} at j${s.openAt}), ${s.turns.length} turns; ${rule}: p1408 strayed ${most.toFixed(3)} (page ${s.most.toFixed(3)}), first in turn ${first}, turns that went otherwise than on the page ${less}`);
}
process.exit(0);
