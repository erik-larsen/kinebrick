import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, Group, LineSegments, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BentShape, cut } from '../src/bentShapes.ts';
import { libraryConnections } from '../src/connections.ts';
import { Hoses } from '../src/hoses.ts';
import { parseModel, pathCurve, type PlacedPart, type PlacedPath } from '../src/ldr.ts';
import { carrierCylinders } from '../src/shapeCarrier.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const at = (name: string, z: number): PlacedPart => ({ name, color: 16, matrix: new Matrix4().makeTranslation(0, 0, z) });
const path = (skin = 'ldcflexaxleenda.dat') => ({ looped: false, skin, points: [0, 80].map((z) => ({ circle: false, center: new Vector3(0, 0, z), axis: new Vector3(1, 0, 0), radius: 0, turn: 1 })) }) as PlacedPath;
const curve = Array.from({ length: 9 }, (_, k) => new Vector3(0, 0, 10 * k));

// A square axle, 4 LDU across, along z from one beam with a hole to another 80 LDU away: drawn as a straight
// run is, with four faces as long as it is, their edges, and a conditional edge. Its corners are given
// as seen from `placed`, where its submodel is.
function axle(placed = new Matrix4()): Group {
  const ring = [[2, 2], [-2, 2], [-2, -2], [2, -2]];
  const [corners, normals, edges]: number[][] = [[], [], []];
  ring.forEach(([x, y], k) => {
    const [u, v] = ring[(k + 1) % 4];
    corners.push(x, y, 0, u, v, 0, u, v, 80, x, y, 0, u, v, 80, x, y, 80);
    for (let n = 0; n < 6; n++) normals.push((x + u) / 4, (y + v) / 4, 0);
    edges.push(x, y, 0, x, y, 80);
  });
  const back = placed.clone().invert();
  const attribute = (list: number[]) => new BufferAttribute(new Float32Array(list), 3).applyMatrix4(back);
  const faces = new BufferGeometry().setAttribute('position', attribute(corners));
  faces.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3).applyNormalMatrix(new Mesh().normalMatrix.getNormalMatrix(back)));
  const lines = new BufferGeometry().setAttribute('position', attribute(edges));
  const seen = new BufferGeometry().setAttribute('position', attribute([2, 2, 0, 2, 2, 80]));
  seen.setAttribute('control0', attribute([-2, 2, 0, -2, 2, 0])).setAttribute('control1', attribute([2, -2, 0, 2, -2, 0]));
  const material = new MeshBasicMaterial();
  const shape = new Group().add(new Mesh(faces, material), new LineSegments(lines, material), new LineSegments(seen, material));
  placed.decompose(shape.position, shape.quaternion, shape.scale);
  shape.updateMatrix();
  return shape;
}

// The axle between its beams, the second of which moves by `by`, and all by `all`.
function set(placed = new Matrix4(), skin?: string) {
  const parts = [at('32316.dat', 0), at('32316.dat', 80)];
  const hoses = new Hoses(parts, carrierCylinders(parts, table), new Set(), [{ path: path(skin), curve, nearPart: 0 }]);
  hoses.read([0, 1]);
  const shape = axle(placed);
  let bent: BentShape | null = null;
  const calls = { bent: 0, placed: 0 };
  const show = (by: Matrix4, all = new Matrix4()) =>
    hoses.show((i) => all.clone().multiply(i ? by : new Matrix4()).multiply(parts[i].matrix), () => {}, (_, place, frames, hose) => {
      bent ??= new BentShape(shape, placed, hose.line);
      if (frames) (calls.bent++, bent.bend(frames));
      calls.placed++;
      bent.place(place);
    });
  const drawn = (k: number, name = 'position') => {
    const geometry = (bent!.object.children[k] as Mesh).geometry;
    const list = geometry.getAttribute(name);
    return Array.from({ length: geometry.index?.count ?? list.count }, (_, i) => new Vector3().fromBufferAttribute(list, geometry.index?.getX(i) ?? i));
  };
  return { hoses, shape, show, drawn, calls, bent: () => bent! };
}
const turned = new Matrix4().makeRotationX(0.4).setPosition(0, 25, 70).multiply(new Matrix4().makeTranslation(0, 0, -80));

describe('a hose drawn as one shape bends between the parts that hold its ends (bentShapes.ts)', () => {
  it('is left as loaded while its ends stand as built, and again once they do', () => {
    const { hoses, shape, show, calls } = set();
    const as = JSON.stringify((shape.children[0] as Mesh).geometry);
    show(new Matrix4(), new Matrix4().makeRotationY(0.4).setPosition(100, 20, -30));
    expect([hoses.bentShapes.size, calls.placed]).toEqual([0, 0]);
    show(turned);
    expect([...hoses.bentShapes]).toEqual([0]);
    show(new Matrix4());
    expect(hoses.bentShapes.size).toBe(0);
    expect(JSON.stringify((shape.children[0] as Mesh).geometry)).toBe(as);
  });

  it('has each end where its beam has it', () => {
    const { show, drawn } = set();
    show(turned);
    const corners = drawn(0);
    for (const [x, y] of [[2, 2], [-2, 2], [-2, -2], [2, -2]]) for (const end of [new Vector3(x, y, 0), new Vector3(x, y, 80).applyMatrix4(turned)]) expect(Math.min(...corners.map((c) => c.distanceTo(end)))).toBeLessThan(1e-4);
  });

  it('bends where it was drawn with one long face, and stays closed and as thick', () => {
    const { show, drawn, bent } = set();
    show(turned);
    const corners = drawn(0);
    // Each edge along a face is another face's too, but for those at its two open ends.
    const edges = new Map<string, number>();
    const name = (p: Vector3) => p.toArray().map((x) => x.toFixed(3)).join();
    corners.forEach((p, i) => {
      const key = [name(p), name(corners[i % 3 === 2 ? i - 2 : i + 1])].sort().join(' ');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    });
    expect([...edges.values()].filter((n) => n !== 2)).toEqual(Array(8).fill(1));
    expect(bent().stretch()).toBeLessThan(1.5);
    // Its four edges, one after another, each cut at the same places: the first and the third are 4 √2 apart.
    const lines = drawn(1);
    const one = lines.length / 4;
    expect(one).toBeGreaterThanOrEqual(2 * 48);
    for (let i = 0; i < one; i++) expect(Math.abs(lines[i].distanceTo(lines[i + 2 * one]) - 4 * Math.SQRT2)).toBeLessThan(0.05);
  });

  it.each([['as it is', new Matrix4().makeTranslation(5, -3, 8)], ['mirrored', new Matrix4().makeScale(-1, 1, 1).setPosition(5, -3, 8)]])('has its faces turned outwards, its submodel placed %s', (_, placed) => {
    const { shape, show, drawn } = set(placed);
    show(turned);
    // Which way round a face's corners go, seen from where it faces: 1 or -1. (three turns that about for
    // a shape placed mirrored, and the copy is not placed so.)
    const rounds = (corners: Vector3[], normals: Vector3[]) =>
      new Set(
        corners.flatMap((a, i) => {
          if (i % 3) return [];
          const way = corners[i + 1].clone().sub(a).cross(corners[i + 2].clone().sub(a)).normalize();
          expect(Math.abs(way.dot(normals[i]))).toBeGreaterThan(0.95);
          return [Math.sign(way.dot(normals[i]))];
        }),
      );
    const { position, normal } = (shape.children[0] as Mesh).geometry.attributes;
    const listed = (list: typeof position) => Array.from({ length: list.count }, (_, i) => new Vector3().fromBufferAttribute(list, i));
    const as = rounds(listed(position), listed(normal));
    expect(as.size).toBe(1);
    expect(rounds(drawn(0), drawn(0, 'normal'))).toEqual(as);
  });

  it('keeps a conditional edge with its control points and its direction', () => {
    const { show, drawn } = set();
    show(turned);
    const [edge, direction, control] = [drawn(2), drawn(2, 'direction'), drawn(2, 'control0')];
    for (let i = 0; i < edge.length; i += 2) {
      for (const k of [i, i + 1]) expect(direction[k].distanceTo(edge[i + 1].clone().sub(edge[i]))).toBeLessThan(1e-4);
      expect(control[i].distanceTo(control[i + 1])).toBeLessThan(1e-4);
    }
  });

  it('is not worked out again where its ends have not moved against each other', () => {
    const { show, calls } = set();
    show(turned);
    show(turned);
    expect(calls).toEqual({ bent: 1, placed: 1 });
    show(turned, new Matrix4().makeTranslation(0, 0, 50));
    expect(calls).toEqual({ bent: 1, placed: 2 });
  });

  it('leaves a rope as it was', () => {
    expect(set(undefined, 'ldclqropeseg.dat').hoses.hoses).toEqual([]);
  });

  // The 42079's cabin axles: the file's path goes 10 LDU back on itself near its end.
  it('takes no notice of a fold in its path', () => {
    const parts = [at('32316.dat', 0), at('32316.dat', 80)];
    const folded = [...curve, new Vector3(0, 0, 72), new Vector3(0, 0, 78)];
    const [hose] = new Hoses(parts, carrierCylinders(parts, table), new Set(), [{ path: path(), curve: folded, nearPart: 0 }]).hoses;
    expect(hose.length).toBeCloseTo(80, 0);
    expect(hose.least).toBe(20.5);
  });

  it('cuts a face where it passes from one stretch of the line to the next', () => {
    const corner = (along: number, x: number) => ({ along, e: [x, 0, along] });
    const pieces = cut([corner(0.5, 0), corner(2.5, 0), corner(2.5, 4)]);
    for (const piece of pieces) {
      expect(piece.length).toBe(3);
      const alongs = piece.map((c) => c.along);
      expect(Math.floor(Math.min(...alongs) + 1e-9) + 1).toBeGreaterThanOrEqual(Math.max(...alongs) - 1e-9);
    }
    const area = pieces.reduce((sum, [a, b, c]) => sum + Math.abs((b.e[0] - a.e[0]) * (c.e[2] - a.e[2]) - (c.e[0] - a.e[0]) * (b.e[2] - a.e[2])) / 2, 0);
    expect(area).toBeCloseTo(4, 9);
  });
});

describe("a path's own curve (pathCurve)", () => {
  const point = (x: number, y: number, z: number, before: number, after: number) => `0 !LDCAD PATH_POINT [type=bezier] [posOri=${x} ${y} ${z} 1 0 0 0 1 0 0 0 1] [prevCPDist=${before}] [nextCPDist=${after}] [cirR=20]`;
  it('leaves each point along its y, upwards, as far as the point says', () => {
    const line = pathCurve([point(0, 0, 0, 25, 30), point(40, -60, 0, 30, 25)]);
    expect(line[0].toArray()).toEqual([0, 0, 0]);
    expect(line[line.length - 1].toArray()).toEqual([40, -60, 0]);
    expect(line[line.length / 2 - 0.5].distanceTo(new Vector3(20, -30, 0))).toBeLessThan(1e-9);
    expect(line[1].y).toBeLessThan(-3);
    expect(Math.abs(line[1].x)).toBeLessThan(0.3);
  });
  it('is nothing for a path round circles', () => {
    expect(pathCurve([point(0, 0, 0, 1, 1), point(0, 9, 0, 1, 1).replace('bezier', 'circle')])).toEqual([]);
  });
  it('comes with the shape, where its submodel is placed', () => {
    const { shapes } = parseModel(['0 FILE main.ldr', '1 16 100 0 0 1 0 0 0 1 0 0 0 1 hose.ldr', '0 FILE hose.ldr', '0 !LDCAD CONTENT [type=path] [looped=false]', point(0, 0, 0, 1, 1), point(0, -40, 0, 1, 1), '3 16 0 0 0 1 0 0 0 1 0'].join('\n'));
    expect(shapes[0].curve![0].toArray()).toEqual([100, 0, 0]);
  });
});
