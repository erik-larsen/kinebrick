import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Mechanism } from '../src/mechanism.ts';
import { loadModel } from '../scripts/load-model.ts';

// Two gear parts that the reading did not know as gears (data/corrections.ldr, data/roles.json):
// the 28 tooth double bevel gear 46372 and the 2L worm gear 32905. Read from the OMR files, which
// a checkout on GitHub does not have.
describe('gear parts the reading had no teeth for', () => {
  // The kind of the mesh between the gears of two parts, or null.
  const meshOf = (mech: Mechanism, a: number, b: number) => {
    const mesh = mech.meshes.find((m) => [mech.gears[m.gearA].part, mech.gears[m.gearB].part].sort().join() === [a, b].sort().join());
    return mesh ? mesh.kind : null;
  };
  const gearOf = (mech: Mechanism, part: number) => mech.gears.find((g) => g.part === part);

  const excavator = 'omr/42100-1 Liebherr R 9800.mpd';
  it.skipIf(!existsSync(excavator) || !existsSync('ldraw/parts'))("42100: each track drive's 28 tooth gear meshes the 36 tooth gear of its sprocket", async () => {
    const { parts, mech } = await loadModel(excavator, true);
    for (const [gear28, gear36] of [[294, 309], [1080, 1095]]) {
      expect(parts[gear28].name).toMatch(/46372\.dat$/);
      expect(parts[gear36].name).toMatch(/32498\.dat$/);
      expect(mech.roles[gear28]).toBe('gear');
      expect(gearOf(mech, gear28)?.teeth).toBe(28);
      expect(meshOf(mech, gear28, gear36)).not.toBeNull();
    }
  }, 240000);

  const cherryPicker = 'omr/42088-1 Cherry Picker.mpd';
  it.skipIf(!existsSync(cherryPicker) || !existsSync('ldraw/parts'))("42088: the boom's worm meshes the 24 tooth gear on the boom's pivot, and turns with its axle", async () => {
    const { parts, mech } = await loadModel(cherryPicker, true);
    expect(parts[115].name).toMatch(/32905\.dat$/);
    expect(parts[133].name).toMatch(/3648b\.dat$/);
    expect(mech.roles[115]).toBe('worm');
    expect(meshOf(mech, 115, 133)).toBe('worm');
    // The worm is one body with the control's 12 tooth gear, on the same axle.
    expect(mech.bodyOf[115]).toBe(mech.bodyOf[139]);
  }, 120000);
});
