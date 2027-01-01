import { afterEach, describe, expect, it } from 'vitest';
import { pressForPins } from '../scripts/drags/pins-press.ts';

afterEach(() => { delete (globalThis as any).window; });

// The sweep's viewer, with the page's answer of which pins Shift on a part would free, and those a plain press frees.
function viewerOf(shiftFrees: number[], plainFrees: number[], inView = true) {
  (globalThis as any).window = { kinebrick: { setup: { pinsToShift: async () => ({ pins: shiftFrees }) } } };
  const presses: string[] = [];
  return {
    presses,
    page: { evaluate: async (work: (given: number) => unknown, given: number) => work(given) },
    aim: async () => inView,
    press: async ({ shift = false }: { shift?: boolean }) => {
      presses.push(shift ? 'Shift' : 'plain');
      return { said: [shift ? 'Shift' : 'plain'], freed: shift ? shiftFrees : plainFrees };
    },
  };
}

describe('the press for the pins that hold a control', () => {
  it('is made with Shift where Shift frees a pin', async () => {
    const v = viewerOf([3792, 3793], []);
    expect(await pressForPins(v as any, 3789)).toEqual({ said: ['Shift'], asked: [] });
    expect(v.presses).toEqual(['Shift']);
  });

  // The 42131's function 6: its freed pins hold other parts, and Shift let the motor's axle p3167 slide.
  it('is a plain one where Shift would free none, and says what that freed', async () => {
    const v = viewerOf([], [3616, 5919, 5920]);
    expect(await pressForPins(v as any, 3167)).toEqual({ said: ['plain'], asked: [3616, 5919, 5920] });
    expect(v.presses).toEqual(['plain']);
  });

  it('is not made where the control can no longer be pointed at', async () => {
    const v = viewerOf([], [1], false);
    expect(await pressForPins(v as any, 3167)).toEqual({ said: [], asked: [] });
    expect(v.presses).toEqual([]);
  });
});
