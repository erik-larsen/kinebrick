// The glow of decision 632 (Appearance.evenGlow, with the feel on), drawn with Hints on (decision
// 695; Appearance.hints, option=hints): the body under the pointer
// glows evenly, as one piece, with no part of it standing out; what a drag of it carries (the
// bodies its first step moved, see src/interaction.ts) glows more faintly; a loop's links glow as
// one. Without the feel, the glow is as before: the part brightly, the rest of its body faintly.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { BoxGeometry, Color, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { Appearance, glowOn } from '../src/appearance.ts';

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

describe('the glow with Hints off (decision 695)', () => {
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

  it('lights them again when Hints is turned on', () => {
    const { appearance, glow } = scene(false);
    appearance.hoveredPart = 2;
    appearance.update();
    expect(glow()[2]).toBe(0);
    appearance.hints = true;
    appearance.update();
    expect(glow()[2]).toBeGreaterThan(0);
  });
});

describe('the play hints, with Hints off', () => {
  it("lights the pointer's body and what a drag of it would move, only while the pointer hovers", () => {
    const { appearance, glow } = scene(false);
    appearance.playHints = true;
    appearance.hoveredPart = 3;
    appearance.carried = new Set([1, 2]);
    appearance.update();
    expect(glow().every((g) => g === 0)).toBe(true); // a button is pressed, or a finger
    appearance.hovering = true;
    appearance.update();
    const g = glow();
    expect(g[2]).toBe(g[3]);
    expect(g[4]).toBeGreaterThan(0);
    expect(g[4]).toBeLessThan(g[3]);
    expect([g[0], g[1], g[5]]).toEqual([0, 0, 0]);
    appearance.playing = true; // a part is kept turning
    appearance.update();
    expect(glow().every((x) => x === 0)).toBe(true);
  });

  it("lights a card row's parts, and no others", () => {
    const { appearance, glow } = scene(false);
    appearance.playHints = true;
    appearance.rowParts = new Set([4, 5]);
    appearance.update();
    const g = glow();
    expect(g[4]).toBeGreaterThan(0);
    expect(g[5]).toBe(g[4]);
    expect(g.filter((x) => x > 0).length).toBe(2);
  });

  it('leaves off what goes along once most changes of the glow are slow', () => {
    const { appearance, glow } = scene(false);
    appearance.playHints = appearance.hovering = true;
    appearance.hoveredPart = 3;
    appearance.carried = new Set([1, 2]);
    for (const ms of [30, 30, 30, 30, 1, 1, 1, 1, 1, 1]) appearance.noteGlowTime(ms);
    expect(appearance.faint).toBe(true); // four slow ones in ten: as the first, which make new batches
    for (let k = 0; k < 10; k++) appearance.noteGlowTime(9);
    expect(appearance.faint).toBe(false);
    appearance.update();
    const g = glow();
    expect(g[3]).toBeGreaterThan(0);
    expect(g[4]).toBe(0);
  });

  it('times the longest change of a frame, not all of them together', () => {
    const { appearance } = scene(false);
    appearance.updateMs = 1000;
    for (let k = 0; k < 5; k++) appearance.update();
    expect(appearance.updateMs).toBe(1000);
  });

  it("shows by the strength of the pointer's own glow whether it would move", () => {
    const { appearance, glow } = scene(false);
    appearance.playHints = appearance.hovering = true;
    appearance.hoveredPart = 3;
    appearance.update();
    const strong = glow()[3];
    appearance.hoverGlow = 'carried'; // nothing moves as it stands
    appearance.update();
    expect(glow()[3]).toBeGreaterThan(0);
    expect(glow()[3]).toBeLessThan(strong);
    expect(glow()[2]).toBe(glow()[3]); // its whole body
    appearance.hoverGlow = null; // a part of the frame
    appearance.update();
    expect(glow().every((x) => x === 0)).toBe(true);
  });
});

describe('the glow on the colours the packed sets use', () => {
  // Each colour a packed model gives a part, by the definitions the file brings.
  const colours = new Map<string, string>();
  for (const file of readdirSync('packed').filter((f) => f.endsWith('.mpd'))) {
    const text = readFileSync(`packed/${file}`, 'utf-8');
    const used = new Set([...text.matchAll(/^\s*1\s+(\d+)\s/gm)].map((m) => m[1]));
    for (const [, name, code, value] of text.matchAll(/^0 !COLOUR (\S+)\s+CODE\s+(\d+)\s+VALUE\s+(#\w{6})/gm)) {
      if (used.has(code) && code !== '16' && code !== '24') colours.set(name, value);
    }
  }
  const glowing = new Color(0xffd23f);
  const rgb = (c: Color) => c.clone().convertLinearToSRGB().toArray().map((x) => 255 * Math.min(1, x));
  // The most any of a colour's red, green and blue changes when it is lit, and which way.
  function change(value: string, glow: 'piece' | 'carried') {
    const own = new Color(value);
    const { colour, strength } = glowOn(own, glow);
    const lit = rgb(colour.add(glowing.clone().multiplyScalar(strength)));
    return rgb(own).map((x, k) => lit[k] - x).reduce((most, x) => (Math.abs(x) > Math.abs(most) ? x : most), 0);
  }

  it('changes every one of them enough to be seen', () => {
    expect(colours.size).toBeGreaterThan(30);
    for (const [name, value] of colours) {
      expect(Math.abs(change(value, 'piece')), name).toBeGreaterThanOrEqual(59.5);
      expect(Math.abs(change(value, 'carried')), name).toBeGreaterThanOrEqual(20);
      expect(Math.abs(change(value, 'carried')), name).toBeLessThan(Math.abs(change(value, 'piece')));
      expect(Math.sign(change(value, 'carried')), name).toBe(Math.sign(change(value, 'piece')));
    }
  });

  it('makes yellow and light parts darker, by as much as it lightens a dark one, and the others lighter', () => {
    const darker = [...colours].filter(([, value]) => change(value, 'piece') < 0).map(([name]) => name);
    expect(darker).toEqual(expect.arrayContaining(['Yellow', 'White', 'Tan', 'Orange']));
    for (const name of ['Black', 'Red', 'Blue', 'Light_Bluish_Grey', 'Dark_Bluish_Grey']) expect(darker).not.toContain(name);
    expect(change(colours.get('Yellow')!, 'piece')).toBeCloseTo(-94, 0);
  });
});
