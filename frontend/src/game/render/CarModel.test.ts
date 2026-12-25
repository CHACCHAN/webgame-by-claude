import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CAR_SPECS, CAR_ORDER } from '../vehicle/carSpecs';
import { adoptMaterials, rigFromTemplate } from './CarModel';
import { mergeRigidParts } from './mergeParts';
import { addShadowHulls, CASTER_LAYER, throwsShadow } from './shadowHull';
import { joinWheels } from './wheelDraw';

async function carScene(id: keyof typeof CAR_SPECS) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register((parser) => {
    parser.loadTextureImage = async (_index, source) =>
      Object.assign(new THREE.Texture(), { name: parser.json.images[source].name });
    return { name: 'testImages' };
  });
  const file = new URL(`../../../public/models/cars/${id}.glb`, import.meta.url);
  const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
  return scene;
}

describe('painted panels', () => {
  it.each(['r34', 'shiden', 'raijin', 'hayate', 'su7', 'u9'] as const)('uses the same filtered %s joint coverage on colour and clear coat', async (id) => {
    const scene = await carScene(id);
    mergeRigidParts(scene);
    const { paint, accent } = adoptMaterials(scene, CAR_SPECS[id]);
    expect(paint.map?.name).toBe('panel_seams');
    expect(paint.clearcoatMap).toBe(paint.map);
    if (id === 'hayate') {
      expect(accent.map).toBe(paint.map);
      expect(accent.clearcoatMap).toBe(paint.map);
    }
    const surfaces: THREE.Mesh[] = [];
    scene.traverse((o) => { if (o instanceof THREE.Mesh && o.material === paint) surfaces.push(o); });
    if (id === 'r34') expect(surfaces).toHaveLength(1);
    expect(surfaces.length).toBeGreaterThan(0);
    for (const { geometry } of surfaces) {
      expect(geometry.attributes.uv.count).toBe(geometry.attributes.position.count);
    }
  });

  it.each(['hayate', 'shiden'] as const)('burns the pop-up lamps of the %s as the other headlamps burn, one material for both sides', async (id) => {
    const { popUps, materials } = rigFromTemplate(await carScene(id), CAR_SPECS[id]);
    const lens = popUps!.lens as THREE.MeshStandardMaterial & { emissiveNode?: unknown };
    expect(lens.emissiveNode).toBeTruthy();
    expect(lens.emissiveNode).toBe((materials.headlight as typeof lens).emissiveNode);
    // (its light comes through its own picture, and it is dark until it is raised)
    expect([lens.emissiveMap === lens.map, lens.emissiveIntensity]).toEqual([true, 0]);
    const worn = new Set<unknown>();
    for (const hinge of popUps!.hinges) hinge.traverse((o) => { if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).name === 'popup_lens') worn.add((o as THREE.Mesh).material); });
    expect([...worn]).toEqual([lens]);
  });

  it('covers the Hayate lenses with both pods shut and clears a level lower edge when open', async () => {
    const scene = await carScene('hayate');
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) o.material.side = THREE.FrontSide;
    });
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
    const lens = (x: number, y: number) => {
      ray.ray.origin.set(x, y, 2.3);
      const front = ray.intersectObject(scene)[0].object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      return front.material.name === 'popup_lens';
    };
    for (const raised of [false, true]) {
      for (const name of ['popup_l', 'popup_r']) {
        const hinge = scene.getObjectByName(name)!;
        hinge.rotation.x = raised ? 0 : hinge.userData.popupClosed;
      }
      scene.updateMatrixWorld(true);
      for (const side of [-1, 1]) {
        for (const x of [0.48, 0.53, 0.56, 0.61]) {
          expect(lens(x * side, 0.63)).toBe(false);
          for (const y of [0.67, 0.7, 0.74]) expect(lens(x * side, y)).toBe(raised);
        }
      }
    }
  });

  it('carries the U9 wing across the car without a gap', async () => {
    const scene = await carScene('u9');
    scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.material.side = THREE.FrontSide; });
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 0, 1.13);
    for (let x = -0.95; x < 0.96; x += 0.05) {
      for (const y of [1.216, 1.221]) {
        ray.ray.origin.set(x, y, -3);
        const hit = ray.intersectObject(scene)[0];
        expect(hit, `wing x=${x.toFixed(2)} y=${y}`).toBeDefined();
        expect((hit.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name).toBe('carbon');
      }
    }
  });

  it('closes the corners of the Cybertruck rear bumper at the outer skin on both sides', async () => {
    const scene = await carScene('cybertruck');
    scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.material.side = THREE.FrontSide; });
    for (const side of [-1, 1]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(-side, 0, 0));
      for (const y of [0.45, 0.52, 0.58]) for (const z of [-2.48, -2.52]) {
        ray.ray.origin.set(2 * side, y, z);
        const edge = ray.intersectObject(scene)[0];
        expect(edge.point.x * side).toBeGreaterThan(0.94);
        expect(edge.point.x * side).toBeLessThan(0.96);
      }
    }
  });

  it('returns each SU7 plate to the bumper at both side edges', async () => {
    const scene = await carScene('su7');
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) o.material.side = THREE.FrontSide;
    });
    for (const side of [-1, 1]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(-side, 0, 0));
      for (const [y, z] of [[0.533, 2.48], [0.56, 2.48], [0.436, -2.44], [0.46, -2.43]]) {
        ray.ray.origin.set(0.23 * side, y, z);
        const edge = ray.intersectObject(scene)[0];
        expect((edge.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name).toBe('trim');
        expect(edge.point.x * side).toBeGreaterThan(0.165);
        expect(edge.point.x * side).toBeLessThan(0.173);
      }
    }
  });

  it('faces the GDB intake out', async () => {
    const scene = await carScene('raijin');
    scene.updateMatrixWorld(true);
    // The glTF can show both faces in a viewer. The game draws the outside
    // of the body only. Probe the released mesh after fitting and packing.
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) o.material.side = THREE.FrontSide;
    });
    for (const s of [-1, 1]) {
      for (const z of [1.24, 1.36, 1.45]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(s * 0.116, 2, z), new THREE.Vector3(0, -1, 0));
        const [scoop, bonnet] = ray.intersectObject(scene);
        expect(scoop.point.y - bonnet.point.y).toBeGreaterThan(0.04);
        expect(scoop.point.y).toBeGreaterThan(0.95);
      }
    }
  });

  it('closes the bonnet with both FD pods shut and shows the lamps with them raised', async () => {
    const scene = await carScene('shiden');
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.material.side = THREE.FrontSide; });
    const fronts = (origin: THREE.Vector3, direction: THREE.Vector3) =>
      new THREE.Raycaster(origin, direction.normalize()).intersectObject(scene)
        .map(hit => (hit.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name);
    for (const raised of [false, true]) {
      for (const name of ['popup_l', 'popup_r']) {
        const hinge = scene.getObjectByName(name)!;
        hinge.rotation.x = raised ? 0 : hinge.userData.popupClosed;
      }
      scene.updateMatrixWorld(true);
      if (raised) {
        for (const x of [-0.6, -0.52, 0.52, 0.6]) {
          for (const y of [0.68, 0.72]) {
            expect(fronts(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1))[0]).toBe('popup_lens');
          }
        }
      } else {
        // from ahead and from above: paint, whatever the ray meets first, no lens and no hole at the seams
        for (const side of [-1, 1]) for (let x = 0.4; x < 0.66; x += 0.02) {
          for (const y of [0.62, 0.65, 0.68, 0.71]) expect(fronts(new THREE.Vector3(x * side, y, 3), new THREE.Vector3(0, 0, -1))[0], `${x} ${y}`).toBe('paint');
          for (const z of [1.55, 1.65, 1.75]) expect(fronts(new THREE.Vector3(x * side, 2, z), new THREE.Vector3(0, -1, 0))[0], `${x} ${z}`).toBe('paint');
        }
      }
    }
  });

  it('exposes the two FD projector faces in the upper bumper openings', async () => {
    const scene = await carScene('shiden');
    scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.material.side = THREE.FrontSide; });
    for (const side of [-1, 1]) {
      for (const [x, y] of [[0.515, 0.5], [0.52, 0.505], [0.53, 0.51]]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x * side, y, 3), new THREE.Vector3(0, 0, -1));
        const [cover, lens] = ray.intersectObject(scene);
        expect((cover.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name).toBe('lamp_cover');
        expect((lens.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name).toBe('headlight');
      }
    }
  });

  it('keeps the Supra rear wing feet closed against the hatch', async () => {
    const scene = await carScene('supra');
    scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.material.side = THREE.FrontSide; });
    for (const side of [-1, 1]) {
      // The rear face used to turn inside out under the upright. Only the
      // deck showed through, over 9 cm behind the edge of the foot.
      const edge = [0.94, 0.96, 0.98, 1, 1.02].map(y => {
        const ray = new THREE.Raycaster(new THREE.Vector3(side * 0.556, y, -3), new THREE.Vector3(0, 0, 1));
        return ray.intersectObject(scene)[0].point.z;
      });
      expect(Math.max(...edge) - Math.min(...edge)).toBeLessThan(0.02);
      // and it stands on the hatch: no way between them
      const ray = new THREE.Raycaster(new THREE.Vector3(side * 0.556, 0.93, -3), new THREE.Vector3(0, 0, 1));
      expect(ray.intersectObject(scene)[0].point.z).toBeLessThan(-2);
    }
  });

  it('ends the S15 B-pillars at the belt seal', async () => {
    const scene = await carScene('s15');
    scene.updateMatrixWorld(true);
    for (const side of [-1, 1]) {
      // metres up from the tyres: paint up to the belt, the seal, then the pillar between the two panes
      const read = (y: number, z: number) => {
        const ray = new THREE.Raycaster(new THREE.Vector3(1.5 * side, y, z), new THREE.Vector3(-side, 0, 0));
        return (ray.intersectObject(scene)[0]?.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>)?.material.name;
      };
      for (const z of [-0.618, -0.59]) {
        expect(read(0.87, z)).toBe('paint');
        expect(read(0.89, z)).toBe('paint');
        expect(read(0.91, z)).toBe('trim');
      }
      expect(read(1, -0.59)).toBe('trim');
      for (const z of [-0.65, -0.55]) expect(read(1, z)).toBe('glass');
    }
  });

  it('keeps plain paint and coloured paint maps independent of clear coat', () => {
    const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    material.name = 'paint';
    const { paint } = adoptMaterials(new THREE.Mesh(new THREE.BoxGeometry(), material), CAR_SPECS.r34);
    expect(paint.map).toBe(material.map);
    expect(paint.clearcoatMap).toBeNull();
  });
});

describe('two wheel draws per car', () => {
  it('leaves every original draw active when one part has a different layout', async () => {
    const scene = await carScene('r34');
    mergeRigidParts(scene);
    const rig = rigFromTemplate(scene, CAR_SPECS.r34);
    const originals: THREE.Mesh[] = [];
    for (const { pivot } of rig.wheels) pivot.traverse(m => {
      if (m instanceof THREE.Mesh) originals.push(m);
    });
    const odd = originals.at(-1)!;
    const { position } = odd.geometry.attributes;
    odd.geometry = odd.geometry.clone();
    odd.geometry.setAttribute('position', new THREE.Int16BufferAttribute(new Int16Array(3 * position.count), 3, true));
    expect(joinWheels(rig)).toBeUndefined();
    expect(rig.root.getObjectByName('wheels-tire')).toBeUndefined();
    expect(originals.every(m => m.visible && m.layers.isEnabled(0))).toBe(true);
  });

  it.each(CAR_ORDER)('%s keeps all four rotating frames and brakes, independently per car', async (id) => {
    const scene = await carScene(id);
    mergeRigidParts(scene);
    const model = () => rigFromTemplate(scene, CAR_SPECS[id]);
    const a = model(), b = model();
    a.root.updateMatrixWorld(true);
    b.root.updateMatrixWorld(true);
    const update = joinWheels(a)!;
    expect(update).toBeTypeOf('function');
    expect(joinWheels(b)).toBeTypeOf('function');
    a.wheels.forEach(({ pivot, spin }, i) => {
      pivot.rotation.y = i < 2 ? 0.37 : 0;
      pivot.position.y += i * 0.012;
      spin.rotation.x = (i + 1) * -5.43;
    });
    update();
    a.root.updateMatrixWorld(true);

    for (const name of ['rim', 'tire']) {
      const wheel = (v: typeof a) => v.root.getObjectByName('wheels-' + name)! as THREE.Mesh;
      const mesh = wheel(a), g = mesh.geometry;
      expect(g).toBe(wheel(b).geometry);
      const matrices = mesh.userData.wheelMatrices;
      expect(matrices).not.toEqual(wheel(b).userData.wheelMatrices);
      expect(mesh.userData.wheelBefore).toEqual(wheel(b).userData.wheelMatrices);
      const { wheelPart, position, uv, color, normal } = g.attributes;
      const sources: THREE.Mesh[] = [];
      for (const { pivot, spin } of a.wheels) for (const parent of [pivot, spin]) {
        for (const m of parent.children) {
          if (m instanceof THREE.Mesh && m.material.name === name) sources.push(m);
        }
      }
      expect(sources).toHaveLength(name === 'rim' ? 8 : 4);
      const matrix = new THREE.Matrix4();
      const src = new THREE.Vector3(), dst = new THREE.Vector3();
      let offset = 0, first = 0, errors = 0, distance = 0, angle = 0;
      for (const part of sources) {
        expect(part.layers.mask).toBe(0);
        const original = part.geometry;
        const channel = wheelPart.getX(offset);
        matrix.fromArray(matrices, channel * 16).premultiply(mesh.matrixWorld);
        for (const i of original.index!.array) if (i + offset !== g.index!.getX(first++)) errors++;
        const attr = original.attributes;
        for (let i = 0; i < attr.position.count; i++, offset++) {
          if (wheelPart.getX(offset) !== channel) errors++;
          src.fromBufferAttribute(attr.position, i).applyMatrix4(part.matrixWorld);
          dst.fromBufferAttribute(position, offset).applyMatrix4(matrix);
          distance = Math.max(distance, src.distanceTo(dst));
          src.fromBufferAttribute(attr.normal, i).transformDirection(part.matrixWorld);
          dst.fromBufferAttribute(normal, offset).transformDirection(matrix);
          angle = Math.max(angle, src.distanceTo(dst));
          for (const [dest, source] of [[uv, attr.uv], [color, attr.color]]) {
            if (dest.itemSize !== source.itemSize) errors++;
            for (let k = 0; k < dest.itemSize; k++)
              if (Math.abs(dest.getComponent(offset, k) - source.getComponent(i, k)) > 1e-6) errors++;
          }
        }
      }
      expect(errors).toBe(0);
      expect(offset).toBe(position.count);
      expect(first).toBe(g.index!.count);
      expect(distance).toBeLessThan(1e-6);
      expect(angle).toBeLessThan(1e-6);
    }
  });
});

it.each(CAR_ORDER)('projects all eight %s wheel casters in one draw with the same triangles', async (id) => {
  const scene = await carScene(id);
  mergeRigidParts(scene);
  const car = rigFromTemplate(scene, CAR_SPECS[id]);
  car.root.traverse(m => {
    if (m instanceof THREE.Mesh) m.castShadow = throwsShadow(m, true);
  });
  addShadowHulls(car.hullSources![0]);
  const before: THREE.Mesh[] = [];
  for (const { pivot } of car.wheels) pivot.traverse(m => {
    if (m instanceof THREE.Mesh && m.castShadow) before.push(m);
  });
  expect(before).toHaveLength(8);
  const update = joinWheels(car)!;
  car.wheels.forEach(({ pivot, spin }, i) => {
    pivot.rotation.y = i < 2 ? 0.33 : 0;
    pivot.position.y += i * 0.012;
    spin.rotation.x = i * 33.307;
  });
  update();
  car.root.updateMatrixWorld(true);
  const mesh = car.root.getObjectByName('wheel-shadow') as THREE.Mesh;
  expect(mesh.layers.mask).toBe(1 << CASTER_LAYER);
  expect(mesh.castShadow).toBe(true);
  // A beam starting in front of the nose must not draw all four wheels.
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1));
  const frustum = new THREE.Frustum(plane);
  for (const z of [-3, 0, 1.8, 2.1, 2.7, 3.5]) {
    plane.constant = -z;
    const visible = before.some(m => m.intersectsFrustum(frustum));
    expect(mesh.intersectsFrustum(frustum)).toBe(visible);
    if (z === 3.5) expect(visible).toBe(false);
  }
  const { position, wheelPart } = mesh.geometry.attributes;
  const parts = before.sort((a, b) => Number(!!a.userData.shadowHull) - Number(!!b.userData.shadowHull));
  let distance = 0, wrong = 0, offset = 0, first = 0;
  const x = new THREE.Vector3(), y = new THREE.Vector3(), m = new THREE.Matrix4();
  for (const original of parts) {
    expect(original.castShadow).toBe(false);
    const g = original.geometry;
    for (const index of g.index!.array) if (mesh.geometry.index!.getX(first++) !== index + offset) wrong++;
    for (let i = 0; i < g.attributes.position.count; i++, offset++) {
      m.fromArray(mesh.userData.wheelMatrices, wheelPart.getX(offset) * 16).premultiply(mesh.matrixWorld);
      x.fromBufferAttribute(g.attributes.position, i).applyMatrix4(original.matrixWorld);
      y.fromBufferAttribute(position, offset).applyMatrix4(m);
      distance = Math.max(distance, x.distanceTo(y));
    }
  }
  expect(distance).toBeLessThan(1e-6);
  expect(wrong).toBe(0);
  expect(offset).toBe(position.count);
  expect(first).toBe(mesh.geometry.index!.count);
});
