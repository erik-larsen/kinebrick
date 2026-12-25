import { existsSync, readdirSync } from 'node:fs';
import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as grooves from '../src/inference/grooves.ts';
import { type BeforeGuides, copyOf, guidesNow } from '../src/inference/attached.ts';
import type { Connection } from '../src/mechanism.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import { placements } from '../src/placed.ts';
import { loadModel } from '../scripts/load-model.ts';

// How often a reading looks for plates in grooves, one of the rules a build started from another leaves
// out: once for each build made whole.
let whole = 0;
vi.mock('../src/inference/grooves.ts', async (original) => {
  const real = await original<typeof grooves>();
  return { ...real, inGrooves: (...args: Parameters<typeof real.inGrooves>) => (whole++, real.inGrooves(...args)) };
});

const file = (set: string) => readdirSync('omr').find((f) => f.startsWith(`${set} `) && f.endsWith('.mpd'));
const missing = (set: string) => !existsSync('ldraw/parts') || !existsSync('omr') || !file(set);

// A model whose racks need guiding is built twice, and the second build starts from what the first one
// found (see src/inference/attached.ts). Needs the OMR files and the library in ldraw/.
describe('a build with racks guided, started from the build before it', () => {
  afterEach(() => {
    delete process.env.KINEBRICK_REUSE_BUILD;
  });

  // The 42037's steering rack; the 42000's, whose stuck actuators' pins are freed first; the 8848's, whose
  // guide comes before that of a second rack, guided in the first build already. How many whole builds are saved,
  // as built and turned: turned, the 8848's first build finds its guides itself (its racks were 0.002 LDU off
  // before they were kept by place), so there's none to save.
  for (const [set, saved] of [['42037-1', [1, 1]], ['42000-1', [1, 1]], ['8848-1', [1, 0]]] as const) {
    it.skipIf(missing(set))(`reads the ${set} the same as with every build made whole, as built and with a part turned`, async () => {
      const m = await loadModel(`omr/${file(set)}`, true);
      const rack = m.mech.meshes.find((ms) => ms.kind === 'rack')!;
      m.kin.turnJoint(m.kin.parentLink(m.mech.gears[rack.gearA].body)!.joint, 0.3);
      const at = placements()(m.kin.poses, m.mech.bodyOf, m.parts.map((p) => p.matrix));
      for (const [i, matrices] of [m.parts.map((p) => p.matrix), at].entries()) {
        const read = (reuse: string) => {
          process.env.KINEBRICK_REUSE_BUILD = reuse;
          whole = 0;
          const { mech } = m.read(m.parts.map((p, i) => ({ ...p, matrix: matrices[i] })));
          return { mech, whole };
        };
        const [again, afresh] = [read('1'), read('0')];
        expect(afresh.whole - again.whole).toBe(saved[i]);
        expect(again.mech).toEqual(afresh.mech);
        expect(JSON.stringify(again.mech)).toBe(JSON.stringify(afresh.mech));
      }
    }, 60_000);
  }
});

describe('copyOf', () => {
  it('copies what is held twice once, and leaves what is shared', () => {
    const point = new Vector3(1, 2, 3);
    const part = { name: 'a part' };
    const c = { from: point, part };
    const [list, byPart, one] = copyOf([[c, c], new Map([[7, c]]), new Set([c])] as const, [part]);
    expect(list[0]).not.toBe(c);
    expect(list[0]).toEqual(c);
    expect(list[1]).toBe(list[0]);
    expect(byPart.get(7)).toBe(list[0]);
    expect(one.has(list[0])).toBe(true);
    expect(list[0].from).not.toBe(point);
    expect(list[0].part).toBe(part);
  });
});

describe('guidesNow', () => {
  // A gear of 8 teeth (part 1) on an axle (part 0) that turns in a beam (part 2), under a rack (part 3)
  // that a link (part 4) joins to the beam.
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const joins = (male: number, female: number, kind: Connection['kind']): Connection => ({ male, female, kind, from: at(0, 0, 0), to: at(0, 0, 20) });
  const teeth = (part: number, start: Vector3, dir: Vector3, sec: object, face?: Vector3) => ({ part, gender: 'M', caps: '', start, dir, secs: [{ shape: 'G', ...sec }], ...(face ? { face } : {}) }) as unknown as WorldCylinder;
  const cyls = [teeth(1, at(0, 0, 0), at(0, 0, 1), { radius: 10, length: 20, teeth: 8 }), teeth(3, at(-10 * Math.PI, 10, 10), at(1, 0, 0), { rack: true, radius: 0, length: 20 * Math.PI, width: 20, teeth: 8 }, at(0, -1, 0))];
  const roles = ['axle', 'structure', 'structure', 'structure', 'structure'];
  const turning = [joins(0, 1, 'rigid'), joins(0, 2, 'revolute')];
  const link = [joins(4, 3, 'ball'), joins(4, 2, 'ball')];
  const more = (had: Partial<BeforeGuides>, guide = [3], onGear: number[] = []) => guidesNow({ before: [...turning, ...link], guides: [], after: [], hung: [], ...had }, 5, roles, cyls, new Set(guide), new Set(onGear));

  it('gives the new guide: the rack slides against the beam its gear turns in', () => {
    expect(more({})?.map((c) => [c.male, c.female, c.kind, c.rackGuide])).toEqual([[3, 2, 'slide', true]]);
    expect(more({}, [])).toEqual([]);
  });
  it('gives the guides made before as well, each in its place', () => {
    const second = teeth(5, at(-10 * Math.PI, -10, 10), at(1, 0, 0), { rack: true, radius: 0, length: 20 * Math.PI, width: 20, teeth: 8 }, at(0, 1, 0));
    const had: BeforeGuides = { before: [...turning, ...link], guides: [joins(5, 2, 'slide')], after: [], hung: [] };
    expect(guidesNow(had, 6, [...roles, 'structure'], [...cyls, second], new Set([3]), new Set())?.map((c) => c.male)).toEqual([3, 5]);
  });
  it('asks for a whole build where the rack was loose', () => {
    expect(more({ before: turning })).toBeNull();
  });
  it('asks for one where a rack guided before is not any more', () => {
    expect(more({ guides: [joins(3, 2, 'slide')] }, [3], [3])).toBeNull();
  });
  it('asks for one where the rack and the beam are joined already', () => {
    expect(more({ after: [joins(3, 2, 'revolute')] })).toBeNull();
  });
  it('asks for one where a group hung on a slider otherwise', () => {
    expect(more({ hung: [joins(4, 2, 'slide')] })).toBeNull();
  });
});
