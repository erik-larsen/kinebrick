// A measure, never to be merged: how far each control of a suspension goes each way, lifted and standing on the ground:
// npx tsx scripts/standing-rows.ts 9392-1 (one line of JSON for each control). No contacts; a turn of at most 0.2 rad or a
// push of at most 10 LDU. After the third worker's count (standing-still/count.mts), the point given as built.
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { Kinematics } from '../src/kinematics.ts';
import { holdForPush, pushStep, wayOnJoint } from '../src/push.ts';
import { loadModel } from './load-model.ts';

const ROWS: Record<string, number[]> = {
  '41999-1': [1, 3],
  '42000-1': [5, 6, 7],
  '42021-1': [2, 3],
  '42036-1': [2, 3],
  '42037-1': [4, 5, 6],
  '42038-1': [7, 8],
  '42039-1': [5, 6],
  '42056-1': [5, 6, 7],
  '42063-1': [4, 5, 6],
  '42069-1': [6],
  '42070-1': [1, 10],
  '42075-1': [5],
  '42076-1': [7],
  '42077-1': [4],
  '42083-1': [8, 9],
  '42094-1': [8],
  '42096-1': [4, 5],
  '42101-1': [2, 3],
  '42107-1': [3, 4, 6],
  '42111-1': [4, 5, 6, 7, 10],
  '42112-1': [7],
  '42114-1': [1, 5],
  '42115-1': [5],
  '42122-1': [2, 3],
  '42124-1': [4, 5, 6, 7],
  '42125-1': [4, 6],
  '42129-1': [1, 6, 7],
  '8001-1': [7],
  '8081-1': [7],
  '8110-1': [1, 5],
  '8209-1': [1],
  '8261-1': [2, 3],
  '8272-1': [2, 3],
  '8273-1': [10],
  '8285-1': [14],
  '8448-1': [5, 6],
  '8466-1': [8],
  '8810-1': [2, 3],
  '8820-1': [2, 3],
  '8832-1': [2, 3],
  '8836-1': [3, 4],
  '8838-1': [2, 3, 4],
  '8840-1': [3, 4],
  '8845-1': [2, 3],
  '8849-1': [3],
  '8865-1': [5, 6, 7],
  '8880-1': [7, 8, 9],
  '9392-1': [4, 5],
};
const [FAR, TURN, STEP, MOST_MS] = [10, 0.2, 0.02, 60_000];
const set = process.argv[2];
const data = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
const ref = (r: string) => Number(r.split(' ')[0].slice(1));
const models = new Map<string, Awaited<ReturnType<typeof loadModel>>>();
for (const n of ROWS[set] ?? []) {
  const fn = data.curated.functions[n - 1];
  const file: string = fn.model ?? data.curated.model;
  if (!models.has(file)) models.set(file, await loadModel(file, file.startsWith('omr/')));
  const loaded = models.get(file)!;
  const freed = new Set<number>((data.generated?.functions?.[n - 1]?.freedFor ?? []).map((f: { pin: string }) => ref(f.pin)));
  const mech = freed.size ? loaded.read(loaded.parts, freed).mech : loaded.mech;
  for (const control of [fn.control].flat().filter(Boolean) as string[]) {
    const row: Record<string, unknown> = { set, fn: n, control };
    try {
      const part = ref(control);
      const body = mech.bodyOf[part];
      const standing = new Kinematics(mech, { lifted: false });
      const held = new Kinematics(mech, { lifted: true });
      const link = held.parentLink(body);
      const motion = link && held.jointMotion(link.joint, false);
      const wheels = motion && Math.max(0, ...standing.contactTreads.map((i) => {
        const t = mech.treads[i];
        return Math.abs(held.pointVelocity(motion, t.body, t.center).sub(held.pointVelocity(motion, 0, t.center)).y);
      }));
      if (!link || standing.contactTreads.length === 0 || (wheels !== null && !(wheels > 1))) {
        console.log(JSON.stringify({ ...row, left: 'moves no tyre up or down' }));
        continue;
      }
      const knob = standing.turnsLikeAKnob(body);
      let cut = false; // the time was up before the way
      const goes = (lifted: boolean, way: number): number => {
        const began = Date.now();
        const late = () => Date.now() - began > MOST_MS && (cut = true);
        const kin = new Kinematics(mech, { lifted });
        const { joint } = kin.parentLink(body)!;
        let went = 0;
        if (knob) {
          kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
          while (went < TURN - 1e-9 && !late()) {
            const far = Math.abs(kin.turnJoint(joint, way * STEP));
            went += far;
            if (far < STEP * 0.99) break;
          }
          return Number(went.toFixed(3));
        }
        // The point pushed: the part's origin, or beside it where that lies on the joint's axis.
        const axis = kin.jointAxisNow(joint);
        const at = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix).applyMatrix4(kin.poses[body]);
        if (axis.point && at.clone().sub(axis.point).cross(axis.dir).length() < 10) {
          const other = Math.abs(axis.dir.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
          at.add(other.cross(axis.dir).normalize().multiplyScalar(20));
        }
        const grab = at.applyMatrix4(kin.poses[body].clone().invert());
        holdForPush(kin, body, grab);
        for (; went < FAR && !late(); went += 0.5) {
          const way0 = wayOnJoint(kin, body, grab.clone().applyMatrix4(kin.poses[body])) ?? new Vector3(0, 1, 0);
          if (pushStep(kin, body, grab, way0.clone().multiplyScalar(way), 0.5, () => true) !== 'moved') break;
        }
        return went;
      };
      const began = Date.now();
      const up = [1, -1].map((w) => goes(true, w));
      const now = [1, -1].map((w) => goes(false, w));
      console.log(JSON.stringify({ ...row, knob, up, now, cut, seconds: Math.round((Date.now() - began) / 1000) }));
    } catch (e) {
      console.log(JSON.stringify({ ...row, error: String(e).slice(0, 160) }));
    }
  }
}
