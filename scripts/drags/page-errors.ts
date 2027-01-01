// What goes wrong on a page while a gate's test works it: every error that nobody catches, and what the page itself finds wrong
// in silence (window.kinebrick.errors: a chain that can't be drawn, a helper that did not start). A step that threw at every move
// of the pointer was on the page from gate 759 to gate 766, and no test saw it. So each stroke, play and switch tells what came
// while it ran.
//
// Two witnesses: the page's own list, which knows what was under way, and the browser's 'pageerror', for a page without that
// list (an older commit's) and for an error that the list misses.

import type { Page } from 'playwright';

export interface Heard {
  kind: string; // 'thrown', or the page's own word for what it found in silence
  words: string;
  place?: string; // the function and the file: "Kinematics.turnBackOnTrail, src/kinematics.ts"
  doing?: string; // what was under way: 'drag', 'motor'...
  part?: number;
  times: number; // while this ran
  opening?: true; // as the model opened, before anything was done: the doing of no row and no stroke
}
type Listed = { kind?: string; words: string; stack: string | null; doing: string; part: number | null; times: number };

// Where a stack begins, without the host and the line, which are another at every commit and on every machine.
export function placeIn(stack: string | null | undefined): string | undefined {
  for (const line of stack?.split('\n') ?? []) {
    const [, name, url] = /^\s*at (?:(.*?) \()?(\S+?):\d+:\d+\)?$/.exec(line) ?? [];
    if (url) return `${name ? `${name}, ` : ''}${url.replace(/^[a-z-]+:\/\/[^/]*\//, '').replace(/[?#].*$/, '')}`;
  }
  return undefined;
}

// Left out, by their words alone: the browser's own notice that a card was laid out again within one frame. It comes as an error,
// with no code of ours that threw it (main.ts watches the card's size by a ResizeObserver).
export const NO_ERRORS = ['ResizeObserver loop completed with undelivered notifications.', 'ResizeObserver loop limit exceeded'];

// Listens to a page from before it is opened. take(): what came since the last take.
export function listenTo(page: Page): { take(opening?: boolean): Promise<Heard[]> } {
  let thrown: { words: string; stack?: string }[] = [];
  let before: number[] = []; // how often each of the page's own had come by the last take
  page.on('pageerror', (e) => thrown.push({ words: e.message, stack: e.stack }));
  return {
    async take(opening = false) {
      const list = (await page.evaluate('(window.kinebrick?.errors ?? []).map(({ kind, words, stack, doing, part, times }) => ({ kind, words, stack, doing, part, times }))').catch(() => [])) as Listed[];
      const heard = sinceLast(list, before, thrown);
      before = list.map((e) => e.times);
      thrown = [];
      return opening ? heard.map((e) => ({ ...e, opening: true as const })) : heard;
    },
  };
}

// What is new in the page's list since each entry had come `before` times, and what the browser heard thrown that the list lacks.
export function sinceLast(list: Listed[], before: number[], thrown: { words: string; stack?: string }[]): Heard[] {
  const heard = list.flatMap((e, i): Heard[] => {
    const times = e.times - (before[i] ?? 0);
    if (times <= 0 || NO_ERRORS.includes(e.words)) return [];
    const place = placeIn(e.stack);
    return [{ kind: e.kind ?? 'thrown', words: e.words, ...(place ? { place } : {}), ...(e.doing !== 'other' ? { doing: e.doing } : {}), ...(e.part !== null ? { part: e.part } : {}), times }];
  });
  const known = new Set(heard.filter((e) => e.kind === 'thrown').map((e) => e.words));
  for (const { words, stack } of thrown) {
    if (known.has(words) || NO_ERRORS.includes(words)) continue;
    const place = placeIn(stack);
    const same = heard.find((e) => !known.has(e.words) && e.kind === 'thrown' && e.words === words && e.place === place);
    if (same) same.times++;
    else heard.push({ kind: 'thrown', words, ...(place ? { place } : {}), times: 1 });
  }
  return heard;
}

// One in words, the same at every run of the same fault: without how often it came. Against a ref they are compared by it.
export const errorWords = (e: Heard) => `${e.kind === 'thrown' ? 'the page threw' : e.kind} "${e.words}"${e.place ? ` in ${e.place}` : ''}${e.doing ? ` (${e.doing})` : ''}`;

// What a test keeps of a page apart from a row's own run: what went wrong between two runs, and when.
export interface Aside {
  when: string; // "before fn 5", "as fn 7 was started after fn 5"
  errors: Heard[];
}
// A record of Play into which something played later is put, with what stood by the whole set in either, each once: the errors
// between two rows, and the loops at fault as a model opened. They are no row's, so only the whole set played anew clears them.
type OfTheSet = { asides?: Aside[]; openedLoops?: { model: string; loop: string; faults: string[] }[] };
const ofBoth = <T>(a: T[] = [], b: T[] = []): T[] => [...a, ...b.filter((x) => !a.some((y) => JSON.stringify(y) === JSON.stringify(x)))];
export function withOfTheSet<R extends OfTheSet>(record: R, later: OfTheSet): R {
  const [asides, openedLoops] = [ofBoth(record.asides, later.asides), ofBoth(record.openedLoops, later.openedLoops)];
  return { ...record, ...(asides.length ? { asides } : {}), ...(openedLoops.length ? { openedLoops } : {}) };
}
type Ear = { takeErrors(): Promise<Heard[]> };
export async function putAside(v: Ear, asides: Aside[], when: string): Promise<void> {
  const errors = await v.takeErrors();
  if (errors.length) asides.push({ when, errors });
}
// The errors of a run that ends here, and then what starts `next`, whose errors are not this run's: the test that a row stops as
// another is started used to take the list after that, and a row's error was told of the row before it.
export async function endOfRun(v: Ear, asides: Aside[], next: () => Promise<string | null>): Promise<Heard[]> {
  const errors = await v.takeErrors();
  const when = await next();
  if (when) await putAside(v, asides, when);
  return errors;
}

// Why a stroke, a play or a switch does not count as good, in words: an error thrown while it ran. What the page found in silence,
// and what came as the model opened, is told in the record and judges nothing.
export const thrownIn = (errors: Heard[]) => [...new Set(errors.filter((e) => e.kind === 'thrown' && !e.opening).map(errorWords))];
