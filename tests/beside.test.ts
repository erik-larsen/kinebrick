import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { besideEnd, besideStart, between, type Look } from '../scripts/beside.ts';
import { frameFigures, type FrameWindow } from '../scripts/drags/drag.ts';

const look = (at: number, busy: number, own: [number, number][], jobs: string[] = []): Look => ({ at, load: 2, busy, own: new Map(own), jobs });

describe('what else ran beside a measure', () => {
  let folder = '';
  afterEach(() => {
    delete process.env.KINEBRICK_POOL_DIR;
    delete process.env.KINEBRICK_QUIET;
    if (folder) rmSync(folder, { recursive: true, force: true });
    folder = '';
  });

  it('is what the whole machine used, less the measure and all it started', () => {
    // 10 s: the machine 50 s of processor time; the measure 12, of which 4 by a browser it started.
    const said = between(look(0, 1000, [[1, 5]]), look(10_000, 1050, [[1, 13], [2, 4]]));
    expect([said.othersSeconds, said.othersCores]).toEqual([38, 3.8]);
    expect([said.from, said.to]).toEqual(['1970-01-01T00:00:00.000Z', '1970-01-01T00:00:10.000Z']);
  });

  it('is never below 0, and names each job that ran at the start or at the end once', () => {
    const said = between(look(0, 1000, [[1, 5]], ['a', 'b']), look(1000, 1001, [[1, 6.02]], ['b', 'c']));
    expect(said.othersSeconds).toBe(0);
    expect(said.jobs).toEqual(['a', 'b', 'c']);
  });

  it("names the pool's other jobs, not the measure's own entry nor its parent's", () => {
    folder = mkdtempSync(join(tmpdir(), 'beside-'));
    process.env.KINEBRICK_POOL_DIR = folder;
    const other = spawn('sleep', ['20']);
    onTestFinished(() => void other.kill());
    const entry = (what: string, child: number | undefined) => writeFileSync(join(folder, `${what}.json`), JSON.stringify({ owner: process.pid, child, mb: 100, what }));
    entry('mine', process.pid);
    entry('the wrapper of mine', process.ppid);
    entry('the 8110', other.pid);
    expect(besideEnd(besideStart())!.jobs).toEqual(['the 8110']);
    // In a quiet the measure has a pool of its own: the others' jobs are in the one that keeps the quiet.
    process.env.KINEBRICK_QUIET = folder;
    process.env.KINEBRICK_POOL_DIR = join(folder, 'own');
    expect(besideEnd(besideStart())!.jobs).toEqual(['the 8110']);
  });

  it('counts a job that the pool does not know', () => {
    folder = mkdtempSync(join(tmpdir(), 'beside-'));
    process.env.KINEBRICK_POOL_DIR = folder;
    const start = besideStart();
    // Left by the shell that started it, so it is none of this process's own; it works for 2 s.
    spawnSync('sh', ['-c', `"${process.execPath}" -e "const end = Date.now() + 2000; while (Date.now() < end);" > /dev/null 2>&1 &`]);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500);
    const said = besideEnd(start)!;
    expect(said.jobs).toEqual([]);
    expect(said.othersSeconds).toBeGreaterThan(0.5);
  });

  it('stands in the frame figures, and only where it was taken', () => {
    const window: FrameWindow = { at: 0, end: 1000, t: [100, 200], press: [], steps: 0 };
    const beside = between(look(0, 0, []), look(1000, 3, []));
    expect(frameFigures([window, { ...window, beside }], 22)!.beside).toEqual(beside);
    expect('beside' in frameFigures([window], 22)!).toBe(false);
    // On any window: the sweep's last one is round the pointer's letting go, whose frames are not in the figures.
    expect(frameFigures([{ ...window, beside }, window], 22)!.beside).toEqual(beside);
    // Also where that last one has it, as takeFrames puts it there: read before such windows are left out.
    const lettingGo = { ...window, letGo: true, beside };
    expect(frameFigures([window, lettingGo], 22)!.beside).toEqual(beside);
  });
});
