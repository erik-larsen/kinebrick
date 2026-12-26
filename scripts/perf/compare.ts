// The proof of decision 379's step 4 (same answers): loaded beside the check, as count.ts is, it
// works the collision test's old pair loops beside the new ones and counts every difference. It
// changes nothing the check works out; it prints one line, "COMPARE {…}", to stderr at the end.
//
//   node --max-old-space-size=16384 --import tsx --import ./scripts/perf/compare.ts scripts/check-functions.ts 42100-1
//
// (run it through the machine's pool: npx tsx scripts/check-pool.ts run --mb 2500 --what "…" -- node …;
// one function of the 42100 takes at most about 1,900 MB)
//
// What it compares:
//   watch   the groups Collisions.watch makes (groupsOf) against the loop over every pair of parts
//           it had: each group's parts on each side, its count and first pair, in order
//   check   what Collisions.check returns against the loop it had: every pair of each group's two
//           sides tried in turn, each group with its own record of when it was last found clear
//   placed  the placements of the parts of bodies that moved (src/placed.ts) against every part
//           placed afresh, value for value
import type { Box3, Matrix4 } from 'three';
import { Collisions } from '../../src/collisions.ts';

interface OldGroup { onA: number[]; onB: number[]; count: number; a: number; b: number; lastClear: Matrix4 | null }
const counts = { watch: 0, watchDiffer: 0, check: 0, checkDiffer: 0, hits: 0, placed: 0, placedDiffer: 0, examples: [] as string[] };
const note = (what: string) => counts.examples.length < 10 && counts.examples.push(what);

// The loop Collisions.watch had (preview d5eb1e86).
function oldGroups(bodyOf: number[], skip: Set<number>, n: number): OldGroup[] {
  const groups = new Map<number, OldGroup & { inA: Set<number>; inB: Set<number> }>();
  const bodies = Math.max(0, ...bodyOf) + 1;
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      if (bodyOf[a] === bodyOf[b] || skip.has(a * n + b)) continue;
      const key = bodyOf[a] * bodies + bodyOf[b];
      let group = groups.get(key);
      if (!group) groups.set(key, (group = { onA: [], onB: [], count: 0, a, b, lastClear: null, inA: new Set(), inB: new Set() }));
      group.count++;
      group.inA.add(a);
      group.inB.add(b);
    }
  }
  return [...groups.values()].map(({ inA, inB, ...g }) => ({ ...g, onA: [...inA].sort((x, y) => x - y), onB: [...inB].sort((x, y) => x - y) }));
}

function sameMatrix(a: Matrix4, b: Matrix4): boolean {
  for (let i = 0; i < 16; i++) if (Math.abs(a.elements[i] - b.elements[i]) > 1e-9) return false;
  return true;
}

// The loop Collisions.check had (preview d5eb1e86), on the old groups.
function oldCheck(c: any, groups: OldGroup[], partMatrices: Matrix4[]): [number, number] | null {
  const boxes: (Box3 | undefined)[] = [];
  const boxOf = (i: number) => (boxes[i] ??= c.shapes[i].box.clone().applyMatrix4(partMatrices[i]));
  const n = c.shapes.length;
  for (const group of groups) {
    const relative = partMatrices[group.a].clone().invert().multiply(partMatrices[group.b]);
    if (group.lastClear && sameMatrix(group.lastClear, relative)) continue;
    const sideA = boxOf(group.onA[0]).clone().makeEmpty();
    const sideB = sideA.clone();
    for (const a of group.onA) sideA.union(boxOf(a));
    for (const b of group.onB) sideB.union(boxOf(b));
    if (sideA.intersectsBox(sideB)) {
      for (const a of group.onA) {
        if (c.ignored.has(a)) continue;
        for (const b of group.onB) {
          if (b <= a || c.skip.has(a * n + b) || c.ignored.has(b)) continue;
          if (boxOf(a).intersectsBox(boxOf(b)) && c.overlap(a, b, partMatrices)) return [a, b];
        }
      }
    }
    group.lastClear = relative;
  }
  return null;
}

const shadow = new WeakMap<object, OldGroup[]>();
const proto = Collisions.prototype as any;
const watch = proto.watch;
proto.watch = function (this: any, bodyOf: number[], connected: Set<string>, partMatrices: Matrix4[]) {
  watch.call(this, bodyOf, connected, partMatrices);
  if (this.waiting) return;
  counts.watch++;
  const n = this.shapes.length;
  const old = oldGroups(bodyOf, this.skip, n);
  const now = this.groups as OldGroup[];
  const same = old.length === now.length && old.every((g, i) => g.a === now[i].a && g.b === now[i].b && g.count === now[i].count && g.onA.join() === now[i].onA.join() && g.onB.join() === now[i].onB.join());
  if (!same) {
    counts.watchDiffer++;
    note(`watch: ${old.length} groups before, ${now.length} now`);
  }
  shadow.set(this, old);
};
const check = proto.check;
proto.check = function (this: any, partMatrices: Matrix4[]) {
  const got = check.call(this, partMatrices);
  const old = shadow.get(this);
  if (old) {
    counts.check++;
    const was = oldCheck(this, old, partMatrices);
    if (got) counts.hits++;
    if ((was === null) !== (got === null) || (was && got && (was[0] !== got[0] || was[1] !== got[1]))) {
      counts.checkDiffer++;
      note(`check: ${JSON.stringify(was)} before, ${JSON.stringify(got)} now`);
    }
  }
  return got;
};
(globalThis as any).kinebrickPlaced = (poses: Matrix4[], bodyOf: number[], starts: Matrix4[], placed: Matrix4[]) => {
  counts.placed++;
  for (let i = 0; i < starts.length; i++) {
    const full = poses[bodyOf[i]].clone().multiply(starts[i]).elements;
    if (full.some((x, k) => x !== placed[i].elements[k])) {
      counts.placedDiffer++;
      note(`placed: part ${i} differs`);
      return;
    }
  }
};
process.on('exit', () => process.stderr.write(`COMPARE ${JSON.stringify(counts)}\n`));
