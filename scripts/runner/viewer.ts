// What a runner found in one of the viewer's runs (see STAGES in runner.ts), held against the records that the commit
// stores: every verdict that differs, for the main machine to play again. Verdicts only: the frame figures in a
// runner's records are that machine's, and none of its records is ever stored in data/.

import { execFileSync } from 'node:child_process';
import { STAGES } from './runner.ts';

// A record of any of the runs, as far as its verdicts go.
interface ViewerRecord {
  functions?: { function: number; model?: string; verdict?: string; reason?: string }[]; // sweep, play
  models?: { model: string; error?: string; rows: unknown[]; fails?: { from: number; to: number; why: string }[]; pairs?: number }[]; // menu, pairs
  passes?: boolean | null; // locomotion
  fails?: string[];
}

// Each verdict in a record, by what it is about. `why` is told beside it, but a difference in it alone is none.
export interface Verdict {
  is: string;
  why?: string;
}

export function verdictsOf(stage: string, record: ViewerRecord): Map<string, Verdict> {
  const found = new Map<string, Verdict>();
  // Two rows of a card may have one name: the second is told apart by its place.
  const add = (what: string, verdict: Verdict) => found.set(found.has(what) ? `${what} (${found.size + 1})` : what, verdict);
  if (stage === 'locomotion') {
    const is = record.passes === null || record.passes === undefined ? 'not judged' : record.passes ? 'passes' : `fails: ${(record.fails ?? []).join(', ')}`;
    add('the set', { is });
  }
  for (const f of record.functions ?? []) add(`function ${f.function}`, { is: f.verdict ?? 'no verdict', ...(f.reason ? { why: f.reason } : {}) });
  for (const m of record.models ?? []) {
    if (m.error) add(`${m.model}`, { is: 'error', why: m.error });
    if (stage === 'menu') for (const row of m.rows as { name: string; passes: boolean; why: string | null }[]) add(`${m.model}: ${row.name}`, { is: row.passes ? 'passes' : 'fails', ...(row.why ? { why: row.why } : {}) });
    if (stage === 'pairs') {
      add(`${m.model}: pairs played`, { is: String(m.pairs) });
      for (const f of m.fails ?? []) add(`${m.model}: function ${f.from}, then ${f.to}`, { is: 'fails', why: f.why });
    }
  }
  return found;
}

export interface ViewerDifference {
  set: string;
  what: string;
  stored: string;
  there: string;
  machine: string;
}

const told = (v: Verdict | undefined, missing: string) => (v ? `${v.is}${v.why ? ` (${v.why})` : ''}` : missing);

// The verdicts of one set that are not the stored ones, and how many are.
export function differences(stage: string, set: string, stored: ViewerRecord, there: ViewerRecord, machine: string): { differ: ViewerDifference[]; same: number } {
  const [was, is] = [verdictsOf(stage, stored), verdictsOf(stage, there)];
  // A pairs record names the pairs that fail, so one it does not name passes.
  const missing = stage === 'pairs' ? 'passes' : 'not there';
  const differ: ViewerDifference[] = [];
  let same = 0;
  for (const what of new Set([...was.keys(), ...is.keys()])) {
    if (was.get(what)?.is === is.get(what)?.is) same++;
    else differ.push({ set, what, stored: told(was.get(what), missing), there: told(is.get(what), missing), machine });
  }
  return { differ, same };
}

// The records of a run that a commit stores, by set.
export function storedRecords(checkout: string, commit: string, folder: string): Map<string, ViewerRecord & { seconds?: number }> {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: checkout, encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024 });
  const sets = git('ls-tree', '--name-only', commit, `data/${folder}/`).split('\n').flatMap((path) => /\/(\d[\w]*-\w+)\.json$/.exec(path)?.[1] ?? []);
  return new Map(sets.map((set) => [set, JSON.parse(git('show', `${commit}:data/${folder}/${set}.json`))]));
}

// The command that plays sets again on the main machine, as the gate does.
export function againHere(stage: string, sets: string[]): string {
  const { script, args, env } = STAGES[stage];
  const options = args('').filter((a) => a.startsWith('--') && a !== '--one');
  return [...Object.entries(env ?? {}).map((e) => e.join('=')), 'npx tsx', `scripts/drags/${script}.ts`, 'http://localhost:5174', ...sets, ...options].join(' ');
}

export interface ViewerResults {
  stage: string;
  sets: string[];
  stored: Map<string, ViewerRecord>;
  found: { machine: string; records: Map<string, string>; nothing: string[]; pages: number; time: string; problem?: string }[];
}

export function viewerReport(o: ViewerResults): { text: string; toLookAt: boolean } {
  const { stage, stored } = o;
  const differ: ViewerDifference[] = [];
  const fresh: string[] = [];
  let same = 0;
  for (const { machine, records } of o.found) {
    for (const [set, text] of records) {
      const before = stored.get(set);
      if (!before) {
        fresh.push(set);
        continue;
      }
      const one = differences(stage, set, before, JSON.parse(text), machine);
      differ.push(...one.differ);
      same += one.same;
    }
  }
  const nothing = o.found.flatMap((f) => f.nothing);
  const missing = o.sets.filter((set) => !nothing.includes(set) && !o.found.some((f) => f.records.has(set)));
  // A set with a stored record for which the runner had nothing to do is a difference too.
  const lost = nothing.filter((set) => stored.has(set));
  const lines = ['| Machine | Pages at once | Records back | Nothing to do | Time |', '| --- | --- | --- | --- | --- |'];
  for (const f of o.found) lines.push(`| ${f.machine} | ${f.pages} | ${f.records.size} | ${f.nothing.length} | ${f.time} |`);
  for (const f of o.found) if (f.problem) lines.push('', `**${f.machine}: ${f.problem.replace(/\.$/, '')}.**`);
  lines.push('', `${stage}: ${same} verdicts as the commit stores them, ${differ.length} differ.`);
  if (differ.length) {
    const cell = (text: string) => text.replaceAll('|', '/').replaceAll('\n', ' ');
    lines.push('', '| Set | What | Stored | There | Machine |', '| --- | --- | --- | --- | --- |');
    for (const d of differ) lines.push(`| ${[d.set, d.what, d.stored, d.there, d.machine].map(cell).join(' | ')} |`);
  }
  if (fresh.length) lines.push('', `**No stored record to compare with, for ${fresh.length} sets:** ${fresh.join(', ')}`);
  if (lost.length) lines.push('', `**Nothing to do there, though the commit stores a record, for ${lost.length} sets:** ${lost.join(', ')}`);
  if (missing.length) lines.push('', `**No record came back for ${missing.length} sets:** ${missing.join(', ')}`);
  const again = [...new Set([...differ.map((d) => d.set), ...fresh, ...lost, ...missing])];
  if (again.length) lines.push('', 'To play them again on this machine (its records go to data/):', '', '```bash', againHere(stage, again), '```');
  lines.push('', 'Verdicts only. The frame figures in these records are those of the machine that each record names, and none of them is stored.');
  return { text: lines.join('\n'), toLookAt: again.length > 0 || o.found.some((f) => !!f.problem) };
}
