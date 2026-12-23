// Joins made by hand: two parts of a set's model that hold each other in the real set in a way no
// connection point shows (data/joins/<set>.json). A boom that slides between two beams by touch
// alone, a header that hangs on its feeder by hooks and its weight: read without a join they are
// loose, or ride on whatever is nearest. A join is the last resort. Where part data or a rule can
// join the two, that is what is made; and a join never overrules a joint the reading found: where
// the two parts are joined already, it does nothing (tests/joins.test.ts tells when that is so).
//
// A join isn't an erratum: the model file is right, and it moves no part. Entries are read as the
// set's model is read (by the check, the viewer and every script that reads a set's model), after
// its errata, whose part numbers they use. Each names its two parts by number and name ("p223
// 41239"), as people read them and as a check: an entry whose numbers no longer name those parts is
// refused, and the refusal reported. It says the kind of hold:
//   slide   the first slides on the second along a line (`along`, in the model's own directions)
//   fixed   the two move as one
//   mesh    two gears turn each other at the ratio of their teeth (`teeth`), as spur gears or as a
//           crown gear and its pinion do (`as`)
// and why it holds, one of the REASONS. It applies once signed off, as an erratum does.

import { setOfFile } from './errata.ts';
import type { PlacedPart } from './ldr.ts';

export const REASONS = ['guided by contact', 'hangs by a hook', 'rests by weight', 'clamped by friction', 'held by a stress fit', 'meshes as the booklet draws it'] as const;

export interface JoinEntry {
  id: string; // short and unique within the set
  part: string; // the first part, e.g. "p223 41239"
  on: string; // the second, e.g. "p105 32525"
  kind: 'slide' | 'fixed' | 'mesh';
  along?: [number, number, number]; // slide: the line it slides along
  as?: 'spur' | 'crown'; // mesh: how the gears meet; for a crown, the first part is the crown gear
  teeth?: [number, number]; // mesh: the two gears' teeth, the first part's first
  reason: (typeof REASONS)[number];
  page: string; // the booklet's page and step that show it, with LEGO's PDF link where there is one
  why: string; // one sentence: why no part data and no rule can make the joint
  functions: number[]; // the set's functions, by number, that need it to work
  signedOff?: { by: string; date: string; words?: string } | null;
}

export interface Joins {
  set: string;
  entries: JoinEntry[];
}

// A join as its first part carries it (PlacedPart.joins).
export interface Join {
  to: number; // the second part
  kind: JoinEntry['kind'];
  along?: [number, number, number];
  as?: 'spur' | 'crown';
  teeth?: [number, number];
}

// The set a model is of, from its path or its menu name: an OMR file's, or one of models/, named
// "8865-Test Car"; or null.
export function joinSetOf(name: string): string | null {
  const omr = setOfFile(name) ?? /(?:^|[\\/])(\d+-\d+) [^\\/]*$/.exec(name)?.[1];
  if (omr) return omr;
  const own = /(?:^|[\\/])(\d+)-[A-Za-z][^\\/]*$/.exec(name)?.[1];
  return own ? `${own}-1` : null;
}

// Puts each entry's join on its first part. The entries refused, and why. With `proposed`, those not
// yet signed off too.
export function applyJoins(parts: PlacedPart[], joins: Joins | null | undefined, proposed = false): string[] {
  const refused: string[] = [];
  const number = (text: string) => {
    const m = /^p(\d+)\s+(.+)$/.exec(text.trim());
    const part = m ? parts[Number(m[1])] : undefined;
    return part && !part.removed && part.name.replace(/\.dat$/i, '').toLowerCase() === m![2].replace(/\.dat$/i, '').toLowerCase() ? Number(m![1]) : -1;
  };
  for (const e of joins?.entries ?? []) {
    if (!e.signedOff && !proposed) continue;
    const [part, on] = [number(e.part), number(e.on)];
    if (part < 0 || on < 0 || part === on) {
      refused.push(`${e.id}: ${part < 0 ? e.part : e.on} names no such part`);
      continue;
    }
    if (!REASONS.includes(e.reason) || (e.kind === 'slide' && !e.along) || (e.kind === 'mesh' && (!e.as || !e.teeth))) {
      refused.push(`${e.id}: its kind or its reason isn't whole`);
      continue;
    }
    const join: Join = { to: on, kind: e.kind };
    if (e.along) join.along = e.along;
    if (e.as) join.as = e.as;
    if (e.teeth) join.teeth = e.teeth;
    parts[part].joins = [...(parts[part].joins ?? []), join];
  }
  return refused;
}
