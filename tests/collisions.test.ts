import { existsSync, readFileSync } from 'node:fs';
import { BoxGeometry, BufferGeometry, Matrix4, PlaneGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Box3, Vector3 } from 'three';
import { Collisions, INSET, inOnePlane, LAYOUT_INSET, LAYOUT_NEAR, libraryDistanceToBox, libraryIntersects, meetingPairs, NEAR, pairNumber, PartMesh, shapesNear } from '../src/collisions.ts';
import { ExtendedTriangle, MeshBVH, OrientedBox } from 'three-mesh-bvh';
import { partShapes } from '../scripts/part-shapes.ts';

// A 20 LDU cube, as a part with one mesh.
function cube(): PartMesh[] {
  const box = new BoxGeometry(20, 20, 20);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', box.getAttribute('position').clone());
  geometry.setIndex(box.getIndex()!.clone());
  return [{ geometry, matrix: new Matrix4() }];
}

const at = (x: number) => new Matrix4().makeTranslation(x, 0, 0);

describe('collisions', () => {
  it('shares one shape and one tree between parts given one list, shrinks it once, and still finds them meeting', () => {
    const shared = cube();
    const size = () => {
      shared[0].geometry.computeBoundingBox();
      return shared[0].geometry.boundingBox!.max.x;
    };
    const c = new Collisions([shared, shared], [0, 1], new Set(), [at(0), at(50)]);
    const [a, b] = c.shapeBoxes();
    expect(a).toBe(b);
    const tree = shared[0].geometry.boundsTree;
    expect(tree).toBeDefined();
    const shrunkOnce = size();
    expect(shrunkOnce).toBeCloseTo(10 - 0.25, 6);
    expect(c.check([at(0), at(30)])).toBeNull();
    expect(c.check([at(0), at(15)])).toEqual([0, 1]);
    // A second Collisions given the same list neither shrinks it again nor builds another tree.
    const again = new Collisions([shared, shared], [0, 1], new Set(), [at(0), at(50)]);
    expect(size()).toBe(shrunkOnce);
    expect(shared[0].geometry.boundsTree).toBe(tree);
    expect(again.check([at(0), at(15)])).toEqual([0, 1]);
  });

  it('on a layout, remembers how near two parts were for the last placements, and tests a pair again only where it is compared otherwise', () => {
    // Halfway between a model's near distance and a layout's, between the shapes as each pulls them in.
    const gap = (NEAR - 2 * INSET + LAYOUT_NEAR - 2 * LAYOUT_INSET) / 2;
    const [one, other] = [[at(0), at(20 + gap)], [at(0), at(20 + gap + 0.1)]];
    const c = new Collisions([cube(), cube()], [0, 1], new Set(), one, false, undefined, INSET, NEAR, () => true);
    const tests = vi.spyOn(MeshBVH.prototype, 'closestPointToGeometry');
    const watched = (loose: boolean, matrices: Matrix4[]) => {
      tests.mockClear();
      c.setLoose(() => loose);
      c.watch([0, 1], new Set(), matrices);
      return [c.watchedPairs, tests.mock.calls.length];
    };
    expect(watched(true, one)).toEqual([0, 0]);
    expect(watched(true, other)).toEqual([0, 1]);
    expect(watched(true, one)).toEqual([0, 0]);
    expect(watched(true, other)).toEqual([0, 0]);
    // Compared as a model's, the two are apart: not taken from what was found by the layout's distance.
    expect(watched(false, one)[0]).toBe(1);
    expect(watched(true, one)).toEqual([0, 0]);
    tests.mockRestore();
  });

  it('lets apart parts move freely, and catches them when they start to overlap', () => {
    const c = new Collisions([cube(), cube()], [0, 1], new Set(), [at(0), at(50)]);
    expect(c.watchedPairs).toBe(1);
    expect(c.check([at(0), at(30)])).toBeNull(); // 10 LDU gap
    expect(c.check([at(0), at(15)])).toEqual([0, 1]); // overlapping by 5
  });

  it("doesn't watch parts on the same body, connected parts, or parts touching at the start", () => {
    const sameBody = new Collisions([cube(), cube()], [0, 0], new Set(), [at(0), at(50)]);
    const connected = new Collisions([cube(), cube()], [0, 1], new Set(['0,1']), [at(0), at(50)]);
    const touching = new Collisions([cube(), cube()], [0, 1], new Set(), [at(0), at(15)]);
    for (const c of [sameBody, connected, touching]) {
      expect(c.watchedPairs).toBe(0);
      expect(c.check([at(0), at(5)])).toBeNull();
    }
  });

  it('waits, when asked to, for the pairs near at the start, found elsewhere, and then watches as it would have', () => {
    const placed = [at(0), at(15), at(50)];
    const now = new Collisions([cube(), cube(), cube()], [0, 1, 2], new Set(), placed);
    const later = new Collisions([cube(), cube(), cube()], [0, 1, 2], new Set(), placed, true);
    expect(later.watchedPairs).toBe(0);
    expect(later.check([at(0), at(15), at(5)])).toBeNull(); // no collision stop while it waits
    const tested = later.candidates([0, 1, 2], new Set(), placed);
    later.setNear(tested, new Set(tested.filter(([a, b]) => later.nearNow(a, b, placed)).map(([a, b]) => pairNumber(a, b, 3))), placed);
    expect(later.watchedPairs).toBe(now.watchedPairs);
    expect(later.check([at(0), at(15), at(30)])).toEqual(now.check([at(0), at(15), at(30)]));
  });

  it('finds the pairs whose boxes meet by sorting them, the same as trying every pair', () => {
    const boxes = Array.from({ length: 40 }, (_, i) => new Box3(new Vector3(0, 0, 0), new Vector3(10 + (i % 7), 10, 10)));
    const placed = boxes.map((_, i) => at(((i * 37) % 23) * 6));
    const every: string[] = [];
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) if (boxes[a].clone().applyMatrix4(placed[a]).expandByScalar(1).intersectsBox(boxes[b].clone().applyMatrix4(placed[b]))) every.push(`${a},${b}`);
    const sorted = meetingPairs(boxes, placed, () => true).map(([a, b]) => `${a},${b}`);
    expect(sorted.sort()).toEqual(every.sort());
  });

  it('never traps a model moved into overlap before the near pairs were known: that pose is its start', () => {
    const placed = [at(0), at(50)];
    const later = new Collisions([cube(), cube()], [0, 1], new Set(), placed, true);
    const dragged = [at(0), at(10)]; // a drag ran the second cube into the first meanwhile
    const tested = later.candidates([0, 1], new Set(), placed);
    later.setNear(tested, new Set(), placed, dragged);
    expect(later.check(dragged)).toBeNull(); // not stuck where it is
    expect(later.check([at(0), at(40)])).toBeNull(); // and free to come back out
  });

  it('tests each part against its own ground: a part of a model standing lower is not stopped by a higher model\'s floor', () => {
    // Two cubes side by side at y 0 (LDraw's y points down). Cube 0's model stands on a ground at
    // y 100, cube 1's at y 20, as the 42055's excavator and its mine truck stand at different heights.
    const built = [at(0), at(50)];
    const c = new Collisions([cube(), cube()], [0, 1], new Set(), built);
    const own = (i: number) => (i === 0 ? 100 : 20);
    const down = (x: number, y: number) => new Matrix4().makeTranslation(x, y, 0);
    expect(c.belowGround(built, own, built)).toBeNull();
    // Cube 1 let down 15 LDU: through its own ground, though far above the other's.
    expect(c.belowGround([at(0), down(50, 15)], own, built)).toEqual([1, 1]);
    expect(c.belowGround([at(0), down(50, 15)], () => 100, built)).toBeNull();
    // Cube 0 let down as far: still above its own ground.
    expect(c.belowGround([down(0, 15), at(50)], own, built)).toBeNull();
    // A part with no ground is not tested.
    expect(c.belowGround([at(0), down(50, 15)], (i) => (i === 1 ? null : 100), built)).toBeNull();
  });
});

// A model's shapes for the check (scripts/part-shapes.ts): every copy of a part in one colour
// shares one list of meshes.
describe('part shapes', () => {
  it.skipIf(!existsSync('ldraw/LDConfig.ldr') && !existsSync('packed/8020-Building Set.mpd'))('gives the copies of one part in one colour one list', async () => {
    const shapes = await partShapes('models/8020-Building Set.mpd');
    const byName = new Map<string, PartMesh[][]>();
    for (const s of shapes) byName.set(s.name, [...(byName.get(s.name) ?? []), s.shape]);
    const repeated = [...byName.values()].filter((lists) => lists.length > 1);
    expect(repeated.length).toBeGreaterThan(0);
    expect(repeated.some((lists) => lists.every((l) => l === lists[0]))).toBe(true);
  });
});

// Two triangles in one plane don't cross (see inOnePlane in src/collisions.ts, decision 246).
describe('triangles in one plane', () => {
  const triangle = (corners: number[][]) => {
    const t = new ExtendedTriangle(...(corners.map((c) => new Vector3(...c)) as [Vector3, Vector3, Vector3]));
    t.needsUpdate = true;
    return t;
  };
  it('are apart where they are apart in the plane, though the library says they meet', () => {
    // A face of the 42075's crankshaft and one of its engine, as placed where its function 2 stopped:
    // in one plane to a few 1e-15, 11 LDU apart in it.
    const a = triangle([
      [8.73792308989778, -149.61844993105532, -217.21986073697832],
      [8.389246805136983, -151.76933277196272, -217.40773905741935],
      [-1.306561427787277, -150.20946200688533, -217.2714852857705],
    ]);
    const b = triangle([
      [19.612734648917872, -148.20432254617407, -217.096337561793],
      [20.4457195004669, -144.94431186840706, -216.81157759295144],
      [22.211538427732997, -157.39494999992942, -217.89913333335747],
    ]);
    expect(libraryIntersects.call(a, b)).toBe(true);
    expect(inOnePlane(a, b)).toBe(true);
    expect(a.intersectsTriangle(b)).toBe(false);
    expect(a.distanceToTriangle(b)).toBeGreaterThan(10);
  });

  it('touch, and do not cross, where they lie on each other', () => {
    const a = triangle([[0, 0, 0], [10, 0, 0], [0, 10, 0]]);
    const b = triangle([[2, 2, 0], [12, 2, 0], [2, 12, 0]]);
    expect(inOnePlane(a, b)).toBe(true);
    expect(a.intersectsTriangle(b)).toBe(false);
  });

  it('still cross where they cross', () => {
    const a = triangle([[0, 0, 0], [10, 0, 0], [0, 10, 0]]);
    const b = triangle([[2, 2, -5], [2, 2, 5], [8, 1, 0]]);
    expect(inOnePlane(a, b)).toBe(false);
    expect(a.intersectsTriangle(b)).toBe(true);
    // Nearly in one plane but tilted far beyond rounding: they cross.
    const c = triangle([[1, 1, -1e-6], [9, 1, 1e-6], [1, 9, 0]]);
    expect(inOnePlane(a, c)).toBe(false);
    expect(a.intersectsTriangle(c)).toBe(true);
  });
});

// The library's distance between two boxes, mended (see libraryDistanceToBox in src/collisions.ts).
describe('the distance between a turned box and a box along the axes', () => {
  // A 20 LDU cube, turned by `turn` and put at x, y, z.
  const turned = (turn: Matrix4, x: number, y: number, z: number) => {
    const box = new OrientedBox(new Vector3(-10, -10, -10), new Vector3(10, 10, 10));
    box.matrix.makeTranslation(x, y, z).multiply(turn);
    box.needsUpdate = true;
    return box;
  };

  it('is right between two edges, where the library says they are further apart', () => {
    // The cube, turned 45 degrees about y, points an edge at the face of the other box that looks
    // along z at 10: the edge is at 30 less half the cube's diagonal.
    const cube = turned(new Matrix4().makeRotationY(Math.PI / 4), 20, 0, 30);
    const slab = new Box3(new Vector3(0, 0, 0), new Vector3(30, 2, 10));
    expect(cube.distanceToBox(slab)).toBeCloseTo(20 - 10 * Math.SQRT2, 9);
    expect(libraryDistanceToBox.call(cube, slab)).toBeGreaterThan(9.9);
  });

  it('is never more than the distance between the nearest points of the two', () => {
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const own = new Box3(new Vector3(-10, -10, -10), new Vector3(10, 10, 10));
    let library = 0;
    for (let k = 0; k < 300; k++) {
      const turn = new Matrix4().makeRotationX(random() * 6).multiply(new Matrix4().makeRotationY(random() * 6));
      const cube = turned(turn, random() * 60 - 30, random() * 60 - 30, random() * 60 - 30);
      // The third side none, as a box round one flat face has.
      const box = new Box3(new Vector3(), new Vector3(1 + random() * 30, 1 + random() * 30, k % 3 ? 1 + random() * 30 : 0));
      // The nearest points, found by going from one box to the other and back.
      const back = cube.matrix.clone().invert();
      const onBox = box.getCenter(new Vector3());
      const onCube = new Vector3();
      for (let i = 0; i < 500; i++) {
        own.clampPoint(onCube.copy(onBox).applyMatrix4(back), onCube).applyMatrix4(cube.matrix);
        box.clampPoint(onCube, onBox);
      }
      const apart = onCube.distanceTo(onBox) + 1e-9;
      expect(cube.distanceToBox(box)).toBeLessThanOrEqual(apart);
      if (libraryDistanceToBox.call(cube, box) > apart) library++;
    }
    expect(library).toBeGreaterThan(0);
  });

  it('is mended for the version installed only', () => {
    const { version } = JSON.parse(readFileSync('node_modules/three-mesh-bvh/package.json', 'utf-8')) as { version: string };
    const [major, minor] = version.split('.').map(Number);
    expect(major > 0 || minor >= 10, `three-mesh-bvh ${version} is installed, and the library has its distanceToBox right in 0.10.1: check that, then take our own out of src/collisions.ts (libraryDistanceToBox) with these tests`).toBe(false);
  });
});

// Whether two parts are near is a yes or a no: the search need not find how near.
describe('whether two shapes are near', () => {
  // A 20 LDU cube, each face in 12 by 12 squares.
  const fine = () => {
    const geometry = new BoxGeometry(20, 20, 20, 12, 12, 12);
    return { meshes: [{ geometry, bvh: (geometry.boundsTree = new MeshBVH(geometry)), matrix: new Matrix4() }] };
  };
  // The answer for two cubes `gap` apart along x, and how many pairs of triangles were measured.
  const asked = (gap: number, y = 0) => {
    const measure = ExtendedTriangle.prototype.distanceToTriangle;
    let measured = 0;
    ExtendedTriangle.prototype.distanceToTriangle = function (this: ExtendedTriangle, ...args: Parameters<typeof measure>) {
      measured++;
      return measure.apply(this, args);
    } as typeof measure;
    try {
      return { near: shapesNear(fine(), fine(), new Matrix4().makeTranslation(20 + gap, y, 0)), measured };
    } finally {
      ExtendedTriangle.prototype.distanceToTriangle = measure;
    }
  };

  it('stops at the first two triangles nearer than the limit', () => {
    // The faces stand 0.9 LDU apart all over: any two triangles facing each other settle it.
    const { near, measured } = asked(NEAR * 0.9, 0.7);
    expect(near).toBe(true);
    expect(measured).toBeLessThan(200);
  });

  // The library, asked of a mesh whose tree is one box, measures the other mesh's boxes from the
  // box of whatever was asked before (see shapesNear).
  it('says the same whatever was asked before, also of a mesh with one box', () => {
    const plate = () => {
      const geometry = new PlaneGeometry(20, 20); // two triangles, looking along z
      return { meshes: [{ geometry, bvh: (geometry.boundsTree = new MeshBVH(geometry)), matrix: new Matrix4() }] };
    };
    const above = (z: number) => new Matrix4().makeTranslation(3, 2, z);
    const [a, b] = [plate(), fine()];
    const library = () => a.meshes[0].bvh.closestPointToGeometry(b.meshes[0].geometry, above(10 + NEAR / 2), {} as never, {} as never, 0, NEAR);
    // Another question first, whose last box lies far from the two.
    const far = new Matrix4().makeTranslation(20 + NEAR / 2, 0, 0);
    const other = () => {
      const [c, d] = [fine(), fine()];
      for (const s of [c, d]) s.meshes[0].geometry.translate(500, 0, 0);
      for (const s of [c, d]) s.meshes[0].geometry.boundsTree = s.meshes[0].bvh = new MeshBVH(s.meshes[0].geometry);
      expect(shapesNear(c, d, far)).toBe(true);
    };
    other();
    expect(library(), 'the library has this right now: check that, then take the turn out of shapesNear').toBe(null);
    for (const [x, y, to] of [[a, b, above(10 + NEAR / 2)], [b, a, above(10 + NEAR / 2).invert()], [plate(), plate(), above(NEAR / 2)]] as const) {
      other();
      expect(shapesNear(x, y, to)).toBe(true);
    }
    other();
    expect(shapesNear(a, b, above(10 + NEAR * 2))).toBe(false);
  });

  it('says yes up to the limit and no past it', () => {
    expect(asked(NEAR * 0.5, 3).near).toBe(true);
    expect(asked(NEAR * 0.999, 3).near).toBe(true);
    expect(asked(NEAR * 1.001, 3).near).toBe(false);
    expect(asked(NEAR * 3, 3).near).toBe(false);
  });
});
