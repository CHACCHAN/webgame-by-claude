import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CAR_ORDER, CAR_SPECS } from '../vehicle/carSpecs';
import { rigFromTemplate } from './CarModel';
import { mergeRigidParts } from './mergeParts';
import { trafficGeometry } from './trafficBody';
import { KIRIFURI_CARS, loadTrafficModels, trafficModel, TRAFFIC_PARTS, trafficShell } from './trafficModels';
import { measureCar, shadeBodies, shadeTyre } from './vehicleShade';
import { ofThisVersion } from '../../version';

const file = (url: string) => readFileSync(new URL(`../../../public${url}`, import.meta.url));
const traffic = (id: string) => file(`/models/traffic/${id}.glb`);
const original = (id: string) => file(`/models/cars/${id}.glb`);
const requests: string[] = [];
let parked: string[];

beforeAll(async () => {
  // Read the actual meshopt files. Only the player rigs have images, unnecessary for their dimensions and lights.
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    requests.push(url);
    return this.parseAsync(new Uint8Array(file(url)).buffer, '');
  });
  try {
    await Promise.all([loadTrafficModels(KIRIFURI_CARS), loadTrafficModels(['r34'])]);
    parked = [...requests];
    await loadTrafficModels(CAR_ORDER);
    await loadTrafficModels(KIRIFURI_CARS);
  } finally {
    load.mockRestore();
  }
});
afterAll(() => { vi.unstubAllGlobals(); });

describe('baked road and parked cars', () => {
  it('shares in-flight and cached copies, without fetching any full vehicle', () => {
    const path = (id: string) => ofThisVersion(`/models/traffic/${id}.glb`);
    expect(parked).toEqual(KIRIFURI_CARS.map(path));
    expect([...requests].sort()).toEqual(CAR_ORDER.map(path).sort());
  });

  it('matches the current player GLBs and stays within a megabyte for all nine', () => {
    let bytes = 0;
    for (const id of CAR_ORDER) {
      const b = traffic(id);
      bytes += b.length;
      const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
      expect(json.extensionsRequired).toContain('EXT_meshopt_compression');
      expect(json.images).toBeUndefined();
      expect(json.scenes[0].extras.source, `run npx tsx tools/traffic-models.ts ${id}`).toBe(createHash('sha256').update(original(id)).digest('hex'));
    }
    expect(bytes).toBeLessThan(1_000_000);
  });

  it.each(CAR_ORDER)('%s keeps the original chassis, shadow volumes, wheel contacts and lights', async (id) => {
    const m = trafficModel(id)!;
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(original(id)).buffer, '');
    mergeRigidParts(scene);
    const rig = rigFromTemplate(scene, CAR_SPECS[id]);
    expect(m.popUps).toBe(!!rig.popUps);
    expect(m.headlights).toEqual(rig.anchors.headlights);
    expect(m.taillights).toEqual(rig.anchors.taillights);
    expect(m.headlights).toHaveLength(2);
    expect(m.taillights).toHaveLength(2);
    const lens = m.parts.lamp!, index = lens.index!.array;
    const tri = new THREE.Triangle(), nearest = new THREE.Vector3();
    const anchors = [...m.headlights, ...m.taillights];
    expect(m.glare).toHaveLength(4);
    for (const [i, at] of m.glare.entries()) {
      expect(at.distanceTo(anchors[i])).toBeLessThan(0.08);
      let gap = Infinity;
      for (let k = 0; k < index.length; k += 3) {
        if (lens.attributes.color.getX(index[k]) < 1.2) continue;
        tri.setFromAttributeAndIndices(lens.attributes.position, index[k], index[k + 1], index[k + 2]);
        gap = Math.min(gap, tri.closestPointToPoint(at, nearest).distanceTo(at));
      }
      expect(gap).toBeLessThan(0.0006);
    }
    const group = new THREE.Group();
    for (const part of TRAFFIC_PARTS) group.add(new THREE.Mesh(m.parts[part]!));
    const shade = measureCar(group)!;
    expect(shade).toHaveLength(2);
    const full = new THREE.Box3().setFromObject(rig.root, true);
    const box = new THREE.Box3().setFromObject(group, true);
    for (const edge of ['min', 'max'] as const) expect(box[edge].distanceTo(full[edge])).toBeLessThan(0.02);
    const tires = m.parts.matte!.attributes.position;
    const contacts = new Set<string>();
    for (let i = 0; i < tires.count; i++) {
      const x = tires.getX(i), z = tires.getZ(i);
      if (tires.getY(i) < 0.04 && Math.abs(x) > 0.5 && Math.abs(Math.abs(z) - CAR_SPECS[id].wheelbase / 2) < 0.26) {
        contacts.add(`${Math.sign(x)}/${Math.sign(z)}`);
      }
    }
    expect(contacts.size).toBe(4);
    // One immutable set per GLB. Even on a banked road it must land under
    // exactly the hubs of the player rig, relative to the lower shade box.
    expect(m.tyres).toHaveLength(4);
    shade[0].tyres = m.tyres;
    group.position.set(-3782, 458, 1337);
    group.rotation.set(-0.11, 1.27, 0.05);
    shadeBodies(group.position, [{ root: group, shade, shadeSlot: -1, shadeSlots: 0 }]);
    rig.wheels.forEach(({ pivot }, i) => {
      const hub = pivot.getWorldPosition(new THREE.Vector3()).setY(0);
      const v = shadeTyre(0, i);
      expect(v.w).toBeGreaterThan(0.08);
      expect(v.w).toBeLessThan(0.19);
      expect(new THREE.Vector3(v.x, v.y, v.z).add(shade[0].center).distanceTo(hub)).toBeLessThan(0.0001);
      expect(shadeTyre(1, i).w).toBe(0);
    });
  });

  it.each(CAR_ORDER)('%s folds its pop-up lamps, if it has any, as the player car does', async (id) => {
    const { pods, popUps, vertices: { position } } = trafficModel(id)!;
    expect(!!pods).toBe(popUps);
    if (!pods) return;
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(original(id)).buffer, '');
    const { root, popUps: rig } = rigFromTemplate(scene, CAR_SPECS[id]);
    expect(pods.on).toHaveLength(position.count);
    const [cos, sin] = [Math.cos(pods.closed), Math.sin(pods.closed)], v = new THREE.Vector3();
    for (const closed of [false, true]) {
      for (const h of rig!.hinges) h.rotation.x = closed ? rig!.closed : 0;
      root.updateMatrixWorld(true);
      const full = new THREE.Box3(), mine = new THREE.Box3();
      for (const h of rig!.hinges) full.expandByObject(h, true);
      for (let i = 0; i < position.count; i++) if (pods.on[i]) {
        v.fromBufferAttribute(position, i);
        const y = v.y - pods.y, z = v.z - pods.z;
        if (closed) (v.y = pods.y + y * cos - z * sin), (v.z = pods.z + y * sin + z * cos);
        mine.expandByPoint(v);
      }
      for (const edge of ['min', 'max'] as const) expect(mine[edge].distanceTo(full[edge])).toBeLessThan(0.012);
    }
  });

  it('shares the baked vertices across courses with separate BufferAttributes', () => {
    for (const id of CAR_ORDER) {
      const model = trafficModel(id)!;
      const a = trafficShell(model), b = trafficShell(model, ['position', 'normal']);
      for (const name of ['position', 'normal', 'color']) {
        const attr = a.attributes[name];
        if (name !== 'color') {
          expect(b.attributes[name]).not.toBe(attr);
          expect(b.attributes[name].array).toBe(attr.array);
        }
        let offset = attr.array.byteOffset;
        for (const part of TRAFFIC_PARTS) {
          const view = model.parts[part]!.attributes[name].array;
          expect(view.buffer).toBe(attr.array.buffer);
          expect(view.byteOffset).toBe(offset);
          offset += view.byteLength;
        }
        expect(offset).toBe(attr.array.byteOffset + attr.array.byteLength);
      }
    }
  });

  it.each(CAR_ORDER)('%s batches the four finishes with per-instance paint and unlit lenses', (id) => {
    const m = trafficModel(id)!;
    const tint = new THREE.InstancedBufferAttribute(new Float32Array([1, 0, 0, 0, 0, 1]), 3);
    const g = trafficGeometry(m, tint);
    expect(g.attributes.paintTint).toBe(tint);
    const finish = g.attributes.trafficFinish;
    expect(finish.normalized).toBe(true);
    expect(g.groups).toHaveLength(0);
    let offset = 0, index = 0, wrong = 0;
    for (const part of TRAFFIC_PARTS) {
      const source = m.parts[part]!;
      const [metal, rough] = { paint: [0.5, 0.3], gloss: [0.6, 0.26], matte: [0.1, 0.65], lamp: [0, 1] }[part];
      for (const v of source.index!.array) if (g.index!.getX(index++) !== offset + v) wrong++;
      for (let i = 0; i < source.attributes.position.count; i++, offset++) {
        if (Math.abs(finish.getX(offset) * 2.55 - metal) > 1e-6 ||
            Math.abs(finish.getY(offset) * 2.55 - rough) > 1e-6 ||
            finish.getZ(offset) !== Number(part === 'paint') ||
            finish.getW(offset) !== Number(part === 'lamp')) wrong++;
        for (const key of ['position', 'color', 'normal']) {
          const a = source.attributes[key], b = g.attributes[key];
          if (a.getX(i) !== b.getX(offset) || a.getY(i) !== b.getY(offset) || a.getZ(i) !== b.getZ(offset)) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
    expect(finish.count).toBe(offset);
    expect(g.index!.count).toBe(index);
  });

  it.each(CAR_ORDER)('%s has outward unit normals, white tintable paint, atlas detail and lit lenses', (id) => {
    const { parts } = trafficModel(id)!;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const part of TRAFFIC_PARTS) {
      const geo = parts[part]!;
      const { position: p, normal: n, color: rgb } = geo.attributes;
      const index = geo.index!.array;
      const colors = new Set<number>();
      let invalid = 0;
      for (let i = 0; i < p.count; i++) {
        const len = a.fromBufferAttribute(n, i).length();
        if (!(Math.abs(len - 1) < 1e-5)) invalid++;
        colors.add(new THREE.Color().fromBufferAttribute(rgb, i).getHex());
        if (part === 'lamp') {
          const head = p.getZ(i) > 0;
          if (head !== (rgb.getY(i) > 0.4) || (!head && rgb.getX(i) < 1.7)) invalid++;
        }
      }
      for (let k = 0; k < index.length; k += 3) {
        const i = index[k], j = index[k + 1], h = index[k + 2];
        a.fromBufferAttribute(p, i);
        const face = b.fromBufferAttribute(p, j).sub(a).cross(c.fromBufferAttribute(p, h).sub(a));
        const outward = a.fromBufferAttribute(n, i).add(c.fromBufferAttribute(n, j)).add(c.fromBufferAttribute(n, h));
        // Opposing split normals can cancel along the face axis at a sharp edge. Reject reversed or flat faces.
        if (!(face.lengthSq() > 0 && face.dot(outward) >= 0)) invalid++;
      }
      expect(invalid, part).toBe(0);
      if (part === 'paint') expect(colors).toEqual(new Set([0xffffff]));
      if (part === 'matte') expect(colors.size).toBeGreaterThan(100);
      if (part === 'lamp') expect(Math.max(...rgb.array)).toBeCloseTo(2.4);
    }
  });
});
