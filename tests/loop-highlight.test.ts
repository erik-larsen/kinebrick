// A track's or chain's links are shown as one group (decision 596): lit together when the pointer
// is on one of them, and not with the bodies they are filed under (the wheel a link wraps, the
// frame its run lies along). The 856 Bulldozer's tracks showed as four pieces each.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { Appearance } from '../src/appearance.ts';

// Six parts: 0 a frame part, 1 a wheel, 2 to 5 the links of one loop round that wheel. As the
// reading files them: links 2 and 3 under the frame (a run), 4 and 5 under the wheel (its wrap).
function scene() {
  const plain = new MeshStandardMaterial();
  const parts = Array.from({ length: 6 }, () => new Object3D().add(new Mesh(new BoxGeometry(), plain)));
  const mech = { bodies: [{ name: 'frame' }, { name: 'wheel' }], bodyOf: [0, 1, 0, 0, 1, 1], loose: [], loops: [{ links: [2, 3, 4, 5], wheels: [{ body: 1 }] }] };
  const set: Record<string, Object3D[]> = {};
  const appearance = new Appearance(parts, mech as never, { set: (kind: string, objects: Object3D[]) => (set[kind] = objects) } as never);
  appearance.showBodyColours = false;
  appearance.hints = true; // the glow is drawn with Tech Hints on (decision 695)
  const glow = () => parts.map((p) => ((p.children[0] as Mesh).material as MeshStandardMaterial).emissive.getHex() !== 0);
  const fill = () => parts.map((p) => (p.children[0] as Mesh).material);
  return { parts, appearance, glow, fill, set };
}

describe("a loop's links shown as one group", () => {
  it('lights the whole loop, and neither the frame nor the wheel, when the pointer is on a link', () => {
    const { appearance, glow } = scene();
    appearance.hoveredPart = 2; // a link of the run, filed under the frame
    appearance.update();
    expect(glow()).toEqual([false, false, true, true, true, true]);
  });

  it("lights none of the links when the pointer is on the wheel or on the frame", () => {
    const { appearance, glow } = scene();
    appearance.hoveredPart = 1;
    appearance.update();
    expect(glow()).toEqual([false, true, false, false, false, false]);
    appearance.hoveredPart = 0;
    appearance.update();
    expect(glow()).toEqual([true, false, false, false, false, false]);
  });

  it('gives the links one colour of their own with body colours on', () => {
    const { appearance, fill } = scene();
    appearance.showBodyColours = true;
    appearance.update();
    const [frame, wheel, ...links] = fill();
    expect(new Set(links).size).toBe(1);
    expect(links[0]).not.toBe(frame);
    expect(links[0]).not.toBe(wheel);
  });

  it('outlines the links as frozen with a wheel of their loop, not with the frame', () => {
    const { parts, appearance, set } = scene();
    appearance.frozenBodies = new Set([1]);
    appearance.update();
    expect(set.frozen).toEqual([parts[1], parts[2], parts[3], parts[4], parts[5]]);
    appearance.frozenBodies = new Set([0]);
    appearance.update();
    expect(set.frozen).toEqual([parts[0]]);
  });
});
