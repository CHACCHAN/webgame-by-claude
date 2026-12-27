// glb.cjs <model.glb> <out dir>: a packed model taken apart, in the model's frame (metres, every node's place applied):
//   <n>_P.f32 places, <n>_N.f32 normals, <n>_T.u32 triangles, <n>_U.f32 texture places, and index.json [{n, node, chain, material, tris, uv}]
// soft.py calls it by itself (source "glb"). It needs the packages of frontend/ (bun install --frozen-lockfile), of this tree or of the main checkout, or NODE_PATH.
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');

function packages() {
  const repo = path.resolve(__dirname, '../../..');
  const places = [...(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean), path.join(repo, 'frontend/node_modules')];
  const hasCore = (dir) => fs.existsSync(path.join(dir, '@gltf-transform/core'));
  let found = places.find(hasCore);
  // A container may only see this checkout. Look for another checkout only if its modules are needed.
  if (!found) {
    try {
      const git = execFileSync('git', ['-C', repo, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      const main = path.join(path.dirname(git), 'frontend/node_modules');
      if (hasCore(main)) found = main;
    } catch { /* not a git checkout */ }
  }
  if (!found) { console.error('no @gltf-transform/core: start the Compose web service to install frontend dependencies, or set NODE_PATH'); process.exit(1); }
  return (name) => require(path.join(found, name));
}

(async () => {
  const [file, out] = process.argv.slice(2);
  if (!out) { console.error('glb.cjs <model.glb> <out dir>'); process.exit(2); }
  const load = packages();
  const { NodeIO } = load('@gltf-transform/core'), { ALL_EXTENSIONS } = load('@gltf-transform/extensions'), { MeshoptDecoder } = load('meshoptimizer');
  const { Matrix3, Matrix4, Vector3 } = load('three/build/three.core.js');
  await MeshoptDecoder.ready;
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(file);
  fs.mkdirSync(out, { recursive: true });
  const v = new Vector3();
  const list = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const M = new Matrix4().fromArray(node.getWorldMatrix()), chain = [];
    // Tangents follow M, normals follow its inverse transpose. A reflected
    // instance needs the opposite winding when the transform is baked in.
    const normal = new Matrix3().getNormalMatrix(M), reflected = M.determinant() < 0;
    for (let p = node; p && p.getName; p = p.getParentNode ? p.getParentNode() : null) chain.push(p.getName());
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), tex = prim.getAttribute('TEXCOORD_0'), ix = prim.getIndices();
      const c = pos.getCount(), P = new Float32Array(3 * c), N = new Float32Array(3 * c), U = new Float32Array(2 * c), e = [0, 0, 0], f = [0, 0];
      for (let i = 0; i < c; i++) {
        v.fromArray(pos.getElement(i, e)).applyMatrix4(M).toArray(P, 3 * i);
        if (nor) v.fromArray(nor.getElement(i, e)).applyNormalMatrix(normal).toArray(N, 3 * i);
        if (tex) U.set(tex.getElement(i, f), 2 * i);
      }
      const n = list.length, T = ix ? Uint32Array.from(ix.getArray()) : Uint32Array.from({ length: c }, (_, i) => i);
      if (reflected) for (let i = 0; i < T.length; i += 3) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]];
      const write = (name, A) => fs.writeFileSync(path.join(out, `${n}_${name}`), Buffer.from(A.buffer, A.byteOffset, A.byteLength));
      write('P.f32', P); write('N.f32', N); write('T.u32', T);
      if (tex) write('U.f32', U);
      list.push({ n, node: node.getName(), chain, material: prim.getMaterial()?.getName() ?? '', tris: T.length / 3, uv: !!tex });
    }
  }
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(list, null, 1));
})();
