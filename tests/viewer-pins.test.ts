import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { canMove, pinsForDrag } from '../src/pinSearch.ts';
import { freeWithEveryPin } from '../src/inference/friction.ts';

// The viewer's answer to a drag of a part held by friction pins (pinsForDrag, which its pin
// helper runs), asked as the viewer asks it: the part grabbed at its middle as built, and the pins
// it names freed. The check frees the same pins for these functions (decision 141 of 2026-11-17).
describe("the viewer's friction pins for a drag", () => {
  const ask = async (model: string, part: number, lifted: boolean) => {
    const loaded = await loadModel(model, true);
    const build = (freed: Set<number>) => loaded.read(loaded.parts, freed).mech;
    const at = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix);
    const kin = new Kinematics(loaded.mech, { lifted });
    const stuck = kin.hingeStuck(loaded.mech.bodyOf[part], [at]);
    const before = canMove(loaded.mech, part, at, lifted);
    const pins = pinsForDrag(build, loaded.allFree(loaded.parts), part, at, new Set(), true, lifted);
    return { stuck, before, pins, after: canMove(build(new Set(pins)), part, at, lifted) };
  };
  const crawler = 'omr/41999-1 4 x 4 Crawler Exclusive Edition.mpd';
  it.skipIf(!existsSync(crawler))("frees the pins of the 41999 Crawler's body shell, a push whose hinge only swings the model round it as read", async () => {
    const { stuck, before, pins, after } = await ask(crawler, 50, false);
    expect(stuck).toBe(true);
    expect(before).toBe(false);
    expect(pins).toContain(587);
    expect(after).toBe(true);
  });
  const snowmobile = 'omr/8272-1 Snowmobile.mpd';
  it.skipIf(!existsSync(snowmobile))("frees the hinge pin of the 8272 Snowmobile's left ski, lifted, for a drag of the ski's wishbone", async () => {
    const { pins, after } = await ask(snowmobile, 43, true);
    expect(pins).toEqual([20]);
    expect(after).toBe(true);
  });
  // Its hinge pin freed, the arm's hinge has no exact motion and none on play, but a push moves it.
  const quad = 'omr/9392-1 Quad Bike.mpd';
  it.skipIf(!existsSync(quad))("frees the hinge pin of the 9392 Quad Bike's swinging arm, lifted, which a push then moves", async () => {
    const { before, pins } = await ask(quad, 22, true);
    expect(before).toBe(false);
    expect(pins).toEqual([1]);
  });
  // Not where a push moves the part as read: the 42063 motorcycle's handlebars, whose fork steers with none freed.
  const motorcycle = 'omr/42063-1 BMW R 1200 GS Adventure.mpd';
  it.skipIf(!existsSync(motorcycle))("frees no pin for the 42063 motorcycle's handlebars, which a push moves as read", async () => {
    expect((await ask(motorcycle, 418, false)).pins).toEqual([]);
  });
  // A drag that went on play and stopped short asks only for pins that give it an exact motion
  // (the viewer's turnOwed, decision 331). The 42004 Mini Backhoe's knob, which a pin in the boom
  // holds to play, gets that pin, and so does the 8272 Snowmobile's ski arm on the ground: with its
  // hinge pin free it turns exactly, since its axle and shock absorber are read parallel and square
  // (see lineUpDirections and squareUpSlides; before, drawn a hair off, it moved only on play with
  // the pin free too, and got none). The 8865 Test Car's front suspension arm, which moves only on
  // play with every pin free (its two arms are tied twice, by a brick and by the hub), gets none,
  // and keeps what it turned.
  const exactly = async (model: string, part: number, held: number[] = []) => {
    const loaded = await loadModel(model, true);
    const build = (freed: Set<number>) => loaded.read(loaded.parts, freed).mech;
    const at = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix);
    return pinsForDrag(build, loaded.allFree(loaded.parts), part, at, new Set(), true, false, true, undefined, held);
  };
  // Its rear knob held, as the row holds it: without that the front knob slews the crane exactly as read,
  // and the first pin tried passed for the one that held it (24 December 2026).
  const crane: string = JSON.parse(readFileSync('data/sets/8273-1.json', 'utf-8')).curated.model;
  it.skipIf(!existsSync(crane))("frees the pins of the 8273's crane arm for its front knob, the rear knob held, and names another where it isn't told of that", async () => {
    expect(await exactly(crane, 184, [187])).toEqual([473, 474]);
    expect(await exactly(crane, 184)).not.toContain(473);
  });
  const backhoe = 'omr/42004-1 Mini Backhoe.mpd';
  it.skipIf(!existsSync(backhoe))("frees the boom's pin for the 42004 Mini Backhoe's knob stopped on play, as it then turns exactly", async () => {
    expect(await exactly(backhoe, 147)).toEqual([153]);
  });
  it.skipIf(!existsSync(snowmobile))("frees the hinge pin for the 8272 Snowmobile's right ski arm stopped on play, as it then turns exactly", async () => {
    expect(await exactly(snowmobile, 9)).toEqual([24]);
  });
  it("frees no pin for the 8865 Test Car's front suspension arm stopped on play, as it would still move only on play", async () => {
    expect(await exactly('models/8865-Test Car.mpd', 37)).toEqual([]);
  }, 60_000);
  // Its knobs turn its two valves' rotors (decision 562: the valves read by pieces), each held in its
  // place by its stiff hinge as a lever valve's is. A drag of the boom knob frees that hinge, its
  // valve's rotor p2060, and no other pin: the trial search once freed p348, which joins the
  // machine's two halves, so that each knob swung a half (decision 166).
  const forest = 'omr/42080-1 Forest Machine.mpd';
  it.skipIf(!existsSync(forest))("frees only its valve's own hinge for the 42080 Forest Machine's boom knob, which turns the valve's rotor", async () => {
    const loaded = await loadModel(forest, true);
    expect(freeWithEveryPin(loaded.allFree(loaded.parts), 1893)).toBe(true);
    const { pins, after } = await ask(forest, 1893, false);
    expect(pins).toEqual([2060]);
    expect(after).toBe(true);
  }, 120_000);
});
