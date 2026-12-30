import { describe, expect, it } from 'vitest';
import { keptNear } from '../scripts/first-steps-viewer.ts';

// The kept collision pairs that a row's first steps are worked with in Node (29 December 2026).
describe("a model's kept collision pairs, for its first steps", () => {
  // The file's name has _ for the &. Built from the model's name as it stands, it was not found, and the
  // model was taken to have no parts that touch as built.
  it('are found for a model with a sign in its name that the file cannot have (the 42106)', () => {
    expect(keptNear('omr/42106-1 Stunt Show Truck & Bike.mpd').length).toBeGreaterThan(0);
  });

  it('are asked for with an error where there is no file', () => {
    expect(() => keptNear('omr/0-0 No Such Model.mpd')).toThrow('no kept collision pairs');
  });
});
