import type { Viewer } from './drag.ts';

// Whether a control goes the way the hand goes. Every other measure asks how far the parts went and none asked which way: from
// October to 31 December 2026 a knob that was the first body of its joint (68 listed controls in 44 sets) turned against the
// hand, and each of them was swept as shown. A report only: no verdict reads it.
//
// At the start of a control's first stroke, once the pointer has gone HAND pixels from the press and the point it took hold
// of POINT pixels, the two ways on the screen are compared: `along` is the cosine between them, 1 with the hand and -1
// against it. Null where the point never went so far. A knob's point is seen about its own axle: a wheel on the ground rolls
// the model as it turns, so a point held low on it goes the other way across the screen though the wheel goes with the hand
// (11 of the 68 looked so when they were swept after the mend, 31 December 2026). Nothing is asked of the solver: the poses it holds are read, one
// body's a frame, so that no frame figure feels it.
export const HAND = 8;
export const POINT = 2;
export const AGAINST = -0.25; // a cosine under this is against the hand: knobs that go with it gave 0.5 to 1 (31 December 2026), and the same before the mend -0.5 to -1
export interface Follows {
  along: number | null;
  edgeOn?: true; // a knob seen edge-on, which the page turns by the side nearest the camera: a point beyond that side goes the other way by right
}

// Starts the watch, the pointer on the control and not yet pressed.
export const watchHand = (v: Viewer, knob: boolean, edgeOn: number): Promise<void> =>
  v.page.evaluate(([x, y, knob, edgeOn, HAND, POINT]) => {
    const w = window as any;
    const k = w.kinebrick;
    const watch: any = (w.handWatch = { along: null });
    const hit = k.interaction.hitAt(x, y);
    if (!hit) return;
    const { kin, mech, setup } = k;
    const body = mech.bodyOf[hit.part];
    const link = kin.parentLink(body);
    if (knob && link) {
      const eye = setup.ldrawSpace.worldToLocal(setup.camera.position.clone());
      watch.edgeOn = Math.abs(hit.point.clone().sub(eye).normalize().dot(kin.jointAxisNow(link.joint).dir)) < edgeOn;
    }
    const own = hit.point.clone().applyMatrix4(kin.poses[body].clone().invert());
    const r = setup.renderer.domElement.getBoundingClientRect();
    const pixels = (p: any) => {
      const q = p.applyMatrix4(setup.ldrawSpace.matrixWorld).project(setup.camera);
      return [((q.x + 1) / 2) * r.width, ((1 - q.y) / 2) * r.height];
    };
    const onScreen = () => {
      const held = own.clone().applyMatrix4(kin.poses[body]);
      const at = pixels(held.clone());
      if (!knob || !link) return at;
      const { point, dir } = kin.jointAxisNow(link.joint);
      const hub = pixels(point.addScaledVector(dir, held.sub(point).dot(dir)));
      return [at[0] - hub[0], at[1] - hub[1]];
    };
    const from = onScreen();
    let hand = [0, 0];
    const move = (e: PointerEvent) => void (hand = [e.clientX - x, e.clientY - y]);
    w.addEventListener('pointermove', move);
    const look = () => {
      const now = onScreen();
      const went = [now[0] - from[0], now[1] - from[1]];
      const [a, b] = [Math.hypot(hand[0], hand[1]), Math.hypot(went[0], went[1])];
      if (a >= HAND && b >= POINT) watch.along = (hand[0] * went[0] + hand[1] * went[1]) / (a * b);
      if (w.handWatch === watch && watch.along === null && k.mech === mech) requestAnimationFrame(look);
      else w.removeEventListener('pointermove', move);
    };
    requestAnimationFrame(look);
  }, [...v.pointer(), knob, edgeOn, HAND, POINT] as [number, number, boolean, number, number, number]);

// What it saw, and its end.
export const handSaid = async (v: Viewer): Promise<Follows> => {
  const said: { along: number | null; edgeOn?: boolean } = await v.page.evaluate(() => {
    const w = window as any;
    const watch = w.handWatch ?? { along: null };
    w.handWatch = null;
    return watch;
  });
  return { along: said.along === null ? null : Math.round(said.along * 100) / 100, ...(said.edgeOn ? { edgeOn: true as const } : {}) };
};

// The lines of the report for a function's record against an earlier one's (which may have none): the ways in which a control went
// against the hand, and those that turn its joint the other way than before. A mend of the first makes the second.
// Only a straight stroke tells the first: one round the control circles its middle on the screen, which need not be where
// its axle is (the 42000's p585 and p588). Nor one on a knob seen edge-on, which goes the other way by right.
// Controls worked together are pulled by a stroke of their own, which is not watched.
// `n`: which of the four fixed pushes. A push is held against the same push of the earlier record, or against none.
type Way = { kind: string; amount: number; n?: number; follows?: Follows; turned?: number | null };
type Fn = { B?: unknown[] } | undefined;
const waysOf = (fn: Fn) => ((fn?.B ?? []) as { control?: unknown; drags?: Way[] }[]).flatMap((b) => (b.drags ?? []).map((way) => ({ control: String(b.control), way })));
export function handLines(name: string, now: Fn, then: Fn): { against: string[]; otherWay: string[] } {
  const lines = { against: [] as string[], otherWay: [] as string[] };
  const before = waysOf(then);
  for (const { control, way } of waysOf(now)) {
    const what = `${name}: ${control.split(' ')[0]}, ${way.kind} ${way.n ?? way.amount}`;
    const { along = null, edgeOn } = way.follows ?? {};
    if (way.kind !== 'round' && !edgeOn && along !== null && along < AGAINST) lines.against.push(`${what}: goes against the hand (${along})`);
    const was = before.find((b) => b.control === control && b.way.kind === way.kind && b.way.amount === way.amount && b.way.n === way.n)?.way;
    if (way.turned && was?.turned && way.turned * was.turned < 0) lines.otherWay.push(`${what}: its joint turned ${way.turned}, had ${was.turned}; with the hand ${along ?? 'not seen'}, had ${was.follows?.along ?? 'not seen'}`);
  }
  return lines;
}
