import type { Viewer } from './drag.ts';

// How the sweep presses on a control whose function the check freed friction pins for, where the control does not
// turn as it stands: with Shift where the page says that Shift would free a pin of it, else plainly, as a person
// does. Shift on a part that no such pin holds asks the page to let it slide on its axle, and it then turns no
// more: the 42131's function 6, whose freed pins hold other parts, had its motor's axle p3167 slid in and out by
// 20 LDU and turned by 0 degrees, and read "not shown" (30 December 2026); the 42078's steering knob was pulled
// 30 LDU off its axle while the wheels stood.

// The pins that Shift on the control would free, by the page's own answer.
export const pinsShiftFrees = (v: Pick<Viewer, 'page'>, control: number): Promise<number[]> =>
  v.page.evaluate(async (control) => (await (window as any).kinebrick.setup.pinsToShift(control)).pins, control);

// The press by hand, let go again, with what the page said. A plain press on a control that can't move asks the
// page for the pins that hold it (decision 367): those it freed are `asked`. Nothing is freed through the page.
export async function pressForPins(v: Pick<Viewer, 'page' | 'aim' | 'press'>, control: number): Promise<{ said: string[]; asked: number[] }> {
  if ((await pinsShiftFrees(v, control)).length) return { said: (await v.press({ shift: true, release: true })).said, asked: [] };
  if (!(await v.aim(control))) return { said: [], asked: [] };
  const { said, freed } = await v.press({ release: true });
  return { said, asked: freed };
}
