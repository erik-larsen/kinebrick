import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { carBodies } from '../src/track.ts';

// The side flaps of the 4563's open wagon, whose cars are coupled by magnets on holders that both swing.
const FILE = 'models/trains/4563-Load and Haul Railroad.mpd';
const [FLAP, HINGE] = [201, 190]; // the flap (2873) and the hinge it folds on (4315)

describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts/2873.dat'))("a coupled wagon's flap", () => {
  let loaded: Awaited<ReturnType<typeof loadModel>>;
  beforeAll(async () => {
    loaded = await loadModel(FILE, true);
  }, 120_000);

  // Hung on its magnet holder's hinge, the wagon passed for a part that turns, and the check asked for
  // Shift before it freed the flap's pins.
  it('is on a car that hangs on nothing, not on its magnet holder', () => {
    const { mech, kin } = loaded;
    const cars = [...carBodies(mech).values()];
    expect(kin.drawbars).toHaveLength(3);
    expect(cars).toHaveLength(4);
    expect(cars.filter((body) => kin.parentLink(body) !== null)).toEqual([]);
    expect(cars).toContain(mech.bodyOf[FLAP]);
  });

  // Turned 0.8 degrees on its hinge as the train was set on the rails, it met the wagon's end (p214) at once.
  it('stays as built as the train is set on the rails, and folds until it meets the grille beside it', async () => {
    const { parts, mech, kin } = loaded.read(loaded.parts, new Set([HINGE, FLAP]));
    const joint = kin.parentLink(mech.bodyOf[FLAP])!.joint;
    expect(kin.jointAngles[joint]).toBe(0);
    const shapes = await partShapes(FILE, readFileSync(FILE, 'utf-8'), parts);
    const now = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), mech.bodyOf, connectedPairs(mech), now());
    // The last two parts that met: the turn closes on them by halves, and its last try may be one that stands.
    let met: unknown = null;
    const went = kin.turnJoint(joint, -1.5, () => {
      const pair = collisions.check(now());
      met = pair ?? met;
      return pair === null;
    });
    expect(Math.abs(went)).toBeGreaterThan(0.45);
    expect(met).toEqual([201, 207]);
  }, 120_000);
});
