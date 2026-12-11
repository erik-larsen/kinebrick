import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { modelName, omrToPack, statusOfSet, UNMEASURED_COUNTS_GREEN, workingSets } from '../scripts/green.ts';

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

  it('holds back a set that works in full but is below the bar of 10 frames a second (the 42129)', () => {
    const s = statusOfSet('42129-1');
    expect(s.share).toBe(1);
    expect(s.slow.below.length).toBeGreaterThan(0);
    expect(s.bucket).toBe(3);
  });

  it('leaves out a set with a function that does not work in full (the 956), and keeps one that works (the 852)', () => {
    expect(statusOfSet('956-1').share).toBeLessThan(1);
    expect(working).not.toContain('956-Auto Chassis');
    expect(statusOfSet('852-1').bucket).toBe(4);
    expect(working).toContain('852-Helicopter');
  });

  it('counts a set with no frame figure as green until the all-set frame sweep is stored (decision 730)', () => {
    expect(UNMEASURED_COUNTS_GREEN).toBe(true);
  });

  it("packs the OMR's files of the green sets, each with its own corrected file beside it (npm run pack)", () => {
    const omr: string[] = JSON.parse(readFileSync('data/packed-omr.json', 'utf-8'));
    expect(omr).toEqual(omrToPack());
    for (const file of omr) {
      expect(existsSync(`packed/${modelName(file)}.mpd`)).toBe(true);
      expect(existsSync(`packed/omr/${modelName(file)}.mpd`)).toBe(true);
    }
  });
});
