// The gate's report (scripts/gate-close.ts), on two small made-up folders of records: four sets, as they
// were and as they are now.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { blockedSection, checkSection, framesSection, gateFails, greenSection, lacksOf, locomotionSection, loopsSection, menuSection, pageSection, playSection, readRecords, silentOn, sweepSection, turnAlong } from '../scripts/gate-close.ts';

const folders: string[] = [];
function records(files: Record<string, unknown>) {
  const folder = mkdtempSync(join(tmpdir(), 'gate-close-test-'));
  folders.push(folder);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(folder, 'data', name, '..'), { recursive: true });
    writeFileSync(join(folder, 'data', name), JSON.stringify(content));
  }
  return readRecords(folder);
}
afterAll(() => folders.forEach((f) => rmSync(f, { recursive: true })));

const list = (more: object = {}) => ({ does: 'The crank turns the wheel.', mechanisms: ['gear-train'], control: 'p1 3000', moves: ['p2 3001'], ...more });
const set = (name: string, results: object[], lists: object[] = results.map(() => list())) => ({ set: name, curated: { model: `models/${name}.mpd`, functions: lists }, generated: { functions: results } });
const fps = (worst: number, load = 3) => ({ worst, median: 60, pressMs: 5, load });
const swept = (name: string, functions: [string, object, string?][]) => ({ set: name, functions: functions.map(([verdict, f, why], i) => ({ function: i + 1, verdict, fps: f, ...(why ? { why } : {}) })) });
const played = (name: string, functions: [string, { load: number }, string?][]) => ({ set: name, functions: functions.map(([verdict, f, reason], i) => ({ function: i + 1, verdict, load: f.load, fps: f, ...(reason ? { reason } : {}) })) });
const menu = (name: string, passes = true) => ({ models: [{ model: name, rows: [{ name: 'Crank', passes, why: passes ? null : 'nothing moved', moved: passes ? 9 : 0 }] }] });
const works = { result: 'works' };

const then = records({
  'holds.json': [{ set: '3-1', function: 1, result: 'partly', reason: '', date: '' }, { set: '4-1', function: 1, result: 'partly', reason: '', date: '' }],
  // Green, and green still.
  'sets/1-1.json': set('1-1', [works, { result: 'partly' }], [list(), list({ springBack: true })]),
  'viewer/1-1.json': swept('1-1', [['shown', fps(60)], ['shown', fps(60)]]),
  'panel/1-1.json': played('1-1', [['plays', fps(60)]]),
  'menu/1-1.json': menu('1-1'),
  // Green, and not any more: a row that no longer plays, a function no longer shown.
  'sets/2-1.json': set('2-1', [works, works]),
  'viewer/2-1.json': swept('2-1', [['shown', fps(60)], ['shown', fps(30)]]),
  'panel/2-1.json': played('2-1', [['plays', fps(60)], ['plays', fps(60)]]),
  'menu/2-1.json': menu('2-1'),
  'locomotion/2-1.json': { set: '2-1', passes: true, fails: [], push: { passes: true, travel: 500 }, rows: [{ name: 'Free wheels', passes: true, travel: 90 }] },
  'sets/3-1.json': set('3-1', [{ result: 'partly', hold: {}, found: works }]),
  'viewer/3-1.json': swept('3-1', [['not shown', fps(60)]]),
  'sets/4-1.json': set('4-1', [{ result: 'partly', hold: {}, found: works }, { result: 'no', cause: 'control-fixed' }]),
  'viewer/4-1.json': swept('4-1', [['not shown', fps(60)]]),
});
const now = records({
  'holds.json': [{ set: '3-1', function: 1, result: 'partly', reason: '', date: '' }],
  'sets/1-1.json': set('1-1', [works, { result: 'no' }], [list(), list({ springBack: true })]),
  'viewer/1-1.json': swept('1-1', [['shown', fps(60)], ['shown', fps(60)]]),
  'panel/1-1.json': played('1-1', [['plays', fps(60)]]),
  'menu/1-1.json': menu('1-1'),
  'sets/2-1.json': set('2-1', [works, works]),
  'viewer/2-1.json': swept('2-1', [['shown', fps(60)], ['not shown', fps(4, 15), 'B: no listed part moved by hand']]),
  'panel/2-1.json': played('2-1', [['does not play', fps(60, 13), 'the control did not move'], ['plays', fps(8, 12)]]),
  'menu/2-1.json': menu('2-1', false),
  'locomotion/2-1.json': { set: '2-1', passes: false, fails: ['push'], push: { passes: false, travel: 3, behindCount: 2 }, wheel: { passes: true, travel: 700 }, rows: [{ name: 'Free wheels', notPlayed: 'turned no ground wheel' }] },
  // Held, and shown now.
  'sets/3-1.json': set('3-1', [{ result: 'partly', hold: {}, found: works }]),
  'viewer/3-1.json': swept('3-1', [['shown', fps(10, 40)]]),
  // Its hold is gone, and it is still not shown.
  'sets/4-1.json': set('4-1', [works, { result: 'no', cause: 'not-driven' }]),
  'viewer/4-1.json': swept('4-1', [['not decided', fps(60), 'not decided: a travel of 0.2 rad']]),
});

// The lines listed under a title, and the count it gives.
const under = (lines: string[], title: string) => {
  const at = lines.findIndex((l) => l.startsWith(title) && /: \d+$/.test(l));
  const end = lines.findIndex((l, i) => i > at && !l.startsWith('  '));
  const found = lines.slice(at + 1, end < 0 ? undefined : end).map((l) => l.trim());
  expect(lines[at]).toMatch(new RegExp(`: ${found.length}$`));
  return found;
};

describe('what fails the gate by itself', () => {
  it('is a set that could still show a fault unseen, and a function that kept its shorter turn by a signed mark', () => {
    const words = { by: 'the test', date: '2027-01-02', words: 'slow by its gearing' };
    const short = { result: 'works', turned: [[1.5, -1.5]], went: { 'p2 3001': [0.3, 0] }, movedLittle: true, shortByMark: true };
    const of = (...results: object[]) => records({ 'sets/1-1.json': set('1-1', results, results.map(() => list({ movesLittle: { signedOff: words } }))) });
    const { shortByMark: _, ...whole } = short;
    expect(gateFails(of(whole), of(whole), 0)).toEqual([]);
    const line = (n: string) => `THE GATE FAILS: ${n} kept the shorter turn by a signed mark (section 1). A gate's check runs with --whole-way: check these sets again with it.`;
    expect(gateFails(of(short), of(whole), 0)).toEqual([line('1 function')]);
    // Also where a stop then lowered its result, and where a ruling holds it.
    expect(gateFails(of(whole, { ...short, result: 'partly' }, { result: 'partly', hold: 'a reason', found: short }), of(whole), 0)).toEqual([line('2 functions')]);
    expect(gateFails(of(whole), of(whole), 3)).toEqual(['THE GATE FAILS: 3 sets with no record yet that could show a fault of the set as a whole (section 7).']);
    expect(checkSection(of(short), of(whole))).toContain("Kept the shorter turn by a signed mark (THE GATE FAILS until there are none: a gate's check runs with --whole-way): 1");
  });
});

describe("the gate's report", () => {
  it('counts the check and names what differs', () => {
    const lines = checkSection(now, then);
    expect(lines[0]).toBe('Now: 4 works, 1 partly, 2 no.');
    expect(lines[1]).toBe('At the ref: 3 works, 3 partly, 1 no.');
    expect(under(lines, 'Functions with another result').map((l) => l.split(':')[0])).toEqual(['1-1 fn 2', '4-1 fn 1']);
    expect(under(lines, 'The same result by another cause')[0]).toContain('no -> no (cause: control-fixed -> not-driven)');
  });

  it('names the functions that need a hold, the holds to lift and those gone too soon', () => {
    const lines = sweepSection(now, then);
    expect(under(lines, 'Verdicts that differ')).toHaveLength(3);
    expect(under(lines, 'Works by the check, not shown, no hold')).toEqual(['2-1 fn 2: not shown: B: no listed part moved by hand', '4-1 fn 1: not decided: a travel of 0.2 rad']);
    expect(under(lines, 'Holds whose function is now shown')).toEqual(['3-1 fn 1: held at partly, the check finds works']);
    expect(under(lines, 'Holds of the ref that are gone here')).toEqual(['4-1 fn 1: not decided, the check finds works: a travel of 0.2 rad']);
  });

  it('names the motors that the sweep cut off or could not start', () => {
    const swept = { functions: [{ function: 2, verdict: 'not shown', B: [{ control: 'p7 motor', motorGuard: 'the motor did not start' }, { control: 'p8 motor' }] }] };
    const found = sweepSection(records({ 'viewer/1-1.json': swept, 'viewer-floor/1-1.json': swept }), records({}));
    expect(under(found, 'Motors that the sweep cut off or could not start')).toEqual(['1-1 fn 2, the motor p7 motor: the motor did not start', '1-1 fn 2, the motor p7 motor on the floor: the motor did not start']);
  });

  it('tells a slow figure from one that is no proof', () => {
    const lines = framesSection(now, then);
    expect(under(lines, 'Under 10 at a load of 12 or less, and not so at the ref')).toEqual(['2-1 fn 2: 8 (middle second 60), by the Play test at load 12; at the ref 60']);
    expect(under(lines, 'Under 10 at a load over 12, or after another row and not yet played twice, which is no proof')).toEqual(['2-1 fn 2: 4 (middle second 60), by the sweep at load 15; at the ref 30']);
    // The 3-1's 10 frames at a load of 40 are proof: nothing of it is measured again.
    expect(lines).toContain('Sets to sweep again on a quiet machine for these (1): 2-1');
    expect(lines.join()).not.toContain('3-1');
  });

  it('names the sets and the single ways lost and gained, and a row no longer on the ground', () => {
    const lines = locomotionSection(now, then);
    expect(under(lines, 'Sets lost')).toEqual(['2-1: now fails: push']);
    expect(under(lines, 'Single ways lost')).toEqual(['2-1 push: passes, travel 500 -> fails, travel 3, 2 parts left behind']);
    expect(under(lines, 'Single ways gained')).toEqual(['2-1 wheel: not tested -> passes, travel 700']);
    expect(under(lines, 'Rows no longer tested as ground rows')).toEqual(['2-1 row "Free wheels": was: passes, travel 90; now turned no ground wheel']);
  });

  it("gives each lost Play row's own words", () => {
    const lost = under(playSection(now, then, [{ kind: 'gear-train', name: 'Gear train' }]), 'Rows lost');
    expect(lost).toEqual(['2-1 fn 1 Gear train: it does not play in the viewer yet: the control did not move', '2-1 fn 2 Gear train: the viewer does not show it yet']);
  });

  it('has a row that failed under load played again, and not one that played or failed on a quiet machine', () => {
    const lines = (functions: Parameters<typeof played>[1]) => playSection(records({ 'panel/6-1.json': played('6-1', functions) }), then, []);
    const [title, sets] = ['Rows that failed at a load over 12, which is no proof', "Sets to play again on a quiet machine, with KB_PANEL_REPLAY=1, for these rows and for the Play test's figures without proof in section 3"];
    expect(under(playSection(now, then, []), title)).toEqual(['2-1 fn 1, at load 13: the control did not move']);
    expect(lines([['plays', fps(10, 40)], ['does not play', fps(60, 12), 'it said no']])).toContain(`${sets} (0): `);
    expect(lines([['plays', fps(9, 40)]])).toContain(`${sets} (1): 6-1`);
  });

  it('names each row that works by the check and does not play, with what the card said, and counts it against green', () => {
    const row = (n: number, notes: string[]) => ({ function: n, verdict: 'does not play', reason: 'the control did not move', load: 3, fps: fps(60), runs: [{ notes }] });
    const panel = { set: '1-1', functions: [row(1, ['1 of 2']), { ...row(2, []), verdict: 'plays' }, row(3, ["Stopped: it's jammed"]), row(4, [])] };
    const r = records({ 'sets/1-1.json': set('1-1', [works, works, works, { result: 'partly' }]), 'panel/1-1.json': panel });
    const rows = ['fn 1 does not play: the control did not move; the card gave no reason', `fn 3 does not play: the control did not move; the card said "Stopped: it's jammed"`];
    expect(under(playSection(r, then, []), 'Rows that work by the check and do not play')).toEqual(rows.map((x) => `1-1 ${x}`));
    // The two count against green.
    expect([...lacksOf(r, '1-1')!.functions].filter(([, what]) => what.some((w) => w.startsWith('its row does not play'))).map(([n]) => n)).toEqual([1, 3]);
  });

  it('has a row under the bar after another row played twice, and counts it only then', () => {
    const files = (after: object) => records({
      'sets/6-1.json': set('6-1', [works, works]),
      'viewer/6-1.json': swept('6-1', [['shown', fps(60)], ['shown', fps(60)]]),
      'panel/6-1.json': { set: '6-1', functions: [{ function: 1, verdict: 'plays', load: 3, fps: fps(60), afterAnother: { ...after, after: 2 } }] },
      'menu/6-1.json': menu('6-1'),
    });
    const listed = (after: object) => under(playSection(files(after), then, []), 'Rows under 10 after another row, to be played twice more after it (KB_PANEL_REPLAY=1)');
    // Once, on a quiet machine too: named for the replay, and neither green nor under the bar.
    expect(listed(fps(4))).toEqual(['6-1 fn 1 after fn 2: 4 frames in the worst second at load 3']);
    expect(lacksOf(files(fps(4)), '6-1')).toMatchObject({ set: [], again: ['fn 1 after fn 2 4 frames in the worst second (at load 3)'] });
    expect([...lacksOf(files(fps(4)), '6-1')!.functions]).toEqual([]);
    // Twice: the better of the two is under the bar, so the row is.
    expect(listed({ ...fps(4), twice: true })).toEqual([]);
    expect([...lacksOf(files({ ...fps(4), twice: true }), '6-1')!.functions]).toEqual([[1, ['4 frames in the worst second (at load 3) after fn 2']]]);
    // Twice under load is no proof still; over the bar, once is enough.
    expect(listed({ ...fps(4, 15), twice: true })).toHaveLength(1);
    expect(lacksOf(files(fps(12, 15)), '6-1')).toEqual({ functions: new Map(), set: [], standing: [], again: [] });
  });

  it('names the plays that stood still for a second or more, and holds them against no set', () => {
    const r = records({
      'sets/6-1.json': set('6-1', [works, works]),
      'viewer/6-1.json': swept('6-1', [['shown', fps(60)], ['shown', fps(60)]]),
      'panel/6-1.json': { set: '6-1', functions: [{ function: 1, verdict: 'plays', load: 3, fps: fps(60), waits: [{ play: 'first', s: [1.4, 0.3, 1] }, { play: 'second', s: [0.9] }] }, { function: 2, verdict: 'plays', load: 3, fps: fps(60) }] },
      'menu/6-1.json': menu('6-1'),
    });
    const lines = framesSection(r, then);
    expect(under(lines, 'Plays that stood still for 1 s or more, their page live, while the mechanism was read afresh (held against no set)')).toEqual(['6-1 fn 1, first play: 1.4 and 1 s']);
    expect(lacksOf(r, '6-1')).toEqual({ functions: new Map(), set: [], standing: [], again: [] });
  });

  it('names the rows under the bar in their first play, and those with plays on both sides of it', () => {
    const r = records({
      'sets/6-1.json': set('6-1', [works, works]),
      'viewer/6-1.json': swept('6-1', [['shown', fps(60)], ['shown', fps(60)]]),
      'panel/6-1.json': { set: '6-1', functions: [{ function: 1, verdict: 'plays', load: 3, fps: { ...fps(12), plays: { of: 3, under: 0 } }, firstPlay: { ...fps(0), longestMs: 1383, waited: [2.6, 2.1], plays: { of: 3, under: 2 }, opened: { commit: 'x', date: '2027-01-01', each: [{ worst: 0, load: 3 }, { worst: 11, load: 4 }, { worst: 0, load: 3 }] } }, waits: [{ play: 'first', s: [0.7] }, { play: 'second', s: [0.4] }] }, { function: 2, verdict: 'plays', load: 3, fps: { ...fps(26), plays: { of: 9, under: 1 } }, firstPlay: { ...fps(4), longestMs: 183 } }] },
      'menu/6-1.json': menu('6-1'),
    });
    const lines = framesSection(r, then);
    expect(under(lines, 'Rows under 10 in their first play, the model opened afresh for it (counted against their set, but where it is no proof)')).toEqual(['6-1 fn 1: 0, longest frame 1383 ms; waited 2.6 and 2.1 s; its figure 12']);
    expect(under(lines, 'Rows with first plays on both sides of the bar, the model opened afresh for each')).toEqual(['6-1 fn 1: 0 at load 3, 11 at load 4, 0 at load 3; it counts as 0']);
    // The other's came after other rows had played: shown apart, and not held against the set below.
    expect(under(lines, "Rows under 10 in the first of a Play test's plays, after other rows in the same page (a report, counted against no set)")).toEqual(['6-1 fn 2: 4, longest frame 183 ms; no wait; its figure 26']);
    expect(lines).toContain('Rows whose first play is not yet measured (counted against no set): 1 of 2, in 1 sets.');
    expect(under(lines, 'Rows with plays on both sides of the bar')).toEqual(['6-1 fn 2: 1 of 9 plays under 10; its figure 26']);
    expect(lacksOf(r, '6-1')).toEqual({ functions: new Map([[1, ['0 frames in the worst second (at load 3) in its first play']]]), set: [], standing: [], again: [] });
  });

  it('has such a row played again only where it decides green', () => {
    const section = (second: object, more: Record<string, unknown>, first = fps(60)) => playSection(records({
      'sets/6-1.json': set('6-1', [works, second]),
      'viewer/6-1.json': swept('6-1', [['shown', fps(60)], ['shown', fps(60)]]),
      'panel/6-1.json': { set: '6-1', functions: [{ function: 1, verdict: 'plays', load: 3, fps: first, afterAnother: { ...fps(4), after: 2 } }, { function: 2, verdict: 'plays', load: 3, fps: fps(60) }] },
      ...more,
    }), then, []);
    const [replay, left] = ['Rows under 10 after another row, to be played twice more after it (KB_PANEL_REPLAY=1)', 'Rows under 10 after another row, not replayed: the set is not green for other reasons'];
    const row = ['6-1 fn 1 after fn 2: 4 frames in the worst second at load 3'];
    const sets = (lines: string[]) => lines.at(-1)!.split('section 3 ')[1];
    // Nothing else against the set; one not yet tested from the menu, and its pairs of rows not, counts so too.
    const pairs = { 'pairs/1-1.json': { set: '1-1', models: [] } };
    for (const more of [{ 'menu/6-1.json': menu('6-1') }, {}, pairs]) {
      const lines = section(works, more);
      expect([under(lines, replay), under(lines, left), sets(lines)]).toEqual([row, [], '(1): 6-1']);
    }
    // Another function that does not work, or a menu test that failed: named, and not played again.
    for (const lines of [section({ result: 'no' }, { 'menu/6-1.json': menu('6-1') }), section(works, { 'menu/6-1.json': menu('6-1', false) })]) {
      expect([under(lines, replay), under(lines, left), sets(lines)]).toEqual([[], row, '(0): ']);
    }
    // A figure of its first runs taken under load still has the set played again.
    expect(sets(section({ result: 'no' }, {}, fps(4, 15)))).toBe('(1): 6-1');
  });

  it("reads the menu's records, and the pairs of rows from their log", () => {
    const log = '1-1: playing fn1 then fn2: passes; load 2\n2-1: paused fn2 then fn1: fails twice: the new row did not start; load 3\n2 switches on 2 models, 1 failing twice, 0 once and not again; 30 s\n';
    const lines = menuSection(now, then, log, null);
    expect(under(lines, 'Menu rows and models that fail now')).toEqual(['2-1: 2-1: Crank: nothing moved (not at the ref)']);
    expect(under(lines, 'Pairs that fail now')).toHaveLength(1);
    expect(lines).toContain('Pairs of rows, by the log given: 2 switches on 2 models, 1 failing twice, 0 once and not again; 30 s');
    expect(menuSection(now, then, 'the run broke off', null).join()).toContain('the run did not end');
  });

  it('counts and lists the pairs of rows that failed once and not when played again, by the records', () => {
    const line = 'Pairs that failed once and not when played again, by the records (a report only: no failure)';
    const once = { ...now, pairs: new Map([['1-1', { models: [{ model: '1-1', rows: [1, 2], pairs: 2, fails: [], once: [{ from: 1, to: 2, why: 'the new row did not start', load: 3, tries: 2 }] }] }]]) };
    const lines = menuSection(once, then, null, null);
    expect(lines.slice(lines.indexOf(`${line}: 1`))).toEqual([`${line}: 1`, '  1-1: function 2 after function 1: failed 1 of 2 tries: the new row did not start']);
    expect(menuSection(now, then, null, null)).toContain(`${line}: 0`);
  });

  it('lists the pairs of rows that are blocked, the new ones first, with the parts that meet, their rigid pieces, why, and how far the control went', () => {
    const control = { control: 'p5 3700', went: 1.3, alone: 213, stops: [{ met: ['p38 3004', 'p5 3700'], of: ['p36', 'p5'], why: 'left' }, { met: ['p6 3002'], of: ['p5'], why: 'own' }] };
    const by = (...blocked: object[]) => ({ ...now, pairs: new Map([['1-1', { models: [{ model: '1-1', rows: [1, 2, 3], pairs: 2, fails: [], blocked }] }]]) });
    const old = { from: 1, to: 2, controls: [control] };
    const words = 'p5 3700 goes 1.3 of 213.0 LDU: p38 3004 meets p5 3700 (rigid pieces p36 and p5): left, and the other way p6 3002 meets the ground (rigid piece p5): its own stop';
    // The same, whichever part of the two pieces is named and which first, however far it went, and whether its own stop was seen alone.
    const again = { ...old, controls: [{ ...control, went: 2, stops: [{ ...control.stops[1], why: 'unseen' }, { met: ['p5 3700', 'p37 2994'], of: ['p5', 'p36'], why: 'left' }] }] };
    expect(blockedSection(by(old, { ...old, from: 3 }), by(again))).toEqual([
      'New since the ref: 1', `  1-1: function 2 after function 3: ${words}`, 'As at the ref: 1', `  1-1: function 2 after function 1: ${words}`, 'Blocked at the ref, and no longer so: 0',
    ]);
    // Another contact is new, and the old one gone.
    expect(blockedSection(by({ ...old, controls: [{ ...control, stops: [{ met: ['p5 3700', 'p7 3003'], of: ['p5', 'p7'], why: 'left' }, control.stops[1]] }] }), by(old)).filter((l) => /: 1$/.test(l))).toEqual(['New since the ref: 1', 'Blocked at the ref, and no longer so: 1']);
    // A stop that it does not come to alone, and one that goes on that way as far as it does alone.
    const other = { ...control, stops: [{ met: ['p6 3002', 'p5 3700'], of: ['p6', 'p5'], why: 'unseen' }, { met: [], of: [], why: 'own' }] };
    expect(blockedSection(by({ ...old, controls: [other] }), then)[1]).toBe('  1-1: function 2 after function 1: p5 3700 goes 1.3 of 213.0 LDU: p6 3002 meets p5 3700 (rigid pieces p6 and p5): alone it does not come so far that way, and the other way it goes as far as alone');
    expect(blockedSection(now, then)).toEqual(['New since the ref: 0', 'As at the ref: 0', 'Blocked at the ref, and no longer so: 0']);
  });

  it('says of a set which row fails after which, by the records of the pairs', () => {
    const pair = { from: 2, to: 1, why: 'the crank did not move', load: 7 };
    const r = { ...now, pairs: new Map([['1-1', { models: [{ model: '1-1', rows: [1, 2], pairs: 1, fails: [pair] }] }]]) };
    expect(lacksOf(r, '1-1')!.set).toEqual(['pairs: function 1 after function 2: the crank did not move']);
    expect(greenSection(r, then)[0]).toBe('Green by every rule: 0 now, 2 at the ref.');
  });

  it('leaves a spring function out of green, and says what each other set lacks', () => {
    expect(lacksOf(now, '1-1')).toEqual({ functions: new Map(), set: [], standing: [], again: [] });
    const lines = greenSection(now, then);
    expect(lines[0]).toBe('Green by every rule: 1 now, 2 at the ref.');
    // Two things are wrong with it, by function: a row that does not play, and a function that is not shown.
    expect(under(lines, 'No longer green')[0]).toBe('2-1: fn 1 its row does not play: the control did not move; fn 2 not shown by the sweep and 8 frames in the worst second (at load 12); menu: 2-1: Crank: nothing moved; locomotion: push');
    expect(under(lines, 'Spring functions of these sets')).toEqual(['1-1 fn 2: no by the check, shown']);
    const short = under(lines, 'One function short of green');
    expect(short[0]).toMatch(/^3-1 fn 1: held at partly \(the sweep now: shown\): /);
  });

  it('takes 10 frames at any load as green, and keeps apart a set that is green but for figures without proof', () => {
    const files = { 'sets/5-1.json': set('5-1', [works]), 'menu/5-1.json': menu('5-1') };
    const at = (worst: number, load: number) => records({ ...files, 'viewer/5-1.json': swept('5-1', [['shown', fps(worst, load)]]) });
    expect(greenSection(at(10, 40), at(60, 3))[0]).toBe('Green by every rule: 1 now, 1 at the ref.');
    const lines = greenSection(at(9, 13), at(60, 3));
    expect(lines[0]).toBe('Green by every rule: 0 now, 1 at the ref.');
    expect(under(lines, 'Green but for figures without proof')).toEqual(['5-1: fn 1 9 frames in the worst second (at load 13), no proof']);
    expect(under(lines, 'No longer green')).toEqual([]);
    const stands = greenSection(at(9, 12), at(60, 3));
    expect(under(stands, 'Green but for figures without proof')).toEqual([]);
    expect(under(stands, 'No longer green')).toEqual(['5-1: fn 1 9 frames in the worst second (at load 12)']);
  });

  it('names the sets that only a row that does not play keeps from green, and the rows the Play test misjudges', () => {
    const one = (name: string, verdict: string, sweep = 'shown') => ({
      [`sets/${name}.json`]: set(name, [works]),
      [`viewer/${name}.json`]: swept(name, [[sweep, fps(60)]]),
      [`panel/${name}.json`]: played(name, [[verdict, fps(60), 'the boom did not move']]),
      [`menu/${name}.json`]: menu(name),
    });
    const wrong = (name: string, mend: string) => ({ set: name, function: 1, why: 'measured against itself', mend });
    const r = records({ ...one('1-1', 'plays'), ...one('2-1', 'does not play'), ...one('3-1', 'does not play'), ...one('4-1', 'does not play'), ...one('5-1', 'does not play', 'not shown'), 'play-misjudged.json': [wrong('3-1', '0123456789abcdef0123456789abcdef01234567'), wrong('4-1', 'HEAD')] });
    const lines = greenSection(r, r);
    expect(lines).toContain('Green now: 1-1 3-1');
    expect(under(lines, 'Not green only because a row')).toEqual(['2-1', '4-1'].map((name) => `${name}: fn 1 its row does not play: the boom did not move`));
    expect(under(lines, 'Rows that the Play test misjudges').map((l) => l.split(':')[0])).toEqual(['3-1 fn 1']);
    expect(under(lines, 'Of that file, lapsed').map((l) => l.split(':')[0])).toEqual(['4-1 fn 1']);
    expect(under(lines, 'Where the status page says otherwise')).toEqual([]);
  });
});

describe('an error between two rows', () => {
  const words = 'the page threw "x is null"';
  const one = (name: string) => ({
    [`sets/${name}.json`]: set(name, [works]),
    [`viewer/${name}.json`]: swept(name, [['shown', fps(60)]]),
    [`panel/${name}.json`]: { ...played(name, [['plays', fps(60), '']]), asides: [{ when: 'before fn 1', errors: [{ kind: 'thrown', words: 'x is null', times: 1 }] }] },
    [`menu/${name}.json`]: menu(name),
  });
  const entry = (name: string, more: object) => ({ set: name, kind: 'between two rows', words, why: 'the card was closed', until: 'its words change', ...more });
  it('is not looked for in a record from before the tests kept it, and such a set is named until there is none', () => {
    const at = (name: string, commit: string) => ({ [`sets/${name}.json`]: set(name, [works]), [`viewer/${name}.json`]: { ...swept(name, [['shown', fps(60)]]), commit }, [`panel/${name}.json`]: { ...played(name, [['plays', fps(60)]]), commit }, [`menu/${name}.json`]: menu(name), [`pairs/${name}.json`]: { commit, models: [{ model: name, rows: [1], pairs: 0, fails: [] }] }, [`loops/${name}.json`]: { set: name, loops: [] } });
    const all = { ...at('1-1', 'new'), ...at('2-1', 'old'), 'sets/5-1.json': set('5-1', []), 'loops/5-1.json': { set: '5-1', loops: [] } }; // the 5-1 has nothing to play
    const isNew = (commit: string) => commit === 'new';
    const runs = (stages: string[], commit = 'new') => ({ 'viewer-runs.json': Object.fromEntries(stages.map((stage) => [stage, { old: '1-1', [commit]: '2-1' }])) });
    const told = (files: Record<string, unknown>) => silentOn(records(files), records({}), isNew, false).map(({ kind, test, sets }) => `${kind}, ${test}: ${sets.join(' ')}`);
    const [play, sweep, pairs] = [['between two rows, the Play test: 2-1', 'as the model opened, the Play test: 2-1'], ['as the model opened, the sweep: 2-1', 'in the roll, the sweep: 2-1', 'frames measured again, the sweep: 2-1'], ['as the model opened, the pairs of rows: 2-1']];
    expect(told(all).sort()).toEqual([...play, ...sweep, ...pairs].sort());
    // Held against a commit that keeps them, by the runners: its older record is as good as a new one, but only of that test.
    expect(told({ ...all, ...runs(['play', 'sweep', 'pairs']) })).toEqual([]);
    expect(told({ ...all, ...runs(['play', 'sweep']) })).toEqual(pairs);
    expect(told({ ...all, ...runs(['sweep', 'pairs']) })).toEqual(play);
    expect(told({ ...all, ...runs(['play', 'sweep', 'pairs'], 'older') })).toHaveLength(6);
    // No record at all: nothing can show it. Without pairs there is nothing to ask of them.
    const { 'viewer/1-1.json': _, 'pairs/1-1.json': __, 'loops/5-1.json': ___, ...fewer } = { ...all, ...runs(['play', 'sweep', 'pairs']) } as Record<string, unknown>;
    expect(told(fewer)).toEqual(['as the model opened, the sweep: 1-1', 'in the roll, the sweep: 1-1', 'frames measured again, the sweep: 1-1', 'without a page, scripts/loops.ts: 5-1']);
    const r = records(all);
    const lines = greenSection(r, r, isNew, false);
    expect(lines).toContain("Sets with no record yet that could show what goes wrong there by no single function's doing: 1, 1 of them green. THE GATE FAILS until there are none.");
    expect(under(lines, 'Of which kind, and by which test')).toContain('between two rows, by the Play test: 1 set: 2-1');
  });
  it('is told from what a page found in silence, which holds its set only once that is turned on', () => {
    const band = { kind: 'not drawn', words: 'rubber band 0', times: 3 };
    const words = 'not drawn "rubber band 0"';
    const at = (name: string, errors: object[] = []) => ({ [`sets/${name}.json`]: set(name, [works]), [`viewer/${name}.json`]: { ...swept(name, [['shown', fps(60)]]), commit: 'old' }, [`panel/${name}.json`]: { ...played(name, [['plays', fps(60)]]), commit: 'new', asides: [{ when: 'before fn 1', errors }] }, [`menu/${name}.json`]: menu(name), [`loops/${name}.json`]: { set: name, loops: [] } });
    const entry = (name: string) => ({ set: name, kind: 'in silence', words, why: 'its file has it so', until: 'its words change', decision: 800 });
    // The 1-1 by its own record, the 2-1 by a runner's alone, the 3-1 explained, and the 4-1 with nothing found.
    const files = { ...at('1-1', [{ ...band, opening: true }]), ...at('2-1'), ...at('3-1', [band]), ...at('4-1'), 'viewer-runs.json': Object.fromEntries(['sweep', 'play'].map((stage) => [stage, { new: '1-1 2-1 3-1 4-1' }])), 'faults-explained.json': [entry('3-1')] };
    const r = { ...records(files), seen: { play: Object.fromEntries(['1-1', '2-1', '3-1', '4-1'].map((name) => [name, { commit: 'new', machine: 'a-pc' }])), sweep: Object.fromEntries(['1-1', '2-1', '3-1', '4-1'].map((name) => [name, { commit: 'new', machine: 'a-pc', ...(name === '2-1' ? { silent: [{ words }] } : {}) }])) } };
    const isNew = (commit: string) => commit === 'new';
    // Found on a runner's floor alone it is a lead, told in section 10, and holds nothing.
    const floor = { ...r, seen: { ...r.seen, 'floor-all': { '4-1': { commit: 'new', machine: 'a-pc', silent: [{ words }] } } } };
    expect(greenSection(floor, floor, isNew, true)).toContain('Green now: 3-1 4-1');
    expect(pageSection(floor, records({}))).toContain(`  4-1: ${words}, on a runner, on the floor`);
    // A row that no page measured is named with the reason, so that a page that died is not read as a verdict.
    const died = { ...r, seen: { sweep: { '4-1': { commit: 'new', machine: 'a-pc', notSeen: ['fn 1 (on a-pc: the page closed; on the main machine: the page closed)'] } } } };
    expect(pageSection(died, records({})).join('\n')).toMatch(/Not measured .*: 1\n\s+4-1, the sweep: fn 1 \(on a-pc: the page closed; on the main machine: the page closed\)/);
    const off = greenSection(r, r, isNew, false);
    expect(off).toContain('Green now: 1-1 2-1 3-1 4-1');
    expect(under(off, 'Found in silence on their pages')).toEqual([`1-1 (green): ${words}`, `2-1 (green): ${words}`]);
    const on = greenSection(r, r, isNew, true);
    expect(on).toContain('Green now: 3-1 4-1');
    expect(under(on, 'Not green only because of what went wrong')).toEqual([`1-1: in silence, as the model opened: ${words}, not explained`, `2-1: in silence, while it was worked: ${words}, not explained`]);
    // A set held as the same without the runner's entry for that run is one of which nobody knows; not asked while it is off.
    const { '4-1': _, ...fewer } = r.seen.sweep;
    const then = records({});
    const told = (silence: boolean, seen = {}) => silentOn({ ...r, seen: { ...r.seen, sweep: { ...fewer, ...seen } } }, then, isNew, silence).map(({ kind, test, sets }) => `${kind}, ${test}: ${sets.join(' ')}`);
    expect(told(false)).toEqual([]);
    expect(told(true)).toEqual(['in silence, the sweep: 4-1']);
    expect(told(true, { '4-1': { commit: 'old', machine: 'a-pc' } })).toEqual(['in silence, the sweep: 4-1']);
    // Nor does an entry of an earlier run tell of a later one, though that kept such findings too.
    expect(silentOn({ ...r, runs: { ...r.runs, sweep: { newer: '1-1 2-1 3-1 4-1' } } }, then, (commit) => commit !== 'old', true).map(({ test, sets }) => `${test}: ${sets.join(' ')}`)).toEqual(['the sweep: 1-1 2-1 3-1 4-1']);
    // Nor does a row that no page measured.
    expect(told(true, { '4-1': { commit: 'new', machine: 'a-pc', notSeen: ['fn 1'] } })).toEqual(['in silence, the sweep: 4-1']);
    expect(told(true, { '4-1': { commit: 'new', machine: 'a-pc' } })).toEqual([]);
    expect(silentOn(r, then, isNew, true)).toEqual([]);
    // An entry of the gate before tells of that gate alone, and so does a set's own record, however new: the 4-1's is of the commit 'new'.
    for (const before of [{ ...then, runs: r.runs }, { ...then, seen: r.seen }]) expect(silentOn(r, before, isNew, true)[0].sets).toEqual(['1-1', '2-1', '3-1', '4-1']);
    const own = records({ ...at('4-1'), 'viewer/4-1.json': { ...swept('4-1', [['shown', fps(60)]]), commit: 'new' } });
    expect(silentOn(own, then, isNew, true).map(({ test, sets }) => `${test}: ${sets.join(' ')}`)).toEqual(['the Play test: 4-1', 'the sweep: 4-1']);
  });
  it('keeps its set from green until it is explained and signed', () => {
    const r = records({ ...one('1-1'), ...one('2-1'), ...one('3-1'), 'faults-explained.json': [entry('2-1', { decision: 800 }), entry('3-1', { decision: 800, proposed: true }), entry('4-1', { decision: 800 })] });
    const before = records(Object.fromEntries(['1-1', '2-1', '3-1'].flatMap((name) => Object.entries({ ...one(name), [`panel/${name}.json`]: played(name, [['plays', fps(60), '']]) }))));
    const lines = greenSection(r, before);
    expect(lines).toContain('Green now: 2-1');
    expect(under(lines, 'Not green only because of what went wrong')).toEqual(['1-1', '3-1'].map((name) => `${name} (green at the ref): before fn 1: ${words}, not explained`));
    expect(under(lines, 'No longer green').map((l) => l.slice(0, 3))).toEqual(['1-1', '3-1']);
    expect(under(lines, 'Such faults that are explained').map((l) => l.slice(0, 3))).toEqual(['2-1']);
    expect(under(lines, 'Of that file, not signed').map((l) => l.slice(0, 3))).toEqual(['3-1']);
    expect(under(lines, 'Of that file, fitting no fault').map((l) => l.slice(0, 3))).toEqual(['4-1']);
  });
});

describe('parts that turn along where the list has them stay', () => {
  const crank = (more: object) => ({ result: 'works', turned: [[1.5, -1.5]], rates: [{ 'p2 3001': [0.5, 1], 'p3 3002': [0.00512, 0] }], stop: [[null, null]], ...more });
  const lists = [list({ stays: ['p3 3002'] })];
  const lines = (result: object, runs?: object[]) =>
    turnAlong(records({ 'sets/1-1.json': set('1-1', [result], lists), ...(runs ? { 'panel/1-1.json': { set: '1-1', functions: [{ function: 1, verdict: 'plays', runs }] } } : {}) }), '1-1');
  it('are told by their rate over what Play turned the control', () => {
    expect(lines(crank({}), [{ turned: [[1, 26.2]], stays: [[3, 7.7]] }, { turned: [[1, 20]], stays: [[3, 6]] }])).toEqual(['fn 1: p3 3002 would turn 7.7 degrees, 0.00512 a radian of p1 3000, which turns 26.2 radians; it went 7.7 in Play, and the row plays']);
    expect(lines(crank({}), [{ turned: [[1, 1.5]], stays: [[3, 0.4]] }])).toEqual([]);
  });
  it('are told by the most it can be where Play kept no turn, and not where the control stopped short of it', () => {
    expect(lines(crank({}))[0]).toMatch(/9\.1 degrees.* at most 31 radians; no Play record/);
    expect(lines(crank({ stop: [['limit', 'limit']] }))).toEqual([]);
  });
  it('are not told of a row that does not work', () => {
    expect(lines(crank({ result: 'partly' }))).toEqual([]);
  });
});

describe('what the sweep finds on the floor', () => {
  const lifted = { 'sets/9-1.json': set('9-1', [works, works]), 'viewer/9-1.json': swept('9-1', [['shown', fps(60)], ['shown', fps(60)]]) };
  const went = [0, 50, 0.9];
  const stuck = [{ by: 'straight', home: 0.02 }];
  const floor = { madeOn: 'linux-pc: its verdicts count', set: '9-1', commit: 'abc1234', functions: [
    { function: 1, verdict: 'shown', B: [{ control: 'p177 59443', drags: [{ kind: 'round', amount: 1.5, home: { out: went, pulls: stuck, again: { out: went, pulls: stuck } } }] }] },
    { function: 2, verdict: 'not shown', why: 'B: no listed part moved by hand' },
  ] };
  const [without, played] = [records(lifted), records({ ...lifted, 'viewer-floor/9-1.json': floor })];
  it('is printed as a report, against what the sweep shows lifted', () => {
    const lines = sweepSection(played, without).join('\n');
    expect(lines).toContain('ON THE FLOOR (a report only): 2 functions that the sweep plays lifted, played at abc1234.');
    expect(lines).toContain('9-1 fn 2: not shown: B: no listed part moved by hand (on linux-pc)');
    expect(lines).toContain('9-1 function 1: p177 does not come back from 1 of 1 places, not pulled back before (on linux-pc)');
    expect(sweepSection(without, without).join('\n')).toContain('ON THE FLOOR: not played.');
  });
  it('names the main machine where a record names none', () => {
    const { madeOn, ...own } = floor;
    expect(sweepSection(records({ ...lifted, 'viewer-floor/9-1.json': own }), without).join('\n')).toContain('9-1 fn 2: not shown: B: no listed part moved by hand (on the main machine)');
  });
  it('is not told again where the record is still the one of the gate before', () => {
    const lines = sweepSection(played, played).join('\n');
    expect(lines).toContain('ON THE FLOOR: not played.');
    expect(lines).toContain('Not played on the floor again since the ref: 1 set.');
    expect(lines).not.toContain('9-1 fn 2: not shown');
  });
  it('is read by no verdict: the other sections say the same with it as without it', () => {
    for (const section of [checkSection, framesSection, locomotionSection, greenSection]) expect(section(played, without)).toEqual(section(without, without));
    expect(playSection(played, without, [])).toEqual(playSection(without, without, []));
    expect(menuSection(played, without, null, null)).toEqual(menuSection(without, without, null, null));
    const ownLines = (lines: string[]) => lines.slice(0, lines.findIndex((l) => l.startsWith('ON THE FLOOR')));
    expect(ownLines(sweepSection(played, without))).toEqual(ownLines(sweepSection(without, without)));
    expect(ownLines(sweepSection(played, without)).length).toBeGreaterThan(2);
  });
});

describe('the chains, tracks and belts', () => {
  const loop = (first: string, more: object = {}) => ({ file: 'omr/1-1.mpd', loop: 0, links: 44, first: `${first} 57518.dat`, standing: 0.8, widest: 1.2, at: 5, ...more });
  const moved = (first: string, more: object = {}) => ({ loop: `the loop of 44 links from ${first}`, standing: 0.8, widest: 1.2, travel: 300, readings: 20, ...more });
  const row = (loops: object[]) => ({ set: '1-1', functions: [{ function: 1, verdict: 'plays', runs: [{ loops }, { loops }] }] });
  const torn = ['a joint comes open by 9.0 LDU, 0.8 in the model file'];
  const before = records({ 'loops/1-1.json': { set: '1-1', loops: [loop('p5', { faults: ['it has no path'], widest: null }), loop('p90')] }, 'panel/1-1.json': row([moved('p5')]) });
  const after = records({
    'loops/1-1.json': { set: '1-1', loops: [loop('p5'), loop('p90'), loop('p200', { known: 'its file lacks a link' })] },
    'panel/1-1.json': row([moved('p5', { faults: torn })]),
    'viewer/1-1.json': { set: '1-1', functions: [{ function: 2, verdict: 'shown', B: [{ control: 'p1', loops: [moved('p200')] }] }] },
  });
  const text = loopsSection(after, before).join('\n');

  it('names each that fails once, with the row that moves it, against the ref', () => {
    expect(text).toContain('3 loops of links in 1 set, each laid for a whole round.');
    expect(text).toContain('not so at the ref: 1\n  1-1 fn 1 by Play, the loop of 44 links from p5: a joint comes open by 9.0 LDU, 0.8 in the model file');
    expect(text).toContain('no longer so: 1\n  1-1, one round without a page, the loop of 44 links from p5: it has no path');
    expect(loopsSection(after, after).join('\n')).toContain('The same, as at the ref: 1');
  });
  it("names a set that has fewer loops than at the ref, and not its old faults as mended; and a gate where none was measured", () => {
    const fewer = (now: Record<string, unknown>) => loopsSection(records(now), before).join('\n');
    const one = fewer({ 'loops/1-1.json': { set: '1-1', loops: [loop('p90')] } });
    expect(one).toContain('not so at the ref: 1\n  1-1, one round without a page: 1 of its 2 loops of links is read no more');
    expect(one).not.toContain('it has no path');
    const none = fewer({});
    expect(none).toContain('NO LOOP IS MEASURED');
    expect(none).toContain('2 of its 2 loops of links are read no more');
    expect(text).not.toContain('NO LOOP IS MEASURED');
  });
  it('reads the floor, the roll, the frames made again and the models as they opened', () => {
    const fault = [moved('p5', { faults: torn })];
    const all = loopsSection(records({
      'loops/1-1.json': { set: '1-1', loops: [loop('p5')] },
      'viewer-floor/1-1.json': { set: '1-1', functions: [{ function: 2, B: [{ control: 'p1', loops: fault }] }] },
      'viewer/1-1.json': { set: '1-1', functions: [{ function: 3, loopsAgain: fault, B: [{ control: 'p1', loopsAgain: fault }] }], roll: { part: 1, loops: fault } },
      'panel/1-1.json': { set: '1-1', functions: [], openedLoops: [{ model: 'omr/1-1.mpd', loop: 'the loop of 44 links from p5', faults: ['a link stands 2.0 LDU off'] }] },
    }), records({})).join('\n');
    for (const where of ['1-1 fn 2 by hand on the floor', '1-1 fn 3 by hand', '1-1 roll by hand', '1-1, as omr/1-1.mpd opened']) expect(all).toContain(`${where}, the loop of 44 links from p5: `);
    expect(all).toContain('not seen on the page: 0');
  });
  it("counts a loop as seen that a runner's page showed, and names its fault there", () => {
    const seen = (more: object = {}) => ({ sweep: { '1-1': { commit: 'x', machine: 'a-pc', loops: [{ loop: 'the loop of 44 links from p90', standing: 0.8, widest: 1.2, readings: 20, by: ['fn 4', 'roll'], ...more }] } } });
    const say = (file: object) => loopsSection({ ...after, seen: file as any }, before).join('\n');
    expect(say(seen())).toContain("Seen to move on the page: 2 by the stored records, 3 with what the runners' pages showed at this gate.\nMoved by no row and no hand, here or on a runner, so not seen on the page: 0");
    // Not by an entry of the gate before, of the floor neither; a fault that stands in one is still told.
    const ref = { ...before, runs: { sweep: { x: '1-1' } } };
    const old = (file: object) => loopsSection({ ...after, seen: file as any }, ref).join('\n');
    for (const run of ['sweep', 'floor-all']) expect(old({ [run]: seen({ faults: torn }).sweep })).toMatch(new RegExp(`roll in the ${run} of a-pc, the loop of 44 links from p90: a joint comes open by 9\\.0 LDU[^]*2 by the stored records, 2 with what[^]*not seen on the page: 1\n`));
    expect(say(seen({ faults: torn }))).toContain('1-1 fn 4, roll in the sweep of a-pc, the loop of 44 links from p90: a joint comes open by 9.0 LDU');
  });
  it('names the loops held at a figure of their own, and those that nothing moved', () => {
    expect(text).toContain('Held at a figure of their own: 1\n  1-1, the loop of 44 links from p200 57518.dat: 1.2 LDU, 0.8 in the model file: its file lacks a link');
    expect(text).toContain('not seen on the page: 1\n  1-1, the loop of 44 links from p90 57518.dat');
  });
});

describe('errors on the page, and moves cut short', () => {
  const error = (more: object = {}) => ({ kind: 'thrown', words: 'x is undefined', place: 'Kinematics.turn, src/kinematics.ts', doing: 'drag', times: 3, ...more });
  const swept = (errors: object[], movesLimited?: number) => ({ 'viewer/1-1.json': { set: '1-1', functions: [{ function: 1, verdict: 'not shown', errors, B: [{ control: 'p7', drags: [{}, { movesLimited }] }] }] } });
  const text = (now: Record<string, unknown>, then: Record<string, unknown> = {}) => pageSection(records(now), records(then)).join('\n');

  it('names every function and pair with a thrown error, and what the page found in silence apart', () => {
    const all = text({ ...swept([error(), error({ kind: 'not drawn', words: 'a chain has no path', place: undefined, doing: undefined, times: 1, opening: true })]), 'pairs/1-1.json': { models: [{ model: '1-1', rows: [1, 2], pairs: 1, fails: [], errors: [{ from: 1, to: 2, ...error({ doing: 'motor' }) }] }] } });
    expect(all).toContain('until it is explained), and not so at the ref: 2\n  1-1 fn 1 by hand: the page threw "x is undefined" in Kinematics.turn, src/kinematics.ts (drag), 3 times\n  1-1 fn 1 then fn 2: the page threw');
    expect(all).toMatch(/found wrong in silence .*, and not so at the ref: 1\n/);
    expect(all).toContain('  1-1: not drawn "a chain has no path", by hand as the model opened');
  });
  it('reads the floor, the roll, and what came between two rows of the Play test', () => {
    const { 'viewer/1-1.json': floor } = swept([error()], 2);
    const all = text({
      'viewer-floor/1-1.json': floor,
      'viewer/1-1.json': { set: '1-1', functions: [{ function: 4, errorsAgain: [error()] }], roll: { part: 1, errors: [error()] } },
      'panel/1-1.json': { set: '1-1', functions: [], asides: [{ when: 'as fn 2 was started after fn 1', errors: [error()] }] },
    });
    for (const where of ['fn 1 by hand on the floor', 'roll by hand', 'by Play, as fn 2 was started after fn 1', 'fn 4 by hand']) expect(all).toContain(`1-1 ${where}: the page threw`);
    expect(all).toContain('1-1 fn 1 p7 on the floor, 2 moves in 1 stroke');
  });
  it('holds them against the ref by their words, not by how often they came, and names the strokes cut short', () => {
    const all = text(swept([error({ times: 9 })], 17), swept([error()]));
    expect(all).toContain('until it is explained), as at the ref: 1');
    expect(all).toContain("time, and not so at the ref: 1\n  1-1 fn 1 p7, 17 moves in 1 stroke");
  });
});
