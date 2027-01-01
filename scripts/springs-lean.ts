// A measure, never to be merged: why the 42107's rear arm, pushed on the ground, lays the whole motorcycle on its side with
// the ground suspensions' rule on (springs-where: 5 LDU of the arm, 0.7 rad of the frame in ten steps).
// npx tsx scripts/springs-lean.ts 42107-1
// Each lifted function's control, pushed STEPS steps of half an LDU each way, rule on. One line a step: `chosen`, what the
// search took; `least`, the one of the same motions that leans least; `exact` and `level`, the same of every exact motion,
// and of those that lift no tyre; `calm`, the motion on play (playSprung); each for 1 LDU of the push, against the frame:
// `lean` the frame's turning about the line through the tyres (rad), `frame` its turning in all, `middle` how far its origin's
// point over the tyres goes (LDU), `joints` the joints' size, and how far the tyres `scrub`, `lift`, `rise` and `travel`.
// `did`: what the step did, `lean` and `turn` in all and how much of each came in the closing of the loops. No contacts.
import { readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { Kinematics } from '../src/kinematics.ts';
import { inBasis, leastTurning, nullSpace, orthonormalize } from '../src/linalg.ts';
import { holdForPush, pushStep, wayOnJoint } from '../src/push.ts';
import { loadModel } from './load-model.ts';

const STEPS = 5;
const set = process.argv[2];
const data = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
const say = (x: unknown) => console.log(JSON.stringify(x, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(4)) : v)));
const dot = (a: ArrayLike<number>, b: number[]) => b.reduce((sum, x, i) => sum + a[i] * x, 0);
const long = (rows: ArrayLike<number>[], z: number[]) => Math.hypot(...rows.map((r) => dot(r, z)));
const asked = new Set<string>();
for (const fn of data.curated.functions) {
  if (!fn.lifted) continue;
  const controls = ([fn.control].flat().filter(Boolean) as unknown[]).filter((c): c is string => typeof c === 'string' && /^p\d/.test(c));
  for (const control of controls) {
    if (asked.has(control)) continue;
    asked.add(control);
    const part = Number(control.split(' ')[0].slice(1));
    const loaded = await loadModel(fn.model ?? data.curated.model, (fn.model ?? data.curated.model).startsWith('omr/'));
    const body = loaded.mech.bodyOf[part];
    for (const way of [1, -1]) {
      try {
        const kin = new Kinematics(loaded.mech, { lifted: false, springsGive: true });
        const link = kin.parentLink(body);
        if (!link || kin.turnsLikeAKnob(body) || !kin.standsOnSprings()) {
          say({ set, control, left: !link ? 'no joint' : kin.standsOnSprings() ? 'a knob' : 'no springs' });
          break;
        }
        const inside = kin as any;
        const wheels = () => kin.contactTreads.map((i) => loaded.mech.treads[i].center.clone().applyMatrix4(kin.poses[loaded.mech.treads[i].body]));
        // The level line through the tyres furthest apart: what a motorcycle leans about.
        const line = () => {
          const at = wheels();
          let best = new Vector3(1, 0, 0);
          let far = 0;
          for (const a of at) for (const b of at) if (a.distanceTo(b) > far) [far, best] = [a.distanceTo(b), a.clone().sub(b)];
          return best.setY(0).normalize();
        };
        const grab = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix);
        const axis = kin.jointAxisNow(link.joint);
        if (axis.point && grab.clone().sub(axis.point).cross(axis.dir).length() < 10) {
          const other = Math.abs(axis.dir.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
          grab.add(other.cross(axis.dir).normalize().multiplyScalar(20));
        }
        holdForPush(kin, body, grab);

        let seen: Record<string, unknown> = {};
        let busy = false;
        const told = (z: number[] | null, rate: (z: number[]) => number, size: (z: number[]) => number[]) => {
          if (!z) return null;
          const basis: number[][] = inside.treeBasis();
          const slip = { sideways: [], travel: [], lift: [], rise: [] } as any;
          inside.buildEquations(null, slip, true);
          const r = Math.abs(rate(z));
          const w = new Vector3(dot(basis[0], z), dot(basis[1], z), dot(basis[2], z));
          const v = new Vector3(dot(basis[3], z), dot(basis[4], z), dot(basis[5], z));
          const middle = wheels().reduce((sum, c) => sum.add(c), new Vector3()).divideScalar(kin.contactTreads.length).add(new Vector3(0, -100, 0));
          const of = (rows: any[]) => long(inBasis(rows, basis), z) / r;
          return { rate: r, lean: w.dot(line()) / r, frame: w.length() / r, middle: w.clone().cross(middle).add(v).length() / r, joints: Math.hypot(...size(z)) / r, scrub: of(slip.sideways), lift: of(slip.lift), rise: of(slip.rise), travel: of(slip.travel) };
        };
        const wrap = (name: string, make: (own: (...a: any[]) => any) => (...a: any[]) => any) => {
          const own = inside[name].bind(kin);
          inside[name] = make(own);
        };
        wrap('chooseMotion', (own) => (joint, all, rate, size, tiers) => {
          const z = own(joint, all, rate, size, tiers);
          if (busy || !tiers) return z;
          busy = true;
          try {
            const basis: number[][] = inside.treeBasis();
            const l = line();
            const lean = { cost: (m: number[]) => [dot(basis[0], m) * l.x + dot(basis[1], m) * l.y + dot(basis[2], m) * l.z] };
            const slip = { sideways: [], travel: [], lift: [], rise: [] } as any;
            const rows = inBasis(inside.buildEquations(null, slip, true), basis);
            const exact = orthonormalize(nullSpace(rows, basis[0].length));
            const level = orthonormalize(nullSpace([...rows, ...inBasis(slip.lift, basis)], basis[0].length));
            const least = (motions: number[][]) => (motions.length ? leastTurning(motions, rate, [lean, ...tiers]) : null);
            const call = { motions: all.length, chosen: told(z, rate, size), least: told(least(all), rate, size), exactOnes: exact.length, exact: told(least(exact), rate, size), levelOnes: level.length, level: told(least(level), rate, size) };
            seen = { ...seen, [seen.usual ? 'sprung' : 'usual']: call, suspension: kin.drag.suspension, springs: kin.drag.springs };
          } finally {
            busy = false;
          }
          return z;
        });
        wrap('playSprung', (own) => (rate, size) => {
          const z = own(rate, size);
          seen.calm = { ...told(z, rate, size), opens: inside.playOpened };
          return z;
        });
        const turned = (from: Matrix4, to: Matrix4) => {
          const q = new Quaternion().setFromRotationMatrix(to.clone().multiply(from.clone().invert()));
          if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          const angle = 2 * Math.acos(Math.min(1, q.w));
          const by = new Vector3(q.x, q.y, q.z);
          return (by.length() < 1e-12 ? by : by.normalize().multiplyScalar(angle)).clone();
        };
        let closing = new Vector3();
        let closings = 0;
        wrap('closeLoops', (own) => (...a) => {
          const from = kin.poses[0].clone();
          const r = own(...a);
          closing.add(turned(from, kin.poses[0]));
          closings++;
          return r;
        });
        for (let k = 0; k < STEPS; k++) {
          [seen, closing, closings] = [{}, new Vector3(), 0];
          const from = kin.poses[0].clone();
          const angle = kin.jointAngles[link.joint];
          const l = line();
          const dir = (wayOnJoint(kin, body, grab.clone().applyMatrix4(kin.poses[body])) ?? new Vector3(0, 1, 0)).clone();
          const went = pushStep(kin, body, grab, dir.multiplyScalar(way), 0.5, () => true);
          const by = turned(from, kin.poses[0]);
          say({ set, control, way, step: k + 1, went, joint: kin.jointAngles[link.joint] - angle, did: { lean: by.dot(l), turn: by.length(), closingLean: closing.dot(l), closing: closing.length(), closings }, ...seen });
          if (went !== 'moved') break;
        }
      } catch (e) {
        say({ set, control, way, error: e instanceof Error ? `${e.message} ${e.stack?.split('\n')[1]?.trim()}` : String(e) });
      }
    }
  }
}
