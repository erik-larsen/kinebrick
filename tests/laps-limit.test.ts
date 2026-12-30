import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { openLimit, ownPlay } from '../scripts/drags/laps-limit.ts';

it('a loop may open as far as its joint has play, one without play 0.001 LDU', () => {
  expect(openLimit(ownPlay('ball'))).toBe(0.05);
  expect(openLimit(ownPlay('universal'))).toBe(0.001);
});

it("a joint's own play is the solver's", () => {
  const source = readFileSync('src/kinematics.ts', 'utf8');
  const [radial, axial, ball] = ['RADIAL', 'AXIAL', 'BALL'].map((name) => Number(source.match(new RegExp(`^const ${name} = ([\\d.]+) \\* PLAY_SCALE;`, 'm'))![1]));
  expect(ownPlay('revolute')).toBeCloseTo(radial + axial, 9);
  expect(ownPlay('slide')).toBe(radial);
  expect(ownPlay('ball')).toBe(ball);
  expect(ownPlay('gear')).toBe(0);
});
