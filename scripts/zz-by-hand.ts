// The 8880's front arm left pushed, its loops then opened by hand as far as the page leaves them (the arm turned on its own joint by a hair, its
// linkage left), then a rear arm played: does the front arm stray? old: 399fec596's rule, new: ebddfdaed's. A measure, for a test.
import { Matrix4 } from 'three';
import { loadModel } from './load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
const { mech, parts, kin: loaded } = await loadModel('models/8880-Super Car.mpd', false);
for (const push of [-0.15, -0.17, -0.21]) for (const lift of [0, 1e-5, -1e-5, 2e-5, -2e-5, 4e-5, -4e-5, 8e-5, -8e-5]) for (const rule of ['old', 'new']) {
  const kin: any = new Kinematics(mech, { ...loaded.options, lifted: true }); kin.scrub = loaded.scrub;
  if (rule === 'old') { const f = kin.standingOpen; kin.standingOpen = function (among?: Set<number>) { return among ? new Map() : f.call(this); }; }
  const jointOf = (p: number) => kin.parentLink(mech.bodyOf[p])!.joint;
  const hold = (p: number) => kin.holdWhatTheDragDoesntNeed(mech.bodyOf[p], () => kin.jointMotion(jointOf(p)) !== null, jointOf(p));
  const ok = () => kin.atLimit() === null;
  const turn = (p: number, by: number) => { const w = kin.turnJoint(jointOf(p), by, ok); if (Math.abs(w - by) <= 1e-9) return w; kin.letGoAfterDrag(); hold(p); return w + kin.turnJoint(jointOf(p), by - w, ok); };
  hold(105); for (let w = 0; w > push + 1e-9; ) w += turn(105, Math.max(-0.05, push - w)); kin.letGoAfterDrag();
  // (With all that hangs on it in the tree; the loops are left open by it.)
  kin.jointAngles[jointOf(105)] += lift;
  kin.updatePoses();
  const at = () => new Matrix4().copy(kin.poses[0]).invert().multiply(kin.poses[mech.bodyOf[1408]]).multiply(parts[1408].matrix).elements.slice(12, 15);
  const far = (a: number[], b: number[]) => Math.hypot(...a.map((x, k) => x - b[k]));
  const left = at(); const gap = kin.loopOpening(); let most = 0; let first = 0; let n = 0; const ends: string[] = [];
  hold(113); let a = 0; for (const way of [-1, 1]) { for (let i = 0; i < 40; i++) { const w = turn(113, way * 0.02); n++; a += w; const d = far(at(), left); if (d > 0.05 && !first) first = n; most = Math.max(most, d); if (Math.abs(w) < 1e-4) break; } ends.push(a.toFixed(3)); } kin.letGoAfterDrag();
  console.log(`pushed ${push}, opened by ${lift}: open ${gap.most.toExponential(1)} at j${gap.joint}; ${rule}: strayed ${most.toFixed(3)}, first in frame ${first}, left ${far(at(), left).toFixed(3)}, ends ${ends.join(' ')}`);
}
process.exit(0);
