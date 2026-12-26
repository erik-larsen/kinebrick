import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { pinOf } from '../src/inference/pins.ts';
import { Kinematics } from '../src/kinematics.ts';
import { holdAgain, type Mechanism } from '../src/mechanism.ts';

// The friction pins that a model as loaded leaves to turn (see onePinLinks) must turn in every later reading too
// (turnsAsLoaded in src/main.ts). The 42032's row 3 frees p105 for the fork; read so, the pins p127 and p132 of
// the bucket's lever p129 held, and the bucket's row jammed after the fork's (gate 759's test of pairs of rows).
const MODEL = 'omr/42032-1 Compact Tracked Loader.mpd';
const [LEVER, FORK_PIN] = [129, 105];

const turns = (mech: Mechanism) => {
  const kin = new Kinematics(mech);
  const body = kin.whole(mech.bodyOf[LEVER]);
  const link = kin.parentLink(body);
  if (!link) return 0;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
  const went = kin.turnJoint(link.joint, 0.1);
  kin.letGoAfterDrag();
  return went;
};

describe('the pins that turn in the model as loaded', () => {
  it.skipIf(!existsSync(MODEL))("turn still with another pin freed, and held again (the 42032's bucket lever)", async () => {
    const loaded = await loadModel(MODEL, true);
    expect(turns(loaded.mech)).toBeCloseTo(0.1, 6);
    const asLoaded = loaded.mech.connections.filter((c) => c.freed).map(pinOf);
    expect(new Set(asLoaded)).toEqual(new Set([127, 132]));
    // The reading finds them by itself, with the freed pin holding again (see holdingAgain).
    expect(turns(loaded.read(loaded.parts, new Set([FORK_PIN])).mech)).toBeCloseTo(0.1, 6);
    const freed = loaded.read(loaded.parts, new Set([FORK_PIN, ...asLoaded])).mech;
    expect(turns(freed)).toBeCloseTo(0.1, 6);
    expect(turns(holdAgain(freed, new Set([FORK_PIN])))).toBeCloseTo(0.1, 6);
  }, 60_000);
});
