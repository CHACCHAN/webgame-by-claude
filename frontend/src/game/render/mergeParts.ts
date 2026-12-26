import * as THREE from 'three';

/** nodes the game moves by themselves (CarModel's GLB contract): what hangs under one stays under it */
const PIVOT = /^(body|wheel_|spin_|popup_|steer|headlight_target|anchor_|head$|driver$)/;
/** parts found again by their name (the tailpipe: CarModel.deriveAnchors) */
const KEEP = /muffler|exhaust|tailpipe/i;

/** Expand the GLBs' packed attributes once, with the same division and Float32 rounding as getComponent. */
function unpack(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, out: Float32Array) {
  const { array, itemSize, count } = a;
  const stride = 'data' in a ? a.data.stride : itemSize;
  const offset = 'offset' in a ? a.offset : 0;
  if (!a.normalized && array instanceof Float32Array && stride === itemSize && !offset) {
    out.set(array);
    return;
  }
  let divisor = 0;
  if (a.normalized) {
    if (array instanceof Int16Array) divisor = 32767;
    else if (array instanceof Int8Array) divisor = 127;
    else if (array instanceof Uint16Array) divisor = 65535;
    else if (array instanceof Uint8Array) divisor = 255;
  }
  if (divisor) {
    for (let i = 0, j = offset, k = 0; i < count; i++, j += stride) {
      for (let c = 0; c < itemSize; c++) out[k++] = Math.max(-1, array[j + c] / divisor);
    }
  } else {
    for (let i = 0, k = 0; i < count; i++) for (let c = 0; c < itemSize; c++) out[k++] = a.getComponent(i, c);
  }
}

/** Bake into the final arrays. Each part's transform works on a view of its own vertices, avoiding a second
 * set of float attributes and two large JS arrays of indices when merging a whole body. */
function bakeParts(parts: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]) {
  const geo = new THREE.BufferGeometry();
  const attrs = parts[0].geometry.attributes;
  const names = Object.keys(attrs);
  let vertices = 0, count = 0;
  for (const { geometry: g } of parts) {
    vertices += g.attributes.position.count;
    count += g.index?.count ?? g.attributes.position.count;
  }
  for (const name of names) {
    const size = attrs[name].itemSize;
    geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(vertices * size), size));
  }
  const index = vertices > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  let base = 0, start = 0;
  for (const { geometry: g, matrix } of parts) {
    const n = g.attributes.position.count;
    const view = parts.length === 1 ? geo : new THREE.BufferGeometry();
    for (const name of names) {
      const a = g.attributes[name], size = a.itemSize;
      const array = geo.attributes[name].array as Float32Array;
      if (view === geo) unpack(a, array);
      else {
        const slice = array.subarray(base * size, (base + n) * size);
        unpack(a, slice);
        view.setAttribute(name, new THREE.BufferAttribute(slice, size));
      }
    }
    view.applyMatrix4(matrix);
    const ix = g.index?.array, length = ix?.length ?? n;
    for (let i = 0; i < length; i++) index[start + i] = base + (ix ? ix[i] : i);
    // A mirrored part: its triangles turn the other way round.
    if (matrix.determinant() < 0) for (let i = start; i < start + length; i += 3) {
      const b = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = b;
    }
    base += n;
    start += length;
  }
  // Match BufferGeometry.setIndex even if the last vertices are unused.
  const compact = index instanceof Uint32Array && !index.some((i) => i >= 65535);
  geo.setIndex(new THREE.BufferAttribute(compact ? new Uint16Array(index) : index, 1));
  return geo;
}

/** the geometry with plain float attributes in `matrix`'s frame (the models' are quantized integers under a scaled node) */
export function baked(src: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  return bakeParts([{ geometry: src, matrix }]);
}

/**
 * Fewer draw calls for a loaded model: the meshes of one rigid part (everything under the same moving node) that
 * share a material and a vertex layout become one mesh. A car arrives as ~50 meshes and every one is a draw call in
 * the picture and in each shadow map. Call once on the template, before it is cloned. Returns the meshes before and after.
 * `seeThrough: false` leaves the see-through parts (and the `glass`, which the rig makes see-through) as they come:
 * three.js sorts see-through meshes back to front, and in one mesh two panes that overlap are drawn in the model's
 * order instead (a bike's screen over its instruments changed, 12-16; the cars have been merged with their glass
 * from the start).
 */
export function mergeRigidParts(scene: THREE.Object3D, opts: { seeThrough?: boolean } = {}) {
  scene.updateMatrixWorld(true);
  const groups = new Map<string, { pivot: THREE.Object3D; material: THREE.Material; meshes: THREE.Mesh[] }>();
  let before = 0;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    before++;
    if ((m as unknown as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(m.material) || m.children.length || KEEP.test(m.name) || PIVOT.test(m.name)) return;
    if (Object.keys(m.geometry.morphAttributes).length || m.geometry.groups.length > 1) return;
    if (opts.seeThrough === false && (m.material.transparent || m.material.name === 'glass')) return;
    let pivot: THREE.Object3D = m.parent ?? scene;
    while (pivot !== scene && pivot.parent && !PIVOT.test(pivot.name)) pivot = pivot.parent;
    const key = `${pivot.id}|${m.material.uuid}|${Object.keys(m.geometry.attributes).sort().join(',')}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { pivot, material: m.material, meshes: [] }));
    g.meshes.push(m);
  });
  let removed = 0;
  const toPivot = new THREE.Matrix4();
  for (const g of groups.values()) {
    if (g.meshes.length < 2) continue;
    toPivot.copy(g.pivot.matrixWorld).invert();
    const attrs = g.meshes[0].geometry.attributes, names = Object.keys(attrs);
    if (g.meshes.some((m) => names.some((name) => m.geometry.attributes[name].itemSize !== attrs[name].itemSize))) continue;
    const merged = bakeParts(g.meshes.map((m) => ({
      geometry: m.geometry, matrix: new THREE.Matrix4().multiplyMatrices(toPivot, m.matrixWorld),
    })));
    const mesh = new THREE.Mesh(merged, g.material);
    mesh.name = `merged_${g.material.name || 'part'}`;
    g.pivot.add(mesh);
    for (const m of g.meshes) m.removeFromParent();
    removed += g.meshes.length - 1;
  }
  scene.updateMatrixWorld(true);
  return { before, after: before - removed };
}
