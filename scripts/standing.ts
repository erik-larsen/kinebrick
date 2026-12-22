// Whether a model stands on the ground as its file draws it, before any of its functions is worked.
//
// Stood on the ground, a model whose wheels on the floor make no whole footing is tipped until they do
// (see Kinematics.settleFooting): a motorcycle comes down on its second wheel, a hot rod on its small
// front ones. Where the solver then takes wheels on the floor for ones that can't bear the model, it
// tips the wrong way: the 8466 4x4 Off-Roader, with its rear shock absorbers unread and the sums'
// tolerance at 1e-5 instead of 1e-6, came to lie on its roof, and the check still said its steering
// works, with every part back in its place.

import { Vector3 } from 'three';
import { Kinematics } from '../src/kinematics.ts';
import type { Mechanism } from '../src/mechanism.ts';

// Of the 170 set models that stand on the ground, none has a wheel that the file draws on the floor
// more than 0.5 LDU off it once it stands, and the furthest tipped, rightly, is the 42058 Stunt Bike,
// drawn in a wheelie: 18.7 degrees.
const ON_FLOOR = 0.5; // LDU: a wheel drawn this near its model's lowest is drawn on the floor
const LIFTED = 2; // LDU: a wheel drawn on the floor and now higher than this has left it
const MOST_TIPPED = 45; // degrees

// What it doesn't see: a model that tips less than 45 degrees the wrong way, with every wheel its file
// draws on the floor still within 2 LDU of it. A round part that lies flat (the 8824's p190, on an
// upright axle) has no lowest point, and is left out.
//
// Why the model doesn't stand as drawn, or null if it does: a wheel drawn on the floor is up in the
// air, or the model lies on its side or its roof. `nameOf` names a part.
export function standsWrong(mech: Mechanism, kin: Kinematics, nameOf: (part: number) => string): string | null {
  if (kin.groundY === null) return null;
  let asDrawn: Kinematics | null = null;
  for (const frame of kin.frames) {
    const ground = kin.frameGrounds.get(frame);
    if (ground === undefined) continue;
    const pose = kin.startPoses[frame];
    const tipped = (Math.acos(Math.max(-1, Math.min(1, new Vector3(0, 1, 0).transformDirection(pose).y))) * 180) / Math.PI;
    if (tipped < 0.01) continue; // it stands just as drawn
    const how = `the model stands tipped ${Math.round(tipped)} degrees from the way its file draws it`;
    if (tipped > MOST_TIPPED) return how;
    // Lifted off the ground, a model stays as drawn.
    asDrawn ??= new Kinematics(mech, { lifted: true });
    const height = (k: Kinematics, tread: number) => k.contactPoint(tread)?.y ?? null; // LDraw's y points down
    const own = mech.treads.map((_, i) => i).filter((i) => kin.frameOf[mech.treads[i].body] === frame);
    const drawn = own.map((i) => height(asDrawn!, i));
    const floor = Math.max(...drawn.filter((y): y is number => y !== null));
    const left = own.find((i, n) => {
      const now = height(kin, i);
      return drawn[n] !== null && now !== null && floor - drawn[n] < ON_FLOOR && ground - now > LIFTED;
    });
    if (left !== undefined) return `${how}, its wheel ${nameOf(mech.treads[left].part)} in the air`;
  }
  return null;
}

// How a model stands once it has settled on the ground, kept with its set's record, so that a change
// shows: the parts that touch the ground (wheels, and the parts a track's run ends on), and how far
// each of the file's models is tipped from the way it is drawn. A model kept still, or lifted, has none.
// standsWrong says whether a model stands wrong whatever it did before; this says that it stands
// another way than it did. The 8466 4x4 Off-Roader passed a whole check as "0 worse" while it lay
// tipped 116 degrees on its two front wheels: the function that rolls it was partly before and after
// (22 December 2026).
export interface Standing {
  model: string;
  ground: string[]; // a part named twice touches it twice (a track's run on one part, at both its ends)
  tipped: number[]; // degrees, one for each model in the file that stands on the ground
}

export function standingOf(model: string, mech: Mechanism, kin: Kinematics, nameOf: (part: number) => string): Standing {
  const parts = kin.contactTreads.map((i) => mech.treads[i].part).sort((a, b) => a - b);
  const tipped = kin.frames
    .filter((frame) => kin.frameGrounds.has(frame))
    .map((frame) => {
      const up = new Vector3(0, 1, 0).transformDirection(kin.startPoses[frame]).y;
      return Math.round((Math.acos(Math.max(-1, Math.min(1, up))) * 1800) / Math.PI) / 10;
    });
  return { model, ground: parts.map(nameOf), tipped };
}

const TIPPED_MORE = 1; // degrees: a model tipped this much further than it was stands worse

// What stands worse than it did, one line for each model: a wheel that has left the ground, or a tip
// that has grown. A wheel gained, or a tip that has shrunk, is a difference (see standsOtherwise), not
// worse. A model with no record of before is passed over.
export function standsWorse(was: Standing[] | undefined, now: Standing[] | undefined): string[] {
  return (now ?? []).flatMap((n) => {
    const b = (was ?? []).find((x) => x.model === n.model);
    if (!b) return [];
    const still = [...n.ground];
    const left = b.ground.filter((p) => {
      const at = still.indexOf(p);
      if (at >= 0) still.splice(at, 1);
      return at < 0;
    });
    const [tipBefore, tipNow] = [Math.max(0, ...b.tipped), Math.max(0, ...n.tipped)];
    const lines = [
      ...(left.length ? [`${left.join(', ')} no longer on the ground`] : []),
      ...(tipNow - tipBefore > TIPPED_MORE ? [`tipped ${tipNow} degrees, was ${tipBefore}`] : []),
    ];
    return lines.length ? [`${n.model} stands worse: ${lines.join('; ')}`] : [];
  });
}

// What the branch check says of a set's models that stand in any other way than they did, worse or not:
// a row of its table for each, with what touched the ground and the tip, before and now.
export function standsOtherwise(set: string, was: Standing[], now: Standing[]): string[] {
  const said = (s: Standing | undefined) => (s ? `${s.ground.join(', ') || 'nothing on the ground'}; tipped ${s.tipped.join(', ') || '0'}` : 'not there');
  const models = [...new Set([...was, ...now].map((s) => s.model))];
  return models.flatMap((model) => {
    const [b, n] = [was.find((s) => s.model === model), now.find((s) => s.model === model)];
    return JSON.stringify(b) === JSON.stringify(n) ? [] : [`| ${set} | ${model} | ${said(b)} | ${said(n)} |`];
  });
}
