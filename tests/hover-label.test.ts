import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Appearance } from '../src/appearance.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { RowsAt } from '../src/hint.ts';
import { Kinematics } from '../src/kinematics.ts';

// The label at the pointer, on a page of stand-ins (Erik's words of 23 December 2026): a part's own number, name,
// role and body only with Tech Hints on; with Play Hints on, the names of the card's rows that move it, and no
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
  return { listeners, addEventListener: (type: string, f: Listener) => listeners.set(type, [...(listeners.get(type) ?? []), f]), style: {} as any, textContent: '', offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
};

function viewer(options: { hints: boolean; playHints: boolean }, rows: (part: number) => string[]) {
  const elements = new Map<string, ReturnType<typeof element>>();
  const byId = (id: string) => elements.get(id) ?? (elements.set(id, element()), elements.get(id)!);
  page.document = { getElementById: byId };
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
    partTitle: async () => 'its title', rowsAt: Object.assign(new RowsAt([]), { names: (_: Kinematics, part: number) => rows(part) }),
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
  };
}

const rows = (part: number) => (part === WHEEL ? ['Rack and pinion steering', 'Free wheels'] : []);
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

  it("with Play Hints on: the card's rows, a line each, and nothing on a part of none", async () => {
    const v = viewer({ hints: false, playHints: true }, rows);
    expect(await v.point(WHEEL)).toBe('Rack and pinion steering\nFree wheels');
    expect(await v.point(FRAME)).toBe('');
  });

  it("with both on: the rows first, then the part's own line", async () => {
    const v = viewer({ hints: true, playHints: true }, rows);
    expect((await v.point(WHEEL)).split('\n').slice(0, 2)).toEqual(['Rack and pinion steering', 'Free wheels']);
    expect((await v.point(WHEEL)).split('\n')[2]).toContain('its title');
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
