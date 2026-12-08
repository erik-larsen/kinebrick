import { Group, Matrix4, Mesh, Object3D } from 'three';
import { LDrawConditionalLineMaterial } from 'three/addons/materials/LDrawConditionalLineMaterial.js';
import { describe, expect, it } from 'vitest';
import { partMeshes, PartMesh } from '../src/collisions.ts';
import { LDrawLoader } from 'three/addons/loaders/LDrawLoader.js';

// A part's collision list is made one way, by partMeshes, in the viewer (main.ts) and in the check
// (scripts/part-shapes.ts), so their shapes cannot drift apart (decision 672): the same numbers to
// the last bit for a part placed at the identity, as the check reads it, and placed anywhere, as the
// viewer reads it; and for the check, the numbers it made before (the part's inverse placement times
// each mesh's world matrix).

// A part with meshes in two colours and a subfile placed turned and moved inside it.
const text = [
  '0 FILE main.ldr',
  '0 !COLOUR Red CODE 4 VALUE #C91A09 EDGE #333333',
  '0 !COLOUR Grey CODE 7 VALUE #9BA19D EDGE #333333',
  '1 4 0 0 0 1 0 0 0 1 0 0 0 1 thing.dat',
  '0 NOFILE',
  '0 FILE thing.dat',
  '0 Thing',
  '0 !LDRAW_ORG Unofficial_Part',
  '3 16 0 0 0 10 0 0 0 0 10',
  '4 7 0 5 0 10 5 0 10 5 10 0 5 10',
  '1 16 3.5 -7.25 11 0.8 -0.6 0 0.6 0.8 0 0 0 1 inner.dat',
  '0 NOFILE',
  '0 FILE inner.dat',
  '0 Inner',
  '0 !LDRAW_ORG Unofficial_Part',
  '3 16 1 2 3 7 1 0 0 9 4',
  '1 7 0 0 0 0 0 1 0 1 0 -1 0 0 deeper.dat',
  '0 NOFILE',
  '0 FILE deeper.dat',
  '0 Deeper',
  '0 !LDRAW_ORG Unofficial_Part',
  '3 16 0 0 0 2 0 0 0 3 0',
  '0 NOFILE',
  '',
].join('\n');

async function part(): Promise<Object3D> {
  const loader = new LDrawLoader();
  loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
  const model = await new Promise<Group>((resolve, reject) => loader.parse(text, resolve, reject));
  model.updateMatrixWorld(true);
  return model.children[0];
}

const bits = (list: PartMesh[]) => list.map((m) => [Array.from(new Uint32Array(new Float64Array(m.matrix.elements).buffer)), Array.from(new Uint32Array((m.geometry.getAttribute('position').array as Float32Array).slice().buffer))]);

describe('partMeshes', () => {
  it("gives the check's numbers as it made them before: inverse placement times world matrix, at the identity", async () => {
    const obj = await part();
    expect(obj.matrixWorld.equals(new Matrix4())).toBe(true);
    const toPart = obj.matrixWorld.clone().invert();
    const before: Matrix4[] = [];
    obj.traverse((child) => {
      if ((child as Mesh).isMesh) before.push(toPart.clone().multiply(child.matrixWorld));
    });
    const list = partMeshes(obj);
    expect(list.length).toBeGreaterThan(2);
    expect(list.map((m) => Array.from(m.matrix.elements))).toEqual(before.map((m) => Array.from(m.elements)));
  });

  it('gives the same numbers to the last bit for a part placed anywhere, as the viewer reads it', async () => {
    const atHome = await part();
    const elsewhere = await part();
    const space = new Group();
    space.rotation.set(Math.PI, 0.3, 0.1);
    elsewhere.position.set(123.456, -78.9, 1001.25);
    elsewhere.rotation.set(0.7, -1.1, 2.3);
    space.add(elsewhere);
    space.updateMatrixWorld(true);
    expect(bits(partMeshes(elsewhere))).toEqual(bits(partMeshes(atHome)));
  });
});
