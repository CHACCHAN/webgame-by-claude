import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  AssignNode, GLSLNodeBuilder, NodeMaterial, WebGPURenderer, WGSLNodeBuilder, type MeshStandardNodeMaterial, type Node,
} from 'three/webgpu';
import { lights, positionPrevious, screenSize, vec4 } from 'three/tsl';
import { streetLights } from './fixedProps';
import type { PropModel } from './props';
import { BEAM_LAYER, PICTURE_LAYER, SHADOW_LAYER } from './viewLayers';

const steel = new THREE.MeshStandardMaterial({ color: 0x918c8a, roughness: 0.41 });
const glass = new THREE.MeshStandardMaterial({ emissiveMap: new THREE.Texture(), emissiveIntensity: 0 });
const pole = new THREE.BoxGeometry(0.2, 5, 0.2).translate(0, 2.5, 0);
const lamp = new THREE.BoxGeometry(1, 0.25, 0.35).translate(1.7, 5, 0);
const model: PropModel = {
  size: new THREE.Vector3(2.3, 5.125, 0.35), pivot: null,
  pieces: [
    { material: steel, geometry: pole, moving: false },
    { material: glass, geometry: lamp, moving: false },
  ],
};
const places = [-17, 0, 17].map((x, i) => ({
  matrix: new THREE.Matrix4().makeRotationY((i + 1) * 0.81).setPosition(x, -i, 3),
  light: new THREE.Color(i === 1 ? 0xff8400 : 0xe9ebff),
}));
function build() {
  const night: THREE.MeshStandardMaterial[] = [];
  const group = streetLights(model, places, night);
  const forLayer = (layer: number) => group.children.filter(o => o.layers.isEnabled(layer)) as
    THREE.Mesh<THREE.InstancedBufferGeometry, MeshStandardNodeMaterial>[];
  return { group, night, forLayer };
}
const slab = (left: number, right: number) =>
  new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().makeOrthographic(left, right, 9, -9, -12, 12));

describe('fixed street lights', () => {
  it('keeps a shared shader and untinted steel, without mutating the template', () => {
    const { forLayer, night } = build();
    const [stem, head] = forLayer(PICTURE_LAYER);
    expect(stem.material.emissiveNode).toBeNull();
    expect(head.material.emissiveNode).toBeTruthy();
    expect(stem.material.roughness).toBe(steel.roughness);
    expect(stem.receiveShadow && !stem.castShadow).toBe(true);
    expect(head.material.emissiveMap).toBe(glass.emissiveMap);
    expect(night).toHaveLength(1);
    expect(night[0]).toBe(head.material);
    expect(glass.emissiveIntensity).toBe(0);
    expect(stem.geometry.getAttribute('position')).not.toBe(pole.getAttribute('position'));
    for (const layer of [BEAM_LAYER, SHADOW_LAYER]) {
      const [casting] = forLayer(layer);
      expect(casting.castShadow && !casting.receiveShadow).toBe(true);
      expect(casting.material).toBe(stem.material);
      expect(casting.geometry.index).toBe(stem.geometry.index);
    }
    expect(streetLights(model, [], []).children).toHaveLength(0);
  });

  for (const gl of [false, true]) it(`sizes only the picture in scene pixels in ${gl ? 'GLSL' : 'WGSL'}`, () => {
    const { group, forLayer } = build();
    const [, lamp] = forLayer(PICTURE_LAYER);
    expect(group.children).toHaveLength(3 * model.pieces.length);
    expect(lamp.material.transparent).toBe(false);
    expect(lamp.material.depthWrite).toBe(true);
    expect(lamp.material.emissiveIntensity).toBe(6);

    // Generate both vertex programs in Node without initialising a graphics device.
    const renderer = new WebGPURenderer({ forceWebGL: gl, canvas: { width: 1, height: 1 } as HTMLCanvasElement });
    renderer.hasFeature = () => false;
    const r = renderer as unknown as { _getShadowNodes(m: THREE.Material): { positionNode: Node | null } };
    const shadow = new NodeMaterial();
    shadow.positionNode = r._getShadowNodes(lamp.material).positionNode;
    shadow.colorNode = vec4(0, 0, 0, 1);
    Object.assign(shadow, { isShadowPassMaterial: true });
    expect(shadow.positionNode).toBeTruthy();
    expect(shadow.positionNode).not.toBe(lamp.material.positionNode);
    const Builder = gl ? GLSLNodeBuilder : WGSLNodeBuilder;
    for (const material of [lamp.material, shadow]) {
      const builder = new Builder(new THREE.Mesh(lamp.geometry, material), renderer) as InstanceType<typeof Builder> & {
        context: { material: THREE.Material };
        build(): void;
        nodes: Set<Node>;
      };
      Object.assign(builder, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightsNode: lights([]) });
      builder.context.material = material;
      builder.build();
      // Check the actual vertex displacement used by the motion vector. An unrelated
      // screenSize read (e.g. for colour) would not keep a subpixel post in the picture.
      type Assignment = AssignNode & { targetNode: Node; sourceNode: Node };
      const prev = [...builder.nodes].find((n): n is Assignment =>
        n instanceof AssignNode && (n as Assignment).targetNode === positionPrevious);
      expect(prev).toBeDefined();
      let usesSize = false;
      prev!.sourceNode.traverse(n => { if (n === screenSize) usesSize = true; });
      expect(usesSize).toBe(material === lamp.material);
    }
  });

  it('leaves the scene visible set intact when either shadow camera culls, even if none remain', () => {
    const { forLayer } = build();
    const [view, beam, sun] = [PICTURE_LAYER, BEAM_LAYER, SHADOW_LAYER].map(layer => forLayer(layer)[0]);
    const buffer = (m: typeof view) => (m.geometry.getAttribute('fixedAt') as THREE.InterleavedBufferAttribute).data;
    expect(view.intersectsFrustum(slab(-5, 22))).toBe(true);
    expect(view.geometry.instanceCount).toBe(2);
    const version = buffer(view).version;
    expect(version).toBeGreaterThan(0);
    expect(beam.intersectsFrustum(slab(-20, -12))).toBe(true);
    expect(sun.intersectsFrustum(slab(12, 21))).toBe(true);
    expect([view, beam, sun].map(m => buffer(m).array[0])).toEqual([0, -17, 17]);
    expect(view.intersectsFrustum(slab(-5, 6))).toBe(true);
    expect(view.geometry.instanceCount).toBe(1);
    expect(buffer(view).version).toBe(version);
    expect(view.intersectsFrustum(slab(40, 60))).toBe(false);
    expect(view.geometry.instanceCount).toBe(0);
    expect(buffer(view).version).toBe(version);
    view.intersectsFrustum(slab(-22, 20));
    expect(view.geometry.instanceCount).toBe(3);
    expect(buffer(view).version).toBeGreaterThan(version);
  });

  it('agrees with each original piece transformed into a swept frustum', () => {
    const { forLayer, group } = build();
    group.position.set(1.2, -0.9, 2);
    group.rotation.y = 0.3;
    group.updateMatrixWorld(true);
    for (const [k, obj] of forLayer(PICTURE_LAYER).entries()) {
      const source = model.pieces[k].geometry;
      source.computeBoundingSphere();
      const at = obj.geometry.getAttribute('fixedAt'), light = obj.geometry.getAttribute('fixedLight');
      for (let lo = -30; lo < 30; lo += 0.825) {
        const frustum = slab(lo, lo + 20);
        const kept = places.filter(p => frustum.intersectsSphere(
          source.boundingSphere!.clone().applyMatrix4(p.matrix).applyMatrix4(group.matrixWorld),
        ));
        expect(obj.intersectsFrustum(frustum)).toBe(!!kept.length);
        expect(obj.geometry.instanceCount).toBe(kept.length);
        for (const [i, p] of kept.entries()) {
          const c = at.getW(i), s = light.getX(i);
          const packed = new THREE.Matrix4().set(c, 0, s, at.getX(i), 0, 1, 0, at.getY(i), -s, 0, c, at.getZ(i), 0, 0, 0, 1);
          expect(new THREE.Vector3(0.3, 0.4, 0.5).applyMatrix4(packed)
            .distanceTo(new THREE.Vector3(0.3, 0.4, 0.5).applyMatrix4(p.matrix))).toBeLessThan(1e-6);
          expect(new THREE.Vector3(light.getY(i), light.getZ(i), light.getW(i))
            .distanceTo(new THREE.Vector3(...p.light.toArray()))).toBeLessThan(1e-6);
        }
      }
    }
  });
});
