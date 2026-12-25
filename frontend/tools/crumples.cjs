/**
 * Places on a model's painted shells where the light breaks although the surface does not: a corner whose normal stands
 * apart from the mean of its neighbours' (the corners it shares a triangle with). Corners that lie on one place with
 * different normals are the edges that are meant to be sharp and are not compared; the rim of a shell has no ring and is
 * left out, and so is a corner of a rounded edge or a bead: there the same normal goes on to both sides along the edge.
 * Only small faces count: a large one shows its shape by itself.
 *
 *   node tools/crumples.cjs public/models/cars/hayate.next.glb …     (TURN=12 degrees, FACE=2 cm², LIST=12 places a model)
 *
 * `blender-models.cjs` runs it over every remodelled car it packs. A place: the car's frame (left, up, forward; metres from
 * the ground between the axles), how far its worst normal stands apart, how many corners, how large the faces round it are.
 */
const TURN = +(process.env.TURN || 12), FACE = +(process.env.FACE || 2) * 1e-4, LIST = +(process.env.LIST || 12);
const SHELLS = /^(paint|accent)$/, ALIKE = Math.cos((8 * Math.PI) / 180);

/** @param doc a glTF-Transform document → [{ at: [x, y, z], turn, corners, face (m²), node, out: the way the surface looks }], the worst first */
function crumples(doc, { turn = TURN, face = FACE, shells = SHELLS } = {}) {
  const found = [];
  for (const node of doc.getRoot().listNodes()) {
    const M = node.getWorldMatrix(), a = [0, 0, 0];
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      if (!shells.test(prim.getMaterial()?.getName() ?? '')) continue;
      const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), I = prim.getIndices(), n = P.getCount();
      const pos = new Float64Array(n * 3), nor = new Float64Array(n * 3), sum = new Float64Array(n * 3), most = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        P.getElement(i, a);
        for (let k = 0; k < 3; k++) pos[i * 3 + k] = M[k] * a[0] + M[4 + k] * a[1] + M[8 + k] * a[2] + M[12 + k];
        N.getElement(i, a);
        const v = [0, 1, 2].map((k) => M[k] * a[0] + M[4 + k] * a[1] + M[8 + k] * a[2]), l = Math.hypot(...v) || 1;
        nor.set(v.map((x) => x / l), i * 3);
      }
      const edges = new Map(), rim = new Uint8Array(n);
      for (let t = 0; t < I.getCount(); t += 3) {
        const q = [I.getScalar(t), I.getScalar(t + 1), I.getScalar(t + 2)];
        const [u, w] = [1, 2].map((c) => [0, 1, 2].map((k) => pos[q[c] * 3 + k] - pos[q[0] * 3 + k]));
        const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
        for (let c = 0; c < 3; c++) {
          const i = q[c], j = q[(c + 1) % 3], e = i < j ? i * n + j : j * n + i;
          most[i] = Math.max(most[i], area);
          edges.set(e, (edges.get(e) ?? 0) + 1);
        }
      }
      for (const [e, uses] of edges) {
        const i = Math.floor(e / n), j = e % n;
        if (uses < 2) rim[i] = rim[j] = 1;
        for (let k = 0; k < 3; k++) { sum[i * 3 + k] += nor[j * 3 + k]; sum[j * 3 + k] += nor[i * 3 + k]; }
      }
      const cos = Math.cos((turn * Math.PI) / 180), ring = new Map();
      const apart = (i) => (sum[i * 3] * nor[i * 3] + sum[i * 3 + 1] * nor[i * 3 + 1] + sum[i * 3 + 2] * nor[i * 3 + 2]) / (Math.hypot(sum[i * 3], sum[i * 3 + 1], sum[i * 3 + 2]) || 1);
      for (let i = 0; i < n; i++) if (!rim[i] && most[i] && most[i] <= face && apart(i) < cos) ring.set(i, []);
      for (const e of edges.keys()) {
        const i = Math.floor(e / n), j = e % n;
        ring.get(i)?.push(j);
        ring.get(j)?.push(i);
      }
      for (const [i, near] of ring) {
        // the ways to the neighbours that look the same way: two that lead apart are an edge going on
        const ways = near.filter((j) => nor[i * 3] * nor[j * 3] + nor[i * 3 + 1] * nor[j * 3 + 1] + nor[i * 3 + 2] * nor[j * 3 + 2] > ALIKE)
          .map((j) => { const d = [0, 1, 2].map((k) => pos[j * 3 + k] - pos[i * 3 + k]), l = Math.hypot(...d) || 1; return d.map((x) => x / l); });
        if (ways.some((d) => ways.some((e) => d[0] * e[0] + d[1] * e[1] + d[2] * e[2] < -0.3))) continue;
        found.push({ at: [...pos.subarray(i * 3, i * 3 + 3)], turn: (Math.acos(Math.max(-1, apart(i))) * 180) / Math.PI, corners: 1, face: most[i], node: node.getName(), out: [...sum.subarray(i * 3, i * 3 + 3)].map((x) => x / Math.hypot(...sum.subarray(i * 3, i * 3 + 3))) });
      }
    }
  }
  // what lies within 2 cm of a worse one belongs to it
  found.sort((p, q) => q.turn - p.turn);
  const places = [];
  for (const f of found) {
    const near = places.find((p) => p.node === f.node && Math.hypot(p.at[0] - f.at[0], p.at[1] - f.at[1], p.at[2] - f.at[2]) < 0.02);
    if (near) { near.corners++; near.face = Math.max(near.face, f.face); } else places.push(f);
  }
  return places;
}

/** the list as lines of text */
function report(places, list = LIST) {
  const lines = places.slice(0, list).map((p) => `    ${p.node.padEnd(16)} ${p.at.map((v) => v.toFixed(3).padStart(7)).join(' ')}   ${p.turn.toFixed(0).padStart(3)}°  ${p.corners} corner${p.corners > 1 ? 's' : ''}, faces up to ${(p.face * 1e4).toFixed(2)} cm²`);
  return [`  CRUMPLES ${places.length} places where a normal stands more than ${TURN}° apart from its neighbours'`, ...lines, ...(places.length > list ? [`    … and ${places.length - list} more (LIST=)`] : [])].join('\n');
}

module.exports = { crumples, report };

if (require.main === module) (async () => {
  const { NodeIO } = require('@gltf-transform/core'), { ALL_EXTENSIONS } = require('@gltf-transform/extensions'), { MeshoptDecoder } = require('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const file of process.argv.slice(2)) console.log(`${file}\n${report(crumples(await io.read(file)))}`);
})().catch((e) => { console.error(e); process.exit(1); });
