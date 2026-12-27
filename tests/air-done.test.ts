import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { AIR_WAIT_MS, AIR_WAIT_NOTE, airDone, AirPlay } from '../src/airPlay.ts';
import { Kinematics } from '../src/kinematics.ts';

// Play on a card row whose first step turns a valve's lever waits till the air is done (see airDone):
// a slow cylinder still runs for many frames after the step.
describe('a card row waiting for the air after its first steps', () => {
  // A page whose frames take `ms` each, and whose cylinder stops after `frames` of them.
  const page = (frames: number, ms = 100) => {
    const p = { gone: 0, notes: [] as string[], stopped: false };
    const wait = () => airDone(() => p.gone < frames, async () => { p.gone++; }, () => p.stopped, (text) => p.notes.push(text), () => p.gone * ms);
    return { p, wait };
  };
  it('starts when a slow cylinder has stopped, and says once what it waits for', async () => {
    const { p, wait } = page(200);
    expect(await wait()).toBe(true);
    expect(p.gone).toBe(200);
    expect(p.notes).toEqual([AIR_WAIT_NOTE]);
    expect(AIR_WAIT_NOTE.endsWith('…')).toBe(true); // the card shows it as progress, not as a refusal
  });
  it('says nothing where no cylinder is driven', async () => {
    const { p, wait } = page(0);
    expect(await wait()).toBe(true);
    expect(p.gone).toBe(1);
    expect(p.notes).toEqual([]);
  });
  it('gives up at the time limit of an air row, and says why the row does not start', async () => {
    const { p, wait } = page(Infinity, 1000);
    expect(await wait()).toBe('Not started: the air had not finished its work after 54 seconds');
    expect(p.gone).toBe(AIR_WAIT_MS / 1000 + 1);
  });
  it('ends at once where Reset or another row stops it', async () => {
    const { p, wait } = page(Infinity);
    const done = wait();
    p.stopped = true;
    expect(await done).toBe(false);
  });
});

// The 8862's function 8: its first step turns the bottom valve's lever p660, which raises the boom (68 LDU).
const BACKHOE = 'omr/8862-1 Backhoe.mpd';
describe.skipIf(!existsSync(BACKHOE) || !existsSync('ldraw/parts/4694c04.dat'))("the 8862's boom, raised by a first step", () => {
  it('is up before the row starts', async () => {
    const { parts, mech } = await loadModel(BACKHOE, true);
    const kin = new Kinematics(mech);
    const play = new AirPlay(mech, parts, JSON.parse(readFileSync('data/sets/8862-1.json', 'utf-8')).curated.airPairings);
    play.set(kin);
    const boom = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[232]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[233]));
    const built = kin.slideOffset(boom);
    kin.turnJoint(kin.parentLink(mech.bodyOf[660])!.joint, -0.5236);
    let frames = 0;
    const notes: string[] = [];
    // Each frame of the page drives the air a tenth of a second's worth.
    const frame = async () => { frames++; play.frame(kin, 0.1); };
    expect(await airDone(() => play.set(kin).length > 0, frame, () => false, (text) => notes.push(text), () => frames * 100)).toBe(true);
    expect(Math.abs(kin.slideOffset(boom) - built)).toBeCloseTo(68, 1);
    expect(frames).toBeGreaterThan(30);
    expect(notes).toEqual([AIR_WAIT_NOTE]);
  });
});
