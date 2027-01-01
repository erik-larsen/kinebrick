// The last judging done again against a whole second search (src/zz-old.ts is 53b3801aa's): the same poses to the last bit?
import { appendFileSync, readFileSync } from 'node:fs';
import { Kinematics } from '../src/kinematics.ts';
import { Kinematics as Old } from '../src/zz-old.ts';
import { loadModel } from './load-model.ts';
const set = process.argv.at(-1)!;
const out = process.argv.length > 3 ? process.argv[2] : null;
const say = (s: string) => (out ? appendFileSync(out, s + '\n') : console.log(s));
const t0 = Date.now();
let bad = false;
try {
  const { curated } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const model = await loadModel(curated.model, true);
  const { mech } = model;
  const parts = new Set<number>();
  for (const f of curated.functions ?? []) for (const c of [f.control].flat()) { const p = Number(/^p(\d+)/.exec(c ?? '')?.[1] ?? -1); if (p >= 0 && mech.bodyOf[p] !== undefined) parts.add(p); }
  const named = [...parts].map((p) => mech.bodyOf[p]);
  const sprung = mech.joints.flatMap((j: any) => (j.springHeld ? [j.bodyA, j.bodyB] : []));
  const base: any = new Kinematics(mech);
  const turns = (b: number) => b > 0 && base.parentJoint[b] >= 0 && mech.joints[base.parentJoint[b]].kind === 'revolute';
  const bodies = [...new Set([...named, ...sprung, ...[...named, ...sprung].filter((b) => b > 0).map((b) => base.parentLink(b)?.parent ?? 0)])].filter(turns);
  const grounded = base.contactTreads.length > 0;
  let drags = 0, asked = 0, other = 0, chose = 0, done = 0; const ms = [0, 0];
  for (const b of grounded ? bodies : []) for (const way of [1, -1]) {
    if (Date.now() - t0 > 900000) break;
    done++;
    const ends = [Old, Kinematics].map((K: any, k) => {
      const kin: any = new K(mech); kin.scrub = model.kin.scrub;
      const joint = kin.parentLink(b).joint;
      if (k) { const f = kin.rocksInstead; kin.rocksInstead = function (...a: any[]) { const r = f.apply(this, a); asked++; if (r !== a[5].any) chose++; return r; }; }
      const t = performance.now();
      kin.holdWhatTheDragDoesntNeed(b, () => kin.jointMotion(joint) !== null, joint);
      const went: number[] = [];
      for (let n = 0; n < 8; n++) { went.push(kin.turnJoint(joint, way * 0.05)); if (Math.abs(went.at(-1)!) < 1e-4) break; }
      ms[k] += performance.now() - t;
      return [...went, ...kin.poses.flatMap((m: any) => m.elements)];
    });
    drags++;
    if (ends[0].length !== ends[1].length || ends[0].some((x, i) => !Object.is(x, ends[1][i]))) { other++; bad = true; say(`${set} p${mech.bodyOf.indexOf(b)} ${way}: NOT THE SAME, most ${Math.max(...ends[0].map((x, i) => Math.abs(x - ends[1][i])))}`); }
  }
  say(`${set}: done, ${drags} of ${grounded ? 2 * bodies.length : 0} drags, ${asked} asked, ${chose} took the other way, ${other} not the same; ${ms.map((x) => (x / 1000).toFixed(0)).join(' / ')} s`);
} catch (e) { bad = true; say(`${set}: ERROR ${String((e as Error).stack).slice(0, 300)}`); }
process.exit(bad ? 1 : 0);
