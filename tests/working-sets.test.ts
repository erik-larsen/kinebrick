import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blockedPairs, blockedWords, covers, type Explained, explainedAt, failedOnce, figuresFrom, localDay, markMisjudged, type Misjudged, misjudgedAt, modelName, MOST_LOAD, omrToPack, pairFaults, type Pairs, standingFaults, standingWhy, SPRINGS_COUNT_TOWARDS_GREEN, statusOf, statusOfSet, statusOfTrain, UNMEASURED_COUNTS_GREEN, workingSets } from '../scripts/green.ts';
import { packedFileName } from '../src/collisions.ts';

// data/working-sets.json lists the models the viewer's menu groups under Working sets: the packed
// models of the sets that are green on the status page (scripts/green.ts). It is written with the
// status page (npm run status); every other set model is under Work in progress. Kinebrick's own
// test models (a name with no set number: gear-train, four-bar) have their own group in the menu;
// the README does not show them.
const working: string[] = JSON.parse(readFileSync('data/working-sets.json', 'utf-8'));
const readme = readFileSync('README.md', 'utf-8');

describe('the Working sets menu', () => {
  it('is the packed models of the green sets, as written with the status page', () => {
    expect(working).toEqual(workingSets());
  });

  it('agrees with the README: a card marked WIP is not a working set, and a card not so marked is one', () => {
    for (const card of readme.match(/<td[\s\S]*?<\/td>/g) ?? []) {
      const model = /\?model=([^&"\s)]+)/.exec(card);
      if (!model) continue;
      const name = decodeURIComponent(model[1].replaceAll('+', ' '));
      expect([name, working.includes(name)]).toEqual([name, !card.includes('· WIP')]);
    }
  });

  // The 42100 since gate 763, when the 8275's rows 5 and 7 rose over the bar (26 and 55 frames in their worst second,
  // where 1: the readings kept when friction pins are freed): its functions 5, 6, 7 and 9 are under 10 frames a second.
  it('holds back a set that works in full but is below the bar of 10 frames a second (the 42100)', () => {
    const s = statusOfSet('42100-1');
    expect(s.share).toBe(1);
    expect(s.slow.below.length).toBeGreaterThan(0);
    expect(s.bucket).toBe(3);
  });

  it('leaves out a set with a function that does not work in full (the 8855), and keeps one that works (the 852)', () => {
    expect(statusOfSet('8855-1').share).toBeLessThan(1);
    expect(working).not.toContain('8855-Prop Plane');
    expect(statusOfSet('852-1').bucket).toBe(4);
    expect(working).toContain('852-Helicopter');
  });

  // The all-set frame sweep was stored on 11 December 2026 (decision 738), so the allowance of
  // decision 730 for a set with no frame figure has ended.
  const record = { set: 'x-1', curated: { model: 'x', functions: [{}] }, generated: { functions: [{ result: 'works' }] } };
  const frames = (worst: number, load = 3) => ({ median: 60, worst, pressMs: 5, load });

  it('no longer counts a set with no frame figure as green (decision 738)', () => {
    expect(UNMEASURED_COUNTS_GREEN).toBe(false);
    expect(statusOf(record, null, null).bucket).toBe(3);
    expect(statusOf(record, { functions: [{ function: 1, fps: frames(58) }], date: '', commit: '' }, null).bucket).toBe(4);
  });

  it('takes a figure at the bar at any load, one below it only where the machine was quiet enough', () => {
    const at = (worst: number, load: number, play?: [number, number]) => {
      const sweep = { functions: [{ function: 1, fps: frames(worst, load) }], date: '', commit: '' };
      const s = statusOf(record, sweep, play ? { functions: [{ function: 1, verdict: 'plays', fps: frames(...play) }] } : null);
      return { bucket: s.bucket, below: s.slow.below.map((x) => x[1]), again: s.slow.loaded.map((x) => x[1]) };
    };
    // Load only takes frames away: 10 or more is proof whatever the load was.
    expect(at(10, 40)).toEqual({ bucket: 4, below: [], again: [] });
    // Under 10 at a load over 12: no proof either way, so not green, and to be measured again.
    expect(at(9.9, MOST_LOAD + 0.1)).toEqual({ bucket: 3, below: [], again: [9.9] });
    // Under 10 at a load of 12 or less: it stands.
    expect(at(9.9, MOST_LOAD)).toEqual({ bucket: 3, below: [9.9], again: [] });
    // Of two measures of one function, a slow one that stands goes before a slower one without proof.
    expect(at(4, 20, [8, 3])).toEqual({ bucket: 3, below: [8], again: [] });
    expect(at(4, 20, [30, 3])).toEqual({ bucket: 3, below: [], again: [4] });
  });

  it("counts the card's frames only for a row that plays: a row that does not play is not on the card", () => {
    const sweep = { functions: [{ function: 1, fps: frames(58) }], date: '', commit: '' };
    expect(statusOf(record, sweep, { functions: [{ function: 1, verdict: 'does not play', fps: frames(3) }] }).slow.below).toEqual([]);
    expect(statusOf(record, sweep, { functions: [{ function: 1, verdict: 'plays', fps: frames(3) }] }).slow.below).toEqual([['fn 1', 3, 5]]);
  });

  it('holds a set back for a function that works in the check and was never shown in the viewer, or has no frame figure', () => {
    // Function 1 is shown at 58 frames; function 2 is what each line below says of it.
    const fn = (second: object) => ({ set: 'x-1', curated: { model: 'x', functions: [{ control: 'p1 3705' }, { control: 'p2 3705', ...second }] }, generated: { functions: [{ result: 'works' }, { result: 'works' }] } });
    const sweep = (second: object | null) => ({ functions: [{ function: 1, verdict: 'shown', fps: frames(58) }, ...(second ? [{ function: 2, ...second }] : [])], date: '', commit: '' });
    const says = (s: ReturnType<typeof statusOf>) => [s.bucket, s.notProven];
    expect(says(statusOf(fn({}), sweep({ verdict: 'shown', fps: frames(58) }), null))).toEqual([4, []]);
    expect(says(statusOf(fn({}), sweep(null), null))).toEqual([3, ['never shown: function 2']]);
    expect(says(statusOf(fn({}), sweep({ verdict: 'not shown', fps: frames(58) }), null))).toEqual([3, ['never shown: function 2']]);
    expect(says(statusOf(fn({}), sweep({ verdict: 'shown' }), null))).toEqual([3, ['no frame figure: function 2']]);
    // The card's figure counts where its row plays, and does not stand in for the sweep's "shown".
    const card = (verdict: string) => ({ functions: [{ function: 2, verdict, fps: frames(58) }] });
    expect(says(statusOf(fn({}), sweep({ verdict: 'shown' }), card('plays')))).toEqual([4, []]);
    expect(says(statusOf(fn({}), sweep({ verdict: 'shown' }), card('does not play')))).toEqual([3, ['no frame figure: function 2']]);
    expect(says(statusOf(fn({}), sweep(null), card('plays')))).toEqual([3, ['never shown: function 2']]);
    // Not asked: a row with no control (parts that stay rigid), nor a spring row while springs don't count.
    expect(says(statusOf(fn({ control: undefined }), sweep(null), null))).toEqual([4, []]);
    expect(says(statusOf(fn({ springBack: true }), sweep(null), null))).toEqual([4, []]);
    expect(statusOf(fn({ springBack: true }), sweep(null), null, undefined, undefined, undefined, true).notProven).toEqual(['never shown: function 2']);
  });

  // The kind of model says what proves it: a train layout has none of a Technic set's viewer tests, and was
  // held back for want of them, every one, from 12 to 26 December 2026.
  it("asks a train layout for the trains' own proof, and a Technic set for its own", () => {
    const layout = { set: 'x-1', curated: { model: 'x', functions: [{ kind: 'track' }, { kind: 'run', control: 'p1 3705' }, { kind: 'drag', control: 'p2 3001' }] }, generated: { functions: [1, 2, 3].map(() => ({ result: 'works' })) } };
    const good = { dragged: { result: 'works', why: ['x-1: p2 3001 dragged, every part in its place'] }, fps: { average: 60, lowest: 54, load: 3 } };
    const run = (verdict: string) => ({ functions: [{ function: 2, verdict }] });
    const asked = (proof: Partial<typeof good> | { dragged: null } | { fps: null } = {}, panel: ReturnType<typeof run> | null = run('plays'), record: object = layout) => {
      const s = statusOf(record as typeof layout, null, panel, null, null, null, undefined, undefined, undefined, undefined, { ...good, ...proof });
      return [s.bucket, s.train];
    };
    expect(asked()).toEqual([4, null]);
    // The same records as a Technic set's: held back, by its tests and not by the trains'.
    expect(statusOf(layout, null, run('plays'), null, null, null)).toMatchObject({ bucket: 3, train: null, menu: ['not tested from the menu'] });
    // Each part of the trains' proof, missing or failed.
    expect(asked({ dragged: null })).toEqual([3, ['its train was never dragged in the viewer']]);
    expect(asked({ dragged: { result: 'no', why: ['x-1 p2 3001: stopped after 0 LDU', 'x-1: p2 3001 dragged, every part in its place'] } })).toEqual([3, ["the viewer's drag of its train fails: p2 3001: stopped after 0 LDU"]]);
    expect(asked({ fps: null })).toEqual([3, ['no frame figure with its train running']]);
    expect(asked({}, null)).toEqual([3, ['its Run row was never played in the viewer']]);
    expect(asked({}, run('does not play'))).toEqual([3, ['its Run row does not play in the viewer']]);
    // The bar is the same as a set's, load and all.
    const at = (lowest: number, load: number) => { const s = statusOf(layout, null, run('plays'), undefined, undefined, undefined, undefined, undefined, undefined, undefined, { ...good, fps: { average: 30, lowest, load } }); return [s.bucket, s.slow.below.length, s.slow.loaded.length]; };
    expect(at(10, 40)).toEqual([4, 0, 0]);
    expect(at(9, 3)).toEqual([3, 1, 0]);
    expect(at(9, 20)).toEqual([3, 0, 1]);
    // Its Run row's first play is measured where its frames were counted from the press on (decision 788).
    const missing = (fps: object) => statusOf(layout, null, run('plays'), undefined, undefined, undefined, undefined, undefined, undefined, undefined, { ...good, fps: { ...good.fps, ...fps } }).firstPlaysMissing;
    expect(missing({})).toEqual([2]);
    expect(missing({ fromPress: true })).toEqual([]);
    // A function of it that is not the train's running (a door) is to be shown by the sweep, as a set's is.
    const door = { ...layout, curated: { model: 'x', functions: [...layout.curated.functions, { control: 'p3 3623', does: 'The door opens' }] }, generated: { functions: [1, 2, 3, 4].map(() => ({ result: 'works' })) } };
    const swept = (one: object | null) => { const s = statusOf(door as typeof layout, one && { functions: [{ function: 4, ...one }], date: '', commit: '' }, run('plays'), undefined, undefined, undefined, undefined, undefined, undefined, undefined, good); return [s.bucket, s.train]; };
    expect(swept({ verdict: 'shown', fps: frames(58) })).toEqual([4, null]);
    expect(swept({ verdict: 'shown', fps: frames(8) })[0]).toBe(3);
    expect(swept(null)).toEqual([3, ['function 4 was never swept in the viewer (The door opens)']]);
    expect(swept({ verdict: 'not shown', fps: frames(58) })).toEqual([3, ['function 4 was swept in the viewer and did not show (The door opens)']]);
    expect(swept({ verdict: 'not decided', fps: frames(58) })).toEqual([3, ['function 4 was swept in the viewer, which could not decide whether it works (The door opens)']]);
    expect(swept({ verdict: 'shown' })).toEqual([3, ['function 4 has no frame figure (The door opens)']]);
    // A layout with no Run row on its card is not asked for one; and a function that fails is one of a layout too.
    expect(asked({}, null, { ...layout, curated: { model: 'x', functions: [{ kind: 'track' }, {}, { kind: 'drag' }] } })).toEqual([4, null]);
    expect(asked({}, run('plays'), { ...layout, generated: { functions: [{ result: 'works' }, { result: 'works' }, { result: 'no' }] } })[0]).toBe(2);
  });

  // Every layout held back for want of a test that none of them has went unseen for two weeks. So this
  // reads the stored records by themselves, without the rule: a layout whose own records are all good is
  // to come out green, and the others not. It fails where the rule comes to ask for something more.
  it('finds every train layout green whose stored records are all good (the 10133), and no other', () => {
    const json = (path: string) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf-8')) : null);
    const [dragged, fps] = [json('data/train-viewer.json'), json('data/train-fps.json')];
    const sets = readdirSync('data/trains').map((f) => f.replace(/\.json$/, ''));
    const good = sets.filter((set) => {
      const { curated, generated } = json(`data/trains/${set}.json`);
      const [swept, card] = [json(`data/viewer/${set}.json`), json(`data/panel/trains/${set}.json`)];
      const shown = (n: number) => swept?.functions.some((f: { function: number; verdict?: string; fps?: { worst: number } }) => f.function === n && f.verdict === 'shown' && f.fps && f.fps.worst >= 10);
      return generated.functions.every((f: { result: string }) => f.result === 'works')
        && dragged[set]?.result === 'works' && fps[set]?.lowest >= 10 && card?.functions[0].verdict === 'plays'
        && curated.functions.every((f: { kind?: string }, i: number) => f.kind || shown(i + 1));
    });
    expect(sets.filter((set) => statusOfTrain(set).bucket === 4)).toEqual(good);
    expect(good).toContain('10133-1');
  });

  it('does not count spring functions towards green until the springs stage is finished (Erik, 21 December 2026)', () => {
    expect(SPRINGS_COUNT_TOWARDS_GREEN).toBe(false);
    const sweep = { functions: [{ function: 1, fps: frames(58) }], date: '', commit: '' };
    const set = (spring: string, other: string) => ({ set: 'x-1', curated: { model: 'x', functions: [{}, { springBack: true }] }, generated: { functions: [{ result: other }, { result: spring }] } });
    const bucket = (r: ReturnType<typeof set>, springsCount?: boolean) => statusOf(r, sweep, null, undefined, undefined, undefined, springsCount).bucket;
    // Its only function that does not work is a spring row: green, and not once springs count.
    for (const spring of ['partly', 'no']) {
      expect(bucket(set(spring, 'works'))).toBe(4);
      expect(bucket(set(spring, 'works'), true)).toBe(2);
    }
    // Its verdict still shows, in the counts and the share.
    expect(statusOf(set('partly', 'works'), sweep, null)).toMatchObject({ works: 1, partly: 1, share: 0.5 });
    // Any other function counts as before, and a spring row that works makes nothing green.
    expect(bucket(set('works', 'partly'))).toBe(2);
    expect(bucket(set('works', 'not checked'))).toBe(3);
    expect(bucket(set('works', 'not checked'), true)).toBe(4);
  });

  it('holds a set back that stands on tyres or tracks and fails the locomotion gate, or was not tested by it', () => {
    const sweep = { functions: [{ function: 1, fps: frames(58) }], date: '', commit: '' };
    const rolled = { ...sweep, roll: { ...frames(40), part: 0, moved: 120 } };
    const menu = { models: [{ model: 'x', rows: [] }] };
    // Not asked, or a model that stands on no tyres or tracks (the sweep did not roll it).
    expect(statusOf(record, rolled, null, menu).bucket).toBe(4);
    expect(statusOf(record, sweep, null, menu, null).bucket).toBe(4);
    expect(statusOf(record, rolled, null, menu, null).locomotion).toEqual(['not tested for locomotion']);
    expect(statusOf(record, rolled, null, menu, { passes: true, fails: [] }).bucket).toBe(4);
    expect(statusOf(record, rolled, null, menu, { passes: false, fails: ['push'] }).bucket).toBe(3);
    expect(statusOf(record, rolled, null, menu, { passes: false, fails: ['push'] }).locomotion).toEqual(['locomotion: push']);
    // Named in data/locomotion/exceptions.json: not failed.
    expect(statusOf(record, rolled, null, menu, { passes: false, fails: ['push'], exception: 'locked by its brake (booklet page 40)' }).bucket).toBe(4);
  });

  it("holds a set back that fails the menu's test, or was not tested from the menu (decision 739)", () => {
    const sweep = { functions: [{ function: 1, fps: frames(58) }], date: '', commit: '' };
    const row = (passes: boolean) => ({ name: 'Rudder', passes, why: passes ? null : "it said: This part can't move", moved: passes ? 12 : 0 });
    // Not asked: the sets to pack and to test are found so.
    expect(statusOf(record, sweep, null).bucket).toBe(4);
    expect(statusOf(record, sweep, null, null).bucket).toBe(3);
    expect(statusOf(record, sweep, null, null).menu).toEqual(['not tested from the menu']);
    expect(statusOf(record, sweep, null, { models: [{ model: 'x', rows: [row(true)] }] }).bucket).toBe(4);
    expect(statusOf(record, sweep, null, { models: [{ model: 'x', rows: [row(true), row(false)] }] }).bucket).toBe(3);
    expect(statusOf(record, sweep, null, { models: [{ model: 'x', rows: [row(true), row(false)] }] }).menu).toEqual(["x: Rudder: it said: This part can't move"]);
    expect(statusOf(record, sweep, null, { models: [{ model: 'x', rows: [], error: 'the page did not open' }] }).bucket).toBe(3);
    // A model whose card has no row passes: there is nothing to press.
    expect(statusOf(record, sweep, null, { models: [{ model: 'x', rows: [] }] }).bucket).toBe(4);
  });

  it('holds a set back with a row that does not play, which the card greys and the menu\'s test never presses (gate 762)', () => {
    const two = (second: object = {}, result = 'works') => ({ set: 'x-1', curated: { model: 'x', functions: [{}, second] }, generated: { functions: [{ result: 'works' }, { result }] } });
    const sweep = { functions: [1, 2].map((n) => ({ function: n, verdict: 'shown', fps: frames(58) })), date: '', commit: '' };
    const menu = { models: [{ model: 'x', rows: [{ name: 'Rudder', passes: true, why: null, moved: 12 }] }] };
    const card = (verdict?: string) => ({ functions: [{ function: 1, verdict: 'plays', fps: frames(58) }, ...(verdict ? [{ function: 2, verdict, reason: 'the boom did not move' }] : [])] });
    const says = (r: ReturnType<typeof two>, panel: ReturnType<typeof card>, springsCount?: boolean) => { const s = statusOf(r, sweep, panel, menu, undefined, undefined, springsCount); return [s.bucket, s.play]; };
    expect(says(two(), card('plays'))).toEqual([4, null]);
    expect(says(two(), card('does not play'))).toEqual([3, ['function 2 does not play: the boom did not move']]);
    // No row, no record: a function with nothing for Play to work, or one that is skipped.
    expect(says(two(), card())).toEqual([4, null]);
    // One that does not work by the check, or is held, is counted there; a spring row not at all yet.
    expect(says(two({}, 'partly'), card('does not play'))).toEqual([2, null]);
    expect(says(two({ springBack: true }), card('does not play'))).toEqual([4, null]);
    expect(says(two({ springBack: true }), card('does not play'), true)).toEqual([3, ['function 2 does not play: the boom did not move']]);
    // A row that the test itself misjudges is not counted, in its own set only.
    const misjudged: Misjudged[] = [{ set: 'x-1', function: 2, why: 'measured against itself', mend: 'abc' }];
    expect(statusOf(two(), sweep, markMisjudged('x-1', card('does not play'), misjudged), menu).bucket).toBe(4);
    expect(statusOf(two(), sweep, markMisjudged('y-1', card('does not play'), misjudged), menu).bucket).toBe(3);
  });

  it('lets a row that the Play test misjudges count again once the mend of the test is in', () => {
    const entry = (mend: string): Misjudged => ({ set: 'x-1', function: 1, why: '', mend });
    const [isIn, isNot] = [entry('HEAD'), entry('0123456789abcdef0123456789abcdef01234567')];
    expect(misjudgedAt([isIn, isNot])).toEqual([isNot]);
    // The file: each entry names a function of a set whose Play record says that it does not play, with the cause.
    const all: Misjudged[] = JSON.parse(readFileSync('data/play-misjudged.json', 'utf-8'));
    for (const m of misjudgedAt(all)) {
      const panel = JSON.parse(readFileSync(`data/panel/${m.set}.json`, 'utf-8'));
      expect([m.set, m.function, panel.functions.find((f: { function: number }) => f.function === m.function)?.verdict]).toEqual([m.set, m.function, 'does not play']);
      expect(m.why).not.toBe('');
      expect(m.mend).toMatch(/^[0-9a-f]{7,40}$/);
    }
  });

  it('holds a set back with an error that came between two rows, until it is explained and signed', () => {
    const record = { set: 'x-1', curated: { model: 'x', functions: [{}] }, generated: { functions: [{ result: 'works' }] } };
    const sweep = { functions: [{ function: 1, verdict: 'shown', fps: frames(58) }], date: '', commit: '' };
    const error = { kind: 'thrown', words: 'x is null', place: 'start, src/motor.ts', times: 2 };
    const card = (...errors: object[]) => ({ functions: [{ function: 1, verdict: 'plays', fps: frames(58) }], asides: [{ when: 'before fn 1', errors }] }) as any;
    const says = (panel: any, explained: Explained[] = []) => { const s = statusOf(record, sweep, panel, undefined, undefined, undefined, undefined, undefined, explained); return [s.bucket, s.standing]; };
    const words = 'the page threw "x is null" in start, src/motor.ts';
    const held = [3, [`before fn 1: ${words}, not explained`]];
    expect(says(card(error))).toEqual(held);
    const why: Explained = { set: 'x-1', kind: 'between two rows', words, why: 'the card was closed', until: 'its words change', decision: 800 };
    expect(says(card(error), [why])).toEqual([4, null]);
    // Not signed, only proposed, without its end, or for another set, another kind or other words, it explains nothing; nor does it explain a second error.
    for (const other of [{ decision: undefined }, { proposed: true as const }, { until: '' }, { set: 'y-1' }, { kind: 'in the roll' as const }, { words: 'the page threw "y is null"' }]) expect(says(card(error), [{ ...why, ...other }])).toEqual(held);
    expect(says(card(error, { ...error, words: 'y is null' }), [why])).toEqual([3, ['before fn 1: the page threw "y is null" in start, src/motor.ts, not explained']]);
    // It lapses once the mend that it names is in.
    const ends = (until: string) => ({ ...why, until });
    const old = '0123456789abcdef0123456789abcdef01234567';
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8' }).trim();
    expect(explainedAt([why, ends(old), ends(head)])).toEqual([why, ends(old)]);
    // What the page found in silence is a report only.
    expect(says(card({ ...error, kind: 'chain' }))).toEqual([4, null]);
  });

  it('holds a set back with every other fault that is no single function\'s, and not where a record is missing', () => {
    const record = { set: 'x-1', curated: { model: 'x', functions: [{}] }, generated: { functions: [{ result: 'works' }] } };
    const error = { kind: 'thrown', words: 'x is null', times: 1 };
    const torn = { loop: 'the loop from p1', faults: ['a joint comes open by 9.0 LDU'] };
    const shown = { function: 1, verdict: 'shown', fps: frames(58) };
    const roll = { ...frames(58), part: 1, moved: 9 };
    const says = (sweep: object = {}, panel: object = {}, loops: object | null = null, pairs: object = {}) => {
      const all = [{ functions: [{ function: 1, verdict: 'plays', fps: frames(58) }], ...panel }, { functions: [shown], roll, date: '', commit: '', ...sweep }, loops, { models: [{ model: 'x', rows: [1], pairs: 0, fails: [], ...pairs }] }] as any[];
      const s = statusOf(record, all[1], all[0], undefined, undefined, all[3], undefined, undefined, [], all[2]);
      expect(s.standing?.length ?? 0).toBe(standingFaults(all[0], all[1], all[2], all[3]).length);
      return [s.bucket, s.standing?.join() ?? null];
    };
    const opening = { ...error, opening: true };
    const link = { file: 'x', loop: 0, links: 40, first: 'p1 3873.dat', standing: 0, widest: 9, at: 1 };
    const threw = 'the page threw "x is null", not explained';
    const apart = 'the loop from p1: a joint comes open by 9.0 LDU, not explained';
    expect(says({ functions: [{ ...shown, errors: [opening] }] })).toEqual([3, `as the model opened: ${threw}`]);
    expect(says({}, { asides: [{ when: 'before fn 1', errors: [opening] }] })).toEqual([3, `as the model opened: ${threw}`]);
    expect(says({}, {}, null, { errors: [opening] })).toEqual([3, `as the model opened: ${threw}`]);
    expect(says({}, { openedLoops: [{ model: 'x', ...torn }] })).toEqual([3, `as x opened: ${apart}`]);
    expect(says({}, {}, { set: 'x-1', loops: [{ ...link, faults: ['a joint comes open by 9.0 LDU'] }] })).toEqual([3, 'one round without a page: the loop of 40 links from p1: a joint comes open by 9.0 LDU, not explained']);
    expect(says({}, {}, { set: 'x-1', loops: [link], had: 2 })).toEqual([3, 'one round without a page: 1 of its 2 loops of links is read no more, not explained']);
    for (const which of ['roll', 'rollFirst', 'rollAgain']) {
      expect(says({ [which]: { ...roll, errors: [error] } })).toEqual([3, `in its roll: ${threw}`]);
      expect(says({ [which]: { ...roll, loops: [torn] } })).toEqual([3, `in its roll: ${apart}`]);
    }
    expect(says({ functions: [{ ...shown, errorsAgain: [error] }] })).toEqual([3, `fn 1, its frames measured again: ${threw}`]);
    expect(says({ functions: [{ ...shown, loopsAgain: [torn] }] })).toEqual([3, `fn 1, its frames measured again: ${apart}`]);
    // Nothing wrong, and no record, or one from before these were kept.
    expect(says({}, {}, { set: 'x-1', loops: [link] })).toEqual([4, null]);
    expect(says()).toEqual([4, null]);
    expect(standingFaults(null, null)).toEqual([]);
    expect(statusOf(record, { functions: [shown], date: '', commit: '' }, null)).toMatchObject({ bucket: 4, standing: null });
  });

  it('covers a loop\'s fault by its explanation up to the figure explained, and no further', () => {
    const loop = 'the loop of 40 links from p1';
    const gap = (v: string, part = 'p80', at = loop) => `${at}: ${part} comes ${v} LDU off its place on the link p7`;
    expect(covers(gap('6.6'), gap('6.6'), loop)).toBe(true);
    expect(covers(gap('6.6'), gap('6.5'), loop)).toBe(true);
    expect(covers(gap('6.6'), gap('6.7'), loop)).toBe(false);
    expect(covers(gap('6.6'), gap('12.0'), loop)).toBe(false);
    // Another part, another sort of fault, another loop.
    expect(covers(gap('6.6'), gap('6.5', 'p81'), loop)).toBe(false);
    expect(covers(gap('6.6'), `${loop}: a joint comes open by 5.0 LDU, 0.4 in the model file`, loop)).toBe(false);
    expect(covers(gap('6.6'), gap('6.5', 'p80', 'the loop of 39 links from p1'), 'the loop of 39 links from p1')).toBe(false);
    const joint = (v: string) => `${loop}: a joint comes open by ${v} LDU, 0.4 in the model file`;
    expect([covers(joint('4.0'), joint('3.9'), loop), covers(joint('4.0'), joint('4.1'), loop)]).toEqual([true, false]);
    // Links that stand still: how far the row turned the wheel says nothing of the fault.
    const still = (rim: number) => `${loop}: its wheel turned ${rim} LDU at the rim and its links went 0.0`;
    expect(covers(still(200), still(240), loop)).toBe(true);
    // And as the set's status counts it, each fault of a loop for itself.
    const panel = (v: string, ...more: string[]) => ({ functions: [], openedLoops: [{ model: 'x', loop, faults: [gap(v).slice(loop.length + 2), ...more] }] });
    const signed: Explained = { set: 'x-1', kind: 'as the model opened', words: gap('6.6'), why: 'a part of the file', until: 'its words change', decision: 800 };
    const open = (p: ReturnType<typeof panel>) => standingWhy('x-1', standingFaults(p, null), [signed]);
    expect(open(panel('6.5'))).toBeNull();
    expect(open(panel('6.7'))).toHaveLength(1);
    expect(open(panel('6.5', 'it has no path'))).toEqual([`as x opened: ${loop}: it has no path, not explained`]);
  });

  // A record that is missing or from before these faults were kept is none: no set may leave green by it.
  it('finds such faults only in stored records that name them', () => {
    const text = (kind: string, set: string) => (existsSync(`data/${kind}/${set}.json`) ? readFileSync(`data/${kind}/${set}.json`, 'utf-8') : '');
    const named = /"(asides|openedLoops|errors|errorsAgain|loopsAgain|loops|faults|had|unread)":/;
    for (const file of readdirSync('data/sets').filter((f) => /^\d.*\.json$/.test(f))) {
      const set = file.replace('.json', '');
      if (!['panel', 'viewer', 'pairs', 'loops'].some((kind) => named.test(text(kind, set)))) expect([set, statusOfSet(set).standing]).toEqual([set, null]);
    }
  });

  it('holds a set back whose card has a row that fails after another row (gate 759)', () => {
    const two = { set: 'x-1', curated: { model: 'x', functions: [{}, {}] }, generated: { functions: [{ result: 'works' }, { result: 'works' }] } };
    const sweep = { functions: [1, 2].map((n) => ({ function: n, fps: frames(58) })), date: '', commit: '' };
    const card = { functions: [1, 2].map((n) => ({ function: n, verdict: 'plays', fps: frames(58) })) };
    const tested = (rows: number[], fails: Pairs['models'][number]['fails'] = [], error?: string): Pairs => ({ models: [{ model: 'x', rows, pairs: 2, fails, error }] });
    const says = (pairs?: Pairs | null) => { const s = statusOf(two, sweep, card, undefined, undefined, pairs); return [s.bucket, s.pairs]; };
    // Not asked; and not tested, which holds a set back since the first run over all sets was stored (gate 760).
    expect(says()).toEqual([4, null]);
    expect(says(null)).toEqual([3, ['pairs of rows not tested']]);
    expect(pairFaults(two, card, null, true)).toBeNull();
    expect(pairFaults(two, card, null, false)).toEqual(['pairs of rows not tested']);
    expect(pairFaults(two, { functions: card.functions.slice(0, 1) }, null, false)).toBeNull();
    expect(says(tested([1, 2]))).toEqual([4, null]);
    expect(says(tested([1, 2], [{ from: 1, to: 2, why: 'the wheel did not turn', load: 7 }]))).toEqual([3, ['function 2 after function 1: the wheel did not turn']]);
    expect(says(tested([1, 2], [], 'the page did not open'))).toEqual([3, ['x: the page did not open']]);
    // What the earlier row left in the way is told, and holds nothing back.
    const inWay: Pairs = { models: [{ model: 'x', rows: [1, 2], pairs: 2, fails: [], blocked: [{ from: 1, to: 2, controls: [{ control: 'p5 3700', went: 1.3, alone: 40, stops: [{ met: ['p3 3001', 'p5 3700'], of: ['p3', 'p5'], why: 'left' }, { met: ['p6 3002'], of: ['p5'], why: 'own' }] }] }] }] };
    expect(says(inWay)).toEqual([4, null]);
    const said = (why: 'own' | 'unseen', met: string[]) => blockedWords({ control: 'p5 3700', went: 1, alone: 40, stops: [{ met: ['p3 3001', 'p5 3700'], of: ['p3', 'p5'], why: 'left' }, { met, of: [], why }] });
    expect(said('unseen', ['p6 3002', 'p5 3700'])).toBe('p5 3700 goes 1.0 of 40.0 LDU: p3 3001 meets p5 3700, and the other way p6 3002 meets p5 3700 (alone it does not come so far that way)');
    expect(said('own', [])).toBe('p5 3700 goes 1.0 of 40.0 LDU: p3 3001 meets p5 3700, and the other way it goes as far as alone');
    expect(blockedPairs(inWay)).toEqual(['function 2 after function 1: p5 3700 goes 1.3 of 40.0 LDU: p3 3001 meets p5 3700, and the other way p6 3002 meets the ground (its own stop)']);
    expect(blockedPairs(tested([1, 2]))).toEqual([]);
    expect(blockedPairs(null)).toEqual([]);
    // Nor does a pair that failed at first and not when played again: a report only.
    const once: Pairs = { models: [{ model: 'x', rows: [1, 2], pairs: 2, fails: [], once: [{ from: 1, to: 2, why: 'the wheel did not turn', load: 7, tries: 2 }] }] };
    expect(says(once)).toEqual([4, null]);
    expect(failedOnce(once)).toEqual(['function 2 after function 1: failed 1 of 2 tries: the wheel did not turn']);
    // A row whose hold was lifted after the test: its pairs were never played.
    expect(says(tested([1]))).toEqual([3, ['function 2 not in the test of the pairs']]);
  });

  it("has a passing record of the menu's test for every model under Working sets", () => {
    const working: string[] = JSON.parse(readFileSync('data/working-sets.json', 'utf-8'));
    const tested = new Map<string, boolean>();
    for (const file of readdirSync('data/menu')) {
      const menu = JSON.parse(readFileSync(`data/menu/${file}`, 'utf-8'));
      for (const m of menu.models) tested.set(m.model, !m.error && m.rows.every((r: { passes: boolean }) => r.passes));
    }
    expect(working.filter((model) => tested.get(model) !== true)).toEqual([]);
  });

  it("packs the OMR's files of the green sets, each with its own corrected file beside it (npm run pack)", () => {
    const omr: string[] = JSON.parse(readFileSync('data/packed-omr.json', 'utf-8'));
    expect(omr).toEqual(omrToPack());
    for (const file of omr) {
      expect(existsSync(`packed/${packedFileName(modelName(file))}.mpd`)).toBe(true);
      expect(existsSync(`packed/omr/${packedFileName(modelName(file))}.mpd`)).toBe(true);
    }
  });

  it('says where each frame figure was taken, a row that a later gate played apart from its record', () => {
    const fps = { median: 60, worst: 50, pressMs: 5, load: 2 };
    const from = { commit: 'new', date: '2026-12-30T12:00:00Z', machine: 'darwin arm64' };
    const sweep = { commit: 'old', date: '2026-12-28T12:00:00Z', functions: [{ function: 1, verdict: 'shown', fps }, { function: 2, verdict: 'shown', fps, from }, { function: 3, verdict: 'shown' }], roll: { ...fps, part: 1, moved: 9 } };
    const panel = { commit: 'old', date: '2026-12-28T12:00:00Z', functions: [{ function: 1, verdict: 'plays', fps, from }, { function: 2, verdict: 'does not play', fps }] };
    expect(figuresFrom(sweep, panel)).toEqual([['2026-12-30', 'new', 2], ['2026-12-28', 'old', 2]]);
    expect(figuresFrom(null, null)).toEqual([]);
  });
});

it("a record's stamp, in UTC, is shown as the same day wherever the page is made", () => {
  const was = process.env.TZ;
  try {
    for (const zone of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
      process.env.TZ = zone;
      expect(['2027-01-02T00:21', '2027-01-02T01:20:07.123Z', '2027-01-02T05:00', '2026-07-02T03:59:00Z', '2026-07-02T04:00:00Z'].map(localDay)).toEqual(['2027-01-01', '2027-01-01', '2027-01-02', '2026-07-01', '2026-07-02']);
      expect(localDay('2027-01-02')).toBe('2027-01-02');
    }
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});
