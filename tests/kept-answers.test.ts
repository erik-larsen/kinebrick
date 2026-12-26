import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics } from '../src/kinematics.ts';
import { holdForPush, pointDirections, pushStep } from '../src/push.ts';
import { loadPinsAsDrawn } from './pins-as-drawn.ts';

// A press keeps its answers (Kinematics.keptAnswers, 2026-12-12): the holds the same as asking each
// time, with no more questions, the model standing where it is for every question; and a push whose
// loop holds were let go for their detour lets them go again at its next press in the same reading,
// without working them out, only with the model where it was (the orchestrator's question of
// 2026-12-12: the 9396's loop holds are let go at 0 to 40 LDU of its roll, and kept at 60).
// The detour is there only while the helicopter, which stands on one axle, can tip about it: the two tests of it
// take the model without the rule that keeps its balance (Kinematics.balances). And only while its loose pins
// turn freely: held (see src/loosePins.ts), the loop holds need no detour, so the two tests let them turn.
// Needs omr/ and the library in ldraw/.
const ready = (file: string) => existsSync(file) && existsSync('ldraw/parts');
const order = (s: Set<number>) => [...s].sort((a, b) => a - b).join(',');

async function presser(file: string, part: number, tips = false) {
  const loaded = await loadPinsAsDrawn(file);
  const { mech, kin } = loaded;
  if (tips) {
    kin.balances = [];
    mech.loosePins = [];
  }
  const k = kin as unknown as { drag: { held: Set<number>; heldToFrame: Set<number> } };
  const grabbed = mech.bodyOf[part];
  const g = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix).applyMatrix4(kin.poses[grabbed]);
  const directions = pointDirections(kin, grabbed, g);
  return (kept: boolean) => {
    Kinematics.keptAnswers = kept;
    kin.letGoAfterDrag();
    let questions = 0;
    let moved = 0;
    const start = kin.snapshot();
    try {
      kin.holdWhatTheDragDoesntNeed(grabbed, () => {
        questions++;
        if (!Kinematics.sameState(start, kin.snapshot())) moved++;
        return pointDirections(kin, grabbed, g) === directions;
      });
    } finally {
      Kinematics.keptAnswers = true;
    }
    return { questions, held: order(k.drag.held), toFrame: order(k.drag.heldToFrame), detour: Kinematics.lastLoopDetour, moved };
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
      expect(on.moved).toBe(0);
      expect(off.moved).toBe(0);
    }, 60_000);
  }

  it.skipIf(!ready('omr/9396-1 Helicopter.mpd'))("the 9396's loop holds, let go for their detour, are let go at once at its next press", async () => {
    const press = await presser('omr/9396-1 Helicopter.mpd', 1094, true);
    const first = press(true);
    expect(first.detour).not.toBeNull();
    const again = press(true);
    expect(again.detour).toBeNull();
    expect(again.held).toBe(first.held);
    expect(again.toFrame).toBe(first.toFrame);
  }, 60_000);

  it.skipIf(!ready('omr/9396-1 Helicopter.mpd'))("the 9396's loop verdict is not kept once the model has moved: pushed 60 LDU, its press holds the loops as a press made there afresh does", async () => {
    const loaded = await loadPinsAsDrawn('omr/9396-1 Helicopter.mpd');
    const { mech, kin } = loaded;
    kin.balances = [];
    mech.loosePins = [];
    const k = kin as unknown as { drag: { held: Set<number>; heldToFrame: Set<number> } };
    const body = kin.groundBody() > 0 ? kin.groundBody() : 0;
    const grab = new Vector3().setFromMatrixPosition(loaded.parts[mech.bodies[body].parts[0]].matrix);
    const tread = mech.treads[kin.contactTreads[0]];
    const dir = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize();
    holdForPush(kin, body, grab);
    const atStart = order(k.drag.held);
    expect(Kinematics.lastLoopDetour).not.toBeNull();
    for (let n = 0; n < 60; n++) expect(pushStep(kin, body, grab, dir, 1)).toBe('moved');
    holdForPush(kin, body, grab);
    const kept = order(k.drag.held);
    Kinematics.keptAnswers = false;
    try {
      holdForPush(kin, body, grab);
    } finally {
      Kinematics.keptAnswers = true;
    }
    const afresh = order(k.drag.held);
    expect(afresh).not.toBe(atStart);
    expect(kept).toBe(afresh);
  }, 120_000);
});
