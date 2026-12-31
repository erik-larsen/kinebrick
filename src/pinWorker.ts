// The viewer's helper for friction pins, run beside the page so the page stays live. A model is
// built with its friction pins held (see inferMechanism); when a part you grab can't move, the
// page asks here which pins to free so it can (see pinsToFree), and works the model out again
// with them free.
//
// The page sends two kinds of message:
//   { model: { text, primitives, pieces, table, roles, touches, shapes } }  the model as the page read
//       it, with what its parts touch where that is known already, and the shapes the page's own reading
//       asked about
//   { ready: true }  time to build it with every friction pin free, once, which on a big model takes
//       seconds: the page sends it once the readings its card's rows need are made (see readRowsAhead
//       in main.ts). A question about pins that comes first builds it then. The answer is { ready: true }, so that
//       the page sends nothing behind it that would keep a row's own reading waiting
//   { ask: number, part: number, freed: number[], shift: true }  which pins a press with Shift
//       frees (see pinsForShift): the answer is { ask, pins, why }
//   { ask: number, part: number, freed: number[], search?, lifted?, at?, exact?, held?, worm? }  which pins to free so
//       that part can move (grabbed at `at`, on it as built, else at its middle),
//       besides those freed already: the answer is { ask, pins }, pins being part numbers (none
//       if freeing pins wouldn't let it move). Where the pins that pinsToFree names don't let it
//       move, they're found by trying them in the model as read (see pinsByTrial): a build each.
//       With `exact`, only pins that give it an exact motion (see pinsForDrag).
//       `held`: the parts frozen meanwhile, by number (see frozenParts).
//       With `worm`, for a part that goes only by turning a worm from its gear's side (see pinsBehindWorm).
//   { reading: ReadingAsked, key: string }  the model read as the page would read it now with those
//       parts freed (see readAside): the answer is { key, answer }, `answer` null if it can't be sent
//   { rings: RingRow[], read: { mech, paths }, slides: ModelSlide[] }  where the driving rings will come to as
//       those rows of the card play, from the model as loaded, whose mechanism the page sends with its paths
//       (see rings-ahead.ts): the answer is { ringPlaces }. Here, as it takes up to 0.6 s
// Messages are answered in the order they come, so a question sent before the model is built
// waits until it is.
//
// What a loose part touches as built (decision 259 of 2026-11-20, see touchingFrom and
// rideAlong) needs the parts' shapes, which only the page has. So the helper keeps what the page
// has told it, and where a build asks about a loose part it hasn't been told of, it drops what it
// worked out and asks the page: { need: number[], retry: message }. The page answers
// { touches: [part, touched[]][], retry: message }, and the message is handled again, the others
// waiting meanwhile. So no build here goes by any other rule than the page's. A reading for the page
// asks it so for the shapes of the parts a rope lies on too ({ shapes: ShapesAsked } in the question,
// { shapes: ShapesAnswer } in the answer; see shapes-told.ts). The pin searches read no such rope, as before.

import { parseModel } from './ldr.ts';
import { applyCarriers } from './carriers.ts';
import { applyJoins } from './joins.ts';
import { inferMechanism, Mechanism } from './mechanism.ts';
import type { Touching } from './collisions.ts';
import { airHeldAsBuilt } from './airHeld.ts';
import { pinsBehindWorm, pinsForDrag, pinsForShift } from './pinSearch.ts';
import { readAside, readingBack } from './readings.ts';
import { ringsAhead } from './rings-ahead.ts';
import { type ShapesAsked, ShapesTold } from './shapes-told.ts';
import { findCatches, findSliders } from './shift.ts';
import { type Matrix4, Vector3 } from 'three';
import type { PlacedPart } from './ldr.ts';

let allFree: Mechanism | null = null;
// The model as the page read it, to build again with pins freed (see pinsForDrag).
let model: { parts: PlacedPart[]; table: any; roles: Record<string, string>; paths: any[] } | null = null;

// What each loose part touches as built, as the page said; the parts a build asked about that it
// hasn't said (see above).
const told = new Map<number, number[]>();
const missing = new Set<number>();
const touching: Touching = (_matrices, which) =>
  new Map(
    which.map((i) => {
      if (!told.has(i)) missing.add(i);
      return [i, told.get(i) ?? []];
    }),
  );
// The same, with the parts' shapes as the page told them, for a reading made for it.
const shapes = new ShapesTold();
const touchingWithShapes: Touching = Object.assign((matrices: Matrix4[], which: number[]) => touching(matrices, which), { shapes });
let shapesAsked: ShapesAsked | null = null;
// Messages that came while the page was asked (see above), in order.
const waiting: unknown[] = [];
let asking = false;

self.onmessage = (event: MessageEvent) => {
  const message = event.data;
  if (message.touches) {
    for (const [part, touched] of message.touches as [number, number[]][]) told.set(part, touched);
    if (message.shapes) shapes.tell(message.shapes);
    asking = false;
    handle(message.retry);
    while (!asking && waiting.length) handle(waiting.shift());
  } else if (asking) waiting.push(message);
  else handle(message);
};

function handle(message: any) {
  missing.clear();
  shapesAsked = null;
  answer(message);
  if (missing.size || shapesAsked) {
    asking = true;
    self.postMessage({ need: [...missing], shapes: shapesAsked, retry: message });
  }
}

// The model with every friction pin free, for the questions about pins. Null too where the page has to be
// asked first (see missing).
function withAllFree(): Mechanism | null {
  if (!allFree && model) {
    const built = inferMechanism(model.parts, model.table, model.roles, model.paths, new Set(), true, null, new Set(), touching);
    if (!missing.size) allFree = built;
  }
  return allFree;
}

function answer(message: any) {
  if (message.model) {
    const { text, primitives, pieces, table, roles, carriers, joins, proposed } = message.model;
    const primitiveSet = new Set(primitives);
    const { parts, paths } = parseModel(text, (name) => primitiveSet.has(name), (name) => pieces[name] ?? null);
    // As the page reads them (see carriers.ts and joins.ts).
    applyCarriers(parts, carriers);
    applyJoins(parts, joins, proposed);
    model = { parts, table, roles, paths };
    for (const [part, touched] of message.model.touches ?? []) told.set(part, touched);
    if (message.model.shapes) shapes.tell(message.model.shapes);
  } else if (message.ready) {
    withAllFree();
    if (!missing.size) self.postMessage({ ready: true });
  } else if (message.rings) {
    // As for a reading: an error costs only this.
    let ringPlaces: ReturnType<typeof ringsAhead> = [];
    try {
      if (model) {
        const { parts, table, paths } = model;
        const mech = readingBack(message.read, paths);
        const sliders = findSliders(parts, mech, table, message.slides);
        ringPlaces = ringsAhead(message.rings, { parts, mech, table, sliders, catches: findCatches(parts, sliders, mech.roles) });
      }
    } catch (error) {
      console.warn('The places of the driving rings were not worked out', error);
    }
    self.postMessage({ ringPlaces });
  } else if (message.reading) {
    // An error here must cost no more than this reading, which the page then makes itself: it would end the
    // helper, and with it the questions about pins that wait.
    let read = null;
    try {
      read = model && readAside(message.reading, model, touchingWithShapes);
    } catch (error) {
      console.warn('A reading made ahead failed', error);
    }
    shapesAsked = shapes.asked();
    if (!missing.size && !shapesAsked) self.postMessage({ key: message.key, answer: read });
  } else if (message.ask !== undefined) {
    const m = model;
    const allFree = withAllFree();
    if (missing.size) return;
    if (message.shift) {
      const found = allFree && m ? pinsForShift(inferMechanism(m.parts, m.table, m.roles, m.paths, new Set<number>(message.freed ?? []), false, null, new Set(), touching), allFree, message.part) : { pins: [], why: 'more' };
      if (!missing.size) self.postMessage({ ask: message.ask, ...found });
      return;
    }
    // Grabbed where the page says (on the part as built), or else at the part's middle.
    const at = m && message.at ? new Vector3(...(message.at as [number, number, number])) : m ? new Vector3().setFromMatrixPosition(m.parts[message.part].matrix) : new Vector3();
    const build = (freed: Set<number>) => inferMechanism(m!.parts, m!.table, m!.roles, m!.paths, freed, false, null, new Set(), touching);
    const freed = new Set<number>(message.freed ?? []);
    const air = message.air ? (mech: Mechanism) => airHeldAsBuilt(mech, m!.parts) : undefined;
    const [lifted, held] = [message.lifted === true, message.held ?? []];
    const pins = !allFree || !m ? [] : message.worm ? pinsBehindWorm(build, allFree, message.part, at, freed, lifted, air, held) : pinsForDrag(build, allFree, message.part, at, freed, message.search !== false, lifted, message.exact === true, air, held);
    if (!missing.size) self.postMessage({ ask: message.ask, pins });
  }
}
