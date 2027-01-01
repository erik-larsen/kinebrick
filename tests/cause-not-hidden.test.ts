import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { noteThrown, PageErrors, stepsWithCleanUp, throwOn, withCleanUp } from '../src/page-errors.ts';
import { goesOnPlay } from '../src/pinSearch.ts';

// What a step sets is put back however it ends; where it throws, and the putting back in turn, the first error is the one
// that is heard. By a bare `finally` the second came out in its place, and nothing told of the first.

const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});
const caught = (work: () => unknown) => {
  try {
    work();
  } catch (err) {
    return err;
  }
  return 'nothing thrown';
};

it('puts back after work in turn, and keeps its error', () => {
  const said = quiet();
  const ran: string[] = [];
  expect(withCleanUp(() => ran.push('work'), () => ran.push('a'), () => ran.push('b'))).toBe(1);
  const cause = new Error('cause');
  const fails = (err: Error) => () => {
    throw err;
  };
  expect(caught(() => withCleanUp(fails(cause), fails(new Error('own')), () => ran.push('c')))).toBe(cause);
  // Where the work went well, the putting back's own error comes out.
  const own = new Error('own');
  expect(caught(() => withCleanUp(() => 1, fails(own)))).toBe(own);
  expect(ran).toEqual(['work', 'a', 'b', 'c']);
  said.mockRestore();
});

it('puts back once after steps: run through, thrown, or ended from outside', () => {
  const said = quiet();
  const cause = new Error('cause');
  const run = (how: 'through' | 'throws' | 'ended') => {
    let times = 0;
    const steps = stepsWithCleanUp(
      function* () {
        yield;
        if (how === 'throws') throw cause;
        return 7;
      },
      () => times++,
      () => {
        if (how === 'throws') throw new Error('own');
      },
      () => times++,
    );
    steps.next();
    const end = how === 'ended' ? steps.return(3) : caught(() => steps.next()) === cause ? 'cause' : null;
    return [times, how === 'ended' ? (end as { value: number }).value : end];
  };
  expect([run('through'), run('throws'), run('ended')]).toEqual([[2, null], [2, 'cause'], [2, 3]]);
  const steps = stepsWithCleanUp(function* () {
    yield;
    return 7;
  });
  steps.next();
  expect(steps.next()).toEqual({ value: 7, done: true });
  said.mockRestore();
});

it('tells what was under way for the clean-up\'s error too, where that is noted after it', () => {
  const said = quiet();
  const cause = new Error('cause');
  const out = caught(() => throwOn(cause, () => { throw new Error('own'); }));
  noteThrown(out, { doing: 'air', row: 4 }); // as the page's air step notes it
  const errors = new PageErrors();
  errors.heard(out, 'cause');
  expect(errors.list.map(({ words, doing, row }) => [words, doing, row])).toEqual([['cause', 'air', 4], ['own', 'air', 4]]);
  said.mockRestore();
});

const FILE = 'omr/42037-1 Formula Off-Roader.mpd';
const has = existsSync(FILE) && existsSync('ldraw/parts');
const { kin, mech } = has ? await loadModel(FILE, true) : ({} as Awaited<ReturnType<typeof loadModel>>);
const any = kin as any;
const joint = has ? kin.parentLink(mech.bodyOf[438])!.joint : -1;
for (const [is, throws, throwsToo, work] of [
  ['a step tried on play', 'jointMotion', 'restoreStepState', () => kin.stepsOnPlay(joint)],
  ['the hanging bodies found', 'findLeafBodies', 'restore', () => any.leafBodies()],
  ['the level groups found', 'findLevelGroups', 'restore', () => any.levelGroups()],
  ['the pins\' search on play', 'dragMoves', 'restore', () => goesOnPlay(mech, kin, 438)],
  ['a turn with its joints to classify', 'turnJointClassified', 'classifyDrag', () => {
    const { freeParts } = kin.options;
    kin.options.freeParts = 'all';
    kin.drag.turning = { joint, grabbed: mech.bodyOf[438] }; // a drag's first step
    withCleanUp(() => kin.turnJoint(joint, 0.01), () => {
      kin.options.freeParts = freeParts;
    });
  }],
] as const) {
  it.skipIf(!has)(`${is}: the solver lets the cause through, and puts back what it can`, () => {
    const said = quiet();
    const [cause, drag] = [new Error('cause'), kin.drag];
    any[throws] = () => {
      throw cause;
    };
    any[throwsToo] = () => {
      throw new Error('own');
    };
    const err = caught(work);
    for (const name of [throws, throwsToo]) delete any[name];
    expect([err, kin.drag === drag, any.nearOriginDepth, any.stepping]).toEqual([cause, true, 0, 0]);
    expect(said).toHaveBeenCalled(); // the clean-up did throw
    said.mockRestore();
  });
}

it('no `finally` in src calls what may throw, but after work that went well', () => {
  const MAY = /\b(restore\w*|letGo\w*|putBack|putSlidesBack|back|again|moveBy|classifyDrag|syncHeldColumns|return|run|end\w*|stop\w*|show\w*|draw)\(/;
  const bad: string[] = [];
  for (const file of readdirSync('src', { recursive: true }).map(String).filter((f) => f.endsWith('.ts'))) {
    const lines = readFileSync(`src/${file}`, 'utf-8').split('\n');
    lines.forEach((line, i) => {
      if (!/^\s*\} finally \{$/.test(line)) return;
      const end = `${/^\s*/.exec(line)![0]}}`;
      for (let k = i + 1; lines[k] !== end; k++) {
        if (MAY.test(lines[k].replace(/\/\/.*/, '')) && !/if \(!threw\)/.test(lines[k])) bad.push(`${file}:${k + 1} ${lines[k].trim()}`);
      }
    });
  }
  expect(bad).toEqual([]);
});
