import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { parseModel } from '../src/ldr.ts';

// A rope whose file gives its points but draws nothing of it (see UNDRAWN_ROPE in ldr.ts).
const ropeFile = (keywords: string, drawn: string) => `0 FILE main.ldr
1 16 0 0 0 1 0 0 0 1 0 0 0 1 rope.ldr
0 FILE rope.ldr
0 Name: rope.ldr
0 !KEYWORDS ${keywords}
0 !LDCAD CONTENT [type=path]
0 !LDCAD PATH_POINT [type=bezier] [posOri=0 0 0 1 0 0 0 1 0 0 0 1]
0 !LDCAD PATH_POINT [type=bezier] [posOri=0 50 0 1 0 0 0 1 0 0 0 1]
${drawn}`;

describe('a rope drawn with nothing', () => {
  it('is a path all the same, as thick as a string of LDCad', () => {
    const { paths, parts, shapes } = parseModel(ropeFile('flexible, string, rope', ''));
    expect(parts.length + shapes.length).toBe(0);
    expect(paths.length).toBe(1);
    expect(paths[0].radius).toBe(1.5);
  });
  it('is none where its file does not call it a rope, and counts once where it is drawn', () => {
    expect(parseModel(ropeFile('flexible, hose', '')).paths.length).toBe(0);
    expect(parseModel(ropeFile('flexible, string, rope', '1 0 0 0 0 1 0 0 0 1 0 0 0 1 32062.dat')).paths.length).toBe(1);
  });
});

const FILE = 'models/8854-Power Crane.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts/32012.dat'))("the 8854's winch rope", () => {
  it('is wound on its drum and holds its hook, and the boom goes up by air with it', async () => {
    const { mech, kin } = await loadModel(FILE, true);
    expect(mech.strings.length).toBe(1);
    const s = mech.strings[0];
    expect(s.drum?.body).toBe(mech.bodyOf[495]);
    expect(s.hook?.body).toBe(mech.bodyOf[951]);
    // Both cylinders' rods driven out 10 LDU, the crane not slewed instead.
    const drives = [692, 695].map((p) => {
      const joint = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[p]));
      const { range } = mech.joints[joint];
      return { joint, way: (Math.abs(range![1]) > Math.abs(range![0]) ? 1 : -1) as 1 | -1 };
    });
    const { went } = kin.driveSlides(drives, 10);
    for (const w of went) expect(w).toBeGreaterThan(9.9);
  }, 300_000);
});

// Its front winch's cable is a rope drawn with nothing too, from the drum to the bumper the drum turns in.
// As a string it held the drum still (function 5, 24 December 2026).
const CRAWLER = 'omr/41999-1 4 x 4 Crawler Exclusive Edition.mpd';
it.skipIf(!existsSync(CRAWLER))("the 41999's front winch turns: a rope from a drum to what the drum turns in is no string", async () => {
  const { mech } = await loadModel(CRAWLER, true);
  expect(mech.strings).toEqual([]);
}, 60_000);
