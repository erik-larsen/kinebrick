// The collision test's change counters (Collisions.check, the orchestrator's order of 2026-12-09):
// a group whose two compared parts haven't moved since it was found clear is passed over with no
// matrix work. Every answer must be the one a collision test with no history gives: the same pair,
// or none, at each placement of a sequence that moves bodies, leaves them, moves them back, moves
// two together, and meets and leaves an overlap.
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
const turned = (x: number, y: number, angle: number) => new Matrix4().makeTranslation(x, y, 0).multiply(new Matrix4().makeRotationZ(angle));

// Eight cubes on four bodies, two on each, apart as built.
const built = [at(0), at(0, 50), at(50), at(50, 50), at(100), at(100, 50), at(150), at(150, 50)];
const make = () => new Collisions(Array.from({ length: 8 }, cube), [0, 0, 1, 1, 2, 2, 3, 3], new Set(), built);
const moveBody = (poses: Matrix4[], body: number, m: Matrix4) => poses.map((p, i) => (Math.floor(i / 2) === body ? m.clone().multiply(built[i]) : p));

const sequence: Matrix4[][] = [];
let now = built.map((m) => m.clone());
const push = (p: Matrix4[]) => {
  now = p;
  sequence.push(p.map((m) => m.clone()));
};
push(now); // as built
push(now); // nothing moved
push(moveBody(now, 1, at(-20))); // body 1 closer to body 0, clear
push(moveBody(now, 1, at(-40))); // body 1 into body 0
push(now); // still in it
push(moveBody(now, 1, at(0))); // body 1 back where it was built
push(moveBody(now, 2, turned(0, 0, 0.3))); // body 2 turned, clear
push(moveBody(moveBody(now, 2, at(30)), 3, at(30))); // bodies 2 and 3 moved together
push(moveBody(now, 3, at(-45))); // body 3 into body 2
push(moveBody(now, 3, at(30))); // and out again
push(now); // nothing moved

describe('Collisions.check with change counters', () => {
  it('answers at each placement as a collision test with no history does', () => {
    const kept = make();
    const answers = sequence.map((p) => {
      const got = kept.check(p);
      expect(got).toEqual(make().check(p));
      return got;
    });
    // The sequence meets an overlap and leaves it, so both answers are tested.
    expect(answers.some((a) => a !== null)).toBe(true);
    expect(answers.some((a) => a === null)).toBe(true);
  });

  it('answers the same whether the placements are new objects or the same ones changed in place', () => {
    const kept = make();
    const reused = built.map((m) => m.clone());
    for (const p of sequence) {
      p.forEach((m, i) => reused[i].copy(m));
      expect(kept.check(reused)).toEqual(make().check(p));
    }
  });
});
