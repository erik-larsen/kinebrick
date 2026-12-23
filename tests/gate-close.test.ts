// The gate's report (scripts/gate-close.ts), on two small made-up folders of records: four sets, as they
// were and as they are now.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkSection, framesSection, greenSection, lacksOf, locomotionSection, menuSection, playSection, readRecords, sweepSection } from '../scripts/gate-close.ts';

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
const fps = (worst: number, load = 3, loaded = false) => ({ worst, median: 60, pressMs: 5, load, loaded });
const swept = (name: string, functions: [string, object, string?][]) => ({ set: name, functions: functions.map(([verdict, f, why], i) => ({ function: i + 1, verdict, fps: f, ...(why ? { why } : {}) })) });
const played = (name: string, functions: [string, object, string?][]) => ({ set: name, functions: functions.map(([verdict, f, reason], i) => ({ function: i + 1, verdict, fps: f, ...(reason ? { reason } : {}) })) });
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
  'panel/2-1.json': played('2-1', [['does not play', fps(60), 'the control did not move'], ['plays', fps(8)]]),
  'menu/2-1.json': menu('2-1', false),
  'locomotion/2-1.json': { set: '2-1', passes: false, fails: ['push'], push: { passes: false, travel: 3, behindCount: 2 }, wheel: { passes: true, travel: 700 }, rows: [{ name: 'Free wheels', notPlayed: 'turned no ground wheel' }] },
  // Held, and shown now.
  'sets/3-1.json': set('3-1', [{ result: 'partly', hold: {}, found: works }]),
  'viewer/3-1.json': swept('3-1', [['shown', fps(60, 11, true)]]),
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

  it('tells a slow figure from one that is no proof', () => {
    const lines = framesSection(now, then);
    expect(under(lines, 'Under 10 at a load of 12 or less, and not so at the ref')).toEqual(['2-1 fn 2: 8 (middle second 60), by the Play test at load 3; at the ref 60']);
    expect(under(lines, 'Under 10 but no proof')).toEqual(['2-1 fn 2: 4 (middle second 60), by the sweep at load 15; at the ref 30']);
    expect(lines).toContain('Figures of 10 or more that are marked as measured under load, which green does not take either: 1');
    expect(lines).toContain('Sets to sweep again alone before green is counted, for any figure of these two kinds (2): 2-1 3-1');
    expect(lines).toContain('Sets to play again alone before green is counted, for any figure of these two kinds (0): ');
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

  it("reads the menu's records, and the pairs of rows from their log", () => {
    const log = '1-1: playing fn1 then fn2: passes; load 2\n2-1: paused fn2 then fn1: fails twice: the new row did not start; load 3\n2 switches on 2 models, 1 failing twice; 30 s\n';
    const lines = menuSection(now, then, log, null);
    expect(under(lines, 'Menu rows and models that fail now')).toEqual(['2-1: 2-1: Crank: nothing moved (not at the ref)']);
    expect(under(lines, 'Pairs that fail now')).toHaveLength(1);
    expect(lines).toContain('Pairs of rows, by the log given: 2 switches on 2 models, 1 failing twice; 30 s');
    expect(menuSection(now, then, 'the run broke off', null).join()).toContain('the run did not end');
  });

  it('leaves a spring function out of green, and says what each other set lacks', () => {
    expect(lacksOf(now, '1-1')).toEqual({ functions: new Map(), set: [], again: false });
    const lines = greenSection(now, then);
    expect(lines[0]).toBe('Green by every rule: 1 now, 2 at the ref.');
    expect(under(lines, 'No longer green')[0]).toContain('fn 2 not shown by the sweep');
    expect(under(lines, 'Spring functions of these sets')).toEqual(['1-1 fn 2: no by the check, shown']);
    const short = under(lines, 'One function short of green');
    expect(short[0]).toMatch(/^2-1 fn 2: not shown by the sweep and 4 frames in the worst second \(at load 15\): .*; and for the set: menu: 2-1: Crank: nothing moved; locomotion: push$/);
    expect(short[1]).toMatch(/^3-1 fn 1: held at partly \(the sweep now: shown\): /);
  });

  it('keeps apart a set that is green but for figures measured under load', () => {
    const files = { 'sets/5-1.json': set('5-1', [works]), 'menu/5-1.json': menu('5-1') };
    const [quiet, loaded] = [false, true].map((l) => records({ ...files, 'viewer/5-1.json': swept('5-1', [['shown', fps(40, 11, l)]]) }));
    const lines = greenSection(loaded, quiet);
    expect(lines[0]).toBe('Green by every rule: 0 now, 1 at the ref.');
    expect(lines).toContain('Green but for figures marked as measured under load, to be swept or played again alone (1): 5-1');
    expect(under(lines, 'No longer green')).toEqual([]);
  });
});
