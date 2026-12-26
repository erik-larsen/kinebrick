import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Appearance } from '../src/appearance.ts';
import { labelPlace, setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { RowsAt } from '../src/hint.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { RowText } from '../src/mechanisms-panel.ts';

// The label at the pointer, on a page of stand-ins (Erik's words of 23 December 2026): a part's own number, name,
// role and body only with Tech Hints on; with Play Hints on, what the card says of its rows that move it, and no
// part changing its look; the pointer's own look the same whatever is ticked.
const page = globalThis as any;
const was = { document: page.document, window: page.window };
afterAll(() => Object.assign(page, was));

const { mech, parts } = await loadModel('models/956-Auto Chassis.mpd', false);
const WHEEL = 354; // the steering wheel
const FRAME = mech.bodies[0].parts[0];

type Listener = (e: any) => void;
const element = () => {
  const listeners = new Map<string, Listener[]>();
  // Its text, or that of what stands in it, a line each.
  let own = '';
  let children: { textContent: string }[] = [];
  return { listeners, writes: 0, get textContent(): string { return children.length ? children.map((c) => c.textContent).join('\n') : own; }, set textContent(text: string) { this.writes++; own = text; children = []; }, replaceChildren(...items: { textContent: string }[]) { this.writes++; children = items; }, addEventListener: (type: string, f: Listener) => listeners.set(type, [...(listeners.get(type) ?? []), f]), style: {} as any, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
};

function viewer(options: { hints: boolean; playHints: boolean }, rows: (part: number) => RowText[]) {
  const elements = new Map<string, ReturnType<typeof element>>();
  const byId = (id: string) => elements.get(id) ?? (elements.set(id, element()), elements.get(id)!);
  page.document = { getElementById: byId, createElement: () => ({ className: '', textContent: '' }) };
  page.window = { addEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
  const canvas = element();
  const ldrawSpace = new Group();
  const model = new Group();
  // Only the two parts pointed at have a shape, so that nothing stands before them.
  parts.forEach((p, i) => {
    const object = new Group();
    if (i === WHEEL || i === FRAME) object.add(new Mesh(new BoxGeometry(1, 1, 1)));
    object.userData.partIndex = i;
    object.matrixAutoUpdate = false;
    object.matrix.copy(p.matrix);
    model.add(object);
  });
  ldrawSpace.add(model);
  ldrawSpace.updateMatrixWorld(true);
  const camera = new PerspectiveCamera(45, 800 / 600, 1, 1e5);
  const appearance = new Appearance(model.children, mech, { set: () => {} } as never);
  Object.assign(appearance, options);
  const update = vi.spyOn(appearance, 'update');
  const nothing = () => {};
  const s: InteractionSetup = {
    renderer: { domElement: canvas } as any, camera, controls: { addEventListener: nothing } as any, ldrawSpace, model,
    partNames: parts.map((p) => p.name), mech, kin: new Kinematics(mech), appearance,
    partTitle: async () => 'its title', rowsAt: Object.assign(new RowsAt([]), { of: (_: Kinematics, part: number) => rows(part) as any }), rowText: (row: any) => row,
    onMoved: nothing, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
    allowScrub: () => null, scrubLimit: 0, blockedBy: () => null, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
    pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
  };
  setUpInteraction(s);
  const label = byId('label');
  return {
    appearance, update,
    // The pointer on a part, seen from close by, in the middle of the window; the label's text ('' where none shows).
    async point(part: number, more = {}) {
      const at = new Vector3().setFromMatrixPosition(model.children[part].matrixWorld);
      camera.position.copy(at).add(new Vector3(3, 4, 5));
      camera.lookAt(at);
      camera.updateMatrixWorld(true);
      for (const f of canvas.listeners.get('pointermove')!) f({ clientX: 400, clientY: 300, pointerType: 'mouse', buttons: 0, pointerId: 1, ...more });
      await Promise.resolve();
      await Promise.resolve();
      return label.style.display === 'block' ? label.textContent : '';
    },
    cursor: () => canvas.style.cursor,
    label,
  };
}

const ROWS = [{ name: 'Rack and pinion steering', does: 'The steering wheel steers the front wheels.' }, { name: 'Free wheels', does: 'The wheels roll.' }];
const LINES = ROWS.flatMap((row) => [row.name, row.does]);
const rows = (part: number) => (part === WHEEL ? ROWS : []);
const ON_OFF = [[false, false], [false, true], [true, false], [true, true]] as const;

describe('the label at the pointer', () => {
  beforeEach(() => void vi.restoreAllMocks());

  it('with neither option on: none', async () => {
    expect(await viewer({ hints: false, playHints: false }, rows).point(WHEEL)).toBe('');
  });

  it("with Tech Hints on: the part's own number, name, role and body", async () => {
    const text = await viewer({ hints: true, playHints: false }, rows).point(WHEEL);
    expect(text).toBe(`${parts[WHEEL].name.replace(/\.dat$/, '')} its title · ${mech.roles[WHEEL]} · ${mech.bodies[mech.bodyOf[WHEEL]].name}`);
  });

  it("with Play Hints on: the card's rows, each its name and its sentence, and nothing on a part of none", async () => {
    const v = viewer({ hints: false, playHints: true }, rows);
    expect(await v.point(WHEEL)).toBe(LINES.join('\n'));
    expect(await v.point(FRAME)).toBe('');
  });

  it("with both on: the rows first, then the part's own line", async () => {
    const v = viewer({ hints: true, playHints: true }, rows);
    expect((await v.point(WHEEL)).split('\n').slice(0, 4)).toEqual(LINES);
    expect((await v.point(WHEEL)).split('\n')[4]).toContain('its title');
  });

  it('names no row for a finger, with a button pressed, or while a mechanism plays', async () => {
    const v = viewer({ hints: false, playHints: true }, rows);
    expect(await v.point(WHEEL, { pointerType: 'touch' })).toBe('');
    expect(await v.point(WHEEL, { buttons: 1 })).toBe('');
    v.appearance.playing = true;
    expect(await v.point(WHEEL)).toBe('');
  });

  it('with Play Hints on, a move from part to part works out no looks', async () => {
    const v = viewer({ hints: false, playHints: true }, rows);
    await v.point(WHEEL);
    await v.point(FRAME);
    expect(v.update).not.toHaveBeenCalled();
  });

  it.each([false, true])('is written and measured once while the pointer moves on one part (Tech Hints %s)', async (hints) => {
    const v = viewer({ hints, playHints: true }, rows);
    await v.point(WHEEL);
    const { writes } = v.label;
    let measures = 0;
    Object.defineProperty(v.label, 'offsetWidth', { get: () => (measures++, 0) });
    for (let k = 0; k < 5; k++) await v.point(WHEEL);
    expect([v.label.writes - writes, measures]).toEqual([0, 0]);
  });

  it('gets wider, not cut, where it would be taller than the window', async () => {
    const v = viewer({ hints: false, playHints: true }, rows);
    // As text wraps: 300,000 square pixels of it, in a window of 800 by 600.
    Object.defineProperty(v.label, 'offsetWidth', { get: () => parseFloat(v.label.style.maxWidth) });
    Object.defineProperty(v.label, 'offsetHeight', { get: () => 300_000 / parseFloat(v.label.style.maxWidth) });
    expect(await v.point(WHEEL)).toBe(LINES.join('\n'));
    expect(v.label.offsetWidth).toBeGreaterThan(420);
    expect(v.label.offsetHeight).toBeLessThanOrEqual(592);
    expect(parseFloat(v.label.style.left)).toBeGreaterThanOrEqual(0);
    expect(parseFloat(v.label.style.left) + v.label.offsetWidth).toBeLessThanOrEqual(800);
    expect(parseFloat(v.label.style.top) + v.label.offsetHeight).toBeLessThanOrEqual(600);
  });

  it('stays inside the window wherever the pointer is', () => {
    expect(labelPlace(100, 100, 420, 300, 1200, 800)).toEqual({ left: 114, top: 114 });
    expect(labelPlace(1100, 700, 420, 300, 1200, 800)).toEqual({ left: 666, top: 386 }); // on the other side
    expect(labelPlace(600, 400, 420, 500, 1200, 800)).toEqual({ left: 614, top: 296 }); // against the edge, beside the pointer
    for (let x = 0; x <= 1200; x += 100) {
      for (let y = 0; y <= 800; y += 100) {
        const { left, top } = labelPlace(x, y, 500, 700, 1200, 800);
        expect(left >= 0 && top >= 0 && left + 500 <= 1200 && top + 700 <= 800).toBe(true);
      }
    }
  });

  it("leaves the pointer's own look the same whatever is on", async () => {
    const looks = [];
    for (const [hints, playHints] of ON_OFF) {
      const v = viewer({ hints, playHints }, rows);
      await v.point(WHEEL);
      const over = v.cursor();
      await v.point(FRAME);
      looks.push([over, v.cursor()]);
    }
    expect(looks[0][0]).toBe('grab');
    for (const look of looks) expect(look).toEqual(looks[0]);
  });
});
