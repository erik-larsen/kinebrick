// Reads a model file as the viewer does, for the scripts that work its controls (probe-joints.ts,
// check-functions.ts): one of Kinebrick's own in models/, with its connection table and packed
// pieces, or (`omr`) a set from the OMR in omr/, as a model you open yourself would be read, with
// the whole LDraw library's table and primitives. Its mechanism, and its kinematics ready to move.

import { existsSync, readFileSync } from 'node:fs';
import { applyErrata, type Errata, setOfFile } from '../src/errata.ts';
import { applyCarriers, type Carriers } from '../src/carriers.ts';
import { applyJoins, joinSetOf } from '../src/joins.ts';
import { ConnectionTable, libraryConnections, markFlexible } from '../src/connections.ts';
import { DEFAULT_SCRUB, Kinematics } from '../src/kinematics.ts';
import { embeddedParts, modelSettings, parseModel, PlacedPart, type PlacedPath } from '../src/ldr.ts';
import { collisionKey, INSET, keptFileName, keptTouching, LAYOUT_INSET, LAYOUT_NEAR, NEAR, type PartMesh, shapesFrom, type Touching, touchingFrom } from '../src/collisions.ts';
import { partShapes } from './part-shapes.ts';
import { findLoosePins } from '../src/loosePins.ts';
import { inferMechanism } from '../src/mechanism.ts';
import { isRope } from '../src/inference/ropes.ts';
// The type apart: the check's code digest takes the line above out by its exact text (see codeDigest).
import type { Mechanism, Pivots } from '../src/mechanism.ts';
import { movePaths } from '../src/inference/loops.ts';
import { Box3, Vector3 } from 'three';
import { pivotsKey } from '../src/pivotsKey.ts';
import { isLayout } from '../src/track.ts';
import { freedKey, type KeptPress, pinsKey } from '../src/pinsKey.ts';
import { drawnDirectly, libraryCopy, piecesLines, piecesRole } from '../src/pack.ts';

// The parts' shapes are read with it (see partShapes), for what its loose parts touch (see
// touchingFrom, decision 259): or given, by a caller that has read them already.
export async function loadModel(file: string, omr: boolean, status: (now: string) => void = () => {}, shapes?: { shape: PartMesh[] }[]) {
  status('reading it');
  const { text, table, parts, paths, errata } = readParts(file, omr);
  status('reading its parts\' shapes');
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  // Read once, whoever asks first: the touches (or a rope drawn with no wind, see touchingFor), or
  // the loose parts' boxes below. (On a train layout, as its collision test has them: see isLayout.)
  let known = shapes;
  const readShapes = async () => (known ??= await partShapes(file, text, parts));
  const touching = await touchingFor(file, parts, async () => (await readShapes()).map((s) => s.shape), paths, isLayout(parts, roles));
  const name = file.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd)$/i, '');
  status('working out its mechanism');
  const kept = keptPivots(file, parts, table, roles);
  const press = keptPressPins(file, parts, table, roles);
  // The mechanism of the parts placed as given, ready to move: the model's own, or worked out
  // afresh after a shift moved some of them, as the viewer does; with the friction pins `freed`
  // left to turn (see pinsToFree), and the parts `slid` asked to slide on their axles (see
  // slidesAsked).
  // The parts' shapes, where a model has loose parts: their boxes say whether a tread rests on one
  // (see Mechanism.looseBoxes). Read only then, unless the caller gave them.
  const withMechanism = (placed: PlacedPart[], mech: Mechanism) => {
    if (known && mech.loose.length) mech.looseBoxes = looseBoxes(mech, placed, known);
    if (known) mech.loosePins ??= findLoosePins(mech, placed, known.map((s) => s.shape));
    const kin = new Kinematics(mech);
    kin.scrub = (modelSettings(text).scrub ?? DEFAULT_SCRUB * 100) / 100;
    return { parts: placed, mech, kin };
  };
  // What a path runs round (a hose's ends, a rope's pulleys, a band's wheels) takes the path with it
  // before the mechanism is read again, as in the viewer (see movePaths): each of its points goes as
  // the part nearest it as built has gone since. One thing differs: the viewer moves the points on
  // from its last reading, by the part nearest each there, and the check from the model as built each
  // time, so that a reading doesn't depend on those before it.
  const allPaths = [...new Set([...paths, ...parts.flatMap((p) => (p.path ? [p.path] : []))])];
  const movedPaths = (placed: PlacedPart[]) => {
    const moved = allPaths.map((path) => ({ ...path, points: path.points.map((q) => ({ ...q, center: q.center.clone(), axis: q.axis.clone() })) }));
    movePaths(moved, parts, parts.map((_, i) => i), parts.map((p, i) => placed[i].matrix.clone().multiply(p.matrix.clone().invert())));
    return moved;
  };
  // `built`: the model's meshes as built, for whoever reads it as the page does (see findMeshes).
  const read = (placed: PlacedPart[], freed = new Set<number>(), slid = new Set<number>(), built: Set<string> | null = null) => {
    if (placed === parts || !allPaths.length) return readAt(placed, paths, freed, slid, built);
    const moved = movedPaths(placed);
    const at = placed.map((p, i) => (p.path ? { ...p, path: moved[allPaths.indexOf(parts[i].path!)] } : p));
    return readAt(at, moved.slice(0, paths.length), freed, slid, built);
  };
  // What the rule for stuck actuators found in the readings of the parts as loaded, by the pins freed, for those
  // of the parts moved since (see Pivots), as in the viewer.
  const loadedPivots = new Map<string, Pivots>();
  const readAt = (placed: PlacedPart[], paths: PlacedPath[], freed: Set<number>, slid: Set<number>, built: Set<string> | null) => {
    const [asLoaded, key] = [placed === parts && !slid.size, freedKey(freed)];
    const mech = inferMechanism(placed, table, roles, paths, freed, false, asLoaded ? (freed.size ? (press?.pivots[key] ?? null) : kept) : (loadedPivots.get(key) ?? null), slid, touching, built);
    if (asLoaded && mech.pivots) loadedPivots.set(key, mech.pivots);
    return withMechanism(placed, mech);
  };
  // The mechanism with every friction pin free, for pinsToFree.
  const allFree = (placed: PlacedPart[]) => inferMechanism(placed, table, roles, paths, new Set(), true, null, new Set(), touching);
  const asBuilt = inferMechanism(parts, table, roles, paths, new Set(), false, kept, new Set(), touching);
  if (asBuilt.pivots) loadedPivots.set('', asBuilt.pivots);
  if (asBuilt.loose.length && !known) await readShapes();
  if (known) measureShapes(known, new Set(asBuilt.detached ?? []));
  return { name, text, table, errata, slides: modelSettings(text).slides, ...withMechanism(parts, asBuilt), read, allFree, touching };
}

// Each part's shape as it was read, before a collision test pulls it in by INSET where it lies (see
// shrink in src/collisions.ts): its box, and for a part of a detached assembly its points. Measured
// from the shape as it now is instead, a loose part's box was 0.25 LDU smaller on every side in each
// reading after the first collision test than in the readings before it, and than in the viewer; and
// the check's --skip, which tests no collisions, never made such a reading the same again.
const measured = new WeakMap<PartMesh[], { box: Box3; points?: Vector3[] }>();
function measureShapes(shapes: { shape: PartMesh[] }[], detached: Set<number>) {
  shapes.forEach(({ shape }, i) => {
    const had = measured.get(shape);
    if (had && (had.points || !detached.has(i))) return;
    const box = new Box3();
    const points: Vector3[] = [];
    for (const m of shape) {
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
      const position = m.geometry.getAttribute('position');
      if (detached.has(i)) for (let k = 0; k < position.count; k++) points.push(new Vector3().fromBufferAttribute(position, k).applyMatrix4(m.matrix));
    }
    measured.set(shape, { box: had?.box ?? box, ...(detached.has(i) ? { points } : {}) });
  });
}

// Each loose part's box as placed, from its shape (see Mechanism.looseBoxes and measureShapes).
export function looseBoxes(mech: Mechanism, placed: PlacedPart[], shapes: { shape: PartMesh[] }[]): { part: number; min: Vector3; max: Vector3; lowest?: number }[] {
  const detached = new Set(mech.detached ?? []);
  return mech.loose.flatMap((i) => {
    const shape = shapes[i] && measured.get(shapes[i].shape);
    if (!shape || shape.box.isEmpty()) return [];
    const box = shape.box.clone().applyMatrix4(placed[i].matrix);
    // A detached assembly's part: how low its shape reaches, from its points (a box overstates a
    // tilted part's), for the floor (see Kinematics.findGround).
    if (!detached.has(i) || !shape.points) return [{ part: i, min: box.min, max: box.max }];
    let lowest = -Infinity;
    const p = new Vector3();
    for (const point of shape.points) lowest = Math.max(lowest, p.copy(point).applyMatrix4(placed[i].matrix).y);
    return [{ part: i, min: box.min, max: box.max, lowest }];
  });
}

// What the model's loose parts touch as built (see touchingFrom): from its kept first collision
// pass (data/collisions/<model>.json, made by npm run collisions), whose near pairs are the same
// test's answers (a path's parts given no shape in both), where its key matches the parts as read; else worked out from the parts' shapes,
// read only then (decision 274's open point). KINEBRICK_KEPT_TOUCHES=0 always works it out, for
// comparing.
// With the parts' shapes on it (see shapesFrom), where the model draws a rope: one with no wind
// round a drum (decision 466), or one with circles whose drum the string rule may have to find at
// either end (see findStrings). Read only then, if the kept file answers the rest.
// On a train layout (`layout`, see isLayout) the key and the worked-out answer take the layout's
// inset and near, so a file kept with the Technic values never serves a layout.
export async function touchingFor(file: string, parts: PlacedPart[], shapes: () => Promise<PartMesh[][]>, paths?: PlacedPath[], layout = false): Promise<Touching> {
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  const ropy = (paths ?? []).some((p) => !p.looped && isRope(p, roles));
  const kept = `data/collisions/${keptFileName(file)}.json`;
  if (process.env.KINEBRICK_KEPT_TOUCHES !== '0' && existsSync(kept) && existsSync('data/collisions/library.json')) {
    const { key, near } = JSON.parse(readFileSync(kept, 'utf-8'));
    const release = JSON.parse(readFileSync('data/collisions/library.json', 'utf-8')).release;
    if (key === (await collisionKey(parts, release, layout ? LAYOUT_INSET : INSET, layout ? LAYOUT_NEAR : NEAR))) {
      const touching = keptTouching(near);
      if (ropy) touching.shapes = shapesFrom((await shapes()).map((s, i) => (parts[i]?.path || parts[i]?.flexible ? [] : s)));
      return touching;
    }
  }
  // A path's parts (a chain's links, a hose's segments) have no shape here, as in the viewer and
  // the collision pass (main.ts): they only show where the path runs. Until 2026-11-21 the scripts
  // gave them their shapes, and the check's mechanism differed from the viewer's in the models with
  // a path a loose part touches.
  const meshes = (await shapes()).map((s, i) => (parts[i]?.path || parts[i]?.flexible ? [] : s));
  const touching = touchingFrom(meshes, parts.map((p) => p.matrix), layout);
  if (ropy) touching.shapes = shapesFrom(meshes);
  return touching;
}

// The pins the rule for stuck actuators frees in the model, as kept for it (see keptPivots.ts in
// src/, and npm run pivots), if its kept file's key matches; null if not, and the rule is
// worked out as the model is read. KINEBRICK_KEPT_PIVOTS=0 always works it out, for comparing.
export function keptPivots(file: string, parts: PlacedPart[], table: ConnectionTable, roles: Record<string, string>): number[] | null {
  const kept = `data/pivots/${keptFileName(file)}.json`;
  if (process.env.KINEBRICK_KEPT_PIVOTS === '0' || !existsSync(kept)) return null;
  const { key, pins } = JSON.parse(readFileSync(kept, 'utf-8'));
  return key === pivotsKey(parts, table, roles) ? pins : null;
}

// The pins a press on a part frees in the model, and the rule for stuck actuators' pins with them, as
// kept for it (see keptPins.ts in src/, and npm run pins), if its kept file's key matches; null if
// not, and a reading with pins freed works the rule out. KINEBRICK_KEPT_PINS=0 never takes them.
export function keptPressPins(file: string, parts: PlacedPart[], table: ConnectionTable, roles: Record<string, string>): KeptPress | null {
  const kept = `data/pins/${keptFileName(file)}.json`;
  if (process.env.KINEBRICK_KEPT_PINS === '0' || !existsSync(kept)) return null;
  const read: KeptPress = JSON.parse(readFileSync(kept, 'utf-8'));
  return read.key === pinsKey(parts, table, roles) ? read : null;
}

// A model's parts, in the order the scripts number them ("p483 3736"), with its connection table:
// read as loadModel reads them, without working out its mechanism.
export function readParts(file: string, omr: boolean) {
  const original = readFileSync(file, 'utf-8');
  const name = file.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd)$/i, '');
  const packedModels: Record<string, { primitives: string[]; pieces: Record<string, string[]> }> = JSON.parse(readFileSync('packed/models.json', 'utf-8'));
  let table: ConnectionTable;
  let isPrimitive: (n: string) => boolean;
  let piecesOf: (n: string) => string[] | null;
  // A model's text's parts read as their pieces, given that text (see piecesFor below).
  let piecesFor: (text: string) => (n: string) => string[] | null = () => (n) => piecesOf(n);
  if (omr) {
    table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
    const primitives = new Set<string>(JSON.parse(readFileSync('packed/primitives.json', 'utf-8')));
    // The parts read as their pieces: every such part in the library.
    const pieces: Record<string, string[]> = JSON.parse(readFileSync('packed/pieces.json', 'utf-8'));
    isPrimitive = (n) => drawnDirectly(n, primitives);
    piecesOf = (n) => pieces[n] ?? null;
    // A part the OMR embeds in the model's file ("42108 - 40918-f1.dat") is read as its pieces if
    // the library's part of that name is, and as the model file's own text has them, as the viewer
    // reads it (piecesRole and piecesLines in src/pack.ts): the 42099 embeds its 46490c01 hubs
    // built of "42099 - u9475", where the library's have 46434.
    const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
    piecesFor = (text) => {
      const embedded = embeddedParts(text);
      // An embedded copy that comes to the library's pieces is read as the library's (decision 562,
      // libraryCopy in src/pack.ts).
      const library = (n: string) => {
        for (const dir of ['ldraw/parts/', 'ldraw/p/']) if (existsSync(dir + n)) return readFileSync(dir + n, 'utf-8');
        return null;
      };
      const copies = new Map<string, string | undefined>();
      return (n) => {
        if (!embedded.has(n)) return pieces[n] ?? null;
        if (!copies.has(n)) copies.set(n, libraryCopy(n, embedded, roles, library));
        const lib = copies.get(n);
        if (lib) return pieces[lib] ?? null;
        const role = piecesRole(n, roles, embedded);
        return role ? piecesLines(role, embedded.get(n)!) : null;
      };
    };
  } else {
    table = JSON.parse(readFileSync('data/connections.json', 'utf-8'));
    const packed = packedModels[name];
    const primitives = new Set(packed?.primitives ?? []);
    isPrimitive = (n) => primitives.has(n);
    piecesOf = (n) => packed?.pieces[n] ?? null;
  }
  // A set's model file is read with its errata (src/errata.ts); with KINEBRICK_PROPOSED=1 (the
  // check's --proposed), those not yet signed off too; with KINEBRICK_NO_ERRATA=1, none (the file
  // as it was, for scripts/near-misses.ts's tests on errata already held).
  const errata = process.env.KINEBRICK_NO_ERRATA === '1' ? null : readErrata(file);
  let asIs: PlacedPart[] | null = null;
  const partAt = (n: number) => (asIs ??= parseModel(original, isPrimitive, piecesFor(original)).parts)[n]?.name;
  const { text, applied, refused } = applyErrata(original, errata, process.env.KINEBRICK_PROPOSED === '1', partAt);
  const { parts, paths, shapes } = parseModel(text, isPrimitive, piecesFor(text));
  markFlexible(parts, table);
  // The carriers of its parts with no connection data (src/carriers.ts), refused ones reported with the errata's.
  const set = setOfFile(file);
  const carriers: Carriers = JSON.parse(readFileSync('data/carriers.json', 'utf-8'));
  refused.push(...applyCarriers(parts, set ? carriers[set] : null).map((why) => `carrier ${why}`));
  // The joins made by hand (src/joins.ts); with KINEBRICK_NO_JOINS=1, none.
  const joinSet = joinSetOf(file);
  const joinFile = `data/joins/${joinSet}.json`;
  if (joinSet && process.env.KINEBRICK_NO_JOINS !== '1' && existsSync(joinFile)) {
    refused.push(...applyJoins(parts, JSON.parse(readFileSync(joinFile, 'utf-8')), process.env.KINEBRICK_PROPOSED === '1').map((why) => `join ${why}`));
  }
  return { text, table, parts, paths, shapes, errata: { applied, refused } };
}

// The errata for the set a model file is of (data/errata/<set>.json), or null.
export function readErrata(file: string): Errata | null {
  const set = setOfFile(file);
  const path = set ? `data/errata/${set}.json` : '';
  return set && existsSync(path) ? JSON.parse(readFileSync(path, 'utf-8')) : null;
}
