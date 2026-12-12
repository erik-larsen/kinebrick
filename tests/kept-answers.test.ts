import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pointDirections } from '../src/push.ts';

// A press keeps its answers (Kinematics.keptAnswers, 2026-12-12): the holds the same as asking each
// time, with no more questions; and a push whose loop holds were let go for their detour lets them
// go again at its next press in the same reading, without working them out.
// Needs omr/ and the library in ldraw/.
const ready = (file: string) => existsSync(file) && existsSync('ldraw/parts');
const order = (s: Set<number>) => [...s].sort((a, b) => a - b).join(',');

async function presser(file: string, part: number) {
  const loaded = await loadModel(file, true);
  const { mech, kin } = loaded;
  const k = kin as unknown as { drag: { held: Set<number>; heldToFrame: Set<number> } };
  const grabbed = mech.bodyOf[part];
  const g = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix).applyMatrix4(kin.poses[grabbed]);
  const directions = pointDirections(kin, grabbed, g);
  return (kept: boolean) => {
    Kinematics.keptAnswers = kept;
    kin.letGoAfterDrag();
    let questions = 0;
    try {
      kin.holdWhatTheDragDoesntNeed(grabbed, () => {
        questions++;
        return pointDirections(kin, grabbed, g) === directions;
      });
    } finally {
      Kinematics.keptAnswers = true;
    }
    return { questions, held: order(k.drag.held), toFrame: order(k.drag.heldToFrame), detour: Kinematics.lastLoopDetour };
  };
}

describe('a press keeps its answers', () => {
  for (const [file, part] of [
    ['omr/9396-1 Helicopter.mpd', 1094],
    ['omr/42110-1 Land Rover Defender.mpd', 719],
  ] as const) {
    it.skipIf(!ready(file))(`${file.replace(/^omr\/|\.mpd$/g, '')}: the same holds as asking each time, with no more questions`, async () => {
      const off = (await presser(file, part))(false);
      const on = (await presser(file, part))(true);
      expect(on.held).toBe(off.held);
      expect(on.toFrame).toBe(off.toFrame);
      expect(on.questions).toBeLessThanOrEqual(off.questions);
    }, 60_000);
  }

  it.skipIf(!ready('omr/9396-1 Helicopter.mpd'))("the 9396's loop holds, let go for their detour, are let go at once at its next press", async () => {
    const press = await presser('omr/9396-1 Helicopter.mpd', 1094);
    const first = press(true);
    expect(first.detour).not.toBeNull();
    const again = press(true);
    expect(again.detour).toBeNull();
    expect(again.held).toBe(first.held);
    expect(again.toFrame).toBe(first.toFrame);
  }, 60_000);
});
