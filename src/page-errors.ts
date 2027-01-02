// The errors that nobody caught, kept for who looks at the page (window.kinebrick.errors with option=debug): the sweep and
// the gate's other scripts write them into their records. Gate 766 met one that no test saw: a step that threw at every
// move of the pointer, on the page since gate 759.

// What was under way as an error was thrown: a turning drag, a push, either's coast, the letting go, a ring or lever slid by
// hand, a part kept turning or moving, the springs or what hangs coming to rest, a cylinder's air; 'other' where none was.
export type Doing = 'drag' | 'push' | 'coast' | 'let go' | 'shift' | 'motor' | 'springs' | 'weight' | 'air' | 'other';
export interface UnderWay {
  doing: Doing;
  part: number | null; // the part dragged, or kept turning
  joint: number | null; // the joint that it turns, with its angle as the work began (radians)
  angle: number | null;
  owed: number | null; // how far the drag had still to turn it
  row: number | null; // the Mechanisms card's row that was playing
}
// What is wrong: an error was thrown; or, in silence, a chain, track, rubber band or string can't be drawn as it runs, a chain
// has no hook for what hangs on it, or a helper beside the page could not be started, or failed.
export type Kind = 'thrown' | 'not drawn' | 'no hook' | 'no helper';
export interface PageError extends UnderWay {
  kind: Kind;
  at: number; // performance.now() when it was first heard, and when last
  last: number;
  times: number; // an error that comes again at every frame is one entry; a silent fault counts once a reading or try, not a frame
  words: string;
  place: string | null; // the function and the file, as placeOf has them
  stack: string | null;
}

const NOTHING: UnderWay = { doing: 'other', part: null, joint: null, angle: null, owed: null, row: null };

// What was under way is over by the time the page hears of an error: it is noted where the error is caught to put the model
// back, by the error itself, and the first to note it stands, as it was nearest.
const noted = new WeakMap<object, UnderWay>();
export function noteThrown(err: unknown, was: Partial<UnderWay> & { doing: Doing }) {
  if (isObject(err) && !noted.has(err)) noted.set(err, { ...NOTHING, ...was });
}
const isObject = (err: unknown): err is object => typeof err === 'object' && err !== null;

// Throws `err` on, once each of `cleanUp` has run, whatever those do: one that throws keeps neither the next from running nor
// `err`, the cause, from being heard. The browser tells only of the error that comes out, so theirs are said in the console,
// and the list takes them in behind `err` (see heard).
const behind = new WeakMap<object, unknown[]>();
export function throwOn(err: unknown, ...cleanUp: (() => void)[]): never {
  for (const run of cleanUp) {
    try {
      run();
    } catch (own) {
      if (own === err) continue;
      console.error(own);
      if (isObject(err)) behind.set(err, [...(behind.get(err) ?? []), own]);
    }
  }
  throw err;
}

// `work` done, and each of `cleanUp` then run in turn, as in a `finally`; but where `work` throws, what they throw in turn
// does not hide it (see throwOn).
export function withCleanUp<T>(work: () => T, ...cleanUp: (() => void)[]): T {
  let done: T;
  try {
    done = work();
  } catch (err) {
    throwOn(err, ...cleanUp);
  }
  for (const run of cleanUp) run();
  return done;
}

// The same for work that pauses. Ended from outside between two steps (a generator's return), it cleans up too.
export function* stepsWithCleanUp<T>(steps: () => Generator<void, T>, ...cleanUp: (() => void)[]): Generator<void, T> {
  let threw = false;
  try {
    return yield* steps();
  } catch (err) {
    threw = true;
    return throwOn(err, ...cleanUp);
  } finally {
    if (!threw) for (const run of cleanUp) run();
  }
}

// Where a stack begins: "Kinematics.turnBackOnTrail, src/kinematics.ts:7944", without the host, the port or what follows a
// "?". As the code is served, so its line is not the source's. Null where it can't be told.
export function placeOf(stack: string | null): string | null {
  for (const line of stack?.split('\n') ?? []) {
    const [, name, url, at] = /^\s*at (?:(.*?) \()?(\S+?):(\d+):\d+\)?$/.exec(line) ?? /^(.*?)@(\S+?):(\d+):\d+$/.exec(line) ?? [];
    if (url) return `${name ? `${name}, ` : ''}${fileOf(url)}:${at}`;
  }
  return null;
}
const fileOf = (url: string) => url.replace(/^[a-z-]+:\/\/[^/]*\//, '').replace(/[?#].*$/, '');

export class PageErrors {
  // In the order they were first heard; none is dropped, by a Reset, a Play or a fresh reading neither.
  readonly list: PageError[] = [];

  // Takes one in, as the window's 'error' or 'unhandledrejection' event gives it (`from`: the event's own file and line, for
  // an error without a stack), and behind it what its clean-up threw (see throwOn). The new entry, or null where it only
  // came again.
  heard(err: unknown, words: string, from: { file?: string; line?: number } = {}, now = performance.now()): PageError | null {
    const entry = this.take(err, words, from, now);
    const own = (isObject(err) && behind.get(err)) || [];
    const was = isObject(err) && noted.get(err); // what was under way as the cause was thrown was so for theirs
    if (isObject(err)) behind.delete(err);
    for (const e of own) {
      if (was) noteThrown(e, was);
      this.heard(e, e instanceof Error ? e.message : String(e), {}, now);
    }
    return entry;
  }

  private take(err: unknown, words: string, from: { file?: string; line?: number }, now: number): PageError | null {
    const stack = err instanceof Error && err.stack ? err.stack : null;
    const place = placeOf(stack) ?? (from.file ? `${fileOf(from.file)}:${from.line ?? 0}` : null);
    const was = (isObject(err) && noted.get(err)) || NOTHING;
    const same = this.list.find((e) => e.kind === 'thrown' && e.words === words && e.place === place && e.doing === was.doing && e.part === was.part);
    if (same) {
      same.times++;
      same.last = now;
      return null;
    }
    const entry: PageError = { kind: 'thrown', at: now, last: now, times: 1, words, place, stack, ...was };
    this.list.push(entry);
    return entry;
  }

  // Takes in a fault that throws nothing, as one reading or try met it. `words`: without measured figures, as the gate's
  // scripts know a fault again by them. The new entry, or null where it only came again.
  found(kind: Exclude<Kind, 'thrown'>, words: string, was: Partial<UnderWay> = {}, now = performance.now()): PageError | null {
    const same = this.list.find((e) => e.kind === kind && e.words === words);
    if (same) {
      same.times++;
      same.last = now;
      return null;
    }
    const entry: PageError = { kind, at: now, last: now, times: 1, words, place: null, stack: null, ...NOTHING, ...was };
    this.list.push(entry);
    return entry;
  }

  // From here on hears every one that nobody catches. `first`: called with each new one.
  listen(on: Window, first: (entry: PageError) => void) {
    const take = (...heard: Parameters<PageErrors['heard']>) => {
      const entry = this.heard(...heard);
      if (entry) first(entry);
    };
    on.addEventListener('error', (e) => take(e.error, (e.error as Error | null)?.message ?? e.message, { file: e.filename, line: e.lineno }));
    on.addEventListener('unhandledrejection', (e) => take(e.reason, (e.reason as Error | null)?.message ?? String(e.reason)));
  }
}
