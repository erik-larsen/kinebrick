import { describe, expect, it } from 'vitest';
import { alsoOnFloor, floorLine, floorRow, keepOnFloor } from '../scripts/on-floor.ts';

describe('a lifted steering row, run on the floor too', () => {
  const row = { control: 'p1 3647', lifted: true, stays: ['p2 32020'], moves: ['p3 32069'], mechanisms: ['fork-steering'] };

  it('is one that is lifted, checked and steers', () => {
    expect(alsoOnFloor(row)).toBe(true);
    expect(alsoOnFloor({ ...row, mechanisms: ['rack-steering: front'] })).toBe(true);
    expect(alsoOnFloor({ ...row, lifted: undefined })).toBe(false);
    expect(alsoOnFloor({ ...row, skip: 'no part of it moves' })).toBe(false);
    expect(alsoOnFloor({ ...row, control: undefined })).toBe(false);
    expect(alsoOnFloor({ ...row, mechanisms: ['differential'] })).toBe(false);
  });

  it('loses its lift and its stays there, and the list keeps them', () => {
    expect(floorRow(row)).toEqual({ control: 'p1 3647', moves: ['p3 32069'], mechanisms: ['fork-steering'] });
    expect(row.lifted).toBe(true);
    expect(row.stays).toEqual(['p2 32020']);
  });

  it('keeps the turn, the way home and the stop, and no more', () => {
    const found = { result: 'works', turned: [[0.5, -0.5]] as [number, number][], back: [[[0, 0], [0, 0]]] as [number, number][][], onPlay: 0.4 };
    expect(keepOnFloor(found)).toEqual({ result: 'works', turned: [[0.5, -0.5]], back: [[[0, 0], [0, 0]]] });
  });

  const lifted = { result: 'works', turned: [[0.8, -0.8]] as [number, number][], back: [[[0, 0], [0.1, 0]]] as [number, number][][] };
  it('says what is worse on the floor', () => {
    expect(floorLine(lifted, lifted)).toBe('works, turned 0.8/-0.8 (lifted 0.8/-0.8), left 0.1 LDU from home (lifted 0.1)');
    expect(floorLine(lifted, { result: 'no', turned: [[0, 0]] })).toMatch(/: works lifted; goes less far$/);
    expect(floorLine(lifted, { ...lifted, back: [[[30, 51], [0, 0]]] })).toMatch(/: does not come home$/);
    expect(floorLine(lifted, { result: 'error' })).toMatch(/^error, turned not turned /);
  });
});
