import * as THREE from 'three';

const identity = new THREE.Matrix4();
const world = new THREE.Box3();

/**
 * Merging distant sites into a single draw also merged the empty space between them
 * into its bounding sphere. Keep that cheap first test. Each camera can then reject
 * the whole batch if it misses every site, without changing any drawing state.
 */
function refine(mesh: THREE.Mesh, boxes: THREE.Box3[]) {
  if (boxes.length < 2) return;
  mesh.intersectsFrustum = function (frustum) {
    if (!frustum.intersectsObject(this)) return false;
    const local = this.matrixWorld.equals(identity);
    for (let i = 0; i < boxes.length; i++) {
      const box = local ? boxes[i] : world.copy(boxes[i]).applyMatrix4(this.matrixWorld);
      if (frustum.intersectsBox(box)) return true;
    }
    return false;
  };
}

/** Join neighbouring pieces, but keep the gaps between bridges / clusters of buildings. */
function include(boxes: THREE.Box3[], b: THREE.Box3) {
  if (b.isEmpty()) return;
  const last = boxes[boxes.length - 1];
  if (last && Math.max(last.max.x, b.max.x) - Math.min(last.min.x, b.min.x) < 40 &&
      Math.max(last.max.z, b.max.z) - Math.min(last.min.z, b.min.z) < 40) last.union(b);
  else boxes.push(b.clone());
}

export function mergedBounds(mesh: THREE.Mesh, pieces: readonly THREE.BufferGeometry[]) {
  const boxes: THREE.Box3[] = [], b = new THREE.Box3();
  for (const g of pieces) {
    if (!g.boundingBox) g.computeBoundingBox();
    include(boxes, b.copy(g.boundingBox!).expandByScalar(0.05));
  }
  refine(mesh, boxes);
}

/** A static, indexed ribbon. Always include a whole triangle, even at a bend. */
export function ribbonBounds(mesh: THREE.Mesh) {
  const { index, attributes: { position } } = mesh.geometry;
  if (!index) return;
  const boxes: THREE.Box3[] = [], b = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    b.makeEmpty();
    for (let k = i; k < i + 3; k++) b.expandByPoint(v.fromBufferAttribute(position, index.getX(k)));
    include(boxes, b.expandByScalar(0.05));
  }
  refine(mesh, boxes);
}

/**
 * Static instances or props that spin around a fixed local pivot in placeProp.
 * Include the initial transform as well as every rotation about that pivot.
 */
export function placementBounds(mesh: THREE.InstancedMesh, pivot?: THREE.Vector3) {
  if (!mesh.count || (!pivot && mesh.count === 1)) return;
  const boxes: THREE.Box3[] = [], b = new THREE.Box3(), frame = new THREE.Matrix4();
  const g = mesh.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const sweep = new THREE.Box3();
  if (pivot) {
    const v = new THREE.Vector3();
    let radiusSq = 0;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      radiusSq = Math.max(radiusSq, v.x * v.x + v.y * v.y);
    }
    const r = Math.sqrt(radiusSq);
    sweep.min.set(-r, -r, g.boundingBox!.min.z).add(pivot);
    sweep.max.set(r, r, g.boundingBox!.max.z).add(pivot);
  }
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, frame);
    include(boxes, b.copy(g.boundingBox!).union(sweep).applyMatrix4(frame).expandByScalar(0.05));
  }
  if (pivot) {
    // InstancedMesh's own first test also has to reach the rotor at hub height.
    // The initial matrices are at the base of the tower until the first spin().
    const bounds = mesh.boundingBox = new THREE.Box3();
    for (const box of boxes) bounds.union(box);
    mesh.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
  }
  refine(mesh, boxes);
}
