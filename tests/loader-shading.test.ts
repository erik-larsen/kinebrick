import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { BufferGeometry, Mesh, Object3D } from 'three';
import { LDrawLoader } from 'three/addons/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/addons/materials/LDrawConditionalLineMaterial.js';
import { describe, expect, it } from 'vitest';
import { drawnDirectly, packModel } from '../src/pack.ts';

// The shading three's LDrawLoader gives, to the last bit: every mesh's positions and normals, hashed,
// against what three 0.187.0 gives (decision 688). three 0.187 has the smoothNormals loop Kinebrick
// mended in its own copy of the loader (decision 665: the same edges in the same order), and gave
// the same numbers as that copy to the last bit, so the copy was dropped. A later update of three
// that changes how parts are shaded fails here: look at what changed, then take its hashes.

// Every mesh's normals and positions, in the order the model's tree is walked, as their bits.
function bits(model: Object3D): string[] {
  const out: string[] = [];
  model.traverse((o) => {
    const g = (o as Mesh).geometry as BufferGeometry | undefined;
    if (!g || !(o as Mesh).isMesh) return;
    for (const name of ['position', 'normal']) {
      const a = g.getAttribute(name);
      out.push(`${o.name} ${name} ${a ? Array.from(new Uint32Array((a.array as Float32Array).slice().buffer)).join(',') : 'none'}`);
    }
  });
  return out;
}

async function load(text: string): Promise<Object3D> {
  const loader = new LDrawLoader();
  loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
  loader.smoothNormals = true;
  return new Promise<Object3D>((resolve, reject) => loader.parse(text, resolve, reject));
}

// A part of several separate pieces, as a flexible axle's shape is: eight-sided rods side by side,
// their sides smoothed into each other, with an edge line down one side of each (a hard edge), and
// a lid on each end, at right angles to the sides.
function rods(count: number): string {
  const lines = ['0 FILE main.ldr', '0 !COLOUR Grey CODE 7 VALUE #9BA19D EDGE #333333', '1 7 0 0 0 1 0 0 0 1 0 0 0 1 rods.dat', '0 NOFILE', '0 FILE rods.dat', '0 Rods', '0 !LDRAW_ORG Unofficial_Part'];
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  for (let k = 0; k < count; k++) {
    const ring = Array.from({ length: 8 }, (_, i) => [round(k * 30 + 6 * Math.cos((i * Math.PI) / 4)), round(6 * Math.sin((i * Math.PI) / 4))]);
    for (let i = 0; i < 8; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % 8]];
      lines.push(`4 16 ${a[0]} 0 ${a[1]} ${b[0]} 0 ${b[1]} ${b[0]} 20 ${b[1]} ${a[0]} 20 ${a[1]}`);
      lines.push(`3 16 ${k * 30} 0 0 ${b[0]} 0 ${b[1]} ${a[0]} 0 ${a[1]}`);
      lines.push(`3 16 ${k * 30} 20 0 ${a[0]} 20 ${a[1]} ${b[0]} 20 ${b[1]}`);
    }
    lines.push(`2 24 ${ring[0][0]} 0 ${ring[0][1]} ${ring[0][0]} 20 ${ring[0][1]}`);
  }
  lines.push('0 NOFILE', '');
  return lines.join('\n');
}

const hash = (lines: string[]) => createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);

describe("three's LDraw loader's shading", () => {
  it('of a part of 40 separate rods is as three 0.187.0 gave it, to the last bit', async () => {
    expect(hash(bits(await load(rods(40))))).toBe('139bfa4fc6a548d9');
  });

  // A model with a flexible axle, packed as the viewer packs a file it opens (src/main.ts): the
  // axle is a shape file of many separate segments. Needs omr/ and the library in ldraw/.
  const file = 'omr/42044-1 Display Team Jet.mpd';
  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))('of a model with a flexible axle is as three 0.187.0 gave it, to the last bit', async () => {
    const primitives = new Set<string>(JSON.parse(readFileSync('packed/primitives.json', 'utf-8')));
    const colours = readFileSync('packed/colours.ldr', 'utf-8').trimEnd();
    const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
    const readFile = async (name: string) => {
      for (const dir of ['ldraw/parts/', 'ldraw/p/', 'ldraw/']) if (existsSync(dir + name)) return readFileSync(dir + name, 'utf-8');
      return null;
    };
    const packed = await packModel('42044-1 Display Team Jet', readFileSync(file, 'utf-8'), colours, readFile, (name) => drawnDirectly(name, primitives), roles);
    expect(packed.text).toMatch(/0 FILE kinebrick-shape\/.*flexaxle/i);
    expect(hash(bits(await load(packed.text)))).toBe('36c77b94e832b382');
  });
});
