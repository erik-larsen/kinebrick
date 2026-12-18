// The press with its answers kept and without (Kinematics.keptAnswers, 2026-12-12): one set's model loaded as the check loads it, one part pressed as the viewer's roll presses it, three presses in a row on one reading (kept off, kept on, kept on again) and a fresh reading pressed with kept on first. Says for each the time, the questions asked, and the holds, and whether the holds are the same as kept off.
//   npx tsx scripts/probes/press-kept.ts <set> <grabbed part | bN for body N's first part> [quick: only kept off, then kept on twice]
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { Kinematics, MAX_SCRUB, SCRUB_MARGIN } from '../../src/kinematics.ts';
import { pointDirections } from '../../src/push.ts';
import { loadModel } from '../load-model.ts';

const [set, grabArg, quick] = process.argv.slice(2);
const data = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
const model: string = data.curated.model;
const order = (s: Set<number>) => [...s].sort((a, b) => a - b).join(',');

async function reading() {
  const loaded = await loadModel(model, model.startsWith('omr/'));
  const { mech, kin } = loaded;
  const k = kin as unknown as Record<string, any>;
  const part = grabArg.startsWith('b') ? mech.bodies[Number(grabArg.slice(1))].parts[0] : Number(grabArg);
  const grabbed = mech.bodyOf[part];
  const g = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix).applyMatrix4(kin.poses[grabbed]);
  let directions = pointDirections(kin, grabbed, g);
  while (directions === 0 && kin.scrubNeeded !== null) {
    const raised = Math.min(MAX_SCRUB, Math.ceil(kin.scrubNeeded * 100 + SCRUB_MARGIN));
    if (raised < kin.scrubNeeded * 100 || raised <= kin.scrub * 100) break;
    kin.scrub = raised / 100;
    directions = pointDirections(kin, grabbed, g);
  }
  const press = (kept: boolean) => {
    Kinematics.keptAnswers = kept;
    kin.letGoAfterDrag();
    let questions = 0;
    const t0 = performance.now();
    kin.holdWhatTheDragDoesntNeed(grabbed, () => {
      questions++;
      return pointDirections(kin, grabbed, g) === directions;
    });
    const ms = Math.round(performance.now() - t0);
    return { kept, ms, questions, held: order(k.drag.held), toFrame: order(k.drag.heldToFrame), detour: (Kinematics as any).lastLoopDetour };
  };
  return press;
}

const first = await reading();
const off = first(false);
const on = first(true);
const again = first(true);
const fresh = quick ? again : (await reading())(true);
const line = (r: typeof off) => ({ kept: r.kept, ms: r.ms, questions: r.questions, held: r.held.split(',').filter(Boolean).length, toFrame: r.toFrame.split(',').filter(Boolean).length, same: r.held === off.held && r.toFrame === off.toFrame, detour: r.detour });
console.log(JSON.stringify({ set, part: grabArg, off: line(off), on: line(on), again: line(again), fresh: line(fresh) }));
