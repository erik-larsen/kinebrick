import { describe, expect, it } from 'vitest';
import { cpuSeconds, findings, type Seen } from '../scripts/pool-watch.ts';

// The hung-task check (scripts/pool-watch.ts): a job in the pool whose own processes use no
// processor time between two looks is reported, whatever its browser does.
describe('the hung-task check', () => {
  const at = 1_000_000_000_000;
  const job = (cpu: number, browser = 0, minutesOld = 20): Seen => ({ name: '42071-0.json', pid: 42208, what: 'sweep 41999-1', started: at - minutesOld * 60_000, cpu, browser });

  it("reads ps's processor time", () => {
    expect(cpuSeconds('0:03.45')).toBeCloseTo(3.45);
    expect(cpuSeconds('12:34.56')).toBeCloseTo(754.56);
    expect(cpuSeconds('1:02:03')).toBe(3723);
    expect(cpuSeconds('2-01:02:03')).toBe(2 * 86400 + 3723);
  });

  it('reports a job that used no processor time, though its browser did', () => {
    // The sweep of 2026-11-25: the record written, the browser never closed and drawing frames.
    const found = findings([job(100, 500)], [job(100.2, 800)], [], at, 600);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^idle: sweep 41999-1 \(entry 42071-0\.json, process 42208\) has run 20 min/);
    expect(found[0]).toMatch(/its browser used 300 s/);
  });

  it('leaves a working job alone, and a job seen only once', () => {
    expect(findings([job(100)], [job(160)], [], at, 600)).toEqual([]);
    // A sweep's script at work, about 0.3 s a minute: not idle over one minute or over ten.
    expect(findings([job(100)], [job(100.3)], [], at, 60)).toEqual([]);
    expect(findings([job(100)], [job(103)], [], at, 600)).toEqual([]);
    expect(findings([job(100)], [job(100.05)], [], at, 60)).toHaveLength(1);
    expect(findings([], [job(100)], [], at, 600)).toEqual([]);
    // The same entry name with another process is another job.
    expect(findings([{ ...job(100), pid: 1 }], [job(100)], [], at, 600)).toEqual([]);
  });

  it('counts processor time process by process: a job whose child ended is not idle', () => {
    // A check on 2026-11-28: its child of one function (2,950 s used) ended, the next child worked
    // at 200%, and the sum of the living processes fell by 2,934 s, so the job was told as idle.
    const before: Seen = { ...job(2960), own: { 42208: 10, 500: 2950 } };
    const now: Seen = { ...job(26), own: { 42208: 10.5, 501: 15.5 } };
    expect(findings([before], [now], [], at, 600)).toEqual([]);
    // All its processes still there and none at work: idle.
    expect(findings([before], [{ ...before, own: { 42208: 10, 500: 2950.1 } }], [], at, 600)).toHaveLength(1);
  });

  it('does not call a job idle that started a process of its own since the look before', () => {
    // The train drag sweep on 2026-12-12: a shell script that starts a new process for each train.
    // At the look its newest child had used 0.19 s, the script itself 0.11 s in 25 minutes.
    const before: Seen = { ...job(0.3), own: { 42208: 0.1, 600: 0.2 } };
    const now: Seen = { ...job(0.3), own: { 42208: 0.11, 725: 0.19 } };
    expect(findings([before], [now], [], at, 600)).toEqual([]);
    // The same processes as before and none at work: idle.
    expect(findings([before], [{ ...before, own: { 42208: 0.11, 600: 0.2 } }], [], at, 600)).toHaveLength(1);
  });

  it("does not call a job idle while one process of its browser is at work on a long step", () => {
    // A sweep on 2026-11-29: its script waited (0.88 s in 600 s) for the page's search for a camera
    // place, which kept the browser's renderer at a whole core. The browser was new since the look
    // before (each function opens one), and the old one's 900 s were gone from the sum.
    const before: Seen = { ...job(20, 900), own: { 15109: 20 }, browserOwn: { 700: 880, 701: 20 } };
    const now: Seen = { ...job(20.88, 560), own: { 15109: 20.88 }, browserOwn: { 78846: 22, 78849: 538 } };
    expect(findings([before], [now], [], at, 600)).toEqual([]);
    // A browser that only draws frames (half a core over several processes, none of them busy)
    // proves nothing: idle, and its time is told process by process.
    const drawing: Seen = { ...now, browserOwn: { 78846: 150, 78849: 150 } };
    expect(findings([before], [drawing], [], at, 600)[0]).toMatch(/^idle: .* used 0\.88 s .*; its browser used 300 s/);
  });

  it('reports a job older than four hours once, and a request that waits over half an hour', () => {
    const said = new Set<string>();
    const old = job(9000, 0, 5 * 60);
    expect(findings([job(8000, 0, 5 * 60)], [old], [], at, 600, [], said)[0]).toMatch(/^long: sweep 41999-1 .* has run 300 min/);
    expect(findings([old], [{ ...old, cpu: 9500 }], [], at, 600, [], said)).toEqual([]);
    const waiting = [{ name: 'wait-1-0.json', what: 'tests', since: at - 45 * 60_000 }];
    expect(findings([], [], waiting, at, 600)[0]).toMatch(/^waiting: tests \(wait-1-0\.json\) has waited 45 min for room/);
    expect(findings([], [], [{ ...waiting[0], since: at - 10 * 60_000 }], at, 600)).toEqual([]);
  });

  it('judges a job that writes progress lines by them, not by its processor time', () => {
    // The 9397's sweep on 2026-11-29 in part B's waits: 0.76 s in 600 s, its browser 300 s, at work.
    const line = '2026-11-29T07:20:00.000Z 9397-1 6 B p1451 86652';
    const waiting: Seen = { ...job(20.76, 300), progress: { at: at - 4 * 60_000, line } };
    expect(findings([job(20, 0)], [waiting], [], at, 600)).toEqual([]);
    // No new line for over 15 minutes: idle, whatever its processes do, with its last line.
    const stuck: Seen = { ...job(500, 900), progress: { at: at - 16 * 60_000, line } };
    expect(findings([job(100, 100)], [stuck], [], at, 600)[0]).toBe(`idle: sweep 41999-1 (entry 42071-0.json, process 42208) has run 20 min and written no progress line for 16 min; its last: ${line}`);
    // Seen once only: its lines are enough to tell.
    expect(findings([], [stuck], [], at, 600)).toHaveLength(1);
  });

  it('passes a card test at work by its row lines, though its processes and browser are quiet', () => {
    // panel.ts on 2026-12-09: its driver 0.64 s in 600 s and its browser 6 s, at work (an idle
    // alarm four times that day, before it wrote progress lines).
    const line = '2026-12-09T20:50:00.000Z 42121-1 fn2 Turntable';
    const quiet = (p: Seen['progress']): Seen => ({ ...job(20.64, 6), what: 'panel freeze proof', ...(p ? { progress: p } : {}) });
    expect(findings([job(20, 0)], [quiet(undefined)], [], at, 600)[0]).toMatch(/^idle: panel freeze proof .* used 0\.64 s/);
    expect(findings([job(20, 0)], [quiet({ at: at - 2 * 60_000, line })], [], at, 600)).toEqual([]);
    expect(findings([job(20, 0)], [quiet({ at: at - 16 * 60_000, line })], [], at, 600)[0]).toMatch(/^idle: panel freeze proof .* written no progress line for 16 min; its last: 2026-12-09T20:50:00\.000Z 42121-1 fn2 Turntable$/);
  });

  it('leaves out an entry that is allowed', () => {
    expect(findings([job(100)], [job(100)], [], at, 600, ['42071-0.json'])).toEqual([]);
  });
});
