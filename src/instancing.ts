// The model drawn in few calls (decision 381's step 5). Each part's meshes and edge lines stay
// where the loader put them, and everything else goes on using them as before: picking, the
// outlines, the badges, the looks (src/appearance.ts) and the part's place each frame. But the
// camera no longer draws them one by one. All of them that share a shape and a material are drawn
// by one instanced object, which copies each one's place in the world (its matrixWorld) into its
// list every frame before the drawing. On the 42043 that is a few hundred calls where it was
// about 18,000.
//
// What is drawn where:
//   STAND_IN  a part's own mesh or lines, drawn by its batch: the picking ray sees them, the
//             camera doesn't
//   BATCH     the instanced objects: the camera draws them (the outlines' passes too)
// Every other object (a part's mesh or lines not batched, the strings, the arrows) stays on layer
// 0, which all see. A mesh is not batched when its material is see-through: three sorts
// see-through objects back to front one by one, which a batch can't. Conditional lines are
// batched only through the changed shader (conditionalLines, below). An outlined part is not
// batched either while outlined (see sync): OutlinePass outlines objects, with the rest of the
// scene as the camera draws it, so drawing the rest costs it the batches' few calls.
//
// A part placed mirrored (its matrix turns it inside out, as LDraw models often place a part)
// is drawn by three with its faces' front and back swapped, and its normals turned: three does so
// for an object whose matrix mirrors, not for an instance. So mirrored parts go in batches of their
// own, whose object mirrors (MIRROR), each instance placed by MIRROR times its place, which doesn't.
//
// A batch's bounds would have to follow every part in it: batches are not culled (frustumCulled
// off), so a part moved far from where it started is still drawn. With few calls, culling would
// save little.

import { BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, LineSegments, Material, Matrix4, Mesh, Object3D } from 'three';

export const STAND_IN_LAYER = 1;
export const BATCH_LAYER = 2;
const MIRROR = new Matrix4().makeScale(-1, 1, 1); // its own inverse

// three draws a line object many times over, each with its own matrix, when it says it is an
// instanced mesh: the renderer then binds instanceMatrix and draws instances whatever the object
// is, and LineBasicMaterial's shader places each instance by it.
class InstancedLines extends LineSegments {
  readonly isInstancedMesh = true;
  instanceMatrix: InstancedBufferAttribute;
  instanceColor = null;
  morphTexture = null;
  count = 0;
  constructor(geometry: BufferGeometry, material: Material | Material[], capacity: number) {
    super(geometry, material);
    this.instanceMatrix = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
  }
  dispose() {
    this.dispatchEvent({ type: 'dispose' } as never);
    return this;
  }
}

type Drawn = Mesh | LineSegments;
type Instanced = InstancedMesh | InstancedLines;

interface Batch {
  object: Instanced;
  members: number[]; // the stand-ins it draws, by their number in Instancing's list
  mirrored: boolean; // its stand-ins are placed mirrored, and its object mirrors (see MIRROR)
}

// Whether an object of the model is drawn: it and everything it hangs in visible.
function shown(obj: Object3D): boolean {
  for (let o: Object3D | null = obj; o; o = o.parent) if (!o.visible) return false;
  return true;
}

const materialsOf = (m: Material | Material[]) => (Array.isArray(m) ? m : [m]);

// A conditional line's shader (three's LDrawConditionalLineMaterial) places the line and its three
// control points by modelViewMatrix alone. Changed so that, drawn as an instance, each is placed by
// its instance's matrix first, as three's own shaders do; drawn alone, it is the shader as it was.
function instancedConditional(material: Material) {
  const m = material as Material & { userData: { kinebrickInstanced?: true } };
  if (m.userData.kinebrickInstanced) return;
  m.userData.kinebrickInstanced = true;
  m.onBeforeCompile = (shader) => {
    const was = shader.vertexShader;
    shader.vertexShader = was
      .replace('void main() {', 'void main() {\n\tmat4 placed = modelViewMatrix;\n\t#ifdef USE_INSTANCING\n\t\tplaced = modelViewMatrix * instanceMatrix;\n\t#endif')
      .replace(/modelViewMatrix \* vec4/g, 'placed * vec4');
    if (shader.vertexShader === was || (shader.vertexShader.match(/placed \* vec4/g) ?? []).length !== 5) throw new Error("three's conditional line shader is not as Instancing expects");
  };
  m.customProgramCacheKey = () => 'kinebrick-instanced-conditional';
  m.needsUpdate = true;
}

export class Instancing {
  readonly root = new Object3D(); // the batches; add to the scene at its top (no transform)
  private drawn: Drawn[] = [];
  private batchOf: (Batch | null)[] = [];
  private slotOf: number[] = [];
  private material: (Material | Material[] | null)[] = []; // each one's material when its batch was chosen
  private visible: boolean[] = [];
  private placed = new Float64Array(0); // each one's matrixWorld as last copied into its batch (NaN: not yet)
  private parents: Object3D[] = []; // the objects the stand-ins hang in, each once
  private parentOf: number[] = []; // each stand-in's, by its number in parents
  private parentShown: boolean[] = [];
  private alone: boolean[] = []; // drawn by its own objects because its part is outlined
  private numberOf = new Map<Object3D, number>();
  private batches = new Map<string, Batch>();
  private capacity = new Map<number, number>(); // how many stand-ins have each shape: a batch of it holds no more
  private conditionalLines: boolean;

  // `model`: the loaded model; every mesh and line in it is drawn here from now on. With
  // conditionalLines false, conditional lines are drawn one by one as before.
  constructor(model: Object3D, conditionalLines: boolean) {
    this.conditionalLines = conditionalLines;
    this.root.name = 'instanced batches';
    this.root.matrixAutoUpdate = false;
    model.traverse((obj) => {
      const d = obj as Drawn;
      if (!(d as Mesh).isMesh && !(d as LineSegments).isLineSegments) return;
      this.numberOf.set(d, this.drawn.length);
      this.alone.push(false);
      this.drawn.push(d);
      // A part's meshes and lines never move within it: their matrices needn't be made afresh from
      // position, rotation and scale each frame (the part's own still are).
      d.updateMatrix();
      d.matrixAutoUpdate = false;
      this.batchOf.push(null);
      this.slotOf.push(-1);
      this.material.push(null);
      this.visible.push(false);
      this.capacity.set(d.geometry.id, (this.capacity.get(d.geometry.id) ?? 0) + 1);
      let at = this.parents.indexOf(d.parent!, Math.max(0, this.parents.length - 4));
      if (at < 0) at = this.parents.push(d.parent!) - 1;
      this.parentOf.push(at);
    });
    this.placed = new Float64Array(this.drawn.length * 16).fill(NaN);
  }

  // How many draw calls the batches make, and how many stand-ins they draw.
  counts(): { batches: number; batched: number; alone: number } {
    let batches = 0;
    let batched = 0;
    for (const b of this.batches.values()) if (b.members.length) (batches++, (batched += b.members.length));
    return { batches, batched, alone: this.drawn.filter((d, i) => this.batchOf[i] === null && shown(d)).length };
  }

  // Before each frame is drawn, with every matrixWorld up to date: each stand-in in the batch its
  // material and visibility now call for, at its place now.
  // `outlined`: the objects outlined now (Outlines.outlined); their stand-ins are drawn alone.
  sync(outlined: Object3D[]) {
    // Whether each object the stand-ins hang in is drawn, once for all of its stand-ins.
    for (let p = 0; p < this.parents.length; p++) this.parentShown[p] = shown(this.parents[p]);
    const alone = new Set<number>();
    for (const obj of outlined) obj.traverse((o) => {
      const i = this.numberOf.get(o);
      if (i !== undefined) alone.add(i);
    });
    const placed = this.placed;
    for (let i = 0; i < this.drawn.length; i++) {
      const d = this.drawn[i];
      const visible = d.visible && this.parentShown[this.parentOf[i]];
      const isAlone = alone.has(i);
      if (d.material !== this.material[i] || visible !== this.visible[i] || isAlone !== this.alone[i]) {
        this.material[i] = d.material;
        this.visible[i] = visible;
        this.alone[i] = isAlone;
        this.move(i, visible && !isAlone ? this.batchFor(d) : null);
      }
      const batch = this.batchOf[i];
      if (!batch) continue;
      const e = d.matrixWorld.elements;
      const was = i * 16;
      let k = 0;
      while (k < 16 && e[k] === placed[was + k]) k++;
      if (k === 16) continue;
      const array = batch.object.instanceMatrix.array as Float32Array;
      const at = this.slotOf[i] * 16;
      for (k = 0; k < 16; k++) {
        placed[was + k] = e[k];
        // MIRROR times the place, for a mirrored batch: its first row (every fourth element) negated.
        array[at + k] = batch.mirrored && k % 4 === 0 ? -e[k] : e[k];
      }
      batch.object.instanceMatrix.needsUpdate = true;
    }
  }

  // The batch a stand-in is drawn in, made if need be; null if it is drawn alone.
  private batchFor(d: Drawn): Batch | null {
    const materials = materialsOf(d.material);
    if (materials.some((m) => m.transparent || !m.visible)) return null;
    const conditional = materials.some((m) => (m as { isLDrawConditionalLineMaterial?: boolean }).isLDrawConditionalLineMaterial);
    if (conditional && !this.conditionalLines) return null;
    const line = (d as LineSegments).isLineSegments === true;
    // (A line has no faces or normals: mirrored or not is the same to it.)
    const mirrored = !line && d.matrixWorld.determinant() < 0;
    const key = `${line ? 'l' : mirrored ? 'r' : 'm'}${d.geometry.id}:${materials.map((m) => m.uuid).join(',')}`;
    let batch = this.batches.get(key);
    if (!batch) {
      if (conditional) materials.forEach(instancedConditional);
      const capacity = this.capacity.get(d.geometry.id)!;
      const object: Instanced = line ? new InstancedLines(d.geometry, d.material, capacity) : new InstancedMesh(d.geometry, d.material, capacity);
      object.instanceMatrix.setUsage(DynamicDrawUsage);
      object.count = 0;
      object.frustumCulled = false;
      object.matrixAutoUpdate = false;
      if (mirrored) object.matrix.copy(MIRROR);
      object.matrixWorld.copy(object.matrix); // its parent, root, is where the scene is: no transform
      object.layers.set(BATCH_LAYER);
      // Drawn in the order three would draw the stand-ins: the same render order.
      object.renderOrder = d.renderOrder;
      batch = { object, members: [], mirrored };
      this.batches.set(key, batch);
      this.root.add(object);
    }
    return batch;
  }

  // Takes a stand-in out of its batch (the last one taking its slot) and into another, or none.
  private move(i: number, to: Batch | null) {
    const from = this.batchOf[i];
    if (from === to) return;
    if (from) {
      const slot = this.slotOf[i];
      const last = from.members.pop()!;
      if (last !== i) {
        from.members[slot] = last;
        this.slotOf[last] = slot;
        const array = from.object.instanceMatrix.array as Float32Array;
        array.copyWithin(slot * 16, from.members.length * 16, from.members.length * 16 + 16);
      }
      from.object.count = from.members.length;
      from.object.instanceMatrix.needsUpdate = true;
    }
    const d = this.drawn[i];
    this.batchOf[i] = to;
    if (to) {
      this.slotOf[i] = to.members.length;
      to.members.push(i);
      to.object.count = to.members.length;
      // Not yet placed in this batch: sync writes its matrix.
      this.placed.fill(NaN, i * 16, i * 16 + 16);
      d.layers.set(STAND_IN_LAYER);
    } else {
      this.slotOf[i] = -1;
      d.layers.set(0);
    }
  }
}
