// The parts' shapes, as the page's helper has them (see pinWorker.ts). A rope is read from the shapes
// of the parts it lies on (see PartShapes in inference/ropes.ts), which only the page has. So where a
// reading made beside the page asks about a part the helper has not been told of, that is noted, the
// reading is dropped, the page tells it, and it is made again: the same way as for what loose parts
// touch as built. The answers come from the same code as the page's own (shapesFrom), so a rope is
// read as the page reads it.

import { Box3, BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { type PartMesh, shapesFrom } from './collisions.ts';
import type { PartShapes } from './inference/ropes.ts';

// What the helper asks for: the parts whose boxes it wants, and whose meshes.
export interface ShapesAsked {
  boxes: number[];
  meshes: number[];
}
// And what the page tells it, plain data only: each box in the part's own coordinates (its least and its
// greatest corner; null for a part with no shape), and each mesh's points and its place in the part.
export interface ShapesAnswer {
  boxes: [number, number[] | null][];
  meshes: [number, { position: Float32Array; index: Uint32Array | null; matrix: number[] }[]][];
}

export function tellShapes(asked: ShapesAsked, shapes: PartShapes, meshes: PartMesh[][]): ShapesAnswer {
  const asBuilt = new Matrix4();
  return {
    boxes: asked.boxes.map((part) => {
      const box = shapes.box(part, asBuilt);
      return [part, box && [...box.min.toArray(), ...box.max.toArray()]];
    }),
    meshes: asked.meshes.map((part) => [
      part,
      (meshes[part] ?? []).map(({ geometry, matrix }) => {
        const [position, index] = [geometry.getAttribute('position'), geometry.getIndex()];
        const points = new Float32Array(position.count * 3);
        for (let k = 0; k < position.count; k++) points.set([position.getX(k), position.getY(k), position.getZ(k)], 3 * k);
        return { position: points, index: index && Uint32Array.from(index.array), matrix: matrix.toArray() };
      }),
    ]),
  };
}

// The page's own shapes, noting which parts its readings ask about: those the helper's will ask about too,
// but for a few, so they are told with the model, and a reading seldom has to be made again.
export class ShapesNoted implements PartShapes {
  private seen = { boxes: new Set<number>(), meshes: new Set<number>() };
  constructor(private readonly own: PartShapes) {}
  box(part: number, matrix: Matrix4) {
    this.seen.boxes.add(part);
    return this.own.box(part, matrix);
  }
  round(part: number, ...where: [Matrix4, Vector3, Vector3, number, number, number, number]) {
    this.seen.meshes.add(part);
    return this.own.round(part, ...where);
  }
  noted(): ShapesAsked {
    return { boxes: [...this.seen.boxes], meshes: [...this.seen.meshes] };
  }
}

export class ShapesTold implements PartShapes {
  private boxes = new Map<number, Box3 | null>();
  private meshes: PartMesh[][] = [];
  private from = shapesFrom(this.meshes);
  private missing = { boxes: new Set<number>(), meshes: new Set<number>() };

  tell({ boxes, meshes }: ShapesAnswer) {
    for (const [part, b] of boxes) this.boxes.set(part, b && new Box3(new Vector3(b[0], b[1], b[2]), new Vector3(b[3], b[4], b[5])));
    for (const [part, own] of meshes) {
      this.meshes[part] = own.map(({ position, index, matrix }) => {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(position, 3));
        if (index) geometry.setIndex(new BufferAttribute(index, 1));
        return { geometry, matrix: new Matrix4().fromArray(matrix) };
      });
    }
  }

  box(part: number, matrix: Matrix4): Box3 | null {
    if (!this.boxes.has(part)) this.missing.boxes.add(part);
    return this.boxes.get(part)?.clone().applyMatrix4(matrix) ?? null;
  }

  round(part: number, ...where: [Matrix4, Vector3, Vector3, number, number, number, number]): number | null {
    if (this.meshes[part]) return this.from.round(part, ...where);
    this.missing.meshes.add(part);
    return null;
  }

  // What was asked and not told yet, since this was last called; null if nothing was.
  asked(): ShapesAsked | null {
    const { boxes, meshes } = this.missing;
    if (!boxes.size && !meshes.size) return null;
    this.missing = { boxes: new Set(), meshes: new Set() };
    return { boxes: [...boxes], meshes: [...meshes] };
  }
}
