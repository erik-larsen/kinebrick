// The helper beside the page (pinWorker.ts) started before the page has loaded the model's shapes, for the
// first of the readings that Play on the card's rows will need (see readRowsAhead in main.ts): made while the
// page loads, it is there when the model is ready, where it came 1.3 to 2.3 s after (four sets in Node, 29
// December 2026). Only where nothing else the page has yet to find goes into that reading: not the parts'
// shapes, so no model with a rope, and not what turns as loaded, so only where the kept pins name all of that
// (see `more` in keptPivots.ts).
//
// The browser starts a helper's script only once the page's own thread is free, and as it opens a model the page
// works for 0.6 s and then 1.4 s without a pause: a helper made as soon as the model was known woke 0.13 s
// before the model was ready (the 8275, 30 December 2026). So it is made as the page opens (`spareHelper` in
// main.ts), where the address names a model that reads early (earlyModels in panels-plugin.ts); on every other page
// the helper starts once the model is ready, as it did.
//
// The page takes the helper over once it would have started it (`takeOver`). What the helper has said until
// then waits here. The reading is filed by what it was made from, and used only if the page would ask for the
// very same then: else it is dropped, and asked for again in its turn.

import type { KeptPivots } from './keptPivots.ts';
import { ropesOf } from './inference/ropes.ts';
import type { PlacedPath } from './ldr.ts';

// Whether the model has a string or a rope, whose reading needs the parts' shapes.
export const hasString = (paths: PlacedPath[], roles: Record<string, string>): boolean =>
  paths.some((path) => !path.looped && path.points.some((p) => p.circle)) || ropesOf(paths, roles).length > 0;

// Whether a reading of the model with its first row's pins freed can be asked for before its shapes are
// loaded (see above); its first collision pass must be kept too, for what its loose parts touch.
export function canReadEarly(kept: KeptPivots | null, paths: PlacedPath[], roles: Record<string, string>): kept is KeptPivots {
  return !!kept && !kept.more && !hasString(paths, roles);
}

export interface EarlyReading {
  pins: number[]; // the row's pins, not yet free
  asked: string; // what it is read from (see readingKey)
}

export class EarlyHelper {
  private said: MessageEvent[] = [];
  private failed = false;
  private taken = false;
  constructor(
    private readonly worker: Worker,
    readonly reading: EarlyReading,
  ) {
    worker.onmessage = (e: MessageEvent) => this.said.push(e);
    worker.onerror = () => (this.failed = true);
  }

  // The worker, for the page to set its own handlers on, and what it has said meanwhile; once only, and null
  // if it has failed: then another is to be started.
  takeOver(): { worker: Worker; said: MessageEvent[] } | null {
    if (this.taken) return null;
    this.taken = true;
    if (this.failed) {
      this.worker.terminate();
      return null;
    }
    return { worker: this.worker, said: this.said };
  }
}
