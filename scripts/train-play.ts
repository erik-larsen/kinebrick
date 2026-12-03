// How far a train's flanged wheelsets may stand across the track (decision 489): each one's play,
// read from its wheels' shapes against the rail's section, as decision 481 measured the 10194's by
// hand. The check (train-checks.ts) watches every such wheelset across the track as a train runs,
// a rider or not, and a lap in which one stands farther across than its play, and the reading's
// own allowance for how exactly parts are drawn and placed (ALIGN_TOLERANCE), is not run.
//
// The rail: a cut across the middle of the layout's straight piece (as placed at its origin, its
// length along x), as segments in (across, height). At each depth below the top of the rail a
// wheel stands on, the rail's inner edge there: the inmost of the cut's crossings at that height
// that is not out from the rail head's inner edge at its top (the 9V rail's sloped head, the 12V
// rail's square one, whose top a 12V motor's tyre overhangs).
//
// A wheel: its shape's points below its axle, by their distance from the axle (r) and how far in
// they stand along it, towards the wheelset's middle. Its tread stands on the rail at its running
// radius R; its flange is what reaches past its tread and the tread's edge; at depth d its
// flange's face towards the rail is the outmost of its points at radius R + d. Its gap at that
// depth: from that face out to the rail's inner edge. Its play: the least gap over the depths its
// flange reaches (none where nothing of it reaches past its tread: a flangeless wheel, the 10194's
// blind driver). A wheelset's play: the lesser of its two wheels', with its middle on the track's
// line.
//
// What it doesn't watch (decision 494): the 70720c01, the 57877c01 and the 57878, the commonest 9V
// wheelsets, have their treads drawn at radius 20 to 21 against a running radius of 22, so no
// points stand within a band of R and no flange is found; they get no play and aren't watched.
// Eleven wheel kinds are (the 243, 243c01, 2895, 2927, 501ac01, 501bc01, 50254, 55423, 85489a,
// 995 and 996). The drawings don't settle where a wheel stands on its rail to a tenth of an LDU
// (its drawn tread against its running radius, its flange's root, a flange dipping below the
// sleepers as drawn): each other way of reading it mended one wheel kind and broke another.
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Matrix4, Vector3 } from 'three';
import type { PartMesh } from '../src/collisions.ts';
import type { Mechanism } from '../src/mechanism.ts';
import { railPieces, straightPiece, trackPiece } from '../src/track.ts';
import { partShapes } from './part-shapes.ts';

// One band of radius, and one step of depth (LDU): fine enough to follow a sloped face.
const BAND = 0.5;

export interface Wheelset {
  treads: [number, number]; // its two treads (indices into Mechanism.treads)
  parts: [number, number]; // their parts
  play: number; // how far its middle may stand across the track's line before a flange meets a rail (LDU)
}

// The segments of a shape cut by the plane x = 0 (in the part's own coordinates), as [z, y] pairs.
function cut(meshes: PartMesh[]): [number, number][][] {
  const out: [number, number][][] = [];
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const index = m.geometry.getIndex();
    const count = index ? index.count : pos.count;
    const at = (k: number, v: Vector3) => v.fromBufferAttribute(pos, index ? index.getX(k) : k).applyMatrix4(m.matrix);
    for (let k = 0; k + 2 < count; k += 3) {
      const tri = [at(k, a).clone(), at(k + 1, b).clone(), at(k + 2, c).clone()];
      const points: [number, number][] = [];
      for (let e = 0; e < 3; e++) {
        const [p, q] = [tri[e], tri[(e + 1) % 3]];
        if ((p.x < 0) === (q.x < 0)) continue;
        const s = p.x / (p.x - q.x);
        points.push([p.z + s * (q.z - p.z), p.y + s * (q.y - p.y)]);
      }
      if (points.length === 2) out.push(points);
    }
  }
  return out;
}

// Where, across the track, a cut's segments cross the height y (LDraw's y points down).
function crossings(segments: [number, number][][], y: number): number[] {
  const out: number[] = [];
  for (const [[z1, y1], [z2, y2]] of segments) {
    if ((y1 - y) * (y2 - y) > 0 || y1 === y2) continue;
    out.push(z1 + ((y - y1) / (y2 - y1)) * (z2 - z1));
  }
  return out;
}

// The rail's section: from the layout's first straight piece of a flanged system (not a
// monorail's), as placed at its origin; or, where the layout has none (an oval of curves), from its
// system's own straight piece (a layout of single rails: the system of the pieces they make). Null
// if the layout has no flanged track.
export async function railSection(parts: { name: string; matrix: Matrix4 }[], shapes: PartMesh[][]): Promise<[number, number][][] | null> {
  let system: string | null = null;
  for (const [i, p] of parts.entries()) {
    const piece = trackPiece(p.name);
    if (!piece || piece.system === 'monorail') continue;
    system ??= piece.system;
    if (piece.kind === 'straight' && shapes[i]?.length) return cut(shapes[i]);
  }
  // Single rails (the 10277's): the system of the whole pieces they make (see railPieces).
  for (const piece of railPieces(parts)) system ??= trackPiece(piece.name)?.system ?? null;
  const straight = system && straightPiece(system);
  if (!straight) return null;
  const file = join(tmpdir(), `kinebrick-rail-${process.pid}.ldr`);
  writeFileSync(file, `1 7 0 0 0 1 0 0 0 1 0 0 0 1 ${straight}\n`);
  try {
    const [one] = await partShapes(file);
    return one?.shape.length ? cut(one.shape) : null;
  } finally {
    rmSync(file);
  }
}

// A wheel's points below its axle, as placed: [distance from the axle, how far along it towards
// `inward`].
// Only the part's meshes that hold the bottom of the wheel's tread, where it meets the rail: a
// motor drawn whole (the 12V's) has its case and its other wheels as meshes of their own.
function profile(meshes: PartMesh[], matrix: Matrix4, center: Vector3, axis: Vector3, inward: number, radius: number): [number, number][] {
  const out: [number, number][] = [];
  const v = new Vector3();
  const down = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
  const bottom = center.clone().addScaledVector(down, radius);
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const toWorld = matrix.clone().multiply(m.matrix);
    m.geometry.computeBoundingBox();
    // (In the mesh's own coordinates: a box turned with a car standing on a curve, made square to
    // the world again, grows to hold what it doesn't, a 12V motor's case its wheel's tread.)
    if (!m.geometry.boundingBox!.clone().expandByScalar(BAND).containsPoint(bottom.clone().applyMatrix4(toWorld.clone().invert()))) continue;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(toWorld).sub(center);
      const along = v.dot(axis);
      const off = v.clone().addScaledVector(axis, -along);
      if (off.y <= 0) continue; // above the axle (y points down): a motor's case, a wheel's top
      out.push([off.length(), along * inward]);
    }
  }
  return out;
}

// A wheel's gap to its rail at each depth its flange reaches, the least of them: null if nothing
// of it reaches past its tread. `lateral`: where its tread stands across the track from the
// wheelset's middle (its sign, the side), `top`: the height of that rail's top in the section.
function wheelPlay(points: [number, number][], radius: number, lateral: number, section: [number, number][][], top: number, topInner: number): number | null {
  // The flange: what reaches past the tread's radius, at or in from the tread's inner edge along
  // the axle (the tread: the points within a band of its radius; what reaches past it out from that
  // edge, a tyre's rounding, stands over the rail).
  const tread = points.filter(([r]) => Math.abs(r - radius) < BAND);
  if (!tread.length) return null;
  const edge = Math.max(...tread.map(([, u]) => u));
  const flange = points.filter(([r, u]) => r > radius + BAND / 2 && u >= edge - 1e-6);
  if (!flange.length) return null;
  const reach = Math.max(...flange.map(([r]) => r));
  let least: number | null = null;
  for (let d = BAND; radius + d <= reach + BAND / 2; d += BAND) {
    const band = flange.filter(([r]) => r >= radius + d - BAND / 2 && r < radius + d + BAND / 2);
    if (!band.length) continue;
    const face = Math.abs(lateral) - Math.min(...band.map(([, u]) => u)); // its face's distance out from the middle
    const inner = crossings(section, top + d)
      .map((z) => z * Math.sign(lateral))
      .filter((z) => z > 0 && z <= topInner + 1e-6);
    if (!inner.length) continue;
    const gap = Math.max(...inner) - face;
    least = least === null ? gap : Math.min(least, gap);
  }
  return least;
}

// Every flanged wheelset of a layout's trains, with its play: two train wheels' treads (or a
// motor's) on one axis line, a rider or not. `matrices`: the parts as placed.
export async function flangedWheelsets(mech: Mechanism, parts: { name: string; matrix: Matrix4 }[], matrices: Matrix4[], shapes: PartMesh[][], alignTolerance: number): Promise<Wheelset[]> {
  const section = await railSection(parts, shapes);
  if (!section) return [];
  const treads = mech.treads.map((t, i) => ({ t, i })).filter(({ t }) => ['train wheel', 'train motor'].includes(mech.roles[t.part]));
  const used = new Set<number>();
  const out: Wheelset[] = [];
  for (const a of treads) {
    if (used.has(a.i)) continue;
    // Its partner: the nearest other tread on its axis line.
    let partner: (typeof treads)[number] | null = null;
    for (const b of treads) {
      if (b.i === a.i || used.has(b.i)) continue;
      if (new Vector3().crossVectors(a.t.axis, b.t.axis).length() > 0.035) continue;
      const off = b.t.center.clone().sub(a.t.center);
      const along = off.dot(a.t.axis);
      if (off.clone().addScaledVector(a.t.axis, -along).length() > alignTolerance) continue;
      if (!partner || Math.abs(along) < Math.abs(partner.t.center.clone().sub(a.t.center).dot(a.t.axis))) partner = b;
    }
    if (!partner) continue;
    used.add(a.i).add(partner.i);
    const middle = a.t.center.clone().lerp(partner.t.center, 0.5);
    const axis = a.t.axis.clone().normalize();
    let play: number | null = null;
    for (const w of [a, partner]) {
      const lateral = w.t.center.clone().sub(middle).dot(axis);
      // (Its own half of the axle only: a motor drawn whole has both its wheels in one part.)
      const points = profile(shapes[w.t.part] ?? [], matrices[w.t.part], w.t.center, axis, -Math.sign(lateral), w.t.radius).filter(([, u]) => u < Math.abs(lateral));
      // The rail's top under the tread: the highest of the cut's points across its tread's width.
      const tread = points.filter(([r]) => Math.abs(r - w.t.radius) < BAND);
      if (!tread.length) continue;
      const width = tread.map(([, u]) => Math.abs(lateral) - u);
      const [lo, hi] = [Math.min(...width), Math.max(...width)];
      const under = section.flat().filter(([z]) => Math.abs(z) >= lo - BAND && Math.abs(z) <= hi + BAND && Math.sign(z) === Math.sign(lateral));
      if (!under.length) continue;
      const top = Math.min(...under.map(([, y]) => y));
      // The rail's inner edge at its top: its innermost point at that height under the tread.
      const topInner = Math.min(...under.filter(([, y]) => y <= top + 1e-6).map(([z]) => Math.abs(z)));
      const one = wheelPlay(points, w.t.radius, lateral, section, top, topInner);
      if (one !== null) play = play === null ? one : Math.min(play, one);
    }
    if (play !== null) out.push({ treads: [a.i, partner.i], parts: [a.t.part, partner.t.part], play });
  }
  return out;
}
