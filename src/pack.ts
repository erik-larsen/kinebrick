// Packs a model file together with every LDraw part and primitive it uses into one file, which
// three.js's LDraw loader reads without needing an LDraw parts library: the model flattened, its
// submodels' parts placed directly, in the order the viewer's own reading of the model gives
// (src/ldr.ts), then any shapes its submodels draw without parts (hoses, springs), each as a file
// of its own, then every file those use. npm run pack packs the models in models/ this way, from
// the LDraw library on disk (scripts/pack-models.ts); the viewer packs a model you open from your
// own computer the same way, fetching the files from an LDraw library online (src/library.ts).

import { Matrix4 } from 'three';
import { currentName, normalizePartName } from './connections.ts';
import { embeddedParts, modelFiles, parseModel, partLine, PIECES_AFTER, PIECES_LAST, PlacedPart, PlacedPath, PlacedShape, REMOVED } from './ldr.ts';

export interface Packed {
  text: string; // the packed file
  parts: PlacedPart[]; // as parseModel reads them
  shapes: PlacedShape[];
  paths: PlacedPath[];
  primitives: string[]; // the files the model places that are primitives (drawn shapes)
  pieces: Record<string, string[]>; // the parts it places that are read as their pieces (role "split"): their lines
  titles: Record<string, string>; // each part's LDraw title, e.g. "Technic Brick 1 x 4 with Holes"
  files: number; // how many files it holds besides the model
  missing: string[]; // files neither the model file nor the library has, packed empty
  unprinted: string[]; // patterned or stickered parts neither has, drawn as their plain part (see plainPart)
}

// The name of the file a submodel's shape (drawn without parts) is packed as.
export function shapeName(submodel: string): string {
  return `kinebrick-shape/${submodel}`;
}

// Whether a file a model places is drawn into whatever places it, rather than being a part of
// its own: an LDraw primitive (`primitives` lists the library's), or a subpart (a file under
// parts/s/, a piece of a part's shape), which a sticker file embedded in a model may place
// directly. The loader draws both so, and parseModel reads them so (see its isPrimitive).
export function drawnDirectly(name: string, primitives: Set<string>): boolean {
  return primitives.has(name) || /^s[\\/]/i.test(name);
}

// The plain part of a patterned or stickered part, by LDraw's own naming (ldraw.org's Part Number
// Specification), or null for any other name. The forms taken, after the plain part's name:
//   pCC, pCCC    a printed pattern: "p" and 2 or 3 letters or digits (3068bp01, 21019bpde1)
//   pNNNN        the same, 4 digits, where a part's shorter codes are used up (973p0001)
//   dCC, dNNNN   a part with its sticker on: "d" and 2 letters or digits, or 4 digits (3068bd0s)
// The plain part's name may end in a mould's letter (3068b) or be an assembly's (60672c03p01).
// Left alone: an assembly of a printed part (973p01c01, whose printed parts are files of its own), a
// sticker by itself (004845a, 6142275adc01), other sites' codes (973pb0042, 973pr0001), a part named for
// the set that brings it ("42116 - 3068bd01.dat") and a file in a folder (s/3068bp01s01.dat).
// Every library part of these forms whose plain part the library has, 10,504 of them, is that part with a
// pattern, a sticker or a second colour (26 December 2026).
export function plainPart(name: string): string | null {
  const plain = /^([a-z]?\d{2,}[0-9a-z-]*?)(?:p(?:[0-9a-z]{2,3}|\d{4})|d(?:[0-9a-z]{2}|\d{4}))\.dat$/.exec(name)?.[1];
  return plain ? `${plain}.dat` : null;
}

// The files a file refers to, from its type 1 lines.
export function references(text: string): string[] {
  const names: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const tokens = line.trim().split(/\s+/);
    if (tokens[0] === '1' && tokens.length >= 15) names.push(normalizePartName(tokens.slice(14).join(' ')));
  }
  return names;
}

// The name three.js's LDraw loader looks a file up by: it files subparts ("s/...") under
// "parts/s/..." and high-resolution primitives ("48/...") under "p/48/...".
export function packedName(name: string): string {
  if (name.startsWith('s/')) return 'parts/' + name;
  if (name.startsWith('48/')) return 'p/' + name;
  return name;
}

// A file's lines with any subpart named with a capital S ("S\3634a.dat", as older copies of the
// library have) named with a small one, which is all the loader takes for a subpart.
function smallS(text: string): string {
  return text.replace(/^(\s*1(?:\s+\S+){13}\s+)S([\\/])/gm, '$1s$2');
}

// Packs model file `source`, naming the packed model `name`. `readFile` gives a file from the LDraw
// library, or null if the library hasn't got it; parts the model file brings with it (unofficial
// ones) come first. `colours` is LDConfig.ldr's "!COLOUR" lines, so the packed file brings its own
// colours. `isPrimitive` says which files are LDraw primitives (see parseModel), and `roles` which
// parts are read as their pieces.
// The file a removed part is drawn as (see packModel).
export const REMOVED_FILE = 'kinebrick-removed.ldr';

// Whether a file is read as its pieces, and how: its role ("pieces" or "split"), or undefined.
// A part the model file embeds ("42108 - 40918-f1.dat", as the OMR names them) has the role of
// the library's part of that name. The viewer (packModel) and the scripts (readParts in
// scripts/load-model.ts) both ask this, so that they read a model's parts alike.
export function piecesRole(file: string, roles: Record<string, string>, embedded: Map<string, string>): string | undefined {
  const role = roles[file] ?? (embedded.has(file) ? roles[file.replace(/^.* - /, '')] : undefined);
  // A valve read as its pieces (role "valve pieces", decision 460) only as the library has it: an
  // embedded copy's pieces are the model file's own, which have no connection points.
  if (role === 'valve pieces') return embedded.has(file) ? undefined : role;
  return role === 'pieces' || role === 'split' ? role : undefined;
}

// The lines a file read as its pieces is read as: the part lines of its text, its own (the model
// file's, if it embeds the file) or the library's; role "pieces" numbers them after the model's
// other parts (see PIECES_AFTER in ldr.ts).
export function piecesLines(role: string, text: string): string[] {
  return [...(role === 'pieces' ? [PIECES_AFTER] : role === 'valve pieces' ? [PIECES_LAST] : []), ...text.split(/\r?\n/).filter((line) => /^\s*1\s/.test(line))];
}

export async function packModel(
  name: string,
  source: string,
  colours: string,
  readFile: (name: string) => Promise<string | null>,
  isPrimitive: (name: string) => boolean,
  roles: Record<string, string>,
): Promise<Packed> {
  const embedded = embeddedParts(source);
  const missing: string[] = [];
  const unprinted: string[] = [];
  const read = async (file: string) => {
    const text = embedded.get(file) ?? (await readFile(file));
    if (text !== null) return text;
    // Drawn without its print, under its own name, so the model is read as it was.
    const plain = plainPart(file);
    const drawn = plain && (await readFile(plain));
    (drawn ? unprinted : missing).push(file);
    return drawn || '';
  };

  // The files the model places directly, and the lines of those read as their pieces, and of
  // their pieces read as theirs in turn (a linear actuator's old name, moved to its shortcut).
  // A line an erratum removed counts too: its pieces keep a number each (see REMOVED in ldr.ts).
  const placed = [...new Set([...modelFiles(source).values()].flat().flatMap((line) => references(line.trim().startsWith(REMOVED) ? line.trim().slice(REMOVED.length) : line)))].sort();
  const pieces: Record<string, string[]> = {};
  // An embedded copy of a shortcut the library reads as its pieces, which comes to the same parts
  // at the same places, is read as the library's (see libraryCopy): the files it takes to tell,
  // read first.
  const cache = new Map<string, string | null>();
  const fetch = async (names: string[]) => {
    for (let round = names; round.length; ) {
      const todo = [...new Set(round)].filter((n) => !cache.has(n) && !embedded.has(n));
      const texts = await Promise.all(todo.map(readFile));
      todo.forEach((n, i) => cache.set(n, texts[i]));
      round = todo.flatMap((n, i) => (texts[i] && SHORTCUT.test(texts[i]!) ? references(texts[i]!) : []));
    }
  };
  const copies = placed.filter((file) => embedded.has(file));
  await fetch(copies.flatMap((file) => [...libraryCandidates(file), ...references(embedded.get(file)!)]));
  await fetch([...cache.values()].flatMap((t) => (t && SHORTCUT.test(t) ? references(t) : [])));
  const asLibrary = new Map<string, string>();
  for (const file of copies) {
    const lib = libraryCopy(file, embedded, roles, (n) => cache.get(n) ?? null);
    if (lib) asLibrary.set(file, lib);
  }
  // Read with the model file's own text where it embeds the file (see piecesRole, piecesLines).
  const isSplit = (file: string) => asLibrary.has(file) || piecesRole(file, roles, embedded) !== undefined;
  const split = placed.filter(isSplit);
  for (const file of split) {
    if (pieces[file]) continue;
    const lib = asLibrary.get(file);
    pieces[file] = lib ? piecesLines(piecesRole(lib, roles, new Map())!, (await readFile(lib)) ?? '') : piecesLines(piecesRole(file, roles, embedded)!, await read(file));
    split.push(...pieces[file].flatMap((line) => references(line)).filter(isSplit));
  }
  const { parts, shapes, paths } = parseModel(source, isPrimitive, (file) => pieces[file] ?? null);
  // A part an erratum removed is drawn as an empty file, so the loader's parts keep the parts'
  // numbers (see REMOVED in ldr.ts).
  const model = [
    ...parts.map((p) => partLine(p.removed ? { ...p, name: REMOVED_FILE } : p)),
    ...shapes.map((s) => partLine({ name: shapeName(s.submodel), color: s.color, matrix: s.matrix })),
  ].join('\n');

  // Every file the model needs, each once, found by following references, a round of
  // references at a time (each round's files read all at once).
  const included = new Map<string, string>();
  if (parts.some((p) => p.removed)) included.set(REMOVED_FILE, '0 A part removed by an erratum: nothing to draw');
  // The library's shortcut each copy read as its pieces is a copy of, so that the packed file holds
  // all it takes to read it again so.
  for (const lib of new Set(asLibrary.values())) included.set(lib, cache.get(lib) ?? '');
  for (const s of shapes) included.set(shapeName(s.submodel), s.lines.join('\n'));
  let round = [...references(model), ...shapes.flatMap((s) => references(s.lines.join('\n')))];
  while (round.length) {
    const names = [...new Set(round)].filter((file) => !included.has(file));
    const texts = await Promise.all(names.map(read));
    names.forEach((file, i) => included.set(file, texts[i]));
    round = texts.flatMap(references);
  }

  const titles: Record<string, string> = {};
  for (const p of parts) if (!p.removed) titles[p.name] = included.get(p.name)!.split(/\r?\n/)[0].replace(/^0\s+/, '').replace(/\s+/g, ' ').trim();

  let text = `0 FILE ${name}.ldr\n${colours}\n${model}\n`;
  for (const [file, lines] of included) text += `\n0 NOFILE\n0 FILE ${packedName(file)}\n${smallS(lines).trimEnd()}\n`;
  // (Primitives placed by the pieces of a part read as its pieces too: the monorail motor's
  // shortcut, 2683c01, draws its shaft as a cylinder.)
  const piecesPlace = Object.values(pieces).flat().flatMap((line) => references(line));
  return { text, parts, shapes, paths, primitives: [...new Set([...placed, ...piecesPlace])].filter(isPrimitive), pieces, titles, files: included.size, missing, unprinted };
}

// An embedded copy of a library shortcut read as the library's pieces (decision 562): a model file
// may embed its own copy of a shortcut ("8851 - 4694c01-f1.dat", an older text of the library's
// 4694c01-f1), whose own pieces are older parts with no connection points (4694 and 4713, where the
// library's is 4694c04 and 4695). Where the copy's lines come to the same parts at the same places
// as the library's file, flattened through any shortcuts on either side, it is the same part, and
// it is read as the library's pieces. The same places: within AXIS_TOLERANCE (0.5 LDU) and the turn's
// every entry within ANGLE_TOLERANCE (0.035), the tolerances a fit uses for its points and directions
// (src/inference/shared.ts).
const SAME_AT = 0.5;
const SAME_TURN = 0.035;
const SHORTCUT = /^\s*0\s+!LDRAW_ORG\s+(?:Unofficial_)?Shortcut\b/m;
export interface FlatPiece {
  name: string; // the part file, without a model's "8851 - " prefix, by the library's name (see currentName)
  matrix: Matrix4;
}
const plainName = (name: string) => currentName(normalizePartName(name).replace(/^.* - /, ''));
// The parts a file's lines come to, flattened through every shortcut among them: `read` gives a
// file's text by the name a line places it by (the model file's own copy first, then the library's).
export function flatPieces(text: string, read: (name: string) => string | null, at = new Matrix4(), depth = 0): FlatPiece[] {
  const out: FlatPiece[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim().split(/\s+/);
    if (t[0] !== '1' || t.length < 15) continue;
    const [x, y, z, a, b, c, d, e, f, g, h, i] = t.slice(2, 14).map(Number);
    const m = at.clone().multiply(new Matrix4().set(a, b, c, x, d, e, f, y, g, h, i, z, 0, 0, 0, 1));
    const name = normalizePartName(t.slice(14).join(' '));
    const sub = depth < 8 ? read(name) : null;
    if (sub !== null && SHORTCUT.test(sub)) out.push(...flatPieces(sub, read, m, depth + 1));
    else out.push({ name: plainName(name), matrix: m });
  }
  return out;
}
// Whether two lists of parts are the same parts at the same places, in any order.
export function samePieces(a: FlatPiece[], b: FlatPiece[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...b];
  for (const p of a) {
    const k = left.findIndex((q) => q.name === p.name && p.matrix.elements.every((v, j) => Math.abs(v - q.matrix.elements[j]) <= (j >= 12 && j < 15 ? SAME_AT : SAME_TURN)));
    if (k < 0) return false;
    left.splice(k, 1);
  }
  return true;
}

// The library names an embedded copy may be a copy of: its name without the model's prefix, the
// OMR's ("8851 - 4694c01-f1.dat") or the one models/ files use ("8851-4694c01-f1.dat"; a library
// name may itself start with digits and a dash, as 74981-f1.dat does, so both are tried); an older
// name as the library's (see currentName).
export function libraryCandidates(file: string): string[] {
  const sub = file.startsWith('s/') ? 's/' : '';
  const name = file.slice(sub.length);
  return [...new Set([name.replace(/^.* - /, ''), name.replace(/^\d+-/, '')].filter((n) => n !== name).map((n) => sub + currentName(n)))];
}

// The library's name for an embedded copy that is read as the library's pieces (decision 562): a
// copy of a shortcut the library reads as its pieces (a role of piecesRole), whose lines come to
// the same parts at the same places as the library's file (samePieces), or undefined. `read` gives
// the library's files by name.
export function libraryCopy(file: string, embedded: Map<string, string>, roles: Record<string, string>, read: (name: string) => string | null): string | undefined {
  const own = embedded.get(file);
  if (own === undefined) return undefined;
  for (const lib of libraryCandidates(file)) {
    if (!piecesRole(lib, roles, new Map())) continue;
    const text = read(lib);
    if (text === null) continue;
    const readOwn = (n: string) => embedded.get(n) ?? read(n);
    if (samePieces(flatPieces(own, readOwn), flatPieces(text, read))) return lib;
  }
  return undefined;
}