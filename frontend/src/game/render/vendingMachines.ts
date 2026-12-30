import * as THREE from 'three';
import { lights } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { nearShare } from './coatGlint';
import type { PropModel, PropPiece } from './props';

/**
 * The drinks machines at a pass' start: three makers' machines, all in one file (`tools/blender/props/vending_machine.py`; the pieces of
 * machine k have `sign` k, all stand at the origin). They never move and always stand together: one mesh for what is lit from outside,
 * one for what shines (the display cases, the figures; their glow is the case's own light, worked out in Blender), one for the panes.
 *
 * What shines hangs in the list `glowing`: the time of day sets its strength (`Game.applyTimeOfDay`). A machine's lamps burn by day too,
 * where one hardly sees them: `userData.dayShare`. The light that stands before them for the road's sake (`LightRig.vending`) is their
 * own: the cases take nothing of it, the cabinets a little (the roof's tube, the neighbours, the lit ground).
 */

/** how bright a case is by night: 1 = its white wall in the picture's units */
const GLOW = 2.2;
/** the same by day, as a share of it */
const DAY_SHARE = 0.08;
/** what a cabinet takes of the light before it */
const CABINET = 0.2;

let panes: MeshStandardNodeMaterial | undefined;

/** a clear pane: nothing but the sky's image in it, laid over what is behind */
function paneMaterial() {
  if (panes) return panes;
  const m = new MeshStandardNodeMaterial({ color: '#000000', roughness: 0.05, metalness: 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  m.name = 'vending-pane';
  // (no lamp: the light that stands for the cases' own glow on the road would show as a ball in the pane)
  m.lightsNode = lights([]);
  // it covers a picture that stands still: that one's motion and history count
  m.userData.reactive = 0;
  return (panes = m);
}

const kind = (p: PropPiece) => (/pane/.test(p.material.name) ? 'pane' : p.material.emissiveMap ? 'lit' : 'body');

/** `at[k]`: where machine k stands, in the world; the group's origin is `centre` */
export function vendingMachines(model: PropModel, at: THREE.Matrix4[], centre: THREE.Vector3, detail: number, glowing: THREE.MeshStandardMaterial[]) {
  const group = new THREE.Group();
  group.name = 'vending-machines';
  group.position.copy(centre);
  const home = new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z);
  for (const of of ['body', 'lit', 'pane'] as const) {
    const pieces = model.pieces.filter((p) => kind(p) === of);
    if (!pieces.length || (of === 'pane' && detail < 2)) continue;
    const geometry = mergeGeometries(pieces.map((p) => p.geometry.clone().applyMatrix4(home.clone().multiply(at[(p.sign ?? 0) % at.length]))))!;
    let material: THREE.Material;
    if (of === 'pane') material = paneMaterial();
    else if (of === 'body') material = nearShare(pieces[0].material.clone(), CABINET);
    else {
      const lit = nearShare(pieces[0].material.clone(), 0);
      lit.emissive.set('#ffffff');
      lit.emissiveIntensity = GLOW;
      lit.userData.dayShare = DAY_SHARE;
      glowing.push(lit);
      material = lit;
    }
    const mesh = new THREE.Mesh(geometry, material);
    // (what shines stands within the cabinet: it throws no shadow of its own)
    mesh.castShadow = of === 'body';
    mesh.receiveShadow = of !== 'pane';
    if (of !== 'body') mesh.name = `vending-${of}`;
    group.add(mesh);
  }
  return group;
}
