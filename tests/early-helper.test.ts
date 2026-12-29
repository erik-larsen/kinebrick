// The helper started before the model's shapes are loaded (src/early-helper.ts): where it may be, and how the
// page takes it over. That its reading is the page's own is in tests/rows-read-ahead.test.ts.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { canReadEarly, EarlyHelper } from '../src/early-helper.ts';
import type { PathPoint, PlacedPath } from '../src/ldr.ts';

const point = (circle: boolean): PathPoint => ({ center: new Vector3(), axis: new Vector3(0, 0, 1), circle, radius: circle ? 10 : 0, turn: 0 }) as unknown as PathPoint;
const path = (looped: boolean, circle: boolean): PlacedPath => ({ looped, skin: '3873.dat', points: [point(circle), point(circle)] });

describe('the helper started early', () => {
  it('is for a model whose kept pins are all that turn as loaded, and that has no string', () => {
    const kept = { key: 'k', pins: [3] };
    expect(canReadEarly(kept, [], {})).toBe(true);
    expect(canReadEarly(kept, [path(true, true)], {})).toBe(true); // a chain
    expect(canReadEarly(kept, [path(false, true)], {})).toBe(false); // a string round a pulley
    expect(canReadEarly({ ...kept, more: true }, [], {})).toBe(false);
    expect(canReadEarly(null, [], {})).toBe(false);
  });

  const started = () => {
    const worker = { onmessage: null, onerror: null, ended: false, terminate: () => void (worker.ended = true) } as unknown as Worker & { ended: boolean };
    return { worker, early: new EarlyHelper(worker, { pins: [1], asked: 'a' }) };
  };

  it('keeps what the helper says until the page takes it over, once', () => {
    const { worker, early } = started();
    const said = [{ data: 1 }, { data: 2 }] as MessageEvent[];
    for (const e of said) worker.onmessage!(e);
    expect(early.takeOver()).toEqual({ worker, said });
    expect(early.takeOver()).toBeNull();
  });

  it('is given up where it has failed, for the page to start another', () => {
    const { worker, early } = started();
    worker.onerror!({} as ErrorEvent);
    expect(early.takeOver()).toBeNull();
    expect(worker.ended).toBe(true);
  });
});
