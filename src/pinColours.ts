// Pins that a model file draws as the wrong kind, told by their colour (data/pins-by-colour.json): a
// black 3673 is a 2780, and a blue 32556 a 6558. Without this the 8110 Unimog's 482 pins with friction
// turn freely, and it is read as 669 bodies where the set has about 244.

import table from '../data/pins-by-colour.json' with { type: 'json' };

// The part a placed part is read as when its role is looked up: itself, but for the pins in the table.
export function readAs(part: { name: string; color: number }): string {
  return table.pins.find((p) => p.part === part.name && p.colour === part.color)?.readAs ?? part.name;
}
