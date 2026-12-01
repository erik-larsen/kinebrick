// The model drawn in batches (src/instancing.ts, decision 381's step 5): each part's mesh is drawn
// by the batch of its shape and material, at its place, and taken out when it can't be.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { Instancing, STAND_IN_LAYER } from '../src/instancing.ts';

function model() {
  const shape = new BoxGeometry(1, 1, 1);
  const red = new MeshStandardMaterial({ color: 0xff0000 });
  const clear = new MeshStandardMaterial({ transparent: true, opacity: 0.5 });
  const root = new Group();
  const parts = [0, 1, 2, 3].map((i) => {
    const part = new Group();
    part.position.set(i * 10, 0, 0);
    part.add(new Mesh(shape, i === 3 ? clear : red));
    root.add(part);
    return part;
  });
  parts[2].scale.set(-1, 1, 1); // placed mirrored
  root.updateMatrixWorld(true);
  return { root, parts, red };
}
const batches = (i: Instancing) => i.root.children as InstancedMesh[];
const placeOf = (b: InstancedMesh, slot: number) => new Matrix4().fromArray(b.instanceMatrix.array, slot * 16);

describe('Instancing', () => {
  it('draws parts of one shape and material in one batch, each at its place', () => {
    const { root, parts } = model();
    const drawing = new Instancing(root, true);
    drawing.sync([]);
    expect(drawing.counts()).toEqual({ batches: 2, batched: 3, alone: 1 }); // the clear part alone
    const [plain, mirrored] = batches(drawing);
    expect(plain.count).toBe(2);
    expect(placeOf(plain, 1).elements).toEqual(parts[1].children[0].matrixWorld.elements);
    expect(parts[0].children[0].layers.mask).toBe(1 << STAND_IN_LAYER);
    expect(parts[3].children[0].layers.mask).toBe(1);
    // The mirrored part: its batch mirrors, and the instance times that is its place.
    expect(mirrored.count).toBe(1);
    expect(mirrored.matrixWorld.determinant()).toBeLessThan(0);
    expect(placeOf(mirrored, 0).determinant()).toBeGreaterThan(0);
    expect(new Matrix4().multiplyMatrices(mirrored.matrixWorld, placeOf(mirrored, 0)).elements).toEqual(parts[2].children[0].matrixWorld.elements);
  });

  it('follows a part that moves, changes material, hides or is outlined', () => {
    const { root, parts } = model();
    const drawing = new Instancing(root, true);
    drawing.sync([]);
    parts[1].position.set(5, 6, 7);
    root.updateMatrixWorld(true);
    drawing.sync([]);
    expect(placeOf(batches(drawing)[0], 1).elements).toEqual(parts[1].children[0].matrixWorld.elements);
    (parts[0].children[0] as Mesh).material = new MeshStandardMaterial({ color: 0x00ff00 });
    drawing.sync([]);
    expect(drawing.counts()).toEqual({ batches: 3, batched: 3, alone: 1 });
    // The part that took the first's slot is still at its own place.
    expect(placeOf(batches(drawing)[0], 0).elements).toEqual(parts[1].children[0].matrixWorld.elements);
    parts[1].visible = false;
    drawing.sync([]);
    expect(drawing.counts()).toEqual({ batches: 2, batched: 2, alone: 1 });
    parts[1].visible = true;
    drawing.sync([parts[1] as Object3D]);
    expect(drawing.counts()).toEqual({ batches: 2, batched: 2, alone: 2 });
    expect(parts[1].children[0].layers.mask).toBe(1);
  });
});
