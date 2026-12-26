// The clear distances the collision test keeps (Collisions.keepDistances): two bodies, or two parts,
// found apart are passed over until they may have moved that far against each other. That must change
// no answer: here a test that keeps them and one that doesn't are asked the same, step by step, and the
// pair each stops at compared. (scripts/perf/clear-distance.ts does so over the sets' functions.)
import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { apartAtLeast, Collisions, connectedPairs, middleAndHalf, mostMoved, type PartMesh, plainTree } from '../src/collisions.ts';
import { neverStops } from '../src/mechanism.ts';

// Numbers from 0 to 1, the same each run.
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function cube(): PartMesh[] {
  const box = new BoxGeometry(20, 20, 20);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', box.getAttribute('position').clone());
  geometry.setIndex(box.getIndex()!.clone());
  return [{ geometry, matrix: new Matrix4() }];
}
const at = (x: number, y = 0) => new Matrix4().makeTranslation(x, y, 0);

describe('the most a box can have moved', () => {
  it('is no less than any of its points has', () => {
    const random = seeded(3);
    const placed = (most: number) => new Matrix4().compose(new Vector3(random(), random(), random()).multiplyScalar(most), new Quaternion().setFromEuler(new Euler(random() * 6, random() * 6, random() * 6)), new Vector3(1, 1, 1));
    for (let k = 0; k < 500; k++) {
      const box = new Box3(new Vector3(-random() * 40, -random() * 40, -random() * 40), new Vector3(random() * 40, random() * 40, random() * 40));
      const from = placed(100);
      const to = k % 2 ? placed(100) : from.clone().multiply(new Matrix4().makeRotationZ(random() * 0.1));
      const most = mostMoved(from.elements, to.elements, middleAndHalf(box), 0);
      for (let c = 0; c < 8; c++) {
        const corner = new Vector3(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z);
        expect(corner.clone().applyMatrix4(from).distanceTo(corner.applyMatrix4(to))).toBeLessThanOrEqual(most + 1e-9);
      }
    }
  });
});

describe('how far apart two shapes are at least', () => {
  it('is no more than how far apart they are, and more than nothing where they stand well apart', () => {
    const ball = (squares: number) => {
      const geometry = new BoxGeometry(20, 20, 20, squares, squares, squares);
      geometry.clearGroups();
      return new MeshBVH(geometry);
    };
    const [a, b] = [ball(6), ball(4)];
    const random = seeded(5);
    let found = 0;
    for (let k = 0; k < 300; k++) {
      const bToA = new Matrix4().makeRotationFromEuler(new Euler(random() * 6, random() * 6, random() * 6)).setPosition(random() * 80 - 40, random() * 80 - 40, random() * 80 - 40);
      const least = apartAtLeast(plainTree(a), plainTree(b), bToA.elements, 20);
      const nearest = a.closestPointToGeometry(b.geometry, bToA, {} as never, {} as never)!.distance;
      expect(least).toBeLessThanOrEqual(nearest + 1e-6);
      if (least > 0) found++;
      if (a.intersectsGeometry(b.geometry, bToA)) expect(least).toBe(0);
    }
    expect(found).toBeGreaterThan(100);
  });
});

describe('a collision test that keeps clear distances', () => {
  const pair = (boxes: Matrix4[], bodies: number[], obstacles?: Map<number, Matrix4>) => {
    const [kept, plain] = [0, 1].map(() => new Collisions(boxes.map(cube), bodies, new Set(), boxes, false, obstacles));
    plain.keepDistances = false;
    return { kept, plain };
  };

  it('works out how two bodies sit only once they may have met, and finds the same contact', () => {
    const { kept, plain } = pair([at(0), at(200)], [0, 1]);
    const looked: number[] = [];
    for (let x = 200; x >= 0; x -= 2) {
      const before = kept.placed;
      expect(kept.check([at(0), at(x)])).toEqual(plain.check([at(0), at(x)]));
      looked.push(kept.placed - before);
    }
    // 180 LDU apart at first: the way there in 101 steps of 2.
    expect(plain.placed).toBeGreaterThan(95);
    expect(looked.slice(0, 80).reduce((sum, n) => sum + n, 0)).toBeLessThan(8);
  });

  it('answers the same after a contact, and when backed out of it', () => {
    const { kept, plain } = pair([at(0), at(60), at(200)], [0, 1, 2]);
    for (const [x, y] of [[60, 200], [15, 200], [15, 80], [60, 80], [60, 75], [15, 75], [62, 78], [200, 215], [60, 200], [200, 60], [201, 15], [500, 0]]) {
      const now = [at(0), at(x), at(y)];
      expect(kept.check(now)).toEqual(plain.check(now));
    }
  });

  it('uses nothing up as the whole model goes along, but knows an obstacle that stays behind', () => {
    const built = [at(0), at(100), at(400)];
    const { kept, plain } = pair(built, [0, 1, 0], new Map([[2, built[2]]]));
    for (let x = 0; x <= 400; x += 5) {
      const now = [at(x), at(100 + x), at(400 + x)];
      expect(kept.check(now)).toEqual(plain.check(now));
    }
    expect(plain.check([at(300), at(395), at(700)])).toEqual([1, 2]);
  });
});

// The parts' shapes come from the models as packed (packed/), which the repository holds.
describe.each(['952-Tractor', '956-Auto Chassis', '8054-Universal Motor Set', '8862-Backhoe'])('on the %s, a collision test that keeps clear distances', (name) => {
  const file = `models/${name}.mpd`;
  const both = async () => {
    const { mech, kin, parts, text } = await loadModel(file, false);
    const shapes = await partShapes(file, text, parts);
    const built = parts.map((p) => p.matrix);
    const connected = connectedPairs(mech);
    const [kept, plain] = [0, 1].map(() => {
      const c = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected, built);
      c.ignored = neverStops(mech);
      return c;
    });
    plain.keepDistances = false;
    const placed = (poses: Matrix4[]) => parts.map((p, i) => poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const seen = { asked: 0, stops: 0, other: [] as string[] };
    const ask = (poses: Matrix4[]) => {
      const now = placed(poses);
      const [a, b] = [kept.check(now), plain.check(now)];
      seen.asked++;
      if (b) seen.stops++;
      if (JSON.stringify(a) !== JSON.stringify(b)) seen.other.push(`${seen.asked}: ${a} where ${b}`);
      return b;
    };
    return { mech, kin, kept, plain, seen, ask };
  };

  it('stops each joint, turned as far as it goes, at the same step and the same pair', async () => {
    const { mech, kin, kept, plain, seen, ask } = await both();
    const start = kin.snapshot();
    const joints = mech.joints.map((_, j) => j).filter((j) => mech.joints[j].kind === 'revolute').slice(0, 8);
    for (const joint of joints) {
      for (const way of [1, -1]) {
        for (let k = 0; k < 15; k++) if (Math.abs(kin.turnJoint(joint, way * 0.105, () => ask(kin.poses) === null)) < 0.1) break;
        kin.restore(start);
      }
    }
    expect(seen.other).toEqual([]);
    expect(seen.asked).toBeGreaterThan(100);
    expect(kept.placed).toBeLessThan(plain.placed / 2);
  });

  it('finds the same pairs with its bodies shaken every way, through each other and back', async () => {
    const { mech, seen, ask } = await both();
    const random = seeded(11);
    const poses = mech.bodies.map(() => new Matrix4());
    for (let k = 0; k < 400; k++) {
      // Most of the time a small move of a few bodies, now and then a long one, or back as built.
      for (let c = 0; c < 3; c++) {
        const body = Math.floor(random() * poses.length);
        const far = random() < 0.1 ? 60 : 1.5;
        const by = new Matrix4().makeRotationFromEuler(new Euler((random() - 0.5) * far * 0.02, (random() - 0.5) * far * 0.02, (random() - 0.5) * far * 0.02)).setPosition((random() - 0.5) * far, (random() - 0.5) * far, (random() - 0.5) * far);
        poses[body] = random() < 0.3 ? new Matrix4() : by.multiply(poses[body]);
      }
      if (k % 50 === 49) poses.forEach((_, b) => (poses[b] = new Matrix4()));
      ask(poses);
    }
    expect(seen.other).toEqual([]);
    expect(seen.stops).toBeGreaterThan(20);
    expect(seen.stops).toBeLessThan(seen.asked);
  });
});
