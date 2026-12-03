import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { findConnections } from '../src/inference/fits.ts';
import { clipPins, pinOf } from '../src/inference/pins.ts';
import { worldCylinders } from '../src/inference/shared.ts';

const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));

// A handle 48336 with its bar in the clip of a plate 92280 (the 10233 Horizon Express's cab cover
// hangs so). The clip (part 0's) runs along z through (10, -6); the bar (part 1's) is turned onto
// that line, its middle at the clip's.
function handleInClip() {
  const turn = new Matrix4().makeRotationY(-Math.PI / 2);
  const bar = library.parts['48336.dat'].find((c) => c.gender === 'M' && c.caps === 'two')!;
  const start = new Vector3(...bar.start).applyMatrix4(turn);
  const dir = new Vector3(...bar.dir).transformDirection(turn);
  const middle = start.clone().addScaledVector(dir, bar.secs[0].length / 2);
  const handle = turn.clone().premultiply(new Matrix4().makeTranslation(10 - middle.x, -6 - middle.y, -middle.z));
  return [
    { name: '92280.dat', matrix: new Matrix4() },
    { name: '48336.dat', matrix: handle },
  ] as any[];
}

const fitsOf = (roles: string[], frictionRigid: boolean, freed = new Set<number>()) => {
  const fits = findConnections(worldCylinders(handleInClip(), library), frictionRigid, freed);
  clipPins(fits, roles, frictionRigid, freed);
  return fits.map((c) => [c.kind, !!c.clip, !!c.held, !!c.stiff]);
};

// Clips (decision 455): a bar in a clip of its radius is held as a friction pin, keyed by the clip.
describe('a bar in a clip', () => {
  it('marks the plate 92280\'s clip, and only it, as a clip in the data', () => {
    const clips = library.parts['92280.dat'].filter((c) => c.secs.some((s) => s.clip));
    expect(clips.map((c) => [c.gender, c.secs[0].radius])).toEqual([['F', 4]]);
  });

  it('is held as built, and turns stiffly once its clip\'s part is freed or with every pin free', () => {
    expect(fitsOf(['structure', 'structure'], true)).toEqual([['rigid', true, true, false]]);
    expect(fitsOf(['structure', 'structure'], true, new Set([0]))).toEqual([['revolute', true, false, true]]);
    expect(fitsOf(['structure', 'structure'], true, new Set([1]))).toEqual([['rigid', true, true, false]]);
    expect(fitsOf(['structure', 'structure'], false)).toEqual([['revolute', true, false, true]]);
  });

  it('is freed by the clip\'s part', () => {
    const fits = findConnections(worldCylinders(handleInClip(), library), true, new Set());
    clipPins(fits, ['structure', 'structure'], true, new Set());
    expect(fits.map(pinOf)).toEqual([0]);
  });

  it('turns freely as before where either part is a universal joint', () => {
    expect(fitsOf(['universal joint', 'structure'], true)).toEqual([['revolute', false, false, false]]);
  });
});
