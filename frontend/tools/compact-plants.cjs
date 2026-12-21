// Low uses one mesh per species and level, at each variant's own height.
// Derive it from the shipping Blender export. No second quantisation,
// texture resampling, extra requests or glTF processing in the browser.
// Run from frontend: node tools/compact-plants.cjs [--check]
const fs = require('node:fs');
const path = require('node:path');
const { NodeIO, Logger, Verbosity, getBounds } = require('@gltf-transform/core');
const { ALL_EXTENSIONS, EXTMeshoptCompression } = require('@gltf-transform/extensions');
const { MeshoptDecoder, MeshoptEncoder } = require('meshoptimizer');
const { prune } = require('@gltf-transform/functions');

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});

async function compactPlant(file, check = false) {
  if (path.basename(file) === 'iwa.lite.glb') return; // the rock keeps its normal map
  if (!file.endsWith('.lite.glb')) throw new Error(`Expected a .lite.glb input, got ${file}`);
  const out = file.replace(/\.lite\.glb$/, '.low.glb');
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const doc = await io.read(file);
  doc.setLogger(new Logger(Verbosity.SILENT));
  const root = doc.getRoot();
  for (const m of root.listMaterials()) m.setNormalTexture(null);
  const nodes = root.listNodes();
  // The runtime already draws only variant zero here. Preserve the scales
  // it computes from each mesh's highest vertex, including at LOD handoffs.
  // The impostor nodes keep all their own atlas rows and their own bounds.
  for (const node of nodes) {
    const match = /^v[1-9]_(lod[12])$/.exec(node.getName());
    if (!match) continue;
    const ref = nodes.find(n => n.getName() === 'v0_' + match[1]);
    if (!node.getMesh() || !ref?.getMesh()) throw new Error(`Missing LOD in ${file}: ${node.getName()}`);
    const ratio = getBounds(node).max[1] / getBounds(ref).max[1];
    if (!Number.isFinite(ratio) || ratio <= 0) throw new Error(`Invalid height in ${file}: ${node.getName()}`);
    node.setMesh(ref.getMesh())
      .setTranslation(ref.getTranslation().map(v => v * ratio))
      .setScale(ref.getScale().map(v => v * ratio));
  }
  await doc.transform(prune({ keepAttributes: true }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const bytes = Buffer.from(await io.writeBinary(doc));
  if (check) {
    if (!bytes.equals(fs.readFileSync(out))) throw new Error(`Stale output: ${out}`);
  } else fs.writeFileSync(out, bytes);
  console.log(path.basename(out), bytes.length, 'bytes');
}

module.exports = { compactPlant };
if (require.main === module) {
  const plants = path.join(__dirname, '../public/models/nature');
  (async () => {
    for (const name of fs.readdirSync(plants).sort()) {
      if (name.endsWith('.lite.glb')) await compactPlant(path.join(plants, name), process.argv.includes('--check'));
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
