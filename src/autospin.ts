// The part kept turning, as the address keeps it (`autospin=`): the part's place in the model file, then
// ",cw" where it goes clockwise, ",200rpm" where it goes at the speed of its row on the Mechanisms card,
// and ",paused" where it waits.
export interface Autospin {
  part: number;
  clockwise: boolean;
  rpm?: number; // its row's speed; none: the page's own
  paused: boolean;
}

export function readAutospin(text: string | null): Autospin | null {
  const found = /^(\d+)(,cw)?(?:,(\d+)rpm)?(,paused)?$/.exec(text ?? '');
  if (!found) return null;
  return { part: Number(found[1]), clockwise: !!found[2], rpm: found[3] ? Number(found[3]) : undefined, paused: !!found[4] };
}

export function writeAutospin({ part, clockwise, rpm, paused }: Autospin): string {
  return `${part}${clockwise ? ',cw' : ''}${rpm ? `,${rpm}rpm` : ''}${paused ? ',paused' : ''}`;
}
