import * as THREE from 'three';
import { dot, float, length, max, positionWorld, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { plainValue } from './ownRefresh';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The field the wipers keep clear on a windscreen in the rain (quality ultra; `rainBeads.ts` lets the drops go there).
 *
 * The pane is measured once on the model: the lower edge of what is glass, looks forward and leans back. Two arms stand on that
 * edge, one before the driver and one near the middle; both lie towards the passenger and swing up to the driver's pillar, so the two arcs
 * leave the well-known corner at the passenger's top and a wedge between them.
 */
interface Screen {
  /** height and place along the car of the lower edge at the middle, half the pane's width there (m), +1: the driver sits on the left */
  readonly at: THREE.Vector4;
}
const NONE = new THREE.Vector4(0, -1e3, 0, 1);
const measured = new WeakMap<THREE.BufferGeometry, Screen | null>();
const screens = new WeakMap<THREE.Object3D, { root: THREE.Object3D; screen: Screen }>();
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _nm = new THREE.Matrix3();

/** the windscreen in a pane's mesh (`m` = from the mesh into the vehicle's frame), or null */
export function screenOf(geometry: THREE.BufferGeometry, m: THREE.Matrix4, left: boolean): THREE.Vector4 | null {
  const pos = geometry.getAttribute('position'), nor = geometry.getAttribute('normal');
  if (!pos || !nor) return null;
  _nm.getNormalMatrix(m);
  let y = Infinity, z = 0, wide = 0;
  // (a flat pane has points at its corners only)
  let edge = Infinity, back = 0;
  const looks = (i: number) => {
    _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize();
    return _n.z > 0.2 && _n.y > 0.15 && Math.abs(_n.x) < 0.7;
  };
  for (let i = 0; i < pos.count; i++) {
    if (!looks(i)) continue;
    _p.fromBufferAttribute(pos, i).applyMatrix4(m);
    if (Math.abs(_p.x) < 0.3 && _p.y < y) (y = _p.y), (z = _p.z);
    if (_p.y < edge) (edge = _p.y), (back = _p.z);
  }
  if (y > edge + 0.3) (y = edge), (z = back);
  if (y === Infinity) return null;
  for (let i = 0; i < pos.count; i++) {
    if (!looks(i)) continue;
    _p.fromBufferAttribute(pos, i).applyMatrix4(m);
    if (_p.y < y + 0.2) wide = Math.max(wide, Math.abs(_p.x));
  }
  return wide > 0.35 ? new THREE.Vector4(y, z, wide, left ? 1 : -1) : null;
}

/** Finds the windscreen among the panes under a vehicle's root (origin on the ground, +Z forward, +X left). */
export function hangWipers(root: THREE.Object3D, left: boolean) {
  root.updateMatrixWorld(true);
  const home = _m.copy(root.matrixWorld).invert();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh, mat = mesh.material as THREE.Material | undefined;
    if (!mesh.isMesh || !mat?.userData?.carGlass || mat.name !== 'glass') return;
    let screen = measured.get(mesh.geometry);
    if (screen === undefined) {
      const at = screenOf(mesh.geometry, new THREE.Matrix4().multiplyMatrices(home, mesh.matrixWorld), left);
      measured.set(mesh.geometry, (screen = at ? { at } : null));
    }
    if (screen) screens.set(mesh, { root, screen });
  });
}

const own = (read: (o: THREE.Object3D) => THREE.Vector4): N =>
  plainValue(uniform(new THREE.Vector4()) as N).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => (object ? read(object) : NONE));
const pane: N = own((o) => screens.get(o)?.screen.at ?? NONE);
// (the vehicle's place and its three ways, as the rows of a matrix: from the world into its frame)
const _rows = new THREE.Vector4();
const row = (k: number): N => own((o) => {
  const root = screens.get(o)?.root;
  if (!root) return NONE;
  const e = root.matrixWorld.elements, i = k * 4;
  return _rows.set(e[i], e[i + 1], e[i + 2], -(e[i] * e[12] + e[i + 1] * e[13] + e[i + 2] * e[14]));
});
const rows = [row(0), row(1), row(2)];

/** how far the pixel of a pane is in the wipers' field, 0 … 1 (call inside the rain's `If`) */
export function wiped(): N {
  const P: N = positionWorld, along = (r: N): N => dot(r.xyz, P).add(r.w);
  const at: N = vec3(along(rows[0]).mul(pane.w), along(rows[1]).sub(pane.x), along(rows[2]).sub(pane.y)).toVar();
  // on the pane: across towards the driver, and up from the lower edge
  const up: N = length(at.yz).add(0.05).toVar(), wide: N = pane.z;
  const arc = (x: number, reach: number): N => {
    const a: N = vec2(at.x.sub(wide.mul(x)), up).toVar(), r: N = length(a);
    // (up to the driver's pillar: 10° past the upright)
    const side: N = a.y.mul(0.17).sub(a.x.mul(0.98));
    return smoothstep(0, 0.012, wide.mul(reach).sub(r)).mul(smoothstep(0.1, 0.112, r)).mul(smoothstep(-0.006, 0.006, side));
  };
  // (what is behind the pane's lower edge is not it: the side windows' and the rear one's glass can be one mesh with it)
  const here: N = smoothstep(-0.02, 0, at.y).mul(smoothstep(0.05, 0, at.z)).mul(smoothstep(-1.3, -1.2, at.z));
  return max(arc(0.62, 0.92), arc(-0.06, 0.86)).mul(here).mul(pane.y.greaterThan(-100).select(float(1), float(0)));
}
