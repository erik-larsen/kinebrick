// Whether a mechanism kept from a reading (src/readings.ts) is still right after a Reset, as the page uses it:
// the model read with a row's pins freed, turned, its chains' and ropes' points moved on with what they run round
// (movePaths, as at a reading where the model stands), all put back as loaded (pathsBack), and the same pins freed
// again. The mechanism kept is compared whole with one read afresh from the file. A mechanism's loops and strings mostly hold
// the page's own paths, so the same comparison with the points left where they were moved must fail on most sets where
// one moved: that shows that it sees a mechanism that holds old points. (Of 135 models none has a mechanism that holds
// a point in a list of its own, which would be wrong too had Reset put new points in place of the old, as it did
// until 29 December 2026; put back in place, they are right whoever holds them.)
//   npx tsx scripts/kept-through-reset.ts [set ...]     every set with a path or with freed pins in its record
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Kinematics } from '../src/kinematics.ts';
import { inferMechanism, type Mechanism, movePaths, pathsBack } from '../src/mechanism.ts';
import { KeptReadings, readingKey } from '../src/readings.ts';
import { loadModel, readParts } from './load-model.ts';

// The mechanism as JSON, numbers to 6 decimals, its loose parts' boxes left out (the viewer works
// them out at each reading, see main.ts's read).
export const whole = (mech: Mechanism) => JSON.stringify({ ...mech, looseBoxes: undefined }, (_, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 || 0 : v));

export async function keptThroughReset(file: string, freedSets: Set<number>[]) {
  const { touching } = await loadModel(file, true);
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  const copied = (paths: ReturnType<typeof readParts>['paths']) => paths.map((path) => path.points.map((q) => ({ ...q, center: q.center.clone(), axis: q.axis.clone() })));
  const found: { freed: number[]; turned: number; moved: number; stays: boolean; same: boolean; sameMoved: boolean }[] = [];
  for (const freed of freedSets) {
    let stays = true; // whether the reading left the paths' points where they were
    const fresh = readParts(file, true);
    inferMechanism(fresh.parts, fresh.table, roles, fresh.paths, new Set(), false, null, new Set(), touching);
    const right = whole(inferMechanism(fresh.parts, fresh.table, roles, fresh.paths, freed, false, null, new Set(), touching));
    const answer = { same: false, sameMoved: false };
    let [turned, moved] = [0, 0];
    for (const leftMoved of [false, true]) {
      const { parts, paths, table } = readParts(file, true);
      // A reading may move a path's points itself (the 8275's, by 0.5 LDU). The page takes them as loaded after its
      // first reading, before any pin is freed, so later readings must find them where they leave them.
      inferMechanism(parts, table, roles, paths, new Set(), false, null, new Set(), touching);
      const start = copied(paths);
      const kept = new KeptReadings();
      const key = () => readingKey(parts, paths, freed, new Set());
      const read = () => kept.mechanism(key(), () => inferMechanism(parts, table, roles, paths, freed, false, null, new Set(), touching));
      const before = key();
      const mech = read();
      if (key() !== before) stays = false;
      // Played: up to 12 of its joints turned or slid a little, those that can.
      const kin = new Kinematics(mech);
      turned = 0;
      for (let j = 0; j < mech.joints.length && turned < 12; j++) if (kin.jointMotion(j) !== null && Math.abs(kin.turnJoint(j, mech.joints[j].kind === 'slide' ? 2 : 0.3)) > 1e-3) turned++;
      const back = kin.poses[0].clone().invert();
      movePaths(paths, parts, mech.bodyOf, kin.poses.map((pose) => back.clone().multiply(pose)));
      moved = Math.max(0, ...paths.flatMap((path, i) => path.points.map((q, k) => q.center.distanceTo(start[i][k].center))));
      // Reset, and the same pins freed again.
      if (!leftMoved) pathsBack(paths, start);
      if (!leftMoved && key() !== before) throw new Error(`${file}: another key after Reset`);
      const again = whole(kept.mechanism(before, () => { throw new Error('not kept'); }));
      if (leftMoved) answer.sameMoved = again === right;
      else answer.same = again === right;
    }
    found.push({ freed: [...freed], turned, moved: Math.round(moved * 100) / 100, stays, ...answer });
  }
  return found;
}

// The pins a set's record says its functions freed, each different lot once, and none freed.
export function freedInRecord(set: string): Set<number>[] {
  const functions: { freedFor?: { pin: string }[] }[] = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).generated?.functions ?? [];
  const lots = new Map<string, Set<number>>([['', new Set()]]);
  for (const f of functions) {
    const pins = (f.freedFor ?? []).map(({ pin }) => Number(/^p(\d+)/.exec(pin)![1])).sort((a, b) => a - b);
    lots.set(pins.join(), new Set(pins));
  }
  return [...lots.values()];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const asked = process.argv.slice(2);
  let [models, lots, bad, seen] = [0, 0, 0, 0];
  for (const name of readdirSync('data/sets').filter((f) => f.endsWith('.json'))) {
    const set = name.replace(/\.json$/, '');
    if (asked.length && !asked.includes(set)) continue;
    const file = JSON.parse(readFileSync(`data/sets/${name}`, 'utf-8')).curated?.model;
    if (!file || !existsSync(file)) continue;
    const freed = freedInRecord(set);
    const { paths } = readParts(file, true);
    if (!paths.length && freed.length < 2) continue;
    const found = await keptThroughReset(file, freed);
    models++;
    for (const f of found) {
      lots++;
      if (!f.same || !f.stays) bad++;
      if (!f.sameMoved) seen++;
    }
    console.log(`${set}: ${paths.length} paths; ${found.map((f) => `${f.freed.length} pins freed, ${f.turned} joints turned, points moved ${f.moved}${f.stays ? '' : ', THE READING MOVES THEM TOO'}: ${f.same ? 'same' : 'DIFFERS'}${f.sameMoved ? '' : ' (left moved it differs)'}`).join('; ')}`);
  }
  console.log(`${models} models, ${lots} readings kept through a Reset: ${bad} differ from a fresh one; with the points left where they were moved, ${seen} would`);
  process.exit(bad ? 1 : 0);
}
