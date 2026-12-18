// usage: npx tsx scripts/probes/gravity-rank.ts: for the orchestrator's last order of the gravity
// trial (17 December 2026), one JSON line for each set and for each open line of its gravity record
// (sorted as a file fault candidate, a reading fault candidate, or not sorted).
// For a set: how many pin-and-hole pairs the reading's own fit test (findConnections) would newly
// join at a margin of 2, 3 and 3.5 LDU where it joins up to 1 today, how many of them join two
// bodies, and how many of those touch no open line.
// For a line: the functions of the set's list that name a part of its falling bodies, or a part of
// a pin-and-hole pair that a wider margin would join across its edge, as control, moves, stays,
// first step or in the check's detail; and the least of the margins 2, 3, 3.5 and 6 that joins
// such a pair.
import { readdirSync, readFileSync } from 'node:fs';
import { findConnections } from '../../src/inference/fits.ts';
import { worldCylinders } from '../../src/inference/shared.ts';
import { loadModel } from '../load-model.ts';

const MARGINS = [2, 3, 3.5, 6];
const OPEN = ['file fault candidate', 'reading fault candidate', 'not sorted'];
const refs = (x: unknown): number[] => [...JSON.stringify(x ?? '').matchAll(/\bp(\d+) /g)].map((m) => Number(m[1]));
for (const set of readdirSync('data/gravity').filter((f) => /-\d+\.json$/.test(f)).map((f) => f.replace('.json', '')).sort()) {
  const record = JSON.parse(readFileSync(`data/gravity/${set}.json`, 'utf-8'));
  const sets = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const { mech, parts, table } = await loadModel(record.model, record.model.startsWith('omr/'));
  const cyls = worldCylinders(parts, table).filter((c) => mech.roles[c.part] !== 'path' && !parts[c.part].removed);
  const pairsAt = (margin: number) => new Set(findConnections(cyls, true, new Set(), margin).map((c) => `${c.male},${c.female}`));
  const now = pairsAt(1);
  const fresh = MARGINS.map((m) => [...pairsAt(m)].filter((k) => !now.has(k)).map((k) => k.split(',').map(Number) as [number, number]));
  const lines = record.falls.filter((l: any) => OPEN.includes(l.sort?.as));
  const groups: Set<number>[] = lines.map((l: any) => new Set(l.kind === 'the model settles' ? [] : /show=([\d,]+)/.exec(l.link)![1].split(',').map((p: string) => mech.bodyOf[Number(p)])));
  const inAnyLine = (p: number) => groups.some((g) => g.has(mech.bodyOf[p]));
  const twoBodies = fresh.map((list) => list.filter(([a, b]) => mech.bodyOf[a] !== mech.bodyOf[b]));
  console.log(JSON.stringify({ set, pairs: MARGINS.map((m, k) => ({ margin: m, fresh: fresh[k].length, twoBodies: twoBodies[k].length, twoBodiesOffLines: twoBodies[k].filter(([a, b]) => !inAnyLine(a) && !inAnyLine(b)).length })) }));
  lines.forEach((line: any, n: number) => {
    const group = groups[n];
    // The pairs a wider margin would join across the group's edge, and the least margin that joins one.
    const across = twoBodies.map((list) => list.filter(([a, b]) => group.has(mech.bodyOf[a]) !== group.has(mech.bodyOf[b])));
    const joinedAt = MARGINS.find((_, k) => across[k].length > 0) ?? null;
    const missParts = new Set(across[across.length - 1].flat());
    const touched: { fn: number; result: string; cause?: string; as: string[] }[] = [];
    sets.curated.functions.forEach((fn: any, i: number) => {
      if (fn.model && fn.model !== record.model) return;
      const g = sets.generated?.functions?.[i] ?? {};
      const named: Record<string, number[]> = { control: refs(fn.control), moves: refs(fn.moves), stays: refs(fn.stays), first: refs(fn.first), detail: refs([g.detail, g.still, g.strayed, g.stop, g.why, g.movedBy]) };
      const as = Object.entries(named).filter(([, list]) => list.some((p) => p < parts.length && (group.has(mech.bodyOf[p]) || missParts.has(p)))).map(([role]) => role);
      if (as.length) touched.push({ fn: i + 1, result: g.result ?? '?', cause: g.cause, as });
    });
    console.log(JSON.stringify({ set, key: line.key, kind: line.kind, as: line.sort.as, why: line.sort.why, parts: line.partCount, bodies: line.bodies, drop: line.drop, joinedAt, across: across[across.length - 1].slice(0, 3).map(([a, b]) => `p${a} ${parts[a].name.replace('.dat', '')} in p${b} ${parts[b].name.replace('.dat', '')}`), touched, link: line.link, within: parts[Number(/^p(\d+)/.exec(line.parts[0])![1])].submodel ?? '' }));
  });
}
