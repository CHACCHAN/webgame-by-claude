// Our own 3D models, built from numbers by Python scripts in Blender (../tools/blender/) and optimised for the game:
//   node tools/blender-models.cjs trains [ids]   ../tools/blender/<id>.py          → public/models/trains/<id>.glb
//   node tools/blender-models.cjs cars [ids]     ../tools/blender/cars/<id>.py     → public/models/cars/<id>.glb
//   node tools/blender-models.cjs nextcars [ids] ../tools/blender/cars/<id>_next.py → public/models/cars/<id>.next.glb
//   node tools/blender-models.cjs bikes [ids]    ../tools/blender/bikes/<id>.py    → public/models/bikes/<id>.glb
//   node tools/blender-models.cjs nextbikes [ids] ../tools/blender/bikes/<id>_next.py → public/models/bikes/<id>.next.glb
//   node tools/blender-models.cjs props [ids]    ../tools/blender/props/<id>.py    → public/models/props/<id>.glb
//   node tools/blender-models.cjs roadside [ids] ../tools/blender/roadside/<id>.py → public/models/roadside/<id>.glb
//   node tools/blender-models.cjs creatures      ../tools/blender/creatures/roach.py → public/models/roach/roach.glb
//   node tools/blender-models.cjs jets [ids]     ../tools/blender/jets/<id>.py     → public/models/jets/<id>.glb
//   node tools/blender-models.cjs tanks [ids]    ../tools/blender/tanks/<id>.py    → public/models/tanks/<id>.glb
//   node tools/blender-models.cjs traffic [ids]  ../tools/blender/traffic/<id>.py  → public/models/traffic/<id>.glb (then tools/traffic-wrap.ts)
//   node tools/blender-models.cjs nature [ids]   ../tools/blender/nature/<id>.py   → public/models/nature/<id>.glb + <id>.lite.glb + <id>.low.glb (except iwa)
//   node tools/blender-models.cjs things         ../tools/blender/things/things.py → public/models/things/things.glb
//   … --render [dir]   also renders each model's check views with its script (default dir: /tmp/<id>-render)
// A train's line variants (`variants`: the same model painted and signed for another line, `Livery.variant` in
// vehicle/trains.ts) are built by the same script with `--variant <name>` → <id>-<name>.glb.
// BLENDER=<path> picks the Blender binary (default: `blender` on PATH; tested with 5.2 LTS). Without ids, all of a kind
// (KINDS[kind].ids). Separate ids by commas or spaces, before --render.
//
// PARTS=<dir> hands a `_next` car's script the parts it finds there (<part>.npz) instead of building them: for work on it.
// A `_next` bike's keeps its parts there; with ONLY=<part>,… it makes those anew and takes the others as they are.
//
// Optimisation (glTF-Transform): meshopt geometry, one mesh per material per node, WebP textures. Trains also merge
// their solid-colour materials into palette textures (the game keeps a train's materials as they are); cars and props
// keep every material, since the game swaps some of them by name (paint, glass, lamps, …). A creature's skinned
// animation is resampled (keys on straight runs dropped).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const FRONTEND_DIR = path.resolve(__dirname, '..');
const BLENDER_DIR = path.resolve(FRONTEND_DIR, '..', 'tools', 'blender');
const MODELS_DIR = path.join(FRONTEND_DIR, 'public', 'models');

// ids: what a kind builds by default; outDir: the script's --out takes a folder and writes <id>.glb into it;
// joinNamed: merge sibling meshes even when named (a train's car parts), else named nodes stay apart (a turbine's
// rotor, a car's moving parts)
const KINDS = {
  trains: {
    // (a car side's strip may be 4096 × ~1100 px, a square atlas 2048 at most: owner 11-10 / 12-03, video memory)
    dir: BLENDER_DIR, out: path.join(MODELS_DIR, 'trains'), palette: false, joinNamed: true, textureSize: 4096, sizes: { e5: 2048, l0: 2048 }, big: { led: 4096 },
    ids: ['jr209', 'e231', 'e233', 'e235', 'keikyu1000', 'tobu30000', 'tobu50000', 'tobu80000', 'tobu90000', 'e5', 'l0'],
    variants: {
      jr209: ['nambu'],
      e231: ['sobu', 'joban', 'tozai', 'kinkou'],
      e233: ['keihin', 'keiyo', 'saikyo'],
      e235: ['sobu', 'chuosobu'],
      tobu30000: ['isesaki'],
      tobu50000: ['isesaki', 'tj'],
      e5: ['h5'],
    },
  },
  cars: { dir: path.join(BLENDER_DIR, 'cars'), out: path.join(MODELS_DIR, 'cars'), palette: false, textureSize: 2048, big: {}, ids: ['hayate', 'raijin', 'shiden', 'supra', 'r34', 's15', 'cybertruck', 'u9', 'su7'] },
  // The remodelled cars that wait for the owner's look (docs/CAR_REMODEL.md), beside the models the game loads:
  // `?nextcars=1` shows them. Their panels are cut finer than the budget allows, so triangles are taken away here within
  // an error per part (`simplify`: name of the mesh, metres, metres of error a unit of normal counts for, the degrees no
  // normal may stray by; the first that fits). A glossy panel shows the steps of meshopt's 8-bit normals as facets in its reflections: `fine`.
  // `crumples` lists the places where the light on a packed panel breaks although the surface does not (crumples.cjs): look at them from 1 m.
  nextcars: {
    dir: path.join(BLENDER_DIR, 'cars'), script: '_next', out: path.join(MODELS_DIR, 'cars'), suffix: '.next', palette: false, textureSize: 2048, big: {}, fine: true, crumples: true,
    ids: [
      'r34',
      's15',
      'supra',
      'hayate',
      'raijin',
      'u9',
      'shiden',
      'su7',
      'cybertruck',
    ],
    simplify: [
      [/_tyre$/, 0, 0], [/^(spin|wheel)_/, 0.00045, 0.006, 12], [/^(cabin|under)$/, 0.0016, 0.006], [/^(seals|wipers|plates|front|rear)$/, 0.0006, 0.006, 14],
      [/^(lamps|lamp_cover|badge|pipe|plate)$/, 0.0002, 0.01, 9], [/./, 0.00035, 0.02, 1.2],
    ],
  },
  // the motorcycles: nodes steer / spin_f / spin_r stay apart (render/BikeModel.ts turns and spins them)
  bikes: { dir: path.join(BLENDER_DIR, 'bikes'), out: path.join(MODELS_DIR, 'bikes'), palette: false, textureSize: 2048, big: {}, ids: ['nsr250r', 'ninjah2', 'hayabusa'] },
  // the remodelled ones that wait for the owner's look, shown by `?nextcars=1` like the cars'
  nextbikes: {
    dir: path.join(BLENDER_DIR, 'bikes'), script: '_next', out: path.join(MODELS_DIR, 'bikes'), suffix: '.next', palette: false, textureSize: 2048, fine: true,
    big: { rider_suit_orm: [1024, 88], rider_suit_nrm: [2048, 80], bike_tyre_nrm: [2048, 78] },
    ids: [
      'hayabusa',
      'ninjah2',
      'nsr250r',
    ],
    // (the cast and turned parts come from nets of 2–6 mm: they are thinned to what two metres' distance shows, 1 px = 1.2 mm; the rider's leathers come
    // thinned; `turn` 0 = no corner is held: right for small parts of one colour each, where holding every fillet kept two thirds of the triangles)
    simplify: [
      [/^(tyre|letters|discs_edge|rider_suit|mouths)/, 0, 0], [/^(lamps|lamp_cover|plate)/, 0.0002, 0.01, 9], [/^dash/, 0.0006, 0.008, 18], [/_fold/, 0.0006, 0.003, 26],
      [/^seat/, 0.0009, 0.006, 8], [/^part_wheel/, 0.0013, 0.004, 0],
      [/^(screen|nose|flank|tank|seat|tail|guard|hump|scoop|exit|panel|upper|side|belly)/, 0.0006, 0.014, 2.8], [/^(helmet|visor)/, 0.0009, 0.010, 14],
      [/^gloves/, 0.00045, 0.008, 0], [/^shells/, 0.0006, 0.006, 0], [/^boots/, 0.0006, 0.008, 0], [/^mirrors/, 0.0015, 0.006, 34], [/^discs/, 0.0008, 0.004, 40],
      [/^(engine|tray|radiator)/, 0.0022, 0.004, 0], [/^(chain|rests|swingarm|frame|silencers|yokes|liner)/, 0.0014, 0.004, 0], [/./, 0.0010, 0.004, 0],
    ],
  },
  // (a prop's script bakes each of its textures at the size it should have, 2048 px at most: ../tools/blender/props/prop_bake.py)
  props: {
    dir: path.join(BLENDER_DIR, 'props'), out: path.join(MODELS_DIR, 'props'), palette: false, textureSize: 2048, big: {}, outDir: true,
    ids: [
      'airfield_service', 'street_light', 'wind_turbine', 'curve_mirror', 'vending_machine', 'torii', 'stone_lantern', 'bus_stop', 'traffic_cone',
      'utility_pole', 'utility_pole_transformer',
      // the autobahn's (their textures and the sign atlas: ../tools/blender/props/paint_autobahn.py)
      'sign_gantry', 'emergency_phone', 'village_house', 'village_farmhouse', 'village_church',
      // Kirifuri (the hotel's sign_0 / sign_1 are alternative entrances and name boards)
      'town_hotel', 'town_house_a',
    ],
  },
  // what stands along the road in modules (render/roadside.ts lays them out; materials are swapped by name)
  roadside: {
    dir: path.join(BLENDER_DIR, 'roadside'), out: path.join(MODELS_DIR, 'roadside'), palette: false, textureSize: 512, big: {}, outDir: true,
    ids: ['guardrail', 'guardrail_end', 'delineator', 'gutter_grate', 'rockfall_fence'],
  },
  // the fighters (render/JetModel.ts: named nodes for gear, nozzles and moving surfaces stay apart; one atlas each)
  jets: { dir: path.join(BLENDER_DIR, 'jets'), out: path.join(MODELS_DIR, 'jets'), palette: false, textureSize: 2048, big: {}, ids: ['f15j', 'f15c', 'su47'], variants: { f15j: ['dj'], f15c: ['d'] } },
  // the tanks (render/TankModel.ts: body / turret / gun / roll_* nodes stay apart; one atlas `armor` each, the tracks'
  // own small texture under track_l / track_r; ../tools/blender/tanks/tank_kit.py)
  // (uniqueNames: materials of different names stay apart: track_l and track_r are the same material twice, and the game
  // tells the two tracks apart by name)
  tanks: { dir: path.join(BLENDER_DIR, 'tanks'), out: path.join(MODELS_DIR, 'tanks'), palette: false, textureSize: 2048, big: {}, uniqueNames: true, ids: ['type10', 'type16', 'leopard2a5', 'm1a2', 't14'] },
  // the small loose things of Shinjuku's streets (src/game/city/things/): every part of every thing a node at three levels
  // of detail in one file, without a picture (tools/city/things-atlas.cjs paints the one they share); what a corner needs
  // is in its colour
  things: { dir: path.join(BLENDER_DIR, 'things'), out: path.join(MODELS_DIR, 'things'), palette: false, textureSize: 2048, big: {}, outDir: true, keepAttributes: true, ids: ['things'] },
  // what drives in the free mode's town (src/game/city/traffic/TrafficView.ts; ../tools/blender/traffic/traffic_kit.py): one
  // mesh of the four parts paint, gloss, matte and lamp, one texture whose alpha says how much of a place is paint, how
  // much of it glows or how bright it burns: its colours count where the alpha is 0 too (`exact`)
  traffic: { dir: path.join(BLENDER_DIR, 'traffic'), out: path.join(MODELS_DIR, 'traffic'), palette: false, textureSize: 2048, big: {}, exact: true, ids: ['taxi', 'keivan', 'hatchback', 'minivan', 'truck', 'bus'] },
  creatures: { dir: path.join(BLENDER_DIR, 'creatures'), out: path.join(MODELS_DIR, 'roach'), palette: false, textureSize: 2048, big: {}, resample: true, ids: ['roach'] },
  // trees, bushes, undergrowth, rocks (../tools/blender/nature/nature_kit.py): the script writes the geometry (every level
  // of detail a node) and its textures as PNG files next to it, which `textures` puts into the materials by name
  // (`<id>_<file>.png`; the normal maps carry a mask in their alpha, which Blender's exporter would drop). `lite`:
  // a second GLB for the medium quality without the nodes matching `drop` and with the textures at half size.
  nature: {
    dir: path.join(BLENDER_DIR, 'nature'), out: path.join(MODELS_DIR, 'nature'), palette: false, textureSize: 2048, big: {},
    textures: { foliage: { base: 'leaf', normal: 'leaf_n', mask: true }, impostor: { base: 'imp', normal: 'imp_n', mask: true }, rock: { base: 'rock', normal: 'rock_n' } },
    lite: { drop: /_lod0$/, scale: 0.5 },
    // (the small plants' sprites are seen from a few metres at most)
    sizes: { kusa: 512, susuki: 512, shida: 512, sasa: 512 },
    ids: [
      'sugi', 'hinoki', 'buna', 'akamatsu', 'fichte', 'birke', 'yabu', 'sasa', 'shida', 'kusa', 'susuki', 'iwa',
      // the streets of Tokyo
      'icho', 'keyaki', 'suzukake', 'sakura', 'kusu', 'shirakashi', 'tsutsuji',
    ],
  },
};

const args = process.argv.slice(2);
const renderAt = args.indexOf('--render');
const renderDir = renderAt < 0 ? null : args[renderAt + 1] ?? '';
const named = args.slice(1, renderAt < 0 ? undefined : renderAt).flatMap((a) => a.split(','));
if (!Object.hasOwn(KINDS, args[0]) || named.some((id) => !/^[\w-]+$/.test(id) || id.startsWith('-'))
  || (renderAt >= 0 && (args.length > renderAt + 2 || renderDir.startsWith('--')))) {
  throw new Error(`usage: node tools/blender-models.cjs <${Object.keys(KINDS).join('|')}> [id ...] [--render [dir]]`);
}
const kind = KINDS[args[0]];
const ids = named.length ? [...new Set(named)] : kind.ids;
// Check the entire selection before overwriting any previously built model.
const scriptOf = (id) => path.join(kind.dir, `${id}${kind.script ?? ''}.py`);
for (const id of ids) {
  const script = scriptOf(id);
  if (!fs.existsSync(script)) throw new Error(`no ${script}`);
}
const blender = process.env.BLENDER || 'blender';
// Blender otherwise reports success even after an uncaught Python error,
// leaving the optimiser to report a missing file without the traceback.
function build(script, extra) {
  try {
    return execFileSync(blender, ['-t', '4', '--background', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', ...extra],
      { stdio: 'pipe', maxBuffer: 64 << 20 });
  } catch (error) {
    if (error.stdout?.length) process.stderr.write(error.stdout);
    throw error;
  }
}

/**
 * Blender's glTF exporter lists the materials and a mesh's primitives in an order that changes from run to run (the
 * geometry does not): sort both by material name, so rebuilding an unchanged script gives the same GLB.
 */
function sortByMaterial(doc) {
  const root = doc.getRoot();
  const byName = (a, b) => (a.getName() < b.getName() ? -1 : a.getName() > b.getName() ? 1 : 0);
  // re-create the materials in name order (the root keeps them in creation order)
  for (const old of [...root.listMaterials()].sort(byName)) {
    const copy = old.clone();
    for (const parent of old.listParents()) if (parent !== root) parent.swap(old, copy);
    old.dispose();
  }
  const key = (p) => p.getMaterial()?.getName() ?? '';
  for (const mesh of root.listMeshes()) {
    const prims = mesh.listPrimitives();
    for (const p of prims) mesh.removePrimitive(p);
    for (const p of prims.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))) {
      sortTriangles(p);
      mesh.addPrimitive(p);
    }
  }
}

/** the exporter's triangle order also varies a little between runs (same triangles): put them in index order */
function sortTriangles(prim) {
  const acc = prim.getIndices();
  if (!acc || prim.getMode() !== 4) return;
  const ix = acc.getArray();
  const tris = [];
  for (let k = 0; k + 2 < ix.length; k += 3) {
    const t = [ix[k], ix[k + 1], ix[k + 2]];
    const r = t.indexOf(Math.min(...t)); // rotate the lowest index first (keeps the winding)
    tris.push([t[r], t[(r + 1) % 3], t[(r + 2) % 3]]);
  }
  tris.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const out = new ix.constructor(ix.length);
  tris.forEach((t, k) => out.set(t, k * 3));
  acc.setArray(out);
}

// The support vehicles carry just a diffuse colour and three surface values per
// corner. Keep the source GLB viewable in Blender. Combine the parts only here,
// after reading the cavity bake from U. The fourth byte pads _ORM for WebGPU.
function serviceSurfaces(doc) {
  const surface = doc.createMaterial('service').setMetallicFactor(0).setRoughnessFactor(0.45);
  const byte = x => Math.round(x * 255);
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      const mat = p.getMaterial();
      const uv = p.getAttribute('TEXCOORD_0');
      if (!mat || !uv) throw new Error(`Missing service material or cavity bake on ${mesh.getName()}`);
      const count = uv.getCount();
      const tint = mat.getBaseColorFactor().slice(0, 3).map(byte);
      const rough = byte(mat.getRoughnessFactor());
      const metal = byte(mat.getMetallicFactor());
      const colours = new Uint8Array(3 * count), orm = new Uint8Array(4 * count);
      const tmp = [];
      for (let i = 0; i < count; i++) {
        const ao = uv.getElement(i, tmp)[0];
        if (!(ao > 0 && ao <= 1)) throw new Error(`Invalid visibility on ${mesh.getName()}`);
        colours.set(tint, 3 * i);
        orm.set([byte(ao), rough, metal, 255], 4 * i);
      }
      const channel = (array, type) => doc.createAccessor('', uv.getBuffer()).setType(type).setArray(array).setNormalized(true);
      p.setMaterial(surface).setAttribute('TEXCOORD_0', null)
        .setAttribute('COLOR_0', channel(colours, 'VEC3')).setAttribute('_ORM', channel(orm, 'VEC4'));
    }
  }
}

/** the PNG files a nature script left next to its GLB, into the materials that are named for them */
function addTextures(doc, raw, id) {
  const dir = path.dirname(raw);
  for (const mat of doc.getRoot().listMaterials()) {
    const def = kind.textures[mat.getName()];
    if (!def) continue;
    const tex = (name) => {
      const file = path.join(dir, `${id}_${name}.png`);
      if (!fs.existsSync(file)) throw new Error(`no ${file} for the material ${mat.getName()}`);
      return doc.createTexture(`${id}_${name}`).setImage(fs.readFileSync(file)).setMimeType('image/png');
    };
    mat.setBaseColorTexture(tex(def.base)).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.8);
    if (def.normal) mat.setNormalTexture(tex(def.normal));
    if (def.mask) mat.setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true);
  }
}

/** the same model for the medium quality: without the heaviest level of detail, textures at `scale` */
async function writeLite(io, doc, out) {
  const sharp = require('sharp');
  const F = require('@gltf-transform/functions');
  const { MeshoptEncoder } = require('meshoptimizer');
  for (const node of doc.getRoot().listNodes()) if (kind.lite.drop.test(node.getName())) node.dispose();
  for (const tex of doc.getRoot().listTextures()) {
    const [w, h] = tex.getSize();
    const buf = await sharp(Buffer.from(tex.getImage())).resize(Math.round(w * kind.lite.scale), Math.round(h * kind.lite.scale)).webp({ quality: 88 }).toBuffer();
    tex.setImage(buf).setMimeType('image/webp');
  }
  await doc.transform(F.prune({ keepAttributes: true }), F.meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(out, doc);
}

/** a vehicle of the town's traffic: its corners and its texture in fewer bits, nothing merged or renamed */
async function writeTraffic(io, doc, out) {
  const sharp = require('sharp');
  const F = require('@gltf-transform/functions');
  const { MeshoptEncoder } = require('meshoptimizer');
  for (const tex of doc.getRoot().listTextures()) {
    tex.setImage(await sharp(Buffer.from(tex.getImage())).webp({ quality: 90, alphaQuality: 95, smartSubsample: true, exact: true, effort: 6 }).toBuffer()).setMimeType('image/webp');
  }
  // ('medium': 'high' has 8 bits for a normal, and what flat panels mirror crumples)
  await doc.transform(F.meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 12, quantizeTexcoord: 14, quantizeColor: 8 }));
  await io.write(out, doc);
}

/**
 * Fewer triangles within `kind.simplify`'s errors. Corners that share a place but not a normal or texture coordinate
 * (hard edges) stay apart. meshopt weighs a normal's error against the whole neighbourhood, so a small dent slips
 * through and stands in the reflections of a glossy panel: after each pass every corner of the full mesh is looked up on
 * the thinned one, and where the normal strays by more than the rule's `turn` degrees the corner is held in the next. So
 * it is where the texture coordinate strays: a shut line's shade (panelkit's `seam_v`) ran 30 cm into the S15's doors.
 */
async function simplify(doc) {
  const { MeshoptSimplifier } = require('meshoptimizer');
  await MeshoptSimplifier.ready;
  let before = 0, after = 0;
  for (const node of doc.getRoot().listNodes()) {
    const name = node.getName().replace(/\.\d+$/, '');
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const key = `${name}:${prim.getMaterial()?.getName() ?? ''}`;
      const [, error, normal, turn] = kind.simplify.find(([rule]) => rule.test(name) || rule.test(key));
      const index = new Uint32Array(prim.getIndices().getArray());
      before += index.length / 3;
      after += index.length / 3;
      if (!error) continue;
      const pos = prim.getAttribute('POSITION').getArray(), nor = prim.getAttribute('NORMAL').getArray();
      const uv = prim.getAttribute('TEXCOORD_0')?.getArray(), n = pos.length / 3;
      const attributes = new Float32Array(n * 5);
      for (let i = 0; i < n; i++) attributes.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv?.[i * 2] ?? 0, uv?.[i * 2 + 1] ?? 0], i * 5);
      // (weights count in shares of the mesh's extent, the error in metres)
      const size = MeshoptSimplifier.getScale(pos, 3);
      const weights = [normal, normal, normal, 0.002, 0.002].map((w) => w / size);
      const held = new Uint8Array(n);
      let less = index;
      for (let pass = 0; pass < (turn ? 6 : 1); pass++) {
        [less] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attributes, 5, weights, held, 0, error, ['ErrorAbsolute']);
        if (!turn || !strays(pos, nor, uv, index, less, turn, error + 0.0002, held)) break;
      }
      prim.setIndices(prim.getIndices().clone().setArray(less));
      after += (less.length - index.length) / 3;
    }
  }
  console.log(`  TRIS ${before} -> ${after} within the errors of kind.simplify`);
}

/** marks in `held` the corners whose normal (within `turn` degrees) and texture coordinate are not met on the thinned mesh there; how many are new */
function strays(pos, nor, uv, index, less, turn, reach, held) {
  const CELL = 0.012, STRAY = 0.06, cells = new Map(), cos = Math.cos((turn * Math.PI) / 180);
  const key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  const at = (v) => Math.floor(v / CELL);
  for (let t = 0; t < less.length; t += 3) {
    const lo = [0, 1, 2].map((k) => at(Math.min(pos[less[t] * 3 + k], pos[less[t + 1] * 3 + k], pos[less[t + 2] * 3 + k]) - reach));
    const hi = [0, 1, 2].map((k) => at(Math.max(pos[less[t] * 3 + k], pos[less[t + 1] * 3 + k], pos[less[t + 2] * 3 + k]) + reach));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const k = key(x, y, z);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(t);
    }
  }
  let found = 0;
  for (const i of new Set(index)) {
    if (held[i]) continue;
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    let best = -1;
    for (const t of cells.get(key(at(p[0]), at(p[1]), at(p[2]))) ?? []) {
      const [w, d] = closest(p, pos, less[t] * 3, less[t + 1] * 3, less[t + 2] * 3);
      if (d > reach * reach) continue;
      if (uv && [0, 1].some((k) => Math.abs(w[0] * uv[less[t] * 2 + k] + w[1] * uv[less[t + 1] * 2 + k] + w[2] * uv[less[t + 2] * 2 + k] - uv[i * 2 + k]) > STRAY)) continue;
      const m = [0, 1, 2].map((k) => w[0] * nor[less[t] * 3 + k] + w[1] * nor[less[t + 1] * 3 + k] + w[2] * nor[less[t + 2] * 3 + k]);
      best = Math.max(best, (m[0] * nor[i * 3] + m[1] * nor[i * 3 + 1] + m[2] * nor[i * 3 + 2]) / (Math.hypot(...m) || 1));
    }
    if (best < cos) {
      held[i] = 1;
      found++;
    }
  }
  return found;
}

/** the point of a triangle nearest to p: its barycentric weights and the squared distance (Ericson, 5.1.5) */
function closest(p, pos, a, b, c) {
  const sub = (i, j) => [pos[i] - pos[j], pos[i + 1] - pos[j + 1], pos[i + 2] - pos[j + 2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const ab = sub(b, a), ac = sub(c, a), from = (i) => [p[0] - pos[i], p[1] - pos[i + 1], p[2] - pos[i + 2]];
  const ap = from(a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  const bp = from(b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  const cp = from(c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  const va = d3 * d6 - d5 * d4, vb = d5 * d2 - d1 * d6, vc = d1 * d4 - d3 * d2;
  let w;
  if (d1 <= 0 && d2 <= 0) w = [1, 0, 0];
  else if (d3 >= 0 && d4 <= d3) w = [0, 1, 0];
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) w = [1 - d1 / (d1 - d3), d1 / (d1 - d3), 0];
  else if (d6 >= 0 && d5 <= d6) w = [0, 0, 1];
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = [1 - d2 / (d2 - d6), 0, d2 / (d2 - d6)];
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) w = [0, 1 - (d4 - d3) / (d4 - d3 + d5 - d6), (d4 - d3) / (d4 - d3 + d5 - d6)];
  else w = [va, vb, vc].map((v) => v / (va + vb + vc));
  const off = [0, 1, 2].map((k) => p[k] - w[0] * pos[a + k] - w[1] * pos[b + k] - w[2] * pos[c + k]);
  return [w, dot(off, off)];
}

/** eight-bit normals for what `render/wheelDraw.ts` joins into two draws (it takes no other layout) */
function coarseWheelNormals(doc) {
  for (const node of doc.getRoot().listNodes()) if (/^(spin|wheel)_/.test(node.getName())) {
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const a = prim.getAttribute('NORMAL');
      prim.setAttribute('NORMAL', a.clone().setArray(Int8Array.from(a.getArray(), (x) => Math.round(Math.max(-1, Math.min(1, x)) * 127))).setNormalized(true));
    }
  }
}

async function optimise(raw, out, id) {
  const { NodeIO } = require('@gltf-transform/core');
  const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
  const F = require('@gltf-transform/functions');
  const { MeshoptEncoder } = require('meshoptimizer');
  const sharp = require('sharp');
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(raw);
  if (kind.exact) return writeTraffic(io, doc, out);
  sortByMaterial(doc);
  if (id === 'airfield_service') serviceSurfaces(doc);
  if (kind.textures) addTextures(doc, raw, id);
  // no accessor dedup before quantisation: two parts of identical geometry (a train's two end cars) would become one
  // mesh shared by both nodes, and join + quantize then distort it (the L0's end cars came out squashed). meshopt's
  // own cleanup still shares identical buffers once they are quantised.
  const { PropertyType } = require('@gltf-transform/core');
  const steps = kind.uniqueNames
    ? [F.dedup({ propertyTypes: [PropertyType.MESH, PropertyType.TEXTURE, PropertyType.SKIN] }), F.dedup({ propertyTypes: [PropertyType.MATERIAL], keepUniqueNames: true })]
    : [F.dedup({ propertyTypes: [PropertyType.MESH, PropertyType.TEXTURE, PropertyType.MATERIAL, PropertyType.SKIN] })];
  if (kind.resample) steps.push(F.resample());
  if (kind.palette) steps.push(F.palette({ min: 5 }));
  steps.push(F.join({ keepNamed: !kind.joinNamed }), F.weld(), F.prune(kind.textures || kind.keepAttributes ? { keepAttributes: true } : {}), F.sparse());
  // the palettes lossless (lossy WebP smears neighbouring colour blocks into each other), the rest as good-quality WebP
  // (a pattern is tried on the name and on the URI, which is empty for embedded images: never match an empty string)
  const big = Object.keys(kind.big);
  for (const [name, wish] of Object.entries(kind.big)) {
    const [size, quality] = [].concat(wish, 92);
    steps.push(F.textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: new RegExp(`^${name}(\\.|$)`), resize: [size, size], quality }));
  }
  const others = new RegExp(`^(?!(${['Palette', ...big].join('|')})(\\.|$|[A-Z0-9]))..*$`);
  steps.push(F.textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: others, resize: [kind.sizes?.[id] ?? kind.textureSize, kind.sizes?.[id] ?? kind.textureSize], quality: 90 }));
  if (kind.palette) steps.push(F.textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: /^Palette/, lossless: true }));
  if (kind.simplify && !process.env.NO_SIMPLIFY) {
    await doc.transform(F.weld());
    await simplify(doc);
  }
  if (kind.fine) {
    // (after `join`, which unpacks what is packed)
    await doc.transform(...steps.splice(0));
    coarseWheelNormals(doc);
    steps.push(F.meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeNormal: 11, quantizeTexcoord: 14 }));
  } else steps.push(F.meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await doc.transform(...steps);
  if (kind.crumples) {
    const { crumples, report } = require('./crumples.cjs');
    console.log(report(crumples(doc)));
  }
  // Some recipes can render a plain material without their source PNGs.
  // Do not overwrite a car with blank lenses if its inputs were left behind.
  if ([KINDS.cars, KINDS.nextcars, KINDS.nextbikes].includes(kind)) {
    const materials = doc.getRoot().listMaterials();
    for (const role of ['headlight', 'taillight']) {
      const lens = materials.find(m => m.getName() === role);
      if (!lens?.getBaseColorTexture()?.getImage()?.length) {
        throw new Error(`${id}: missing ${role} image. Check tools/blender/textures/${id} and the lens recipe.`);
      }
    }
  }
  await io.write(out, doc);
  if (kind.lite) {
    const lite = out.replace(/\.glb$/, '.lite.glb');
    await writeLite(io, doc, lite);
    await require('./compact-plants.cjs').compactPlant(lite);
    console.log(lite, fs.statSync(lite).size, 'bytes');
  }
}

(async () => {
  for (const id of ids) {
    const script = scriptOf(id);
    // the model, then its line variants
    for (const variant of [null, ...(kind.variants?.[id] ?? [])]) {
      const name = variant ? `${id}-${variant}` : id;
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
      const raw = kind.outDir ? path.join(tmp, `${id}.glb`) : path.join(tmp, `${name}.raw.glb`);
      // (a nature script renders its sheet from what it has just built: in the same run)
      const sheet = kind.textures && renderDir !== null ? ['--render', path.resolve(renderDir || path.join(os.tmpdir(), `${id}-render`))] : [];
      const cached = kind.script && process.env.PARTS ? ['--parts', process.env.PARTS, ...(process.env.ONLY ? ['--only', process.env.ONLY] : [])] : [];
      // (RAW=<file>: a GLB one's own run of the script has written; only what comes after Blender)
      if (process.env.RAW) fs.copyFileSync(process.env.RAW, raw);
      const log = process.env.RAW ? '' : build(script, [...cached, ...(variant ? ['--variant', variant] : []), '--out', kind.outDir ? tmp : raw, ...sheet]).toString();
      for (const line of log.split('\n')) if (/^(TRIS|MATERIALS|PROP|NATURE|SHEET)/.test(line)) console.log(`  ${line}`);
      const out = path.join(kind.out, `${name}${kind.suffix ?? ''}.glb`);
      fs.mkdirSync(kind.out, { recursive: true });
      await optimise(raw, out, id);
      fs.rmSync(tmp, { recursive: true, force: true });
      console.log(out, fs.statSync(out).size, 'bytes');
    }
    if (renderDir !== null && !kind.textures) {
      const dir = path.resolve(renderDir || path.join(os.tmpdir(), `${id}-render`), renderDir ? id : '');
      fs.mkdirSync(dir, { recursive: true });
      build(script, ['--render', dir]);
      console.log('  renders in', dir);
    }
  }
})();
