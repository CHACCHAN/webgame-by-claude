// The page of `tools/beam-twin.cjs` (bundled by it with esbuild): `mainBeamNode`, directly and unpacked through
// `dipKinkNode` as the haze's cones and a wet road's images get it, drawn into a float target at a grid of
// directions, and `mainBeam` (the CPU twin) at the same points.
import * as THREE from 'three/webgpu';
import { Fn, float, mix, uniform, uv, vec4 } from 'three/tsl';
import { BEAM, dipKinkNode, mainBeam, mainBeamNode, packDip } from '../src/game/render/beamPattern';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const W = 512, H = 256;
// tangents across (+ = the vehicle's left) and up: the hot spot, the flood, the cut and its kink all inside
const X0 = -0.5, X1 = 0.5, Y0 = -0.12, Y1 = 0.06;

interface Case { kerb: number; dip: number; kink: number; global: number; shape?: { kinkTop: number; kinkSlope: number; dipAside: number } }

async function run(forceWebGL: boolean) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
  renderer.setSize(W, H);
  await renderer.init();
  const backend = (renderer.backend as N).isWebGPUBackend ? 'webgpu' : 'webgl2';
  const target = new THREE.RenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uDip = uniform(0), uKink = uniform(0), uPacked = uniform(0);
  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = Fn(() => {
    const p: N = uv();
    const x: N = mix(float(X0), float(X1), p.x).toVar();
    const y: N = mix(float(Y0), float(Y1), p.y).toVar();
    const direct: N = mainBeamNode(x, y, float(1), uDip, uKink);
    const packed = dipKinkNode(uPacked);
    // (the direction not normalised, as the callers give it: only the ratios count)
    const unpacked: N = mainBeamNode(x.mul(2.5), y.mul(2.5), float(2.5), packed.dip, packed.kink);
    return vec4(direct, unpacked, y.add(1), 1);
  })();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));

  const cases: Case[] = [];
  for (const kerb of [1, -1]) for (const dip of [0, 0.5, 1]) for (const kink of [0, 1]) cases.push({ kerb, dip, kink, global: 1 });
  cases.push({ kerb: 1, dip: 1, kink: 1, global: 0 });
  cases.push({ kerb: -1, dip: 0.3, kink: 1, global: 1, shape: { kinkTop: Math.tan((6 * Math.PI) / 180), kinkSlope: 1, dipAside: 0.05 } });
  const base = { kerb: BEAM.kerb, kink: BEAM.kink, kinkTop: BEAM.kinkTop, kinkSlope: BEAM.kinkSlope, dipAside: BEAM.dipAside };
  const peak = mainBeam(0, 0);
  const out = [];
  for (const c of cases) {
    Object.assign(BEAM, base, { kerb: c.kerb, kink: c.global }, c.shape ?? {});
    uDip.value = c.dip;
    uKink.value = c.kink;
    uPacked.value = packDip(c.dip, c.kink);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const px = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, W, H)) as Float32Array;
    let direct = 0, unpacked = 0, worst = '', kerbHalf = 0, otherHalf = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = (j * W + i) * 4;
      const x = X0 + ((i + 0.5) / W) * (X1 - X0);
      const y = px[o + 2] - 1;
      const cpu = mainBeam(x, y, BEAM, c.dip, c.kink);
      const d = Math.abs(px[o] - cpu) / peak, u = Math.abs(px[o + 1] - cpu) / peak;
      if (d > direct) [direct, worst] = [d, `x ${x.toFixed(4)} y ${y.toFixed(4)}: GPU ${px[o].toFixed(6)}, CPU ${cpu.toFixed(6)}`];
      unpacked = Math.max(unpacked, u);
      if (x * c.kerb > 0) kerbHalf += px[o];
      else otherHalf += px[o];
    }
    out.push({ ...c, direct, unpacked, worst, kerbHalf, otherHalf });
  }
  Object.assign(BEAM, base);
  renderer.dispose();
  return { backend, out };
}

(window as N).run = run;
