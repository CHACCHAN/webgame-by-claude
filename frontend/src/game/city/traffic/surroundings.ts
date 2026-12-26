import * as THREE from 'three';
import { TempNode, type NodeBuilder } from 'three/webgpu';
import { clearcoatRoughness, context, float, pmremTexture, positionWorld, roughness, vec3 } from 'three/tsl';
import { probeNear, probing } from '../../render/reflectionProbe';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** m from the middle of the reflections' cube: up to here what is mirrored comes out of it, from there on out of the sky and the lit fronts */
export const IN_CUBE = 32, OUT_OF_CUBE = 60;

/**
 * What a vehicle of the traffic has round it. three.js lets every coat mirror the open sky over bright level ground: beside the image out of the
 * cube of the street (`record.ts` `mirrored`) that is the same light a second time and from a place that is not there, and every black car stood
 * in the street as if it were covered with dust. So the sky's image goes in the measure as the cube's comes; its light on the surface stays.
 * (Named as the players' cars' own: `townLight.ts` leaves their images alone.)
 */
class TrafficSurroundings extends TempNode {
  static get type() {
    return 'CarSurroundingsNode';
  }
  /** the images in paint and in its coat: two nodes, or the coat gets what was worked out for the paint (`carSurface.ts`) */
  private readonly kids: { base: TrafficSurroundings; coat: TrafficSurroundings } | null;
  constructor(private readonly image = false) {
    super('vec3');
    this.kids = image ? null : { base: new TrafficSurroundings(true), coat: new TrafficSurroundings(true) };
  }
  /** (three.js: `envNode.context(createRadianceContext(roughness | clearcoatRoughness, …))` for the images, another one for the light) */
  context(value: { getTextureLevel?: () => N }): N {
    const level = value?.getTextureLevel?.(), node = level === clearcoatRoughness ? this.kids?.coat : level === roughness ? this.kids?.base : null;
    return context(node ?? this, value as never);
  }
  override setup(builder: NodeBuilder): N {
    const env = (builder as unknown as { scene: THREE.Scene | null }).scene?.environment ?? null;
    if (!env) return vec3(0);
    let node = skies.get(env);
    if (!node) skies.set(env, (node = pmremTexture(env)));
    return this.image ? node.mul(float(1).sub(probeNear(positionWorld, IN_CUBE, OUT_OF_CUBE))) : node;
  }
}
const skies = new WeakMap<THREE.Texture, N>();
let one: TrafficSurroundings | null = null;
/** one for all materials (a node is part of a shader's key); none where the game has no such cube */
export const trafficSurroundings = (): N => (probing() ? (one ??= new TrafficSurroundings()) : null);
