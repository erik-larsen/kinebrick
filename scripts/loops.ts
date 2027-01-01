// The gate's check that chains, tracks and belts hold together, its half without a page: each loop of links of every set's
// models is laid as the viewer lays it (src/loop-links.ts), for one whole round (one that doesn't close up, as far as what closes it goes), and its widest joint is held against the
// widest in the model file (scripts/loop-joints.ts). The page's half is in the Play test and the sweep, which see what is drawn
// but seldom a whole round of it, and a loop that no row moves never.
//
//   npx --no-install tsx scripts/loops.ts [set...]     writes data/loops/<set>.json for each set with a loop; exits with 1 where
//                                                      one fails, a model can't be read, or a set has fewer loops than its
//                                                      record had

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import type { PlacedPath } from '../src/ldr.ts';
import { linksOf } from '../src/loop-links.ts';
import { LoopPath } from '../src/paths.ts';
import { loadModel, readParts } from './load-model.ts';
import { loopRiders } from './loop-riders.ts';
import { heldOn, KNOWN, loopFaults, loopToRead, pointOn, shared, widestOf, type LoopSeen } from './loop-joints.ts';

const STEP = 5; // LDU between the places at which a loop is measured
// How far the chains that don't close up go, both ways from the model file (LDU of travel), read on a page with Play's motor taking
// what closes them to both ends of its way. One that is not here fails.
const OPEN_WAYS: Record<string, [number, number]> = {
  '8835-1': [-117.3, 150], // its forks, 1 January 2027
};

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
// A set's record. `had`: how many loops it had before, where fewer are read now; `unread`: its models that can't be read. A loop that
// the reading drops is measured by nothing, so the record stays and says so until the loop is back, or someone has looked and
// taken the file away.
export interface LoopsRecord {
  set: string;
  loops: LoopRecord[];
  had?: number;
  unread?: string[];
}
export function recordOf(set: string, loops: LoopRecord[], unread: string[], was: LoopsRecord | null): LoopsRecord | null {
  const had = Math.max(was?.had ?? 0, was?.loops.length ?? 0);
  if (!loops.length && !had && !unread.length) return null;
  return { set, loops, ...(had > loops.length ? { had } : {}), ...(unread.length ? { unread } : {}) };
}
// What is wrong with a set's record as a whole, in words.
export const recordFaults = ({ loops, had, unread }: LoopsRecord): string[] => [
  ...(had ? [`${had - loops.length} of its ${had} loops of links ${had - loops.length === 1 ? 'is' : 'are'} read no more`] : []),
  ...(unread ?? []).map((why) => `can't be read: ${why}`),
];

const round = (v: number) => Math.round(v * 100) / 100;

// How far a loop goes, and where what closes it is then: once round, or, where it doesn't close up (PlacedPath.ends) and
// something else closes it, as far as that goes, which is straight along. The 42021's track only has a seam in its file, 5 LDU
// wide, which nothing closes: it goes round.
function wayOf(set: string, closed: boolean, { links, path }: { links: number[]; path: PlacedPath }, starts: Matrix4[]): { from: number; to: number; closer: ((travel: number) => Vector3) | null } {
  const line = new LoopPath(path.points, true);
  if (!path.ends || !closed) return { from: 0, to: line.length, closer: null };
  const [from, to] = OPEN_WAYS[set] ?? [0, 0];
  const along = links.map((i) => line.nearest(new Vector3().setFromMatrixPosition(starts[i]))).sort((a, b) => a - b);
  const next = (k: number) => along[k + 1] ?? along[0] + line.length;
  const gap = along.reduce((best, _, k) => (next(k) - along[k] > next(best) - along[best] ? k : best), 0);
  const at = (s: number) => new Vector3().setFromMatrixPosition(line.frameAt(s));
  const middle = (along[gap] + next(gap)) / 2;
  const run = at(middle + 1).sub(at(middle)).normalize();
  return { from, to, closer: (travel) => run.clone().multiplyScalar(travel) };
}

export async function loopsOf(set: string, file: string): Promise<LoopRecord[]> {
  const omr = file.startsWith('omr/');
  if (!readParts(file, omr).parts.some((p) => p.path?.looped)) return [];
  const { parts, mech } = await loadModel(file, omr);
  const { riders } = loopRiders(file, mech.loops.map(({ links, path }) => ({ links, circles: path.points })));
  return mech.loops.flatMap((loop, l): LoopRecord[] => {
    if (loop.links.length < 3) return []; // a rubber band, drawn afresh at every place
    const starts = parts.map((p) => p.matrix);
    const { joints, standing, pitch, gap } = loopToRead(l, loop.links, loop.links.map((i) => parts[i].name), loop.links.map((i) => starts[i]), !!loop.path.ends);
    const { at: laid, why } = linksOf(mech, l, starts);
    let widest = why === null ? 0 : null;
    let at = why === null ? 0 : null;
    let gapWidest = gap?.wide ?? 0;
    let off = 0;
    let lost = 0;
    let rider: LoopSeen['rider']; // of an open chain: what closes it, which goes straight along with it
    if (why === null) {
      // As the model opens, every link is where the file has it.
      off = Math.max(...laid(0).map((m, i) => new Vector3().setFromMatrixPosition(m).distanceTo(new Vector3().setFromMatrixPosition(starts[loop.links[i]]))));
      const { from, to, closer } = wayOf(set, riders[l].length > 0, loop, starts);
      const closing = closer ? riders[l].map((r) => ({ ...r, held: heldOn(r, starts), start: new Vector3().setFromMatrixPosition(starts[r.part]) })) : [];
      for (let step = from; step < to + STEP; step += STEP) {
        const travel = Math.min(step, to);
        const now = laid(travel);
        const open = widestOf(joints, now);
        const wide = gap ? widestOf([gap.joint], now) : 0;
        const held = closing.map(({ part, link, held, start }) => ({ part, link, off: pointOn(now[loop.links.indexOf(link)], held).distanceTo(closer!(travel).add(start)) }));
        if (![open, wide, ...held.map((r) => r.off)].every(Number.isFinite)) {
          lost++;
          continue;
        }
        if (open > widest!) [widest, at] = [open, travel];
        gapWidest = Math.max(gapWidest, wide);
        for (const r of held) if (r.off > (rider?.off ?? 0)) rider = r;
      }
    }
    const faults = loopFaults(set, { standing, widest, pitch, off, rider, lost, ...(gap ? { gap: { wide: gap.wide, widest: gapWidest } } : {}) });
    if (loop.path.ends && riders[l].length && !OPEN_WAYS[set]) faults.push(`it doesn't close up, and how far it goes is not known: read it on a page (OPEN_WAYS)`);
    const pins = shared(joints);
    const first = loop.links[0];
    return [
      {
        file, loop: l, links: loop.links.length, first: `p${first} ${parts[first].name}`, standing: round(standing), widest: widest === null ? null : round(widest), at,
        ...(gap ? { gap: { wide: round(gap.wide), widest: round(gapWidest) } } : {}), ...(pins ? { shared: pins } : {}), ...(why ? { why } : {}), ...(KNOWN[set] ? { known: KNOWN[set].why } : {}), ...(riders[l].length ? { carries: riders[l].map((r) => `p${r.part} on p${r.link}${r.near ? ', joined to nothing there' : ''}`) } : {}), ...(faults.length ? { faults } : {}),
      },
    ];
  });
}

if (process.argv[1]?.endsWith('loops.ts')) {
  const wanted = process.argv.slice(2);
  const all = readdirSync('data/sets').filter((f) => /^\d+-\d+\.json$/.test(f)).map((f) => f.replace('.json', ''));
  const unknown = wanted.filter((set) => !all.includes(set));
  if (unknown.length) throw new Error(`no such set: ${unknown.join(', ')}`);
  mkdirSync('data/loops', { recursive: true });
  let [sets, loops, failed] = [0, 0, 0];
  for (const set of wanted.length ? wanted : all) {
    const { curated } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
    const files = new Set<string>([curated?.model, ...(curated?.functions ?? []).map((f: { model?: string }) => f.model)].filter((f) => typeof f === 'string'));
    const found: LoopRecord[] = [];
    const unread: string[] = [];
    for (const file of files) {
      try {
        found.push(...(await loopsOf(set, file)));
      } catch (e) {
        unread.push(`${file}: ${(e as Error).message.split('\n')[0]}`);
      }
    }
    const kept = `data/loops/${set}.json`;
    const record = recordOf(set, found, unread, existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf-8')) : null);
    if (!record) continue;
    if (found.length) sets++;
    loops += found.length;
    writeFileSync(kept, `${JSON.stringify(record, null, 1)}\n`);
    for (const why of recordFaults(record)) {
      failed++;
      console.log(`${set}: ${why}${record.had ? ` (if that is right, take ${kept} away and run this again)` : ''}`);
    }
    for (const l of found) {
      if (!l.faults) continue;
      failed++;
      console.log(`${set}: the loop of ${l.links} links from ${l.first}: ${l.faults.join('; ')}${l.why ? ` (${l.why})` : ''}`);
    }
  }
  console.log(`${loops} loops in ${sets} sets, ${failed} faults`);
  process.exit(failed ? 1 : 0);
}
