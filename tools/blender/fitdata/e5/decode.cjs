// Decode the actual delivery file for inspection (run from any directory).
// node decode.cjs <train.glb> <out.glb>   Also writes a triangle soup <out.glb>.bin for compare.py.
const requireFrontend = require('module').createRequire(require('path').resolve(__dirname, '../../../../frontend/package.json'));
const { NodeIO } = requireFrontend('@gltf-transform/core');
const { ALL_EXTENSIONS } = requireFrontend('@gltf-transform/extensions');
const { MeshoptDecoder } = requireFrontend('meshoptimizer');
const { dequantize } = requireFrontend('@gltf-transform/functions');
const fs = require('fs');
async function main(input, output) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(input);
  await doc.transform(dequantize());
  const root = doc.getRoot();
  for (const ext of root.listExtensionsUsed()) if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();
  // Blender's importer needs the core texture fallback. Convert losslessly after decoding.
  for (const tex of root.listTextures()) {
    if (tex.getMimeType() !== 'image/webp') continue;
    tex.setImage(await requireFrontend('sharp')(tex.getImage()).png().toBuffer()).setMimeType('image/png');
  }
  for (const ext of root.listExtensionsUsed()) if (ext.extensionName === 'EXT_texture_webp') ext.dispose();
  const data = [];
  let count = 0;
  for (const node of root.listNodes()) {
    if (!node.getMesh()) continue;
    const m = node.getWorldMatrix();
    for (const p of node.getMesh().listPrimitives()) {
      const indices = p.getIndices().getArray();
      count += indices.length / 3;
      if (!node.getName().startsWith('car0_')) continue;
      const positions = p.getAttribute('POSITION').getArray();
      for (const j of indices) {
        const [x, y, z] = positions.subarray(j * 3, j * 3 + 3);
        for (let i = 0; i < 3; i++) {
          const v = m[i]*x + m[4+i]*y + m[8+i]*z + m[12+i];
          data.push(i === 2 ? 14 - v : v);
        }
      }
    }
  }
  console.log(input, count, 'tris', fs.statSync(input).size, 'bytes');
  fs.writeFileSync(output + '.bin', new Float32Array(data));
  await io.write(output, doc);
}
main(...process.argv.slice(2));
