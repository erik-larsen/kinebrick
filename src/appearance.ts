// How parts look. Each kind of information gets its own channel, so they never fight:
//   fill colour  which body a part belongs to (body colours), or its own LEGO colours
//   yellow glow  with Tech Hints on (hints, option=hints, decision 695): what the pointer is on: the
//                hovered part, and faintly the rest of its body (for a link of a track or chain:
//                the rest of its loop, see groupOf). With the feel on (evenGlow, decision 632): the
//                body glows evenly, as one piece, and what a drag of it carries (carried) more
//                faintly. With Tech Hints off, no part changes colour or brightness for the pointer or
//                a drag. With Play Hints on (playHints), no part glows for the pointer or a drag, also
//                with Tech Hints on: a label names the mechanisms instead (Erik, 23 December 2026). Only
//                the parts of the Mechanisms card's row under the pointer glow (rowParts). What
//                glows with Play Hints on is one switch, playGlow. On a yellow part the
//                glow is white, and a white part turns yellowish (see glowOn)
//   outline      with Tech Hints on: frozen (cyan), the part kept turning (green), and for a moment
//                the two parts that would have run into each other (red); with Warnings on
//                (drawWarnings), a loose part in red all the time; with show= in the address,
//                the parts it points at (magenta)
//   badge        with Warnings on, a ⚠ pinned to each loose part (a frozen part has no badge;
//                a part kept turning has none either)
//   see-through  with drivetrain focus, the parts the last drag or spin didn't move

import { Box3, Color, LineSegments, Material, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Vector3 } from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { Mechanism } from './mechanism.ts';
import { Outlines } from './outlines.ts';

// One colour per body; the frame is first. Repeats if there are more bodies than colours.
const BODY_COLOURS = [
  0x8a94a6, 0xe8833a, 0x2a9d8f, 0x7b5ea7, 0x5b8e7d, 0x9c6644, 0x8ab547, 0xedae49, 0x6b705c, 0xcb997e, 0x264653, 0xb5838d,
];
const HOVER_GLOW = new Color(0xffd23f);
const GLOW_STRENGTH = { part: 0.55, body: 0.15, piece: 0.4, carried: 0.12 };
// The most a change of the glow may take the page, in ms: half a frame at 60 a second.
export const GLOW_MS = 8;
export type Glow = keyof typeof GLOW_STRENGTH;
// A part whose own colour is near the glow's (yellow, white, tan, orange) hardly changes by it: where
// the glow a part is lit with ('piece') changes none of its red, green and blue by GLOW_SEEN (of 255),
// the part is lit with white light instead, and turns paler. That changes the darkest of the three
// most: by GLOW_CHANGE, about what the glow changes a dark part by (seen in the viewer: 94), but to
// no more than PALEST, so that no part looks white. A part too light for that (white, clear, chrome)
// takes a yellow tint, as under a yellow lamp: its blue goes down by as much.
const GLOW_SEEN = 60;
const GLOW_CHANGE = { part: 110, body: 54, piece: 94, carried: 48 };
const PALEST = 205;
const WHITE = new Color(1, 1, 1);

// A colour's red, green and blue as the screen shows them, of 255.
const shown = (colour: Color) => colour.clone().convertLinearToSRGB().toArray().map((x) => 255 * Math.min(1, x));
// How much light the screen shows as x, of 255.
const lightOf = (x: number) => new Color().setRGB(x / 255, 0, 0, SRGBColorSpace).r;

// What lights a part of this colour: the colour it is drawn in, and the light it gives off.
export function glowOn(colour: Color, glow: Glow): { colour: Color; light: Color; strength: number } {
  const own = shown(colour);
  const lit = shown(colour.clone().add(HOVER_GLOW.clone().multiplyScalar(GLOW_STRENGTH.piece)));
  if (Math.max(...own.map((x, k) => lit[k] - x)) >= GLOW_SEEN) return { colour: colour.clone(), light: HOVER_GLOW, strength: GLOW_STRENGTH[glow] };
  const darkest = Math.min(...own);
  const room = PALEST - darkest;
  if (room >= GLOW_SEEN) {
    // Where PALEST holds the strong glow back, the faint one is held back in proportion.
    const change = Math.min(room, (GLOW_CHANGE[glow] * Math.min(room, GLOW_CHANGE.piece)) / GLOW_CHANGE.piece);
    return { colour: colour.clone(), light: WHITE, strength: lightOf(darkest + change) - lightOf(darkest) };
  }
  const [red, green, blue] = own;
  const less = GLOW_CHANGE[glow];
  return { colour: new Color().setRGB(red / 255, (green - less / 7) / 255, (blue - less) / 255, SRGBColorSpace), light: WHITE, strength: 0 };
}
// How solid a part outside the drivetrain focus is drawn.
const FADED_OPACITY = 0.12;

export class Appearance {
  showBodyColours = true;
  // Whether the warnings are drawn on the model (the Warnings option, off unless chosen): the red
  // outline of a loose part, and of two parts a drag stopped at.
  drawWarnings = false;
  hoveredPart = -1;
  // Whether the pointer's part and what a drag carries glow (the Tech Hints option, off unless chosen;
  // decision 695). The interaction reads it too, for the arrow and the arc of a drag.
  hints = false;
  // With the feel on: the hovered part's body (or loop) glows evenly, 'piece', with no
  // part of it standing out, and the bodies in `carried` (what a drag of it moved, see
  // src/interaction.ts) glow faintly, 'carried'.
  evenGlow = false;
  carried: Set<number> | null = null;
  // The Play Hints option (see src/hint.ts): the glow of the pointer's body and of what a drag of it
  // would move, with Tech Hints off too, while a mouse or pen is over the model with no button pressed
  // (hovering) and no part is kept turning (playing); and the parts of the card's row under the pointer.
  playHints = false;
  // What glows with Play Hints on: 'rows', the parts of the card's row under the pointer; 'none', nothing;
  // 'all', the pointer's body and what a drag of it would move too, as until 23 December 2026.
  playGlow: 'none' | 'rows' | 'all' = 'rows';
  // How the pointer's body glows then: 'piece' where a drag moves it as it stands, 'carried' (faintly)
  // where nothing moves until something is freed, null where it never moves (the frame).
  hoverGlow: 'piece' | 'carried' | null = 'piece';
  hovering = false;
  playing = false;
  rowParts: Set<number> | null = null;
  // Whether what a drag carries glows. Off once a change of the glow has proved slow (see
  // noteGlowTime): then the body under the pointer glows alone.
  faint = true;
  private glowTimes: number[] = [];
  // The longest update since the page last drew a frame (see glowDrawn in main.ts). Not their sum: many
  // moves of the pointer in one frame would turn the faint glow off on a model where each takes 2 ms.
  updateMs = 0;
  frozenBodies = new Set<number>();
  private wholeOf: number[] = [];
  looseParts = new Set<number>();
  drivenPart = -1; // the part kept turning (Ctrl-click), or -1
  shownParts = new Set<number>(); // the parts the address points at (?show=)
  focusBodies: Set<number> | null = null; // with drivetrain focus, the bodies drawn solid (null: all)

  private partObjects: Object3D[];
  private meshesOfPart: Mesh[][] = [];
  private linesOfPart: Object3D[][] = []; // its edges
  private originalMaterial = new Map<Mesh, Material | Material[]>();
  private bodyMaterials: MeshStandardMaterial[];
  private mech: Mechanism;
  private outlines: Outlines;
  private badges: CSS2DObject[] = [];
  private glowCache = new Map<string, Material>();
  // For each link of a track or chain, its loop (an index into mech.loops): see groupOf.
  private loopOfLink = new Map<number, number>();
  private blockedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(partObjects: Object3D[], mech: Mechanism, outlines: Outlines) {
    this.partObjects = partObjects;
    this.mech = mech;
    this.outlines = outlines;
    partObjects.forEach((obj, i) => {
      const meshes: Mesh[] = [];
      const lines: Object3D[] = [];
      obj.traverse((child) => {
        if ((child as Mesh).isMesh) {
          meshes.push(child as Mesh);
          this.originalMaterial.set(child as Mesh, (child as Mesh).material);
        } else if ((child as LineSegments).isLineSegments) {
          lines.push(child);
        }
      });
      this.meshesOfPart[i] = meshes;
      this.linesOfPart[i] = lines;
    });
    this.bodyMaterials = [];
    this.setMechanism(mech);
  }

  // Switches to a mechanism worked out afresh (after a shift): the bodies may have changed.
  // `whole`: the body each body moves with (see Kinematics.whole), where some hold fast to others.
  setMechanism(mech: Mechanism, whole: (body: number) => number = (body) => body) {
    this.mech = mech;
    this.wholeOf = mech.bodies.map((_, body) => whole(body));
    this.loopOfLink.clear();
    (mech.loops ?? []).forEach((loop, k) => loop.links.forEach((part) => this.loopOfLink.set(part, k)));
    // A colour for each body and, after them, for each loop (see groupOf).
    while (this.bodyMaterials.length < mech.bodies.length + (mech.loops ?? []).length) {
      const i = this.bodyMaterials.length;
      // Bodies of one colour share its material, so that their parts of one shape are drawn together
      // (see instancing.ts).
      this.bodyMaterials.push(i < BODY_COLOURS.length ? new MeshStandardMaterial({ color: BODY_COLOURS[i], roughness: 0.6 }) : this.bodyMaterials[i % BODY_COLOURS.length]);
    }
    this.frozenBodies.clear();
    this.focusBodies = null;
    this.looseParts = new Set(mech.loose);
  }

  // What a part is shown with: its body, or, for a link of a track or chain, its loop (numbered
  // after the bodies). A loop's links move as one, round their loop, whatever body each is filed
  // under (the one nearest it: the wheel it wraps, or the frame its run lies along), so they are
  // lit, coloured, faded and outlined as one, and not with those bodies: the 856 Bulldozer's
  // tracks showed as four pieces each, two of them lit with the whole chassis.
  private groupOf(part: number): number {
    const loop = this.loopOfLink.get(part);
    return loop === undefined ? this.wholeOf[this.mech.bodyOf[part]] : this.mech.bodies.length + loop;
  }

  // Whether one of the bodies in `bodies` is the part's own, or, for a link, a wheel of its loop.
  private among(bodies: Set<number>, part: number): boolean {
    const loop = this.loopOfLink.get(part);
    const body = this.mech.bodyOf[part];
    if (loop === undefined) return bodies.has(body) || bodies.has(this.wholeOf[body]);
    return this.mech.loops[loop].wheels.some((w) => bodies.has(w.body));
  }

  // Whether anything glows for the pointer or a drag as the options are: else a new part under the pointer
  // changes no look, and needs no update.
  pointerGlows(): boolean {
    return this.playHints ? this.playGlow === 'all' : this.hints;
  }

  // Applies everything above. Call after changing any of the public fields.
  update() {
    const start = performance.now();
    // Fill, with a yellow glow on the hovered part and a fainter one on the rest of its body
    const hoveredGroup = this.hoveredPart >= 0 ? this.groupOf(this.hoveredPart) : -1;
    const pointerGlows = this.pointerGlows();
    const hinting = pointerGlows && this.playHints && this.hovering && !this.playing;
    this.meshesOfPart.forEach((meshes, part) => {
      const group = this.groupOf(part);
      const glow: Glow | null = this.playGlow !== 'none' && this.rowParts?.has(part)
        ? 'piece'
        : !pointerGlows || (!this.hints && !hinting)
        ? null
        : this.evenGlow || hinting
        ? group === hoveredGroup
          ? hinting ? this.hoverGlow : 'piece'
          : hoveredGroup >= 0 && this.faint && this.carried && this.among(this.carried, part)
            ? 'carried'
            : null
        : part === this.hoveredPart
          ? 'part'
          : group === hoveredGroup
            ? 'body'
            : null;
      const faded = this.focusBodies !== null && !this.among(this.focusBodies, part) && glow === null;
      const look = (m: Material) => (faded ? this.fading(m) : this.glowing(m, glow));
      for (const mesh of meshes) {
        const base = this.showBodyColours ? this.bodyMaterials[group] : this.originalMaterial.get(mesh)!;
        mesh.material = Array.isArray(base) ? base.map(look) : look(base);
      }
      for (const line of this.linesOfPart[part]) line.visible = !faded;
    });

    // Outlines
    const partsOf = (test: (part: number) => boolean) => this.partObjects.filter((_, part) => test(part));
    // With Tech Hints off, only the model in its own colours (Erik's goal, decision 695): no frozen or
    // kept-turning outline. The loose parts' (Warnings) and the address's (show=) are their own choices.
    this.outlines.set('frozen', this.hints ? partsOf((p) => this.among(this.frozenBodies, p)) : []);
    this.outlines.set('loose', this.drawWarnings ? partsOf((p) => this.looseParts.has(p)) : []);
    // Only the part that was Ctrl-clicked, not the rest of its body.
    this.outlines.set('driven', this.hints ? partsOf((p) => p === this.drivenPart) : []);
    this.outlines.set('shown', partsOf((p) => this.shownParts.has(p)));

    // Badges: one ⚠ per loose part.
    for (const badge of this.badges) badge.removeFromParent();
    this.badges = [];
    for (const part of this.looseParts) this.addBadge(part, '⚠', 'loose');
    this.updateMs = Math.max(this.updateMs, performance.now() - start);
  }

  // How long a change of the glow took the page, in ms: where the middle one of the last ten is over
  // GLOW_MS, what a drag carries is left off for this model.
  noteGlowTime(ms: number) {
    this.glowTimes.push(ms);
    if (this.glowTimes.length > 10) this.glowTimes.shift();
    if (this.glowTimes.length === 10 && [...this.glowTimes].sort((a, b) => a - b)[5] > GLOW_MS) this.faint = false;
  }

  // Outlines two parts in red for a moment, with Tech Hints on: they'd have run into each other, so the drag stopped.
  flashBlocked(parts: number[]) {
    // Named in the browser's console too, for anyone asking what a model ran into.
    console.debug('blocked by', parts.map((p) => `p${p} ${this.partObjects[p]?.userData?.fileName ?? ''}`).join(' and '));
    if (!this.hints) return; // with Tech Hints on (decision 695; under Warnings before)
    this.outlines.set('blocked', parts.map((p) => this.partObjects[p]));
    clearTimeout(this.blockedTimer);
    this.blockedTimer = setTimeout(() => this.outlines.set('blocked', []), 700);
  }

  // A copy of the material that glows as `glow` says (see glowOn). Copies are cached.
  private glowing(material: Material, glow: Glow | null): Material {
    if (!glow || !(material instanceof MeshStandardMaterial)) return material;
    const key = material.uuid + glow;
    let copy = this.glowCache.get(key);
    if (!copy) {
      const lit = material.clone();
      const { colour, light, strength } = glowOn(material.color, glow);
      lit.color = colour;
      lit.emissive = light;
      lit.emissiveIntensity = strength;
      copy = lit;
      this.glowCache.set(key, copy);
    }
    return copy;
  }

  // A see-through copy of the material, for a part outside the drivetrain focus. Copies are cached.
  private fading(material: Material): Material {
    const key = material.uuid + 'faded';
    let copy = this.glowCache.get(key);
    if (!copy) {
      copy = material.clone();
      copy.transparent = true;
      copy.opacity = FADED_OPACITY;
      copy.depthWrite = false;
      this.glowCache.set(key, copy);
    }
    return copy;
  }

  private addBadge(part: number, icon: string, kind: string) {
    const element = document.createElement('div');
    element.className = `badge badge-${kind}`;
    element.textContent = icon;
    const badge = new CSS2DObject(element);
    // At the middle of the part, in the part's own coordinates so it moves with the part.
    const obj = this.partObjects[part];
    obj.updateWorldMatrix(true, true);
    const centre = new Box3().setFromObject(obj).getCenter(new Vector3());
    badge.position.copy(obj.worldToLocal(centre));
    obj.add(badge);
    this.badges.push(badge);
  }
}
