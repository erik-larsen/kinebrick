// A reading made beside the page (src/readings.ts, readAside; decision 755's stage 4): what the page
// makes of the helper's copy equals its own reading, field for field, its points Vector3s and its
// loops round the page's own paths, and the solver works on it as on its own.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { inferMechanism, type Mechanism } from '../src/mechanism.ts';
import { copies, readAside, readingAsked, readingBack } from '../src/readings.ts';

// Each set with parts to free: the 42054's two clutches as its cab motor slips; the 42055
// (its tracks, loops round paths) and the 8285 (its string's curve, which says the way it leaves
// its drum) with none.
const SETS: [string, number[]][] = [['42054-1', [385, 376]], ['42055-1', []], ['8285-1', []]];
const fileOf = (set: string) => (existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith(`${set} `) && f.endsWith('.mpd')) : undefined);
const whole = (mech: Mechanism) => JSON.stringify(mech, (_, v) => (v instanceof Map || v instanceof Set ? [...v] : v));

// The points of `x` that are not Vector3s.
function plainPoints(x: any, seen = new Set<any>()): number {
  if (!x || typeof x !== 'object' || seen.has(x)) return 0;
  seen.add(x);
  const keys = Object.keys(x);
  if (keys.length === 3 && ['x', 'y', 'z'].every((k) => typeof x[k] === 'number')) return x instanceof Vector3 ? 0 : 1;
  const inside: any[] = x instanceof Map ? [...x].flat() : x instanceof Set ? [...x] : Object.values(x);
  return inside.reduce((sum: number, v) => sum + plainPoints(v, seen), 0);
}

describe('a reading made beside the page', () => {
  for (const [set, clutches] of SETS) {
    it.skipIf(!fileOf(set) || !existsSync('ldraw/parts'))(`is the page's own reading (the ${set})`, async () => {
      const file = `omr/${fileOf(set)}`;
      const m = await loadModel(file, true);
      const roles = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
      const freed = new Set(clutches);
      // The page's parts and paths, and the helper's, each read from the file; a part and a path moved
      // on the page since, as a shift and movePaths move them.
      const [page, helper] = [readParts(file, true), readParts(file, true)];
      for (const path of page.paths.slice(0, 1)) path.points[0].center.x += 0.5;
      for (const path of page.paths) for (const q of path.points) q.along?.negate();
      const asked = structuredClone(readingAsked(page.parts, page.paths, freed, new Set(), null));
      const answer = readAside(asked, { ...helper, roles }, m.touching);
      expect(answer).not.toBeNull();
      const back = readingBack(structuredClone(answer!), page.paths);
      const own = inferMechanism(page.parts, page.table, roles, page.paths, freed, false, null, new Set(), m.touching);
      expect(whole(back)).toBe(whole(own));
      expect(plainPoints(back)).toBe(0);
      expect(back.loops.map((loop) => page.paths.indexOf(loop.path))).toEqual(own.loops.map((loop) => page.paths.indexOf(loop.path)));
      if (set === '42055-1') expect(back.loops.length).toBeGreaterThan(0);
      const [a, b] = [new Kinematics(back), new Kinematics(own)];
      const j = own.joints.findIndex((_, k) => b.jointMotion(k) !== null);
      expect(a.turnJoint(j, 0.3)).toBe(b.turnJoint(j, 0.3));
      expect(a.poses.map((p) => p.elements)).toEqual(b.poses.map((p) => p.elements));
    }, 240_000);
  }

  it('is refused where a copy would lose something', () => {
    const point = new Vector3(1, 2, 3);
    expect(copies({ list: [point, null, NaN], of: new Map([[1, { point }]]), some: new Set([2]), numbers: new Float64Array(2) })).toBe(true);
    expect(copies({ list: [{ place: new Matrix4() }] })).toBe(false);
    expect(copies(new Map([[1, () => 0]]))).toBe(false);
  });
});
