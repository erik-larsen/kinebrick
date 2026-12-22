import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { inferMechanism } from '../src/mechanism.ts';
import type { PlacedPart } from '../src/ldr.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const placed = (name: string, x: number, y: number, z: number): PlacedPart => ({ name, color: 16, matrix: new Matrix4().makeTranslation(x, y, z) });

describe('a shock absorber in two parts', () => {
  // A 6.5L shock as its complete part (73129) places its halves: the rod 4254 110 above the
  // cylinder 4255, fully out.
  const mech = inferMechanism([placed('4255.dat', 0, 0, 0), placed('4254.dat', 0, 110, 0)], table, roles, []);
  const slide = mech.joints.find((j) => j.kind === 'slide');

  // Each end stop has ALIGN_TOLERANCE (1 LDU) beyond it, the tolerance the rod is found in its
  // cylinder with (see shockAbsorbers in pistons.ts).
  it('slides, and turns, between its end stops: fully out as built, 20 LDU to fully in, and 1 LDU beyond each', () => {
    expect(slide).toBeDefined();
    expect(slide!.turns).toBe(true);
    const [lo, hi] = slide!.range!;
    expect(Math.min(Math.abs(lo), Math.abs(hi))).toBeCloseTo(1, 6);
    expect(Math.max(Math.abs(lo), Math.abs(hi))).toBeCloseTo(21, 6);
  });

  it('is held by its spring at rest: its slide and its joint say so', () => {
    expect(mech.connections.some((c) => c.kind === 'slide' && c.springHeld === true)).toBe(true);
    expect(slide!.springHeld).toBe(true);
  });

  const slides = (parts: PlacedPart[]) => inferMechanism(parts, table, roles, []).connections.filter((c) => c.kind === 'slide' && c.springHeld).map((c) => [c.male, c.female]);

  it('is still one where its rod is built up to 2 LDU off its axis, with no other near (the 42125, 1.002 off)', () => {
    expect(slides([placed('4255.dat', 0, 0, 0), placed('4254.dat', 1.002, 110, 0)])).toEqual([[1, 0]]);
    expect(slides([placed('4255.dat', 0, 0, 0), placed('4254.dat', 2.1, 110, 0)])).toEqual([]);
  });

  it('keeps the rod on its axis, and only that one, where another stands 1.5 LDU off', () => {
    expect(slides([placed('4255.dat', 0, 0, 0), placed('4254.dat', 1.5, 100, 0), placed('4254.dat', 0, 110, 0)])).toEqual([[2, 0]]);
  });
});
