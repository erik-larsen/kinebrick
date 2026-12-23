// With Tech Hints off, nothing is drawn but the model in its own colours (Erik's goal, decision 695): no
// frozen (cyan), kept-turning (green) or collision (red flash) outline. With Tech Hints on, all three. The
// loose parts' outline (Warnings) and the address's (show=) are their own choices, drawn either way.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { Appearance } from '../src/appearance.ts';

// The loose part's ⚠ badge is a DOM element; a bare stand-in is enough here.
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ style: {}, setAttribute() {}, remove() {} }) };

function scene(hints: boolean) {
  const parts = Array.from({ length: 4 }, () => new Object3D().add(new Mesh(new BoxGeometry(), new MeshStandardMaterial())));
  const mech = { bodies: [{ name: 'frame' }, { name: 'a' }, { name: 'b' }], bodyOf: [0, 1, 2, 2], loose: [], loops: [] };
  const sets: Record<string, Object3D[]> = {};
  const appearance = new Appearance(parts, mech as never, { set: (kind: string, objects: Object3D[]) => (sets[kind] = objects) } as never);
  appearance.hints = hints;
  appearance.drawWarnings = true;
  appearance.frozenBodies = new Set([1]);
  appearance.drivenPart = 2;
  appearance.looseParts = new Set([3]);
  appearance.shownParts = new Set([0]);
  appearance.update();
  appearance.flashBlocked([1, 2]);
  const count = (kind: string) => (sets[kind] ?? []).length;
  return { count };
}

describe('the outlines and Tech Hints', () => {
  it('with Tech Hints off: no frozen, kept-turning or collision outline; loose (Warnings) and show= still drawn', () => {
    const { count } = scene(false);
    expect([count('frozen'), count('driven'), count('blocked')]).toEqual([0, 0, 0]);
    expect([count('loose'), count('shown')]).toEqual([1, 1]);
  });

  it('with Tech Hints on: all of them', () => {
    const { count } = scene(true);
    expect([count('frozen'), count('driven'), count('blocked'), count('loose'), count('shown')]).toEqual([1, 1, 2, 1, 1]);
  });
});
