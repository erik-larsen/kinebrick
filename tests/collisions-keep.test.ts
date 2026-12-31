// The collision test's search trees, one for each body (see Side in src/collisions.ts); and what a
// check passes over or leaves out as the pairs are watched again.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferGeometry, Matrix4 } from 'three';
import { Collisions, type PartMesh } from '../src/collisions.ts';

function cube(): PartMesh[] {
  const box = new BoxGeometry(20, 20, 20);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', box.getAttribute('position').clone());
  geometry.setIndex(box.getIndex()!.clone());
  return [{ geometry, matrix: new Matrix4() }];
}
const at = (x: number, y = 0) => new Matrix4().makeTranslation(x, y, 0);

// Six cubes on three bodies, apart: three groups of bodies to watch.
const built = [at(0), at(0, 50), at(50), at(50, 50), at(100), at(100, 50)];
const bodies = [0, 0, 1, 1, 2, 2];
const build = () => new Collisions([cube(), cube(), cube(), cube(), cube(), cube()], bodies, new Set(), built);
const poses = [
  built,
  [at(0), at(0, 50), at(15), at(15, 50), at(100), at(100, 50)], // body 1 into body 0
  [at(0), at(0, 50), at(50), at(50, 50), at(65), at(65, 50)], // body 2 into body 1
  [at(0), at(0, 50), at(32), at(32, 50), at(100), at(100, 50)], // close, apart
];
type Sides = Map<number, { parts: number[]; tree: unknown }>;
const sidesOf = (c: Collisions) => (c as unknown as { sides: Sides }).sides;

describe('one search tree for each body', () => {
  it('whatever others it is watched against, made afresh as the pairs are watched again', () => {
    const c = build();
    expect(c.prepare(1000)).toBe(true);
    expect([...sidesOf(c)].map(([body, side]) => [body, side.parts, side.tree !== null])).toEqual([[0, [0, 1], true], [1, [2, 3], true], [2, [4, 5], true]]);
    // Part 3 now sits 5 LDU further up in body 1 than it did.
    const moved = [at(0), at(0, 50), at(50), at(50, 55), at(100), at(100, 50)];
    c.watch(bodies, new Set(), moved);
    expect(sidesOf(c).size).toBe(0);
    const fresh = new Collisions([cube(), cube(), cube(), cube(), cube(), cube()], bodies, new Set(), moved);
    const posesMoved = poses.map((p) => p.map((m, i) => (i === 3 ? m.clone().multiply(at(0, 5)) : m)));
    for (const p of posesMoved) expect(c.check(p)).toEqual(fresh.check(p));
  });

  it("holds the parts of pairs that aren't watched too, and they still stop nothing", () => {
    // Part 1 connected to both parts of body 1: only part 0 is watched against it.
    const c = new Collisions([cube(), cube(), cube(), cube(), cube(), cube()], bodies, new Set(['1,2', '1,3']), built);
    expect(c.prepare(1000)).toBe(true);
    expect(sidesOf(c).get(0)!.parts).toEqual([0, 1]);
    expect(c.check([at(0), at(0, 50), at(15, 50), at(15, 100), at(100), at(100, 50)])).toBeNull(); // into part 1 alone
    expect(c.check([at(0), at(0, 50), at(15), at(15, 50), at(100), at(100, 50)])).toEqual([0, 2]);
    // A part let by (a loose one) likewise.
    const loose = build();
    loose.ignored = new Set([1]);
    expect(loose.check([at(0), at(0, 50), at(15, 50), at(15, 100), at(100), at(100, 50)])).toBeNull();
  });

  it('finds what testing every pair finds, with bodies placed at random', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = 40;
    const on = Array.from({ length: n }, (_, i) => i % 8);
    const start = Array.from({ length: n }, (_, i) => at((i % 7) * 60, Math.floor(i / 7) * 60));
    const [ready, asked] = [0, 1].map(() => new Collisions(start.map(cube), on, new Set(), start));
    ready.prepare(1000);
    let [hits, clear] = [0, 0];
    for (let k = 0; k < 600; k++) {
      const by = Array.from({ length: 8 }, () => at((random() - 0.5) * 56, (random() - 0.5) * 56));
      const placed = start.map((m, i) => by[on[i]].clone().multiply(m));
      // Cubes 20 LDU wide, each drawn in a little (INSET): clear of the edge either way.
      const gap = (a: number, b: number) => Math.max(Math.abs(placed[a].elements[12] - placed[b].elements[12]), Math.abs(placed[a].elements[13] - placed[b].elements[13]));
      const pairs = start.flatMap((_, a) => start.flatMap((_, b) => (a < b && on[a] !== on[b] ? [gap(a, b)] : [])));
      if (pairs.some((g) => g > 18 && g < 20.5)) continue;
      const hit = ready.check(placed);
      expect(asked.check(placed)).toEqual(hit);
      expect(hit !== null).toBe(pairs.some((g) => g <= 18));
      if (!hit) clear++;
      else {
        hits++;
        expect(on[hit[0]]).not.toBe(on[hit[1]]);
        expect(gap(...hit)).toBeLessThan(18);
      }
    }
    expect(hits).toBeGreaterThan(20);
    expect(clear).toBeGreaterThan(20);
  });
});

describe('Collisions.check passes over what moved together', () => {
  it('works out how two bodies sit only where they moved apart since nothing touched, and answers as a fresh one does', () => {
    const one = build();
    one.keepDistances = false; // (which would pass over bodies far apart before that: see clear-distance.test.ts)
    const placedBy = (p: Matrix4[]) => {
      const before = one.placed;
      expect(one.check(p)).toEqual(build().check(p));
      return one.placed - before;
    };
    expect(placedBy(poses[0])).toBe(3); // every two bodies, the first time
    expect(placedBy(poses[0])).toBe(0); // nothing moved
    expect(placedBy(poses[3])).toBe(2); // body 1, against bodies 0 and 2
    placedBy(poses[1]); // body 1 in body 0: not kept as clear
    expect(placedBy(poses[1])).toBeGreaterThan(0);
    placedBy(poses[2]);
    expect(placedBy(poses[3])).toBe(0); // back where nothing touched
    // The whole model carried off and turned: nothing. And with body 2 left behind: it, against both.
    const carry = new Matrix4().makeRotationY(0.7).setPosition(300, 20, -40);
    const carried = poses[3].map((m) => carry.clone().multiply(m));
    expect(placedBy(carried)).toBe(0);
    expect(placedBy(poses[3].map((m, i) => (bodies[i] === 2 ? carried[i] : m)))).toBe(2);
    // Watched again with bodies made up otherwise: the first check works out every two.
    one.watch([0, 0, 1, 2, 3, 3], new Set(), built);
    const before = one.placed;
    one.check(poses[3]);
    expect(one.placed - before).toBe(6); // the first time
  });
});

describe('pairs built touching, once the mechanism is read afresh from where parts then stood', () => {
  // Two cubes built 0.5 LDU apart, then 15.
  const together = [at(0), at(20.5)];
  const parted = [at(0), at(35)];
  const into = [at(0), at(15)];
  const make = () => {
    const c = new Collisions([cube(), cube()], [0, 1], new Set(), together);
    expect(c.check(into)).toBeNull();
    return c;
  };
  it('are left unwatched as before where asked, and watched again otherwise', () => {
    const c = make();
    c.watch([0, 1], new Set(), parted);
    expect(c.check(into)).toEqual([0, 1]);
    c.keepNearAsLoaded = true;
    c.watch([0, 1], new Set(), parted);
    expect(c.check(into)).toBeNull();
  });
  it('but not pairs that were apart as loaded', () => {
    const c = new Collisions([cube(), cube()], [0, 1], new Set(), parted);
    c.keepNearAsLoaded = true;
    c.watch([0, 1], new Set(), parted);
    expect(c.check(into)).toEqual([0, 1]);
  });
});

describe("a control at its stop, as the mechanism is read afresh where it stands", () => {
  // Two cubes built 15 LDU apart; the first goes up to 0.5 from the second, its stop, and on into it.
  const parted = [at(0), at(35)];
  const stop = [at(14.5), at(35)];
  const into = [at(20), at(35)];
  const make = (bodies = [0, 1]) => {
    const c = new Collisions([cube(), cube()], bodies, new Set(), parted);
    c.keepNearAsLoaded = true;
    return c;
  };
  it('is still stopped there after a shift', () => {
    const c = make();
    c.watch([0, 1], new Set(), stop, undefined, null, new Set());
    expect(c.check(into)).toEqual([0, 1]);
    // And read afresh there once more.
    c.watch([0, 1], new Set(), stop, undefined, null, new Set());
    expect(c.check(into)).toEqual([0, 1]);
  });
  it('also where the two lie flush, as the stop lets them; but not where they stand in each other', () => {
    // 0.0005 LDU into each other: clear to the check, which goes by 0.001.
    for (const [x, stopped] of [[15.5005, true], [15.502, false]] as const) {
      const c = make();
      const there = [at(x), at(35)];
      expect(c.check(there)).toEqual(stopped ? null : [0, 1]);
      c.watch([0, 1], new Set(), there, undefined, null, new Set());
      expect(c.check(into)).toEqual(stopped ? [0, 1] : null);
    }
  });
  it('but not by a part the shift slid, nor one it was on a body with, joined to or already in', () => {
    const slid = make();
    slid.watch([0, 1], new Set(), stop, undefined, null, new Set([1]));
    expect(slid.check(into)).toBeNull();
    const oneBody = make([0, 0]);
    oneBody.watch([0, 1], new Set(), stop, undefined, null, new Set());
    expect(oneBody.check(into)).toBeNull();
    const joined = new Collisions([cube(), cube()], [0, 1], new Set(['0,1']), parted);
    joined.watch([0, 1], new Set(), stop, undefined, null, new Set());
    expect(joined.check(into)).toBeNull();
    const inside = make();
    inside.watch([0, 1], new Set(), into, undefined, null, new Set());
    expect(inside.check(into)).toBeNull();
  });
  it('nor by a gear whose mesh came or went, on a part of the other gear\'s body; but by the parts beside it', () => {
    // Part 0 the gear, part 1 beside it, part 2 on the other gear's body.
    const placed = (x: number) => [at(x), at(x), at(35)];
    const geared: [number, Set<number>][] = [[0, new Set([2])], [2, new Set([1])]];
    const watched = (meshes: [number, Set<number>][]) => {
      const c = new Collisions([cube(), cube(), cube()], [0, 1, 2], new Set(['0,1']), placed(0));
      c.keepNearAsLoaded = true;
      c.watch([0, 1, 2], new Set(['0,1']), placed(14.5), undefined, null, new Set(), meshes);
      return c.check(placed(20));
    };
    expect(watched(geared)).toBeNull();
    expect(watched([geared[0]])).toEqual([1, 2]);
    expect(watched([])).not.toBeNull();
  });
});
