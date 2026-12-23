// The glow of decision 632 (Appearance.evenGlow, with the feel on), drawn with Tech Hints on (decision
// 695; Appearance.hints, option=hints): the body under the pointer
// glows evenly, as one piece, with no part of it standing out; what a drag of it carries (the
// bodies its first step moved, see src/interaction.ts) glows more faintly; a loop's links glow as
// one. Without the feel, the glow is as before: the part brightly, the rest of its body faintly.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { Appearance } from '../src/appearance.ts';

// Eight parts: 0 and 1 the frame; 2 and 3 a door on a hinge (body 1); 4 a gear on the door's far
// side, carried by it (body 2); 5 a part of another body (3), which the door's drag leaves still;
// 6 and 7 two links of a chain round the gear's body.
function scene(hints = true) {
  const plain = new MeshStandardMaterial({ color: 0x1b2a34 }); // black, as LDraw draws it
  const parts = Array.from({ length: 8 }, () => new Object3D().add(new Mesh(new BoxGeometry(), plain)));
  const mech = { bodies: [{ name: 'frame' }, { name: 'door' }, { name: 'gear' }, { name: 'other' }], bodyOf: [0, 0, 1, 1, 2, 3, 2, 0], loose: [], loops: [{ links: [6, 7], wheels: [{ body: 2 }] }] };
  const appearance = new Appearance(parts, mech as never, { set: () => {} } as never);
  appearance.showBodyColours = false;
  appearance.hints = hints;
  const glow = () => parts.map((p) => +((p.children[0] as Mesh).material as MeshStandardMaterial).emissiveIntensity.toFixed(2) * (((p.children[0] as Mesh).material as MeshStandardMaterial).emissive.getHex() !== 0 ? 1 : 0));
  return { appearance, glow };
}

describe('the glow with the feel on', () => {
  it('lights the hovered body evenly, and nothing else before a drag has shown what it carries', () => {
    const { appearance, glow } = scene();
    appearance.evenGlow = true;
    appearance.hoveredPart = 2;
    appearance.update();
    const g = glow();
    expect(g[2]).toBeGreaterThan(0);
    expect(g[3]).toBe(g[2]); // evenly: the part under the pointer doesn't stand out
    expect([g[0], g[1], g[4], g[5], g[6], g[7]]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("lights a hinge's far side, and no other body, more faintly: what its drag carries", () => {
    const { appearance, glow } = scene();
    appearance.evenGlow = true;
    appearance.hoveredPart = 3;
    appearance.carried = new Set([1, 2]); // the door's drag moved the door and the gear behind it
    appearance.update();
    const g = glow();
    expect(g[4]).toBeGreaterThan(0);
    expect(g[4]).toBeLessThan(g[3]);
    expect([g[0], g[1], g[5]]).toEqual([0, 0, 0]);
    // The chain round the carried gear is carried with it, as one.
    expect(g[6]).toBe(g[4]);
    expect(g[7]).toBe(g[4]);
  });

  it("lights a loop's links as one when the pointer is on one of them", () => {
    const { appearance, glow } = scene();
    appearance.evenGlow = true;
    appearance.hoveredPart = 7; // filed under the frame
    appearance.update();
    const g = glow();
    expect(g[6]).toBeGreaterThan(0);
    expect(g[7]).toBe(g[6]);
    expect([g[0], g[1], g[4]]).toEqual([0, 0, 0]);
  });

  it('lights nothing carried when the pointer is on nothing', () => {
    const { appearance, glow } = scene();
    appearance.evenGlow = true;
    appearance.carried = new Set([1, 2]);
    appearance.update();
    expect(glow().every((x) => x === 0)).toBe(true);
  });
});

describe('the glow with the feel off', () => {
  it('is as before: the part brightly, the rest of its body faintly, and nothing carried', () => {
    const { appearance, glow } = scene();
    appearance.hoveredPart = 2;
    appearance.carried = new Set([1, 2]);
    appearance.update();
    const g = glow();
    expect(g[2]).toBeGreaterThan(g[3]);
    expect(g[3]).toBeGreaterThan(0);
    expect(g[4]).toBe(0);
  });
});

describe('the glow with Tech Hints off (decision 695)', () => {
  for (const feel of [true, false]) {
    it(`lights nothing for the pointer or a drag, the feel ${feel ? 'on' : 'off'}`, () => {
      const { appearance, glow } = scene(false);
      appearance.evenGlow = feel;
      appearance.hoveredPart = 3; // the pointer on the door
      appearance.update();
      expect(glow().every((x) => x === 0)).toBe(true);
      appearance.carried = new Set([1, 2]); // a drag of it moved the door and the gear behind it
      appearance.update();
      expect(glow().every((x) => x === 0)).toBe(true);
      appearance.hoveredPart = 7; // a link of the chain
      appearance.update();
      expect(glow().every((x) => x === 0)).toBe(true);
    });
  }

  it('lights them again when Tech Hints is turned on', () => {
    const { appearance, glow } = scene(false);
    appearance.hoveredPart = 2;
    appearance.update();
    expect(glow()[2]).toBe(0);
    appearance.hints = true;
    appearance.update();
    expect(glow()[2]).toBeGreaterThan(0);
  });
});

// Erik, 23 December 2026: glow highlighting only with Tech Hints on, and Play Hints never makes anything glow.
describe('the glow by the two options', () => {
  const seen = (hints: boolean, playHints: boolean, more: Partial<Appearance>) => {
    const { appearance, glow } = scene(hints);
    Object.assign(appearance, { playHints, evenGlow: true, hovering: true, ...more });
    appearance.update();
    return glow();
  };
  const overModel = { hoveredPart: 3, carried: new Set([1, 2]) };
  const overRow = { rowParts: new Set([4, 5]) };
  for (const playHints of [false, true]) {
    const play = `Play Hints ${playHints ? 'on' : 'off'}`;
    it(`Tech Hints off, ${play}: no part glows, with the pointer over the model, in a drag, or over a card's row`, () => {
      for (const more of [overModel, { ...overModel, hovering: false }, overRow]) expect(seen(false, playHints, more).every((x) => x === 0)).toBe(true);
    });

    it(`Tech Hints on, ${play}: the pointer's body glows, and a card row's parts as strongly, no others`, () => {
      const model = seen(true, playHints, overModel);
      expect(model[3]).toBeGreaterThan(0);
      expect(model[4]).toBeGreaterThan(0);
      expect(model[4]).toBeLessThan(model[3]);
      expect(model).toEqual(seen(true, false, overModel));
      expect(seen(true, playHints, overRow)).toEqual([0, 0, 0, 0, model[3], model[3], 0, 0]);
    });
  }
});
