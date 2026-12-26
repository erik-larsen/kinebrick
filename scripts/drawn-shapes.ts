// The shapes a model's submodels draw without parts (PlacedShape), as the viewer's loader makes them,
// edges and conditional edges included, for measuring in Node how those that bend do (src/bentShapes.ts).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Object3D } from 'three';
import { LDrawLoader } from 'three/addons/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/addons/materials/LDrawConditionalLineMaterial.js';
import { normalizePartName } from '../src/connections.ts';
import { type PlacedShape, partLine } from '../src/ldr.ts';
import { packedName } from '../src/pack.ts';

const LDRAW_DIR = 'ldraw';
const fileOf = (name: string): string | null => {
  for (const dir of ['parts', 'p']) {
    const path = join(LDRAW_DIR, dir, name);
    if (existsSync(path)) return readFileSync(path, 'utf-8');
  }
  return null;
};

// The objects of the shapes asked for, by their number, each standing as loaded.
export async function shapeObjects(modelText: string, shapes: PlacedShape[], wanted: number[]): Promise<Map<number, Object3D>> {
  const colours = readFileSync(join(LDRAW_DIR, 'LDConfig.ldr'), 'utf-8').split(/\r?\n/).filter((line) => line.includes('!COLOUR')).join('\n');
  // The model's own files, for the pieces it carries itself (the 42125's faxle1).
  const own = new Map<string, string>();
  for (const file of modelText.split(/^0\s+FILE\s+/im).slice(1)) {
    const end = file.indexOf('\n');
    own.set(normalizePartName(file.slice(0, end).trim()), file.slice(end + 1));
  }
  const files = new Map<string, string>();
  const include = (text: string) => {
    for (const line of text.split(/\r?\n/)) {
      const f = line.trim().split(/\s+/);
      const name = normalizePartName(f.slice(14).join(' '));
      if (f[0] !== '1' || files.has(name)) continue;
      const found = own.get(name) ?? fileOf(name) ?? '';
      files.set(name, found);
      include(found);
    }
  };
  const made = new Map<number, Object3D>();
  for (const k of wanted) {
    const { lines, color, matrix } = shapes[k];
    files.clear();
    include(lines.join('\n'));
    const text = [`0 FILE model.ldr`, colours, partLine({ name: 'shape.dat', color, matrix }), '0 NOFILE', '0 FILE shape.dat', '0 !LDRAW_ORG Unofficial_Part', ...lines, ...[...files].flatMap(([name, body]) => ['0 NOFILE', `0 FILE ${packedName(name)}`, body])].join('\n');
    const loader = new LDrawLoader();
    loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
    loader.smoothNormals = true;
    const model = await new Promise<Object3D>((resolve, reject) => loader.parse(text, resolve, reject));
    const object = model.children[0];
    object.updateMatrix();
    made.set(k, object);
  }
  return made;
}
