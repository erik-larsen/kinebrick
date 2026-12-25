// A hose, cable or flexible axle that a CAD program draws as one shape (the 42056's flexible axles), bent
// with the parts that hold its ends (see hoses.ts, which finds it and says how its line runs). The shape
// as loaded is never changed: while its ends stand as built it is the one drawn, and else a copy of it
// is, whose points are placed afresh each time the line changes.
//
// Each point of the shape lies between two points of the hose's line, and goes where they take it:
// between where the one and where the other would, by how far it is from each. A face or an edge longer
// than a stretch of the line (a straight run is drawn with a few long ones) is cut at the line's points
// first, or it would stay straight. Faces and edges share most of their corners, and each point is
// placed once: a ribbed hose has 100,000 corners and more, at a sixth as many points.

import { BufferAttribute, BufferGeometry, DynamicDrawUsage, LineSegments, Matrix3, Matrix4, Mesh, Object3D, Vector3 } from 'three';
import { alongLine, STRETCHES } from './hoses.ts';

const STEPS = 2 ** 17 - 1; // points nearer to each other than the shape's size by this are one point
const WAY_STEPS = 250; // and ways the surface faces, one way, by each of their numbers times this

// A corner while a face or an edge is cut: how far along the line it lies, then its numbers (its place,
// and what else it has).
type Corner = { along: number; e: number[] };
const part = (a: Corner, b: Corner, along: number): Corner => {
  const t = (along - a.along) / (b.along - a.along);
  return { along, e: a.e.map((x, k) => x + t * (b.e[k] - x)) };
};

// A face's or an edge's corners on one side of a point of the line.
function sideOf(corners: Corner[], along: number, beyond: boolean): Corner[] {
  // (An edge is not closed: its last corner does not lead back to its first.)
  const last = corners.length === 2 ? 1 : corners.length;
  const out: Corner[] = [];
  corners.forEach((a, k) => {
    const b = corners[(k + 1) % corners.length];
    if (beyond ? a.along >= along : a.along <= along) out.push(a);
    if (k < last && (a.along - along) * (b.along - along) < 0) out.push(part(a, b, along));
  });
  return out;
}

// The faces or edges that a face or an edge is cut into, each within a stretch of the line.
export function cut(corners: Corner[]): Corner[][] {
  const [from, to] = [Math.min(...corners.map((c) => c.along)), Math.max(...corners.map((c) => c.along))];
  const out: Corner[][] = [];
  let rest = corners;
  for (let k = Math.floor(from) + 1; k < to; k++) {
    out.push(sideOf(rest, k, false));
    rest = sideOf(rest, k, true);
  }
  out.push(rest);
  // What is left of a face may have four corners or five: as faces of three.
  return out.flatMap((c) => (c.length <= 3 ? [c] : c.slice(2).map((_, k) => [c[0], c[k + 1], c[k + 2]]))).filter((c) => c.length === corners.length);
}

const dynamic = (length: number) => new BufferAttribute(new Float32Array(length), 3).setUsage(DynamicDrawUsage);

export class BentShape {
  readonly object = new Object3D();
  // Its points as built, the point of the line before each, how far it is from there to the next (0 to 1),
  // and where each is now.
  private was: number[] = [];
  private at: number[] = [];
  private share: number[] = [];
  private now = new Float64Array(0);
  private uses: { points: Uint32Array; to: BufferAttribute }[] = []; // what is drawn at which points
  private ways: { points: Uint32Array; was: Float32Array; to: BufferAttribute }[] = []; // how the surface faces there
  private directions: { from: Float32Array; to: BufferAttribute }[] = []; // each conditional edge's own direction

  // `shape`: the shape as the loader made it; `loaded`: its place in the model as loaded; `line`: the
  // hose's line there.
  constructor(shape: Object3D, loaded: Matrix4, line: Vector3[]) {
    this.object.matrixAutoUpdate = false;
    shape.updateMatrixWorld(true);
    const back = loaded.clone().multiply(shape.matrixWorld.clone().invert());
    // The number of the point at a place, new if none is there yet.
    const known = new Map<number, number>();
    const least = new Vector3(...[0, 1, 2].map((r) => Math.min(...line.map((p) => p.getComponent(r))) - 500));
    const size = Math.max(...[0, 1, 2].map((r) => Math.max(...line.map((p) => p.getComponent(r))) + 500 - least.getComponent(r)));
    const step = (x: number, from: number) => Math.min(STEPS, Math.max(0, Math.round(((x - from) / size) * STEPS)));
    const v = new Vector3();
    const pointAt = (x: number, y: number, z: number): number => {
      const key = (step(x, least.x) * (STEPS + 1) + step(y, least.y)) * (STEPS + 1) + step(z, least.z);
      let point = known.get(key);
      if (point === undefined) {
        known.set(key, (point = this.at.length));
        const along = alongLine(line, v.set(x, y, z));
        const before = Math.min(STRETCHES - 1, Math.floor(along));
        this.was.push(x, y, z);
        this.at.push(before);
        this.share.push(along - before);
      }
      return point;
    };
    const alongOf = (point: number) => this.at[point] + this.share[point];
    shape.traverse((o) => {
      const child = o as Mesh | LineSegments;
      const faces = (child as Mesh).isMesh === true;
      if (!faces && !(child as LineSegments).isLineSegments) return;
      const geometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry;
      const to = back.clone().multiply(child.matrixWorld);
      const turned = new Matrix3().getNormalMatrix(to);
      // (Placed mirrored, a face's corners go round the other way.)
      const each = !faces ? [0, 1] : to.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
      const conditional = !!geometry.getAttribute('control0');
      const places = conditional ? ['position', 'control0', 'control1'] : ['position'];
      const from = places.map((name) => geometry.getAttribute(name));
      const normal = geometry.getAttribute('normal');
      const points: number[][] = places.map(() => []); // each corner's points: its own, and a conditional edge's two others
      const ways: number[] = []; // which way the surface faces at each
      const corners: number[] = []; // each face's, by its number in those: faces share them
      const shared = new Map<number, number>();
      const add = (e: number[]) => {
        const point = pointAt(e[0], e[1], e[2]);
        if (!faces) {
          points.forEach((list, n) => list.push(n ? pointAt(e[3 * n], e[3 * n + 1], e[3 * n + 2]) : point));
          return;
        }
        const long = Math.hypot(e[3], e[4], e[5]) || 1;
        const way = [3, 4, 5].reduce((key, k) => key * 512 + Math.round((e[k] / long) * WAY_STEPS) + 256, 0);
        const key = point * 2 ** 27 + way;
        let corner = shared.get(key);
        if (corner === undefined) {
          shared.set(key, (corner = points[0].length));
          points[0].push(point);
          ways.push(e[3] / long, e[4] / long, e[5] / long);
        }
        corners.push(corner);
      };
      const bent = new BufferGeometry();
      const count = () => (faces ? corners.length : points[0].length);
      // (With one material, three draws all of it, whatever its groups say.)
      const several = Array.isArray(child.material);
      for (const group of several ? geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }]) {
        const first = count();
        const end = Math.min(from[0].count, group.start + group.count);
        for (let i = group.start; i + each.length <= end; i += each.length) {
          const drawn = each.map((k): Corner => {
            const e: number[] = [];
            for (const attribute of from) {
              v.fromBufferAttribute(attribute, i + k).applyMatrix4(to);
              e.push(v.x, v.y, v.z);
            }
            if (faces) {
              v.fromBufferAttribute(normal, i + k).applyMatrix3(turned);
              e.push(v.x, v.y, v.z);
            }
            return { along: 0, e };
          });
          // (The loader leaves empty faces at the end of its lists: all their corners in one place.)
          if (drawn.every(({ e }) => [0, 1, 2].every((r) => e[r] === drawn[0].e[r]))) continue;
          for (const c of drawn) c.along = alongOf(pointAt(c.e[0], c.e[1], c.e[2]));
          const alongs = drawn.map((c) => c.along);
          if (Math.max(...alongs) - Math.min(...alongs) <= 1) for (const c of drawn) add(c.e);
          else for (const c of cut(drawn).flat()) add(c.e);
        }
        if (several) bent.addGroup(first, count() - first, group.materialIndex);
      }
      const attributes = places.map((name, n) => {
        const attribute = dynamic(3 * points[n].length);
        bent.setAttribute(name, attribute);
        this.uses.push({ points: Uint32Array.from(points[n]), to: attribute });
        return attribute;
      });
      if (faces) {
        const attribute = dynamic(ways.length);
        bent.setAttribute('normal', attribute);
        this.ways.push({ points: Uint32Array.from(points[0]), was: Float32Array.from(ways), to: attribute });
        bent.setIndex(corners);
      }
      if (conditional) {
        const attribute = dynamic(3 * points[0].length);
        bent.setAttribute('direction', attribute);
        this.directions.push({ from: attributes[0].array as Float32Array, to: attribute });
      }
      const copy = faces ? new Mesh(bent, child.material) : new LineSegments(bent, child.material);
      copy.renderOrder = child.renderOrder;
      copy.frustumCulled = false; // its bounds change with every bend
      this.object.add(copy);
    });
    this.now = new Float64Array(this.was.length);
  }

  // Places each point where the line's points (see bentFrames) take it.
  bend(frames: Matrix4[]) {
    const m = new Float64Array(16 * frames.length);
    frames.forEach((frame, k) => m.set(frame.elements, 16 * k));
    const { was, at, share, now } = this;
    for (let i = 0, k = 0; i < at.length; i++, k += 3) {
      const [x, y, z, a, b, t] = [was[k], was[k + 1], was[k + 2], 16 * at[i], 16 * at[i] + 16, share[i]];
      for (let r = 0; r < 3; r++) {
        now[k + r] =
          (1 - t) * (m[a + r] * x + m[a + 4 + r] * y + m[a + 8 + r] * z + m[a + 12 + r]) +
          t * (m[b + r] * x + m[b + 4 + r] * y + m[b + 8 + r] * z + m[b + 12 + r]);
      }
    }
    for (const { points, to } of this.uses) {
      const array = to.array;
      for (let i = 0, k = 0; i < points.length; i++, k += 3) {
        const p = 3 * points[i];
        array[k] = now[p];
        array[k + 1] = now[p + 1];
        array[k + 2] = now[p + 2];
      }
      to.needsUpdate = true;
    }
    for (const { points, was, to } of this.ways) {
      const array = to.array;
      for (let i = 0, k = 0; i < points.length; i++, k += 3) {
        const [x, y, z, a, t] = [was[k], was[k + 1], was[k + 2], 16 * at[points[i]], share[points[i]]];
        const b = a + 16;
        for (let r = 0; r < 3; r++) {
          array[k + r] = (1 - t) * (m[a + r] * x + m[a + 4 + r] * y + m[a + 8 + r] * z) + t * (m[b + r] * x + m[b + 4 + r] * y + m[b + 8 + r] * z);
        }
      }
      to.needsUpdate = true;
    }
    for (const { from, to } of this.directions) {
      const array = to.array;
      for (let k = 0; k < array.length; k += 6) for (let r = 0; r < 3; r++) array[k + r] = array[k + 3 + r] = from[k + 3 + r] - from[k + r];
      to.needsUpdate = true;
    }
  }

  // How many points it has.
  get count() {
    return this.at.length;
  }

  // By how much the most stretched edge of its faces is longer than as built (edges of an LDU or more).
  stretch(): number {
    let most = 0;
    for (const copy of this.object.children as (Mesh | LineSegments)[]) {
      const corners = copy.geometry.index;
      if (!corners) continue;
      const { points } = this.uses.find((use) => use.to === copy.geometry.getAttribute('position'))!;
      for (let i = 0; i < corners.count; i++) {
        const [a, b] = [points[corners.getX(i)], points[corners.getX(i % 3 === 2 ? i - 2 : i + 1)]];
        const apart = (list: ArrayLike<number>) => Math.hypot(...[0, 1, 2].map((r) => list[3 * a + r] - list[3 * b + r]));
        if (apart(this.was) >= 1) most = Math.max(most, apart(this.now) / apart(this.was));
      }
    }
    return most;
  }

  // Places the whole.
  place(place: Matrix4) {
    this.object.matrix.copy(place);
    this.object.matrixWorldNeedsUpdate = true;
  }
}
