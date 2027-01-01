// A measure, never to be merged: where the ground suspensions' rule (see Kinematics.standsOnSprings) reaches:
// npx tsx scripts/springs-where.ts 9392-1
// One line for each model of the set, as the viewer opens it, standing; then, where the rule holds for it, one for each
// control of each function: worked ten steps each way on the ground with the rule on and off, and how far apart the two end.
// For each way also where the work went: `own`, how far the control went against the frame (LDU, and the turn of its joint,
// rad); `frame`, how far the model's middle went with the frame, level and up or down (LDU), how far the frame turned round
// and tipped (rad); `tyres`, the most a tyre on the ground rose or sank. And each push once more aimed as the card does (aimJoint).
// `lifted`: the card's Play lifts that row, so only a hand on the standing model meets the rule there. No contacts, no first steps.
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { Kinematics } from '../src/kinematics.ts';
import { aimJoint, holdForPush, pushStep, wayOnJoint } from '../src/push.ts';
import { loadModel } from './load-model.ts';

const [STEPS, MOST_MS] = [10, 30_000];
const set = process.argv[2];
const data = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
const ref = (r: string) => Number(r.split(' ')[0].slice(1));
const models = new Map<string, Awaited<ReturnType<typeof loadModel>>>();
const say = (x: unknown) => console.log(JSON.stringify(x));
for (const [n, fn] of data.curated.functions.entries()) {
  const file: string = fn.model ?? data.curated.model;
  const controls = ([fn.control].flat().filter(Boolean) as unknown[]).filter((c): c is string => typeof c === 'string' && /^p\d/.test(c));
  try {
    if (!models.has(file)) {
      const opened = await loadModel(file, file.startsWith('omr/'));
      models.set(file, opened);
      const kin = new Kinematics(opened.mech, { lifted: false });
      say({ set, model: file, stands: kin.standsOnSprings(), treads: kin.contactTreads.length, held: opened.mech.joints.filter((j) => j.springHeld && j.kind === 'slide').length });
    }
    const loaded = models.get(file)!;
    const freed = new Set<number>((data.generated?.functions?.[n]?.freedFor ?? []).map((f: { pin: string }) => ref(f.pin)));
    const mech = freed.size ? loaded.read(loaded.parts, freed).mech : loaded.mech;
    if (!new Kinematics(mech, { lifted: false }).standsOnSprings()) continue;
    for (const control of controls) {
      const part = ref(control);
      const body = mech.bodyOf[part];
      let cut = false;
      const knob = new Kinematics(mech, { lifted: false }).turnsLikeAKnob(body);
      const middle = new Vector3();
      for (const p of loaded.parts) middle.add(new Vector3().setFromMatrixPosition(p.matrix).divideScalar(loaded.parts.length));
      const work = (springsGive: boolean, way: number, aimed = false) => {
        const began = Date.now();
        const kin = new Kinematics(mech, { lifted: false, springsGive });
        const link = kin.parentLink(body);
        if (!link) return null;
        let steps = 0;
        const late = () => Date.now() - began > MOST_MS && (cut = true);
        if (kin.turnsLikeAKnob(body)) {
          kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
          for (; steps < STEPS && !late(); steps++) if (Math.abs(kin.turnJoint(link.joint, way * 0.02)) < 0.0198) break;
        } else {
          const grab = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix);
          const axis = kin.jointAxisNow(link.joint);
          if (axis.point && grab.clone().sub(axis.point).cross(axis.dir).length() < 10) {
            const other = Math.abs(axis.dir.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
            grab.add(other.cross(axis.dir).normalize().multiplyScalar(20));
          }
          holdForPush(kin, body, grab);
          const found = aimed ? aimJoint(kin, body, grab.clone()) : -1;
          const aim = found >= 0 ? found : undefined;
          for (; steps < STEPS && !late(); steps++) {
            const dir = wayOnJoint(kin, body, grab.clone().applyMatrix4(kin.poses[body]), aim) ?? new Vector3(0, 1, 0);
            if (pushStep(kin, body, grab, dir.clone().multiplyScalar(way), 0.5, () => true) !== 'moved') break;
          }
        }
        const frame = kin.poses[0].clone();
        const at = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix);
        const own = at.clone().applyMatrix4(frame.clone().invert().multiply(kin.poses[body])).distanceTo(at);
        const gone = middle.clone().applyMatrix4(frame).sub(middle);
        const e = frame.elements;
        const tyres = Math.max(0, ...kin.contactTreads.map((i) => {
          const t = mech.treads[i];
          return Math.abs(t.center.clone().applyMatrix4(kin.poses[t.body]).y - t.center.y);
        }));
        const near = (...x: number[]) => x.map((v) => Number(v.toFixed(3)));
        const where = { own: near(own, kin.jointAngles[link.joint]), frame: near(Math.hypot(gone.x, gone.z), gone.y, Math.atan2(-e[2], e[0]), Math.acos(Math.min(1, e[5]))), tyres: near(tyres)[0] };
        return { steps, where, poses: kin.poses.map((m) => m.clone()) };
      };
      const ways = [1, -1].map((way) => {
        const [on, off] = [work(true, way), work(false, way)];
        if (!on || !off) return null;
        // The furthest any part's origin ends from where it ends without the rule, LDU.
        const apart = Math.max(...loaded.parts.map((p, i) => {
          const at = new Vector3().setFromMatrixPosition(p.matrix);
          return at.clone().applyMatrix4(on.poses[mech.bodyOf[i]]).distanceTo(at.applyMatrix4(off.poses[mech.bodyOf[i]]));
        }));
        const found = { on: on.steps, off: off.steps, apart: Number(apart.toPrecision(3)) };
        if (apart === 0) return found;
        const went = { ...found, onWent: on.where, offWent: off.where };
        if (knob) return went;
        const [onAim, offAim] = [work(true, way, true), work(false, way, true)];
        return { ...went, aimed: { on: onAim?.steps, off: offAim?.steps, onWent: onAim?.where, offWent: offAim?.where } };
      });
      say({ set, fn: n + 1, control, lifted: !!fn.lifted, mechanisms: fn.mechanisms, ways, cut });
    }
  } catch (e) {
    say({ set, fn: n + 1, error: String(e).slice(0, 160) });
  }
}
