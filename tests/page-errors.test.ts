import { expect, it, vi } from 'vitest';
import { noteThrown, PageErrors, placeOf, throwOn } from '../src/page-errors.ts';

// The page's list of errors that nobody caught (src/page-errors.ts), which the sweep writes into its records.

it('tells where a stack begins, without the host, the port or a "?"', () => {
  const words = "TypeError: Cannot read properties of undefined (reading 'at')\n";
  expect(placeOf(`${words}    at Kinematics.turnBackOnTrail (http://localhost:5174/src/kinematics.ts?t=1767:7944:31)\n    at Kinematics.turnJoint (http://localhost:5174/src/kinematics.ts:7832:23)`)).toBe('Kinematics.turnBackOnTrail, src/kinematics.ts:7944');
  expect(placeOf(`${words}    at http://localhost:5174/src/main.ts:2360:5`)).toBe('src/main.ts:2360');
  expect(placeOf('turnBackOnTrail@http://localhost:5174/src/kinematics.ts:7944:31\nwork@http://localhost:5174/src/interaction.ts:1480:3')).toBe('turnBackOnTrail, src/kinematics.ts:7944');
  expect([placeOf(null), placeOf(words)]).toEqual([null, null]);
});

it('counts an error that comes again, and keeps the order when others come between', () => {
  const errors = new PageErrors();
  const thrown = (words: string, place: string) => Object.assign(new Error(words), { stack: `Error: ${words}\n    at ${place} (http://localhost/src/a.ts:1:1)` });
  expect(errors.heard(thrown('a', 'f'), 'a', {}, 10)).toBe(errors.list[0]);
  errors.heard(thrown('b', 'f'), 'b', {}, 20);
  expect(errors.heard(thrown('a', 'f'), 'a', {}, 30)).toBeNull();
  errors.heard(thrown('a', 'g'), 'a', {}, 40); // at another place: another
  expect(errors.list.map(({ words, place, times, at, last }) => [words, place, times, at, last])).toEqual([
    ['a', 'f, src/a.ts:1', 2, 10, 30],
    ['b', 'f, src/a.ts:1', 1, 20, 20],
    ['a', 'g, src/a.ts:1', 1, 40, 40],
  ]);
});

it('says what was under way: what was noted first, or nothing', () => {
  const errors = new PageErrors();
  const err = new Error('x');
  noteThrown(err, { doing: 'drag', part: 7, joint: 3, angle: 0.5, owed: -0.1 });
  noteThrown(err, { doing: 'let go' });
  expect(errors.heard(err, 'x')).toMatchObject({ doing: 'drag', part: 7, joint: 3, angle: 0.5, owed: -0.1, row: null });
  noteThrown('no object', { doing: 'motor' });
  expect(errors.heard('no object', 'no object')).toMatchObject({ doing: 'other', part: null, stack: null, place: null });
  // From a worker: no error comes with it, only its file and line.
  expect(errors.heard(null, 'y', { file: 'http://localhost:5174/src/pinWorker.ts?worker_file', line: 12 })).toMatchObject({ words: 'y', stack: null, place: 'src/pinWorker.ts:12' });
});

it('hears the cause first, whatever the clean-up after it throws, and runs all of it', () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  const [cause, first, second] = ['cause', 'first', 'second'].map((words) => new Error(words));
  const ran: string[] = [];
  const fails = (err: Error) => () => {
    ran.push(err.message);
    throw err;
  };
  noteThrown(cause, { doing: 'motor', part: 7 });
  noteThrown(second, { doing: 'let go', part: 7 });
  let out: unknown;
  try {
    // One within the other, as a let-go that throws is itself cleaned up after.
    throwOn(cause, fails(first), () => throwOn(second, fails(cause)), () => ran.push('last'));
  } catch (err) {
    out = err;
  }
  expect(out).toBe(cause);
  expect(ran).toEqual(['first', 'cause', 'last']);
  expect(said).toHaveBeenCalledWith(first);
  const errors = new PageErrors();
  errors.heard(out, 'cause');
  errors.heard(out, 'cause');
  expect(errors.list.map(({ words, doing, part, times }) => [words, doing, part, times])).toEqual([
    ['cause', 'motor', 7, 3], // once more as the second's own clean-up threw it
    ['first', 'motor', 7, 1],
    ['second', 'let go', 7, 1],
  ]);
  try {
    throwOn('only words', fails(first));
  } catch (err) {
    out = err;
  }
  expect(out).toBe('only words');
  said.mockRestore();
});

it('hears thrown errors and rejected promises', () => {
  const listeners: Record<string, (e: any) => void> = {};
  const errors = new PageErrors();
  const told: string[] = [];
  errors.listen({ addEventListener: (type: string, f: (e: any) => void) => (listeners[type] = f) } as unknown as Window, ({ words }) => told.push(words));
  const err = new Error('thrown');
  for (let i = 0; i < 3; i++) listeners.error({ error: err, message: 'Uncaught Error: thrown', filename: '', lineno: 0 });
  listeners.unhandledrejection({ reason: new Error('rejected') });
  listeners.unhandledrejection({ reason: 'only words' });
  expect(errors.list.map(({ words, times }) => [words, times])).toEqual([['thrown', 3], ['rejected', 1], ['only words', 1]]);
  expect(told).toEqual(['thrown', 'rejected', 'only words']);
});

it('keeps a fault that throws nothing by its kind and words, apart from an error of the same words', () => {
  const errors = new PageErrors();
  errors.heard('no path', 'no path', {}, 5);
  expect(errors.found('not drawn', 'no path', { part: 12 }, 10)).toBe(errors.list[1]);
  expect(errors.found('not drawn', 'no path', { part: 12, doing: 'motor', row: 2 }, 20)).toBeNull();
  errors.found('no hook', 'no path', {}, 30);
  errors.heard('no path', 'no path', {}, 40);
  expect(errors.list.map(({ kind, times, at, last, part, doing }) => [kind, times, at, last, part, doing])).toEqual([
    ['thrown', 2, 5, 40, null, 'other'],
    ['not drawn', 2, 10, 20, 12, 'other'],
    ['no hook', 1, 30, 30, null, 'other'],
  ]);
  expect(errors.list[1]).toMatchObject({ place: null, stack: null });
});
