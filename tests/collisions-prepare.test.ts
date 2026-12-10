// The collision test's search trees built ahead (decision 640, Collisions.prepare): built in the
// page's idle time, they are what the first check would have built, and the checks after give the
// same answers; a check that comes before they're all built builds the rest itself, as before.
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
const build = () => new Collisions([cube(), cube(), cube(), cube(), cube(), cube()], [0, 0, 1, 1, 2, 2], new Set(), [at(0), at(0, 50), at(50), at(50, 50), at(100), at(100, 50)]);
const poses = [
  [at(0), at(0, 50), at(50), at(50, 50), at(100), at(100, 50)], // as built
  [at(0), at(0, 50), at(15), at(15, 50), at(100), at(100, 50)], // body 1 into body 0
  [at(0), at(0, 50), at(50), at(50, 50), at(65), at(65, 50)], // body 2 into body 1
  [at(0), at(0, 50), at(32), at(32, 50), at(100), at(100, 50)], // close, apart
];

describe('Collisions.prepare', () => {
  it('builds everything in one go given time, and the checks after answer as without it', () => {
    const plain = build();
    const ahead = build();
    expect(ahead.prepare(1000)).toBe(true);
    for (const p of poses) expect(ahead.check(p)).toEqual(plain.check(p));
  });

  it('builds in slices and says when it is done; a check part way through answers as without it', () => {
    const plain = build();
    const ahead = build();
    let slices = 0;
    while (!ahead.prepare(0)) {
      slices++;
      expect(ahead.check(poses[slices % poses.length])).toEqual(plain.check(poses[slices % poses.length]));
      if (slices > 10) break;
    }
    // A check builds only what its tests need: a group whose two bodies' boxes are apart in the world
    // has none built (see Collisions.check), so the slices may not be done yet; given time, they are.
    expect(ahead.prepare(1000)).toBe(true);
    expect(ahead.prepare(0)).toBe(true);
    for (const p of poses) expect(ahead.check(p)).toEqual(plain.check(p));
  });

  it("builds a given body's groups first, and still answers as without it", () => {
    const plain = build();
    const ahead = build();
    expect(ahead.prepare(0, 2)).toBe(false); // one group built: one of body 2's
    expect(ahead.check(poses[2])).toEqual(plain.check(poses[2]));
    while (!ahead.prepare(0, 2));
    for (const p of poses) expect(ahead.check(p)).toEqual(plain.check(p));
  });

  it('builds nothing while it waits for the pairs near at the start', () => {
    const waiting = new Collisions([cube(), cube()], [0, 1], new Set(), [at(0), at(50)], true);
    expect(waiting.prepare(1000)).toBe(false);
  });
});
