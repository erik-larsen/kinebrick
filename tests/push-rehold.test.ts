import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ConnectionTable } from '../src/connections.ts';
import { Kinematics } from '../src/kinematics.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';
import { holdForPush, pointDirections } from '../src/push.ts';

const table: ConnectionTable = JSON.parse(readFileSync('data/connections.json', 'utf-8'));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// A push held afresh (the viewer's motor kept pushing a part, see runPush) lets go of the holds it
// had before it counts the ways the pushed point can go. Counted under holds chosen elsewhere, they
// may be none, and then nothing was held afresh and the push stopped with nothing said: a train's
// 12V motor, pushed in the viewer, stopped on its first curve, its bogies held as on the straight.
describe('a push held afresh', () => {
  it("counts the pushed point's ways without the holds it had: the Ackermann car, after a drag's holds", () => {
    const parts = parseLdr(readFileSync('models/ackermann-car.ldr', 'utf-8'));
    const mech = inferMechanism(parts, table, roles);
    const kin = new Kinematics(mech);
    const plate = mech.bodyOf[parts.findIndex((p) => p.name === '3710.dat')];
    // The car's frame, pushed by its first part's origin.
    const grab = new Vector3().setFromMatrixPosition(parts[mech.bodies[0].parts[0]].matrix);
    expect(pointDirections(kin, 0, grab)).toBe(1);
    // Holds that leave the frame no way to go, as a push's own holds may come to.
    kin.holdWhatTheDragDoesntNeed(plate, () => true);
    expect(pointDirections(kin, 0, grab)).toBe(0);
    expect(holdForPush(kin, 0, grab)).toBe(1);
    expect(kin.freeMotions().length).toBeGreaterThan(0);
  });
});
