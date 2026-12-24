import * as THREE from 'three';
import { markChanged } from '../../fx/SpritePool';

/** a buffer of records and the mesh that draws them */
export class Batch {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  readonly data: Float32Array;
  n = 0;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  constructor(name: string, base: THREE.BufferGeometry, material: THREE.Material, private readonly room: number, readonly most: number, slots: readonly string[]) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
    this.data = new Float32Array(room * most);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, room, 1);
    slots.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.buffer, 4, 4 * i)));
    // one far below, so that everything there is is built behind the loading screen
    (this.data[1] = -4000), (this.data[6] = this.data[8] = 1);
    g.instanceCount = 1;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }
  /** room for one more: where its numbers go, −1 = full */
  add() {
    return this.n < this.most ? this.n++ * this.room : -1;
  }
  commit() {
    this.mesh.visible = this.n > 0;
    this.mesh.geometry.instanceCount = this.n;
    if (this.n) markChanged(this.buffer as unknown as THREE.BufferAttribute, 0, this.n * this.room);
  }
}
