// The drinks machines for quality low: the shipping model with pictures of half the side, everything else the same to the bit.
// Run from frontend after `blender-models.cjs props vending_machine` (which calls it): node tools/lite-props.cjs [--check]
const fs = require('node:fs');
const path = require('node:path');

const FILES = ['vending_machine'];
const dir = path.join(__dirname, '../public/models/props');

async function liteProp(id, check = false) {
  const { NodeIO } = require('@gltf-transform/core');
  const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
  const { MeshoptDecoder, MeshoptEncoder } = require('meshoptimizer');
  const sharp = require('sharp');
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(path.join(dir, `${id}.glb`)), out = path.join(dir, `${id}.lite.glb`);
  for (const tex of doc.getRoot().listTextures()) {
    const [w, h] = tex.getSize();
    tex.setImage(await sharp(Buffer.from(tex.getImage())).resize(w / 2, h / 2).webp({ quality: 86 }).toBuffer()).setMimeType('image/webp');
  }
  const bytes = Buffer.from(await io.writeBinary(doc));
  if (check) {
    if (!fs.existsSync(out) || !fs.readFileSync(out).equals(bytes)) throw new Error(`${out} is not what this tool writes from ${id}.glb`);
  } else fs.writeFileSync(out, bytes);
  console.log(path.basename(out), bytes.length, 'bytes');
}

module.exports = { liteProp, FILES };
if (require.main === module) (async () => { for (const id of FILES) await liteProp(id, process.argv.includes('--check')); })();
