import { afterEach, describe, expect, it, vi } from 'vitest';
import { hangs } from '../scripts/step-lengths.ts';

// The count of what hangs on the length of a step (decision 767), and the switch that makes the check's runs for it.
const run = (more: object) => [{ result: 'works', turned: [[0.5, -0.5]], ...more }];

describe('the functions that hang on the length of a step', () => {
  it('names none whose ends are within what an end is found to', () => {
    expect(hangs('1-1', [run({}), run({ turned: [[0.51, -0.5]] }), run({ turned: [[0.52, -0.5]] })])).toEqual([]);
  });
  it('names one by its end, its result or its way home', () => {
    expect(hangs('1-1', [run({}), run({}), run({ turned: [[0.6, -0.5]] })])).toMatchObject([{ fn: 1, results: null, home: 0 }]);
    expect(hangs('1-1', [run({}), run({ result: 'partly' }), run({})])[0].results).toEqual(['works', 'partly', 'works']);
    // A way back that is not in the record left nothing.
    expect(hangs('1-1', [run({}), run({ ownBack: [[[0.3, 0], null]] }), run({})])[0].home).toBeCloseTo(0.3);
  });
  it('compares what the runs found for a function on hold', () => {
    const held = { result: 'partly', hold: { reason: 'held' }, found: { result: 'works', turned: [[0.5, -0.5]] } };
    expect(hangs('1-1', [[held], [held], [held]])).toEqual([]);
    expect(hangs('1-1', [[held], run({}), run({ result: 'partly' })])).toMatchObject([{ results: ['works', 'works', 'partly'], end: 0 }]);
  });
  it('leaves out a push that nothing stopped, which ends with a whole step past its reach', () => {
    const pushed = (far: number, stop?: (string | null)[][]) => run({ turned: [[far, 0]], pushed: [true], ...(stop ? { stop } : {}) });
    expect(hangs('1-1', [pushed(9), pushed(8.5), pushed(8.25)])).toEqual([]);
    // One that met something is an end, in each run or in one of them.
    expect(hangs('1-1', [pushed(2, [['limit']]), pushed(2.5, [['limit']]), pushed(2.75, [['limit']])])[0].end).toBeCloseTo(0.75);
    expect(hangs('1-1', [pushed(8, [['limit']]), pushed(8.5), pushed(8.25)])[0].end).toBeCloseTo(0.5);
    // And so is a turn's.
    expect(hangs('1-1', [run({ turned: [[1, 0]] }), run({ turned: [[0.9, 0]] }), run({ turned: [[0.9, 0]] })])[0].end).toBeCloseTo(0.1);
  });
  it('passes over a function none of the runs worked, and names one only some did', () => {
    expect(hangs('1-1', [[null], [null], [null]])).toEqual([]);
    expect(hangs('1-1', [run({}), [null], run({})])[0].results).toEqual(['works', 'none', 'works']);
  });
});

describe('the part of its usual length a step has', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  it('is the whole of it unless the scripts ask for less', async () => {
    vi.stubEnv('KINEBRICK_STEP_PART', undefined);
    vi.resetModules();
    const usual = await import('../src/kinematics.ts');
    expect(usual.STEP_PART).toBe(1);
    vi.stubEnv('KINEBRICK_STEP_PART', '0.5');
    vi.resetModules();
    const half = await import('../src/kinematics.ts');
    expect(half.STEP_PART).toBe(0.5);
    expect(half.LEAST_TURN_STEP).toBeCloseTo(usual.LEAST_TURN_STEP / 2, 12);
  });
});
