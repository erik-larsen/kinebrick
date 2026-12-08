import { existsSync, readFileSync } from 'node:fs';
import { BufferGeometry, Mesh, Object3D } from 'three';
import { LDrawLoader as ThreeLoader } from 'three/addons/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/addons/materials/LDrawConditionalLineMaterial.js';
import { describe, expect, it } from 'vitest';
import { drawnDirectly, packModel } from '../src/pack.ts';
import { LDrawLoader } from '../src/vendor/LDrawLoader.js';

// The viewer's copy of three's LDrawLoader (src/vendor/LDrawLoader.js, decision 665) differs from
// three's only in how smoothNormals finds the next edge it has not visited: the shading it gives
// must be three's to the last bit, and the copy must be three's installed loader but for that.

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

async function load(Loader: typeof ThreeLoader, text: string): Promise<Object3D> {
  const loader = new Loader();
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

describe("the viewer's copy of three's LDraw loader", () => {
  it("is three's installed loader but for its three marked changes", () => {
    const three = readFileSync('node_modules/three/examples/jsm/loaders/LDrawLoader.js', 'utf-8');
    const copy = readFileSync('src/vendor/LDrawLoader.js', 'utf-8');
    // The copy without its own notice at the top, and its changes taken out again.
    let body = copy.slice(copy.indexOf('import {'));
    body = body.replace(/\t*\/\/ Kinebrick's change \(1 of 3\).*\n\tconst halfEdgeKeys = \[\];\n\tlet nextHalfEdge = 0;\n/, '');
    body = body.replace(/\t*\/\/ Kinebrick's change \(2 of 3\)\n\t*if \( ! \( hash in halfEdgeList \) \) halfEdgeKeys\.push\( hash \);\n/, '');
    body = body.replace(/\t*\/\/ Kinebrick's change \(3 of 3\).*\n.*\n.*halfEdgeKeys\[ nextHalfEdge \] \];\n/, '\t\tfor ( const key in halfEdgeList ) {\n\n\t\t\thalfEdge = halfEdgeList[ key ];\n\t\t\tbreak;\n\n\t\t}\n');
    const version = JSON.parse(readFileSync('node_modules/three/package.json', 'utf-8')).version;
    // On failing: three was updated (or the copy edited). Copy three's loader again, make the
    // same three changes, name the version at the top, and run these tests.
    expect(body === three, `three ${version}'s LDrawLoader differs from the copy taken from three 0.186.1`).toBe(true);
    expect(copy).toContain('copied from three 0.186.1');
  });

  it("shades a part of many separate pieces as three's does, to the last bit", async () => {
    const text = rods(40);
    const [ours, theirs] = [bits(await load(LDrawLoader, text)), bits(await load(ThreeLoader, text))];
    expect(ours.length).toBeGreaterThan(0);
    expect(ours).toEqual(theirs);
  });

  // A model with a flexible axle, packed as the viewer packs a file it opens (src/main.ts): the
  // axle is a shape file of many separate segments. Needs omr/ and the library in ldraw/.
  const file = 'omr/42044-1 Display Team Jet.mpd';
  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))("shades a model with a flexible axle as three's does, to the last bit", async () => {
    const primitives = new Set<string>(JSON.parse(readFileSync('packed/primitives.json', 'utf-8')));
    const colours = readFileSync('packed/colours.ldr', 'utf-8').trimEnd();
    const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
    const readFile = async (name: string) => {
      for (const dir of ['ldraw/parts/', 'ldraw/p/', 'ldraw/']) if (existsSync(dir + name)) return readFileSync(dir + name, 'utf-8');
      return null;
    };
    const packed = await packModel('42044-1 Display Team Jet', readFileSync(file, 'utf-8'), colours, readFile, (name) => drawnDirectly(name, primitives), roles);
    expect(packed.text).toMatch(/0 FILE kinebrick-shape\/.*flexaxle/i);
    const [ours, theirs] = [bits(await load(LDrawLoader, packed.text)), bits(await load(ThreeLoader, packed.text))];
    expect(ours.length).toBeGreaterThan(100);
    expect(ours).toEqual(theirs);
  });
});
