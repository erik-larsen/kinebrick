import { describe, expect, it } from 'vitest';
import { endlessKinds } from '../scripts/endless.ts';

// Kinds that say only how a function is powered are left out of the question whether it turns without end
// (the orchestrator's ruling of 2026-12-19 on the 42099's function 3, two drive motors that a collision stops
// after 0.05 radian). The parts' names are judged by data/roles.json and packed/titles.json.
describe('a motor-driven function that turns without end', () => {
  it('goes by its other kinds where it has some (the 41999: differential and portal axles)', () => {
    expect(endlessKinds(['electric-motor: PF XL', 'remote-control', 'differential', 'portal-axle']).endless).toBe(true);
    expect(endlessKinds(['electric-motor', 'linkage-steering']).endless).toBe(false);
  });
  it('goes by the parts it moves where no other kind is left', () => {
    const motor = ['electric-motor: Control+ XL', 'remote-control: Control+'];
    expect(endlessKinds(motor, ['p1 32270', 'p2 3648b against p0 32278']).endless).toBe(true);
    expect(endlessKinds(motor, ['p1 32270', 'p2 32316']).endless).toBe(false);
    expect(endlessKinds(motor, []).endless).toBe(false);
    expect(endlessKinds(motor).endless).toBe(false);
  });
  it('stays as it was without a powered kind', () => {
    expect(endlessKinds(['differential']).endless).toBe(true);
    expect(endlessKinds(['differential', 'worm-drive']).endless).toBe(false);
    expect(endlessKinds([]).endless).toBe(false);
  });
});
