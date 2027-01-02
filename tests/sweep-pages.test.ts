import { describe, expect, it } from 'vitest';
import { nextPage, rollSeen, seenAfter } from '../scripts/drags/drag.ts';
import type { LoopMoved } from '../scripts/loop-joints.ts';

// What the sweep and the Play test see of the chains, tracks and belts must reach their records, whatever page it was seen on (found wanted by a review, 1 January 2027).
const torn: LoopMoved = { loop: 'the loop of 20 links from p30', standing: 0, widest: 30, travel: 90, readings: 12, faults: ['a joint comes open by 30.0 LDU, 0.0 in the model file'] };
// A page with what it will say of its loops; only one that was told to watch them says anything.
const page = (said: LoopMoved[]) => {
  const did: string[] = [];
  let watches = false;
  return {
    did,
    async loopsOpen() { did.push('watches'); watches = true; },
    async takeLoops() { did.push('tells'); return watches ? said : []; },
    async takeErrors() { return [{ kind: 'thrown', words: 'x is undefined', times: 1 }]; },
    async close() { did.push('closes'); },
  };
};

describe('a page opened in the place of another, in the middle of a control\'s strokes', () => {
  it('keeps what the old one saw, and watches on', async () => {
    const [old, fresh] = [page([torn]), page([torn])];
    await old.loopsOpen();
    const { v, loops, turns } = await nextPage(old, '1-1', async () => ({ v: fresh, turns: 3 }));
    expect([v, loops, turns]).toEqual([fresh, [torn], 3]);
    expect(old.did).toEqual(['watches', 'tells', 'closes']);
    expect(await v.takeLoops()).toEqual([torn]);
  });
});

describe("a pushed row's rounds", () => {
  it('are watched for its loops to their end', async () => {
    const said: LoopMoved[] = [];
    const v = page(said);
    await v.loopsOpen();
    const lost: number[] = [];
    const rounds = async () => (said.push(torn), lost.push(12), 3);
    expect(await seenAfter({ takeLoops: async () => [...(await v.takeLoops())] }, '1-1', rounds, async () => [...lost])).toEqual({ rounds: 3, loops: [torn], lost: [12] });
  });
});

describe('the roll of a model', () => {
  it('tells its loops and its errors, also where it fails', async () => {
    const errors = [{ kind: 'thrown', words: 'x is undefined', times: 1 }];
    expect(await rollSeen(page([torn]), '1-1', async () => ({ part: 4, moved: 80 }))).toEqual({ part: 4, moved: 80, loops: [torn], errors });
    expect(await rollSeen(page([torn]), '1-1', async () => { throw new Error('no answer'); })).toEqual({ error: 'Error: no answer', loops: [torn], errors });
  });
  it('is none for a model on no wheels, unless something went wrong even so', async () => {
    expect(await rollSeen({ ...page([]), takeErrors: async () => [] }, '1-1', async () => null)).toBeNull();
    expect(await rollSeen(page([]), '1-1', async () => null)).toMatchObject({ error: 'it stands on no wheels or tracks' });
  });
});
