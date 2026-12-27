// The two concrete blocks at the back of every parking bay that stop a vehicle's wheels (車止め): where the lines between
// the bays run (`Parked.lines`), one draw call for all of them. They have no body: nobody drives over a bay's end at speed.
import * as THREE from 'three/webgpu';
import { positionGeometry, positionWorld, smoothstep, texture, vec3, vec4 } from 'three/tsl';
import { layerTexture } from '../../render/surfaceTextures';
import { wetness } from '../../render/weather';
import { citySky } from '../../render/cityLight';
import { BAY } from './parking';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
/** bays that have them at once; m from the bay's back to their middle, from the bay's middle to each */
const MOST = 200, BACK = BAY.stop - 0.25, ASIDE = 0.62;

/**
 * The bays between lines that lie side by side (`lines`: x, y, z of both ends, the first at the bay's back): x, y, z of the
 * place where the stops' middle lies and the bay's way out (x, z), five numbers each. Returns how many.
 */
export function baysOf(lines: Float32Array, count: number, out: Float32Array) {
  let n = 0;
  for (let i = 0; i + 1 < count && 5 * n < out.length; i++) {
    const a = 6 * i, b = a + 6, dx = lines[b] - lines[a], dz = lines[b + 2] - lines[a + 2], wx = lines[a + 3] - lines[a], wz = lines[a + 5] - lines[a + 2], L = Math.hypot(wx, wz);
    // (the next row's first line lies elsewhere, or not square to this one)
    if (Math.abs(Math.hypot(dx, dz) - BAY.wide) > 0.03 || Math.abs(dx * wx + dz * wz) > 0.05 * L) continue;
    const f = BACK / L;
    out.set([lines[a] + dx / 2 + wx * f, (lines[a + 1] + lines[b + 1]) / 2 + ((lines[a + 4] + lines[b + 4]) / 2 - (lines[a + 1] + lines[b + 1]) / 2) * f, lines[a + 2] + dz / 2 + wz * f, wx / L, wz / L], 5 * n++);
  }
  return n;
}

/** two blocks 60 cm long, 12 wide and 12 high, narrower above, 10 cm of them in the ground (a yard is drawn to some 7 cm) */
function shape() {
  const at: number[] = [];
  for (const side of [-ASIDE, ASIDE]) {
    const p = (x: number, y: number, z: number) => [side + x * (y ? 0.27 : 0.3), y ? 0.125 : -0.1, z * (y ? 0.043 : 0.062)];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => at.push(...a, ...b, ...c, ...a, ...c, ...d);
    quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1));
    quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1));
    quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1));
    quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1));
    quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)), g.computeVertexNormals();
  return g;
}

export class WheelStops {
  readonly mesh: THREE.InstancedMesh;
  private readonly bays = new Float32Array(5 * MOST);
  private stamp = -1;
  /** the first and the last line drawn: while they stay, all do */
  private known = '';

  constructor(shadows: boolean) {
    const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
    mat.name = 'wheel-stops', mat.userData.lampBeam = 1;
    const P: N = positionWorld, grain: N = (texture(layerTexture('concrete_c'), P.xz.add(P.y).div(1.3)) as N).r, stains: N = (texture(layerTexture('macro'), P.xz.div(3.1)) as N).g;
    mat.colorNode = vec4(vec3(0.3, 0.295, 0.28).mul(grain.mul(0.7).add(0.55)).mul(stains.mul(-0.6).add(1.1)).mul(smoothstep(-0.02, 0.1, (positionGeometry as N).y).mul(0.5).add(0.5)).mul((wetness as N).mul(-0.45).add(1)), 1);
    mat.roughnessNode = (wetness as N).mul(-0.45).add(0.92), mat.aoNode = citySky();
    this.mesh = new THREE.InstancedMesh(shape(), mat, MOST);
    this.mesh.name = 'wheel-stops', this.mesh.frustumCulled = false, this.mesh.receiveShadow = shadows;
    // (never empty: one lies far under the town, so its shader is there from the start)
    this.mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, -4000, 0)), (this.mesh.count = 1);
  }

  /** as the lines between the bays are now */
  lay(p: { lines: Float32Array; count: number; stamp: number }) {
    if (p.stamp === this.stamp) return;
    this.stamp = p.stamp;
    const end = 6 * (p.count - 1), known = p.count ? [p.count, p.lines[0], p.lines[2], p.lines[end], p.lines[end + 2]].join() : '';
    if (known === this.known) return;
    this.known = known;
    const { bays, mesh } = this, to = mesh.instanceMatrix.array as Float32Array, n = baysOf(p.lines, p.count, bays);
    for (let i = 0; i < n; i++) {
      const [x, y, z, wx, wz] = bays.subarray(5 * i, 5 * i + 5);
      to.set([wz, 0, -wx, 0, 0, 1, 0, 0, wx, 0, wz, 0, x, y, z, 1], 16 * i);
    }
    if (!n) to.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -4000, 0, 1], 0);
    (mesh.count = Math.max(1, n)), (mesh.instanceMatrix.needsUpdate = true);
  }

  dispose() {
    this.mesh.geometry.dispose(), (this.mesh.material as THREE.Material).dispose(), this.mesh.dispose();
  }
}
