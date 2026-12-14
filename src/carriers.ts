// Carriers: for a part of a set's model that has no connection data (a sail, a cloth, a sticker
// sheet drawn as a part of its own), the part it is fixed to in the real set (data/carriers.json).
// Read without one it is loose, and rides on whatever is nearest or what it touches (see
// rideAlong), which is no safe guide: the 42074 Racing Yacht's mainsail rode on a small piece at the
// masthead, and stayed put as the boom it is clipped to swung (Erik, 2026-12-12). With an entry it
// rides on its carrier, also where the carrier moves. It gets no connection: a sail held at the
// masthead and on the boom would hold the boom fast. It stays loose (never in a motion's way, see
// Collisions.ignored), and is listed among the loose parts.
//
// Each entry names the part and its carrier by number and name ("p326 42074 - 6209851ap01"), as
// people read them and as a check: an entry whose numbers no longer name those parts is refused,
// and the refusal reported. The evidence is the booklet's page and step, with LEGO's PDF link.
// Entries are read as the set's model is read (by the check, the viewer and every script that reads
// a set's model), after its errata, whose part numbers they use.

import type { PlacedPart } from './ldr.ts';

export interface CarrierEntry {
  part: string; // the part with no connection data, e.g. "p326 42074 - 6209851ap01"
  by: string; // the part that carries it, e.g. "p275 32278"
  evidence: string; // the booklet's page and step, with LEGO's PDF link (url#page=N)
}

export type Carriers = Record<string, CarrierEntry[]>;

// The part number and name an entry gives ("p326 42074 - 6209851ap01"), or null.
function named(text: string): { n: number; name: string } | null {
  const m = /^p(\d+)\s+(.+)$/.exec(text.trim());
  return m ? { n: Number(m[1]), name: m[2].replace(/\.dat$/i, '').toLowerCase() } : null;
}

const nameOf = (part: PlacedPart) => part.name.replace(/\.dat$/i, '').toLowerCase();

// Sets each entry's part's carrier (PlacedPart.carrier) in the set's parts as read. The entries
// refused, and why.
export function applyCarriers(parts: PlacedPart[], entries: CarrierEntry[] | null | undefined): string[] {
  const refused: string[] = [];
  for (const e of entries ?? []) {
    const part = named(e.part);
    const by = named(e.by);
    const fits = (x: { n: number; name: string } | null) => !!x && !!parts[x.n] && nameOf(parts[x.n]) === x.name && !parts[x.n].removed;
    if (!fits(part) || !fits(by) || part!.n === by!.n) refused.push(`${e.part} by ${e.by}: ${!fits(part) ? e.part : e.by} names no such part`);
    else parts[part!.n].carrier = by!.n;
  }
  return refused;
}

// The set a model is of, from its menu name or its OMR file's path ("42074-1 Racing Yacht",
// "omr/42074-1 Racing Yacht.mpd"), or null.
export function setOfName(name: string): string | null {
  return /(?:^|[\\/])(\d+-\d+) [^\\/]*$/.exec(name)?.[1] ?? null;
}
