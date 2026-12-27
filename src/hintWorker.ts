// The viewer's helper for the play hints (see hint.ts), run beside the page so that no search
// ever holds up a frame. The page sends two kinds of message:
//   { mech }        the mechanism as the page read it, once for each reading
//   HintQuestion    which bodies a drag of `body` would move, with the model as it now stands:
//                   the answer is a HintAnswer, with how long it took
// Answered in the order they come; the page sends no question before the last is answered.

import { type HintAnswer, type HintQuestion, revive, wouldMove } from './hint.ts';
import { Kinematics } from './kinematics.ts';
import type { Mechanism } from './mechanism.ts';

let mech: Mechanism | null = null;
// The solver of `mech`, made at its first question, and the options it was made with.
let kin: Kinematics | null = null;
let madeWith = '';

self.onmessage = (event: MessageEvent) => {
  if (event.data.mech) {
    mech = revive(event.data.mech);
    kin = null;
    return;
  }
  const question: HintQuestion = event.data;
  const options = JSON.stringify(question.options);
  if (!kin || madeWith !== options) {
    kin = new Kinematics(mech!, question.options);
    madeWith = options;
  }
  const answer = answerOf(kin, question);
  self.postMessage(answer);
};

function answerOf(kin: Kinematics, { body, against, grab, state, frozen, scrub, steering }: HintQuestion): HintAnswer {
  const start = performance.now();
  kin.restore(revive(state));
  kin.unfreezeAll();
  for (const b of frozen) kin.toggleFreeze(b);
  kin.scrub = scrub;
  if (steering) kin.keepSteeringParts(steering);
  const moves = wouldMove(kin, body, revive(grab), against);
  return { moves, ms: performance.now() - start };
}
