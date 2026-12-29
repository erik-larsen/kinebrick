// The readings a check makes of a model's mechanism, kept so that a later check can tell whether
// they would all come out the same (decision 380's step 6). The check reads the mechanism as the
// model is loaded, and again whenever it frees pins, slides a part, shifts a gear or finds gears
// brought together: each time it asks for a reading (where every part is, the pins freed, the
// parts asked to slide) and goes on from what came back. Each request is kept with a digest of
// its answer, in order. Made again with today's reading and compared one by one, all the same
// (and nothing else that works the check changed) means the check would take the same path step
// for step, since each next request depends only on what came before.

import { Matrix4 } from 'three';
import type { AirPairing } from '../src/inference/air.ts';
import type { PlacedPart } from '../src/ldr.ts';
import type { Mechanism } from '../src/mechanism.ts';
import type { Obstacle } from '../src/obstacles.ts';
import { digestOf } from './value-digest.ts';

export interface Reading {
  kind: 'read' | 'free'; // a reading (loadModel's read), or one with every friction pin free (allFree)
  built?: true; // of the parts as loaded, as they are (read then uses the kept pivots)
  freed?: number[]; // the pins freed, in the order the check freed them
  slid?: number[]; // the parts asked to slide on their axles
  lasting?: string[]; // the meshes that last (see findMeshes)
  moved?: number[][]; // each part placed elsewhere than as loaded: its number, then its matrix
  odd?: true; // a part changed in more than its place: such a reading can't be made again
  got: string; // the digest of the mechanism that came back
}

interface Loaded {
  parts: PlacedPart[];
  mech: Mechanism;
  read: (placed: PlacedPart[], freed?: Set<number>, slid?: Set<number>, built?: Set<string> | null) => { parts: PlacedPart[]; mech: Mechanism; kin: unknown };
  allFree: (placed: PlacedPart[]) => Mechanism;
}

// What a set's list says of its model besides its functions, and the check goes by: the valves its hoseless
// cylinders are fed from, and what stands in its way. Both are to be given, so that no caller leaves one out.
export interface ListSays {
  airPairings: AirPairing[] | undefined;
  obstacles: Obstacle[] | undefined;
}

// Of that, what a check comes out by, for the digest of what works it (inputsOf in check-functions.ts). A
// pairing whole, as its source is written in the record too; an obstacle's note is for the reader only. Nothing
// where the list has neither, so that such a set's digest is as it was.
export function listedInputs({ airPairings, obstacles }: ListSays): Record<string, unknown> {
  return {
    ...(airPairings?.length ? { airPairings } : {}),
    ...(obstacles?.length ? { obstacles: obstacles.map((o) => o.parts) } : {}),
  };
}

// What was asked: the parts placed (as differences from the model as loaded), the pins and slides.
function asked(loaded: Loaded, placed: PlacedPart[]): Pick<Reading, 'built' | 'moved' | 'odd'> {
  if (placed === loaded.parts) return { built: true };
  const moved: number[][] = [];
  let odd = placed.length !== loaded.parts.length;
  placed.forEach((p, i) => {
    const was = loaded.parts[i];
    if (!was) return;
    const keys = Object.keys(p);
    if (keys.length !== Object.keys(was).length || keys.some((k) => k !== 'matrix' && (p as unknown as Record<string, unknown>)[k] !== (was as unknown as Record<string, unknown>)[k])) odd = true;
    const e = p.matrix.elements;
    if (e.some((x, k) => !Object.is(x, was.matrix.elements[k]))) moved.push([i, ...e]);
  });
  return { ...(moved.length ? { moved } : {}), ...(odd ? { odd: true as const } : {}) };
}

// Keeps every reading `loaded` is asked for from now on, after the one it was loaded with: its
// read and allFree are wrapped in place. The list returned grows as the check goes.
export function keepReadings(loaded: Loaded): Reading[] {
  const log: Reading[] = [{ kind: 'read', built: true, got: digestOf(loaded.mech) }];
  const read = loaded.read;
  const allFree = loaded.allFree;
  loaded.read = (placed, freed = new Set(), slid = new Set(), lasting = null) => {
    const now = read(placed, freed, slid, lasting);
    log.push({ kind: 'read', ...asked(loaded, placed), ...(freed.size ? { freed: [...freed] } : {}), ...(slid.size ? { slid: [...slid] } : {}), ...(lasting?.size ? { lasting: [...lasting] } : {}), got: digestOf(now.mech) });
    return now;
  };
  loaded.allFree = (placed) => {
    const mech = allFree(placed);
    log.push({ kind: 'free', ...asked(loaded, placed), got: digestOf(mech) });
    return mech;
  };
  return log;
}

// Makes each kept reading again on `loaded` (today's reading of the model) and says whether every
// one comes out the same; if not, which first differs and how. The same request is made once, also for
// several logs of one model, given the same `answers`.
export function sameReadings(loaded: Loaded, log: Reading[], answers = new Map<string, string>()): { same: true } | { same: false; at: number; why: string } {
  for (let at = 0; at < log.length; at++) {
    const r = log[at];
    if (r.odd) return { same: false, at, why: 'a part changed in more than its place' };
    const key = JSON.stringify({ ...r, got: undefined });
    let got = answers.get(key);
    if (got === undefined) {
      if (at === 0) got = digestOf(loaded.mech);
      else {
        let placed = loaded.parts;
        if (!r.built) {
          const moved = new Map((r.moved ?? []).map(([i, ...e]) => [i, e]));
          placed = loaded.parts.map((p, i) => ({ ...p, matrix: moved.has(i) ? new Matrix4().fromArray(moved.get(i)!) : p.matrix.clone() }));
        }
        got = r.kind === 'free' ? digestOf(loaded.allFree(placed)) : digestOf(loaded.read(placed, new Set(r.freed ?? []), new Set(r.slid ?? []), r.lasting ? new Set(r.lasting) : null).mech);
      }
      answers.set(key, got);
    }
    if (got !== r.got) return { same: false, at, why: `reading ${at + 1} of ${log.length} (${r.kind === 'free' ? 'every pin free' : r.built ? 'as loaded' : 'parts moved'}${r.freed ? `, ${r.freed.length} pins freed` : ''}${r.slid ? `, ${r.slid.length} slid` : ''}) differs` };
  }
  return { same: true };
}
