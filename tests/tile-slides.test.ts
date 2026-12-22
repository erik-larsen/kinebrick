import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { dropTileSlidesBesideHinges } from '../src/inference/joints.ts';
import type { Connection } from '../src/mechanism.ts';
import { loadModel } from '../scripts/load-model.ts';

// A plate that rests on a tile slides along it, but not where its body also turns on the tile's
// body: there the slide would lock the hinge (see dropTileSlidesBesideHinges).
describe('a plate on a tile beside a hinge', () => {
  const at = new Vector3();
  const fit = (male: number, female: number, kind: Connection['kind'], onTile = false): Connection => ({ male, female, kind, from: at.clone(), to: new Vector3(1, 0, 0), ...(onTile ? { onTile: true } : {}) });
  // Parts 0 and 1 are one body, part 2 another, part 3 a third.
  const bodyOf = [0, 0, 1, 2];

  it('takes the slide out where the two bodies also turn on each other', () => {
    const connections = [fit(2, 0, 'slide', true), fit(2, 1, 'revolute')];
    dropTileSlidesBesideHinges(connections, bodyOf);
    expect(connections.map((c) => c.kind)).toEqual(['revolute']);
  });

  it('keeps a slide that is the only joint between its two bodies', () => {
    const connections = [fit(2, 0, 'slide', true), fit(3, 1, 'revolute')];
    dropTileSlidesBesideHinges(connections, bodyOf);
    expect(connections.map((c) => c.kind)).toEqual(['slide', 'revolute']);
  });

  it('keeps a slide that is not a plate on a tile, and one inside a body', () => {
    const connections = [fit(2, 0, 'slide'), fit(2, 1, 'revolute'), fit(1, 0, 'slide', true)];
    dropTileSlidesBesideHinges(connections, bodyOf);
    expect(connections.length).toBe(3);
  });

  // The 855's outriggers slide out on rows of tiles, and nothing else joins them to the crane.
  const crane = 'models/855-Mobile Crane.mpd';
  it.skipIf(!existsSync(crane))('855: an outrigger still slides on its tiles', async () => {
    const { parts, mech } = await loadModel(crane, false);
    expect(parts[242].name).toMatch(/3460\.dat$/);
    expect(parts[214].name).toMatch(/3069b\.dat$/);
    const [plate, tile] = [mech.bodyOf[242], mech.bodyOf[214]];
    expect(plate).not.toBe(tile);
    const joints = mech.joints.filter((j) => (j.bodyA === plate && j.bodyB === tile) || (j.bodyA === tile && j.bodyB === plate));
    expect(joints.map((j) => j.kind)).toEqual(['slide']);
    expect(mech.connections.some((c) => c.onTile && c.male === 242 && c.female === 214)).toBe(true);
  });

  // The 4544's flap (a train layout, on the train branch only): its plate p79 lies on the ramp's
  // tile p83, along the line of its hinge (p80 in p81). With the hinge's two halves freed the
  // flap turns on the hinge, and no slide joins it to the ramp.
  const wagon = 'models/trains/4544-Car Transport Wagon with Car.mpd';
  it.skipIf(!existsSync(wagon) || !existsSync('ldraw/parts'))('4544: the flap turns on its hinge once its friction is freed', async () => {
    const loaded = await loadModel(wagon, true);
    expect(loaded.parts[79].name).toMatch(/3710\.dat$/);
    expect(loaded.parts[83].name).toMatch(/2431\.dat$/);
    const { mech } = loaded.read(loaded.parts, new Set([80, 81]));
    const [flap, ramp] = [mech.bodyOf[79], mech.bodyOf[83]];
    expect(flap).not.toBe(ramp);
    const joints = mech.joints.filter((j) => (j.bodyA === flap && j.bodyB === ramp) || (j.bodyA === ramp && j.bodyB === flap));
    expect(joints.map((j) => j.kind)).toEqual(['revolute']);
  });
});
