// What the runners' pages showed of a set and its stored records don't say. A row that the runners found the same as it is stored
// keeps its older record (see take in scripts/runner/viewer.ts), so the loops that they saw move there, and what their pages found
// wrong in silence, would be lost. data/viewer-seen.json keeps both, by run and set, for the gate's close and the rule for green.
// A set that showed nothing has an entry too, so that it is told from one that nobody looked at; the rows that no page measured
// (it died, was too slow, or its motor was cut off) are named in it. No frames, no verdicts: those in
// data/ come from the main machine alone.

import { existsSync, readFileSync } from 'node:fs';
import { type Aside, type Heard } from './drags/page-errors.ts';
import { type LoopMoved } from './loop-joints.ts';

export const SEEN = 'data/viewer-seen.json';
// A loop that a row moved: how wide its joints stand in the model file and came open at most (LDU), how often it was read, and by which rows.
export type SeenLoop = { loop: string; standing: number; widest: number; readings: number; by: string[]; faults?: string[] };
// What a page found wrong in silence, and whether it did so as the model opened, before anything was worked.
export type Silent = { words: string; opening?: true };
// `notSeen`: what was not measured ("fn 3", "roll", or a model of the pairs), though its verdict is the stored one, each with where and why.
export type Seen = { commit: string; machine: string; loops?: SeenLoop[]; silent?: Silent[]; notSeen?: string[] };
export type SeenByRun = Record<string, Record<string, Seen>>; // { play: { '42055-1': … } }

// A record of the sweep, of Play or of the pairs, as far as it is read here.
type Met = { errors?: Heard[]; loops?: LoopMoved[] };
type Stroke = { loops?: LoopMoved[]; loopsAgain?: LoopMoved[]; motorGuard?: string };
type Row = Met & { function: number; verdict?: string; why?: string; reason?: string; fps?: unknown; spring?: unknown; hangs?: unknown; runs?: (Met & { fps?: unknown })[]; further?: Met[]; B?: Stroke[] | unknown; errorsAgain?: Heard[]; loopsAgain?: LoopMoved[] };
export type PageRecord = { functions?: Row[]; roll?: (Met & { worst?: number; error?: string }) | null; rollFirst?: Met | null; rollAgain?: Met | null; asides?: Aside[]; models?: { model?: string; error?: string; errors?: Heard[] }[] };

const rolls = (r: PageRecord) => [r.roll, r.rollFirst, r.rollAgain].flatMap((roll) => roll ?? []);

// Such findings, each once, and as the model opened where any of them was met then.
export function eachOnce(all: Silent[]): Silent[] {
  const found = new Map<string, Silent>();
  for (const s of all) if (s.opening || !found.has(s.words)) found.set(s.words, s);
  return [...found.values()];
}
// What the pages of such records found wrong in silence, each once: the same rubber band is told of at every row.
export function silentIn(...records: (PageRecord | null | undefined)[]): Silent[] {
  const found: Silent[] = [];
  for (const r of records) {
    if (!r) continue;
    const rows = (r.functions ?? []).flatMap((f) => [f, { errors: f.errorsAgain }, ...(f.runs ?? []), ...(f.further ?? [])]);
    for (const e of [...rows, ...rolls(r), ...(r.asides ?? []), ...(r.models ?? [])].flatMap((x) => x.errors ?? [])) {
      if (e.kind !== 'thrown') found.push({ words: `${e.kind} "${e.words}"`, ...(e.opening ? { opening: true as const } : {}) });
    }
  }
  return eachOnce(found);
}

// The loops that the rows and the roll of such records moved, each once, at its widest.
export function loopsIn(...records: PageRecord[]): SeenLoop[] {
  const found = new Map<string, SeenLoop>();
  const add = (by: string, loops: LoopMoved[] = []) => {
    for (const l of loops) {
      const was = found.get(l.loop) ?? { loop: l.loop, standing: l.standing, widest: 0, readings: 0, by: [] };
      const faults = [...new Set([...(was.faults ?? []), ...(l.faults ?? [])])];
      found.set(l.loop, { ...was, widest: Math.max(was.widest, l.widest), readings: was.readings + l.readings, by: [...new Set([...was.by, by])], ...(faults.length ? { faults } : {}) });
    }
  };
  for (const f of records.flatMap((r) => r.functions ?? [])) {
    for (const x of [...(f.runs ?? []), ...(f.further ?? [])]) add(`fn ${f.function}`, x.loops);
    for (const b of (Array.isArray(f.B) ? f.B : []) as Stroke[]) add(`fn ${f.function}`, [...(b.loops ?? []), ...(b.loopsAgain ?? [])]);
    add(`fn ${f.function}`, f.loopsAgain);
  }
  for (const roll of records.flatMap(rolls)) add('roll', roll.loops);
  return [...found.values()];
}

// What of such a record was measured, and what was not. A row counts by what only a finished run leaves: the sweep's strokes, or
// its figures of a spring or of a hanging part, and the frames of Play. One whose page died, or that was too slow, has a verdict too,
// and so has one whose motor the sweep cut off or could not start (motorGuard, see drags/motor-run.ts). One that Play did not
// finish in its time (verdictOf in drags/play-reason.ts) is to be played again, as those are.
export function measuredIn(r: PageRecord): { yes: string[]; no: string[] } {
  const all: [string, boolean][] = [
    ...(r.functions ?? []).map((f): [string, boolean] => [`fn ${f.function}`, [f.B, f.spring, f.hangs, f.fps, ...(f.runs ?? []).map((run) => run.fps)].some((x) => !!x && typeof x === 'object') && !(Array.isArray(f.B) && f.B.some((b) => b.motorGuard)) && f.verdict !== 'not finished']),
    ...(r.roll ? [r.roll] : []).map((roll): [string, boolean] => ['roll', typeof roll.worst === 'number']),
    ...(r.models ?? []).map((m): [string, boolean] => [m.model ?? 'its model', !m.error]),
  ];
  return { yes: all.filter(([, is]) => is).map(([what]) => what), no: all.filter(([, is]) => !is).map(([what]) => what) };
}

// Why it was not, in the words of the record.
export function whyNot(r: PageRecord, what: string): string {
  const f = r.functions?.find((row) => `fn ${row.function}` === what);
  const cut = Array.isArray(f?.B) ? (f.B as Stroke[]).find((b) => b.motorGuard)?.motorGuard : undefined;
  return cut ?? f?.why ?? f?.reason ?? (what === 'roll' ? r.roll?.error : r.models?.find((m) => m.model === what)?.error) ?? 'it does not say why';
}

// The file of a checkout, empty where there is none.
export const readSeen = (file = SEEN): SeenByRun => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {});
// A set's entries in it. Those of the runs on the floor for themselves: what they find is a lead, and holds no set from green.
const onFloor = (run: string) => run.startsWith('floor');
export const seenOf = (all: SeenByRun | undefined, set: string, floor = false): Seen[] => Object.entries(all ?? {}).flatMap(([run, sets]) => (onFloor(run) === floor ? (sets[set] ?? []) : []));
// As it is written: a line for each set, so that a change shows by its set.
export const seenText = (all: SeenByRun) =>
  `{\n${Object.entries(all).map(([run, sets]) => `  ${JSON.stringify(run)}: {\n${Object.keys(sets).sort().map((set) => `    ${JSON.stringify(set)}: ${JSON.stringify(sets[set])}`).join(',\n')}\n  }`).join(',\n')}\n}\n`;
