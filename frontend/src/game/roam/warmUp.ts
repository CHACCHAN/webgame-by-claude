import * as THREE from 'three';
import { buildCar } from '../render/CarModel';
import { addShadowHulls, namedModel, throwsShadow, type HullSource } from '../render/shadowHull';
import { releaseVehicleTemplate } from '../render/vehicleCache';
import { joinWheels } from '../render/wheelDraw';
import type { CarSpec } from '../vehicle/carSpecs';
import { kindOf } from '../vehicle/kinds';

/**
 * What is worked out once per model and kept with it (its shadow hulls, its joined wheels, where a train's lamps sit)
 * makes the first vehicle of a model cost 80–90 ms of one frame: a whole stop for somebody who drives past a newcomer
 * (12-24). Here it is worked out beforehand on a copy that nobody sees, a step at a time (`pause` waits for the next
 * frame; false: it is not wanted any more). A `CarVisual` made afterwards finds it all and only puts itself together.
 * What it returns lets go of the copy: call it once that vehicle is made, so that the model stays until then.
 */
export async function warmUp(spec: CarSpec, bodyColor: string | undefined, shadows: boolean, pause: () => Promise<boolean>): Promise<() => void> {
  const rig = buildCar(spec, { bodyColor });
  const over = () => {
    rig.tank?.disposeTracks();
    rig.root.traverse((o) => {
      for (const m of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) m.dispose();
    });
    releaseVehicleTemplate(rig.root);
  };
  const meshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  // (which parts throw shadows, as `CarVisual` has it: a hull is known by its parts)
  const sorted = namedModel(meshes), casters = meshes.filter((m) => throwsShadow(m, sorted));
  for (const m of meshes) m.castShadow = false;
  if (shadows) for (const source of rig.hullSources ?? []) for (const parts of byPivot(source, casters)) {
    if (!(await pause())) return over;
    for (const m of parts) m.castShadow = true;
    addShadowHulls(source);
    for (const m of parts) m.castShadow = false;
  }
  if (shadows) for (const m of casters) m.castShadow = !m.userData.inHull;
  if (rig.fromModel && kindOf(spec) === 'car' && (await pause())) joinWheels(rig);
  await pause();
  return over;
}

/** the parts of a source's copy that throw shadows, by the node that moves them: a hull is made of what moves together */
function byPivot({ clone, moved }: HullSource, casters: readonly THREE.Mesh[]) {
  const groups = new Map<THREE.Object3D, THREE.Mesh[]>();
  for (const m of casters) {
    let pivot: THREE.Object3D | null = m.parent;
    while (pivot && pivot !== clone && !moved?.test(pivot.name)) pivot = pivot.parent;
    // (another source's: a train has one per car)
    if (!pivot || (pivot !== clone && !within(clone, pivot))) continue;
    const list = groups.get(pivot);
    if (list) list.push(m);
    else groups.set(pivot, [m]);
  }
  return groups.values();
}

function within(root: THREE.Object3D, o: THREE.Object3D) {
  for (let x: THREE.Object3D | null = o; x; x = x.parent) if (x === root) return true;
  return false;
}
