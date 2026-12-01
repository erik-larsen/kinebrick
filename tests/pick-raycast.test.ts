// The pointer's fast hit test (pickRaycast in src/interaction.ts, decision 389's step 8): through a
// search tree of the shape, the same nearest hit as three's own Mesh.raycast.
import { describe, expect, it } from 'vitest';
import { BackSide, BoxGeometry, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Raycaster, TorusKnotGeometry, Vector3 } from 'three';
import { pickRaycast } from '../src/interaction.ts';

function nearest(mesh: Mesh, raycaster: Raycaster, fast: boolean) {
  const hits: { distance: number; point: Vector3; faceIndex?: number | null }[] = [];
  if (fast) pickRaycast.call(mesh, raycaster, hits as never);
  else Mesh.prototype.raycast.call(mesh, raycaster, hits as never);
  hits.sort((a, b) => a.distance - b.distance);
  return hits[0] ?? null;
}

describe('pickRaycast', () => {
  const shapes = [new TorusKnotGeometry(10, 3, 64, 8), new BoxGeometry(10, 20, 30)];
  shapes[1].clearGroups();
  shapes[1].addGroup(0, 18, 0);
  shapes[1].addGroup(18, 18, 1);
  const placings = [new Matrix4(), new Matrix4().makeRotationY(0.7).setPosition(3, -2, 5), new Matrix4().makeScale(-1, 1, 1).multiply(new Matrix4().makeRotationX(1.1))];
  const materials = [new MeshBasicMaterial(), [new MeshBasicMaterial({ side: DoubleSide }), new MeshBasicMaterial({ side: BackSide })]];
  it('gives the same nearest hit as three, from many directions', () => {
    const raycaster = new Raycaster();
    raycaster.firstHitOnly = true;
    let compared = 0;
    for (const geometry of shapes) for (const m of placings) for (const material of materials) {
      const mesh = new Mesh(geometry.clone(), material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(m);
      mesh.updateMatrixWorld(true);
      for (let i = 0; i < 200; i++) {
        const dir = new Vector3(Math.sin(i * 1.7), Math.cos(i * 2.3), Math.sin(i * 0.9 + 1)).normalize();
        const origin = dir.clone().multiplyScalar(-80).add(new Vector3(Math.sin(i), Math.cos(i * 1.3), Math.sin(i * 0.4)).multiplyScalar(6));
        raycaster.set(origin, dir);
        const a = nearest(mesh, raycaster, false);
        const b = nearest(mesh, raycaster, true);
        expect(b === null).toBe(a === null);
        if (a && b) {
          expect(b.distance).toBeCloseTo(a.distance, 6);
          expect(b.point.distanceTo(a.point)).toBeLessThan(1e-6);
          compared++;
        }
      }
      expect(mesh.geometry.boundsTree).toBeDefined();
    }
    expect(compared).toBeGreaterThan(500);
  });
});
