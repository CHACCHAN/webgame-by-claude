import { Texture, TextureSource, type Material, type Mesh } from 'three';
import type { GLTFLoaderPlugin, GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** The bikes have 28 common images, including the tyres, carbon and leathers. Keep the suit
 * and helmet paints separate. A name only nominates a candidate, compare the bytes as well. */
const common = /^(?:(?:bike_(?:carbon|rad|mesh|tyre)|grip_rubber|seat_leather|r_stretch)_(?:base|orm|nrm)|r_(?:suit|trim|perf)_(?:nrm|orm)|rider_helm_orm)$/;
type Paint = { pbrMetallicRoughness?: { baseColorTexture?: { index: number } }; emissiveTexture?: { index: number } };
type Image = { key: string; bytes: Uint8Array<ArrayBuffer> };
const shared = new Map<string, { bytes: Uint8Array; texture: Promise<Texture> }>();
const retired = new WeakSet<Texture>();

/** VehicleTemplates disposes the texture when the last model using it goes. Never hold a
 * parser or its GLB here, just the compressed image slices (1 MB for the three bikes). */
function reuse({ key, bytes }: Image, load: () => Promise<Texture>) {
  const found = shared.get(key);
  if (found) {
    if (bytes.length !== found.bytes.length) return load();
    for (let i = 0; i < bytes.length; i++) if (bytes[i] !== found.bytes[i]) return load();
    return found.texture;
  }
  const texture = load();
  shared.set(key, { bytes, texture });
  const drop = () => { if (shared.get(key)?.texture === texture) shared.delete(key); };
  texture.then((t) => {
    if (!t) return drop();
    const dispose = () => {
      t.removeEventListener('dispose', dispose);
      retired.add(t);
      drop();
    };
    t.addEventListener('dispose', dispose);
  }, drop);
  return texture;
}

/** A faster load can borrow our first decode, enter and leave the garage while we are still
 * parsing. The parser would hand back its cached, closed image. Decode the embedded WebP anew. */
async function restore(t: Texture, image: Image, loader: GLTFParser['textureLoader']) {
  const url = URL.createObjectURL(new Blob([image.bytes], { type: 'image/webp' }));
  try {
    const decoded = await loader.loadAsync(url);
    const fresh = t.clone();
    fresh.source = decoded instanceof Texture ? decoded.source : new TextureSource(decoded);
    fresh.needsUpdate = true;
    return fresh;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function bikeTextures(parser: GLTFParser): GLTFLoaderPlugin {
  return sharedVehicleTextures(parser, common);
}

/** Replaces the vehicle loader's EXT_texture_webp callback. GLTFLoader still decodes the first
 * copy and sets up the sampler. Waiting for the same promise covers concurrent garage loads. */
export function sharedVehicleTextures(parser: GLTFParser, candidates: RegExp): GLTFLoaderPlugin {
  const { json } = parser;
  const pending = new Map<Texture, Image>();
  return {
    name: 'EXT_texture_webp',
    loadTexture(index) {
      const def = json.textures[index], source = def.extensions?.EXT_texture_webp?.source;
      if (source === undefined) return null;
      const image = json.images[source];
      const load = () => parser.loadTextureImage(index, source, parser.textureLoader);
      if (image.bufferView === undefined || !candidates.test(image.name)) return load();
      const srgb = json.materials.some((m: Paint) =>
        m.pbrMetallicRoughness?.baseColorTexture?.index === index || m.emissiveTexture?.index === index);
      return parser.getDependency('bufferView', image.bufferView).then(async (data: ArrayBuffer) => {
        // Several trains have different maps called "side" or "face". Bucket them by length, then compare all bytes.
        const key = JSON.stringify([image.name, json.samplers?.[def.sampler], srgb, data.byteLength]);
        const encoded = { key, bytes: new Uint8Array(data) };
        const t = await reuse(encoded, load);
        if (t) {
          pending.set(t, encoded);
          parser.associations.set(t, { textures: index });
        }
        return t;
      });
    },
    async afterRoot({ scene }) {
      // Recheck after any asynchronous recovery. Once all the slots are live the template
      // enters the vehicle cache before its next eviction pass.
      while (true) {
        const stale = [...pending].filter(([t]) => retired.has(t));
        if (!stale.length) return;
        const replacements = new Map<Texture, Texture>();
        await Promise.all(stale.map(async ([t, image]) => {
          const fresh = await reuse(image, () => restore(t, image, parser.textureLoader));
          replacements.set(t, fresh);
          pending.delete(t);
          pending.set(fresh, image);
        }));
        scene.traverse((o) => {
          const mesh = o as Mesh;
          if (!mesh.isMesh) return;
          for (const mat of ([] as Material[]).concat(mesh.material)) {
            for (const [key, value] of Object.entries(mat)) {
              if (replacements.has(value)) Object.assign(mat, { [key]: replacements.get(value) });
            }
          }
        });
      }
    },
  };
}
