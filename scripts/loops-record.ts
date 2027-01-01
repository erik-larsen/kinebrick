// What scripts/loops.ts keeps of a set's chains, tracks and belts (data/loops/<set>.json), and when such a record is at fault as a
// whole. Apart from it, for those that only read the records.

export interface LoopRecord {
  file: string;
  loop: number;
  links: number;
  first: string; // its first link, "p2772 57518.dat"
  standing: number; // its widest joint in the model file (LDU)
  widest: number | null; // and as it runs, null where it has no path
  at: number | null; // how far it has gone there
  shared?: number; // pins that share a hole with another's: links the file lacks or doubles
  why?: string; // why it has no path
  known?: string;
  carries?: string[]; // the parts its links carry (loop-riders.ts); where they are drawn, only the page's half sees
  gap?: { wide: number; widest: number }; // of one that doesn't close up (loop-joints.ts)
  faults?: string[];
}
// A set's record, with no loops for a set that has none: so a set that was never measured is told from it. `had`: how many loops it had before, where fewer are read now; `unread`: its models that can't be read. A loop that
// the reading drops is measured by nothing, so the record stays and says so until the loop is back, or someone has looked and
// taken the file away.
export interface LoopsRecord {
  set: string;
  loops: LoopRecord[];
  had?: number;
  unread?: string[];
}
export function recordOf(set: string, loops: LoopRecord[], unread: string[], was: LoopsRecord | null): LoopsRecord {
  const had = Math.max(was?.had ?? 0, was?.loops.length ?? 0);
  return { set, loops, ...(had > loops.length ? { had } : {}), ...(unread.length ? { unread } : {}) };
}
// What is wrong with a set's record as a whole, in words.
export const recordFaults = ({ loops, had, unread }: LoopsRecord): string[] => [
  ...(had ? [`${had - loops.length} of its ${had} loops of links ${had - loops.length === 1 ? 'is' : 'are'} read no more`] : []),
  ...(unread ?? []).map((why) => `can't be read: ${why}`),
];
