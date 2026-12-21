import * as THREE from 'three';
import type { CarId } from '../vehicle/carSpecs';

/** startAttract is synchronous, including when returning from a race. */
export const ATTRACT_CAR: CarId = 'shiden';
const KEEP = 5; // a full room, plus the title and any older models still being used

type Template = THREE.Object3D | { scene: THREE.Object3D };
interface Model {
  key: string;
  textures: Set<THREE.Texture>;
  users: Set<WeakRef<THREE.Object3D>>;
  forget: () => void;
}

// A file can have an old generation still being drawn/compiled while a new one is registered under its name.
const current = new Map<string, Model>();
const resident = new Map<THREE.Object3D, Model>();
const clones = new WeakMap<THREE.Object3D, { model: Model; ref: WeakRef<THREE.Object3D> }>();
const preparing = new Map<string, number>();
const order = new Map<string, number>();
let serial = 0;
let scheduled = false;

export const cachedVehicle = (key: string) => current.has(key);

function texturesOf(scene: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
  });
  for (const mat of materials) for (const value of Object.values(mat)) if (value instanceof THREE.Texture) textures.add(value);
  return textures;
}

/** Each loader owns its template data. Only the lifetime and the texture budget are shared across vehicle kinds. */
export class VehicleTemplates<T extends Template = THREE.Object3D> {
  private values = new Map<string, T>();
  get(key: string) { return this.values.get(key); }
  has(key: string) { return this.values.has(key); }
  set(key: string, value: T) {
    const scene = value instanceof THREE.Object3D ? value : value.scene;
    if (this.get(key) === value) return;
    this.values.set(key, value);
    const model: Model = {
      key, textures: texturesOf(scene), users: new Set(),
      forget: () => { if (this.get(key) === value) this.values.delete(key); },
    };
    resident.set(scene, model);
    current.set(key, model);
    if (!preparing.has(key)) order.set(key, ++serial);
    scheduleTrim();
  }
}

/** Pin the actual generation used (also a fallback, or a ghost which has replaced its materials). */
export function useVehicleTemplate(scene: THREE.Object3D, root: THREE.Object3D) {
  const model = resident.get(scene);
  if (!model) return; // e.g. the offline traffic builder
  const ref = new WeakRef(root);
  model.users.add(ref);
  clones.set(root, { model, ref });
  if (current.get(model.key) === model) order.set(model.key, ++serial);
}

/** Called after the visual's compile has settled. Renderer references to disposed roots must not keep images alive. */
export function releaseVehicleTemplate(root: THREE.Object3D) {
  const clone = clones.get(root);
  if (!clone) return;
  clones.delete(root);
  clone.model.users.delete(clone.ref);
  scheduleTrim();
}

/** Selection order, independent of download order. Keep every member until its batch can build the clones. */
export function prepareVehicleTemplates(keys: readonly string[], fallbacks: readonly string[] = []) {
  // Protect a possible fallback while loading a variant, without making an unused base recent.
  const requested = new Set([...keys, ...fallbacks]);
  for (const key of fallbacks) if (!current.has(key) && !preparing.has(key)) order.set(key, ++serial);
  for (const key of keys) order.set(key, ++serial);
  for (const key of requested) {
    preparing.set(key, (preparing.get(key) ?? 0) + 1);
  }
  return () => {
    for (const key of requested) {
      const n = preparing.get(key)! - 1;
      if (n) preparing.set(key, n);
      else preparing.delete(key);
    }
    scheduleTrim();
  };
}

function scheduleTrim() {
  const limit = KEEP + Number(current.has(ATTRACT_CAR));
  if (scheduled || (resident.size === current.size && current.size <= limit)) return;
  scheduled = true;
  // The promises waiting on a batch get their turn to build first.
  setTimeout(() => {
    scheduled = false;
    trim();
  }, 0);
}

/** Give back idle models on memory pressure. Active rigs and requests still own their resources. */
export function releaseUnusedVehicleModels() {
  trim(0);
}

function trim(keep = KEEP) {
  const recent = [...current.keys()].filter((key) => key !== ATTRACT_CAR)
    .sort((a, b) => order.get(b)! - order.get(a)!).slice(0, keep);
  const released = new Set<THREE.Texture>();
  for (const [scene, model] of resident) {
    const { key, users } = model;
    const latest = current.get(key) === model;
    if (latest && (key === ATTRACT_CAR || recent.includes(key) || preparing.has(key))) continue;
    // Standalone rigs (tools/tests) may never be explicitly disposed.
    for (const ref of users) if (!ref.deref()) users.delete(ref);
    if (users.size) continue;
    resident.delete(scene);
    if (latest) current.delete(key);
    model.forget();
    for (const t of model.textures) released.add(t);
  }
  disposeTextures(released);
}

/** A parsed GLB which cannot be used as a template may still have decoded its images. */
export function discardVehicleScene(scene: THREE.Object3D) {
  disposeTextures(texturesOf(scene));
}

function disposeTextures(released: Set<THREE.Texture>) {
  if (!released.size) return;
  // Several slots can share a texture, and different textures can share the same ImageBitmap.
  const images = new Set([...released].map((t) => t.image as ImageBitmap | null));
  for (const model of resident.values()) for (const t of model.textures) {
    released.delete(t);
    images.delete(t.image as ImageBitmap);
  }
  for (const t of released) t.dispose();
  if (!THREE.Cache.enabled) for (const image of images) image?.close?.();
}
