// The 8880's front arm left pushed further and further towards its lock, then its rear arms played to both ends and back: how
// far p1408 strays, and is left off, with the step's own rule (new) and without it (399fec596: old). A measure.
import { Matrix4 } from 'three';
import { loadModel } from './load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
const { mech, parts, kin: loaded } = await loadModel('models/8880-Super Car.mpd', false);
const went: string[] = [];
// On the page function 7 plays for 1.5 s, 2.36 radians: the arm has been to its end and is on its way back as function 8 is
// clicked, so it stands between two kept poses (see turnBackOnTrail), which may leave its loops further open than a step does.
// So: pushed to -0.235, then turned back by the first number, in frames as uneven as the rest.
for (const back of [0.004, 0.011, 0.018, 0.025, 0.032, 0.041, 0.05, 0.06, 0.075, 0.09]) for (const ms of [33, 50]) for (const rule of ['old', 'new']) {
  const kin: any = new Kinematics(mech, { ...loaded.options, lifted: true }); kin.scrub = loaded.scrub;
  if (rule === 'old') { const f = kin.standingOpen; kin.standingOpen = function (among?: Set<number>) { return among ? new Map() : f.call(this); }; }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const frame = () => (Math.PI / 2) * (ms / 1000) * (0.6 + 0.8 * rnd());
  const ok = () => kin.atLimit() === null;
  const jointOf = (p: number) => kin.parentLink(mech.bodyOf[p])!.joint;
  const hold = (p: number) => kin.holdWhatTheDragDoesntNeed(mech.bodyOf[p], () => kin.jointMotion(jointOf(p)) !== null, jointOf(p));
  const turn = (p: number, by: number) => { const w = kin.turnJoint(jointOf(p), by, ok); if (Math.abs(w - by) <= 1e-9) return w; kin.letGoAfterDrag(); hold(p); return w + kin.turnJoint(jointOf(p), by - w, ok); };
  const at = () => new Matrix4().copy(kin.poses[0]).invert().multiply(kin.poses[mech.bodyOf[1408]]).multiply(parts[1408].matrix).elements.slice(12, 15);
  const far = (a: number[], b: number[]) => Math.hypot(...a.map((x, k) => x - b[k]));
  const home = at();
  hold(105); let pushed = 0; const push = -0.235;
  while (pushed > push + 1e-9) { const w = turn(105, Math.max(-frame(), push - pushed)); pushed += w; if (Math.abs(w) < 1e-5) break; }
  for (let b = 0; b < back - 1e-9; ) { const w = turn(105, Math.min(frame(), back - b)); b += w; pushed += w; if (Math.abs(w) < 1e-5) break; }
  kin.letGoAfterDrag();
  const gap = kin.loopOpening(); const left = at(); let most = 0; const ends: string[] = []; const t0 = performance.now(); let frames = 0;
  for (const p of [113, 129]) { hold(p); let a = 0; for (const way of [1, -1, 1]) { for (let n = 0; n < 120; n++) { const w = turn(p, way * frame()); frames++; a += w; most = Math.max(most, far(at(), left)); if (Math.abs(w) < 1e-4) break; } ends.push(a.toFixed(3)); } kin.letGoAfterDrag(); }
  console.log(`pushed ${pushed.toFixed(3)} (back by ${back}), off loaded ${far(left, home).toFixed(2)}, open ${gap.most.toExponential(1)} at j${gap.joint}, opened by j${kin.openedBy}; ${ms} ms, ${rule}: strayed ${most.toFixed(3)}, left ${far(at(), left).toFixed(3)}, ends ${ends.join(' ')}, ${((performance.now() - t0) / frames).toFixed(1)} ms a frame`);
}
process.exit(0);
