import { AnalyticLightNode, type NodeBuilder, type Renderer } from 'three/webgpu';
import { If, ambientOcclusion, cameraViewMatrix, clamp, float, floor, getDistanceAttenuation, int, ivec2, max, min, mix, normalWorld, positionWorld, renderGroup, smoothstep, textureLoad, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { BEAM_SHAPE, FIELD_LAMPS, LAMP_CUT, LAMP_DECAY, LAMP_LIGHT_DROP, LAMP_REACH, LampField } from './lampField';
import { CELLS_ROW, FIELD_SIZE, TABLE_ROW } from './lightAtlas';
import { lampShade, takesVehicleShade } from './vehicleShade';
import { filmImages, isFilm } from './wetRoad';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The shader side of `LampField`: the pixel's cell of the grid names up to four lamps, and each of them lights it
 *  - downwards and to the sides as a point light with a reflector over it does (the same fall-off and cut-off as
 *    three.js' own, through the material's lighting model: diffuse, the wet road's shine, a car's paint under its
 *    coat), from a little under the fixture; above the lamp's own horizontal next to nothing (`LAMP_CUT`);
 *  - downwards with its pool, on the materials that ask for it (`userData.lampBeam`): light on the surface, no
 *    shine, not on what lies far below the lamp (the road under a bridge: a lamp throws no shadow of the deck).
 * A cell that lists fewer has "no lamp" in the rest (black). A cell that lists none (most of the picture: the
 * hillsides, the long unlit stretches, every pixel by day away from the lamps) skips all of it: the lamps' first
 * slot is filled first (`layoutLamps`), so one test of it says so. Everything a lamp does to the pixel is inside
 * that test's callback, which three.js runs when the stack is built: a statement or a switch of the lighting model
 * outside it would land elsewhere or be undone before it.
 * On a ground that shows the vehicles' shade (`vehicleShade.ts`): each lamp's light and pool are cut where a
 * vehicle stands between the pixel and the lamp's head. The pool goes into three.js' `irradiance` (as it always
 * did: it is lit by the ground's colour and loses what the gloss reflects, as light from around does), divided by
 * the ground's `aoNode` (the vehicles' shade from the sky, never under `SKY_LEAST`): three.js multiplies the sum by
 * it afterwards, and a lamp's pool beside a car is not darkened by the car's share of the sky, only by its shadow.
 */
export class LampFieldNode extends AnalyticLightNode<LampField> {
  static get type() {
    return 'LampFieldNode';
  }

  private field: FieldUniforms;
  private beam: N;
  private spill: N;

  constructor(light: LampField | null = null) {
    super(light);
    const l = light!;
    this.field = fieldUniforms(l);
    // (read from the light at every render: `LampField.beam` is a plain number)
    this.beam = uniform(0).setGroup(renderGroup).onRenderUpdate(() => l.beam);
    this.spill = uniform(0).setGroup(renderGroup).onRenderUpdate(() => l.spill);
  }

  override setup(builder: NodeBuilder): undefined {
    const P: N = positionWorld;
    const colour: N = (this as unknown as { colorNode: N }).colorNode;
    const material = builder.material;
    const userData = material.userData as { lampBeam?: number; lampImage?: boolean };
    const pool = Number(userData.lampBeam ?? 0);
    const context = builder.context as unknown as { irradiance: N; lightingModel: { clearcoat?: boolean } };
    const lightsNode = (builder as unknown as { lightsNode: { setupDirectLight(b: NodeBuilder, n: unknown, d: unknown): void } }).lightsNode;
    // A material that shows the lamps as what they are in a mirror (`userData.lampImage`: a car's clear coat and its
    // glass, `carSurface.ts`) gets no clear-coat highlight from here: a point light's is one burning pixel in a
    // coat that smooth, there in one frame and gone in the next. (The lighting model reads the flag while the
    // light's nodes are made, so it is off just for this light.)
    // A wet ground's film (`wetRoad.ts`) gets none either: its highlights of every lamp, near and far, and of the
    // vehicles' lamps are drawn there, after the lamps of the cell.
    const model = context.lightingModel;
    const film = isFilm(material, model);
    const coat = (userData.lampImage === true || film) && model.clearcoat === true;
    // the vehicles' shade (`vehicleShade.ts`: a ground with the pool and the sky's shade as its `aoNode`)
    const shaded = pool > 0 && takesVehicleShade(material);
    const ids = cellIds(this.light!, P, this.field);
    If(ids.x.greaterThan(1), () => {
      const lamps = cellLamps(this.light!, ids, this.field);
      const seen: N = shaded ? lampShade(P, lamps.map((l) => l.fixture)) : null;
      lamps.forEach(({ fixture, tint }, k) => {
        const up: N = fixture.sub(P).toVar();
        const to: N = up.sub(vec3(0, LAMP_LIGHT_DROP, 0));
        const far: N = to.length().toVar();
        const fade: N = getDistanceAttenuation({ lightDistance: far, cutoffDistance: float(LAMP_REACH), decayExponent: float(LAMP_DECAY) } as never);
        // (how far below the lamp's horizontal the pixel lies, as a sine)
        const cut: N = mix(this.spill, 1, smoothstep(0, LAMP_CUT.sine, to.y.div(far.max(1e-3))));
        const through: N = seen ? seen[('xyzw' as const)[k]] : null;
        if (coat) model.clearcoat = false;
        lightsNode.setupDirectLight(builder, this, {
          lightDirection: (cameraViewMatrix as N).mul(vec4(to, 0)).xyz.normalize(),
          lightColor: colour.mul(tint).mul(through ? fade.mul(cut).mul(through) : fade.mul(cut)),
        });
        if (coat) model.clearcoat = true;
        if (pool > 0) {
          const light: N = lampPool(up, normalWorld, tint).mul(this.beam.mul(pool));
          // (the pool is the lamp's own light, not light from around: the occlusion three.js lays on the sum of
          // `irradiance` afterwards, the vehicles' shade from the sky, is taken out of it again)
          context.irradiance.addAssign(through ? light.mul(through).div(ambientOcclusion) : light);
        }
      });
    });
    if (film) filmImages(model as never);
  }
}

/** what a shader needs of a `LampField` besides its texture, as uniforms that follow it */
export interface FieldUniforms {
  frame: N;
  scale: N;
  warm: N;
  cool: N;
}

export function fieldUniforms(l: LampField): FieldUniforms {
  return {
    frame: uniform(l.frame).setGroup(renderGroup),
    scale: uniform(l.scale).setGroup(renderGroup),
    warm: uniform(l.warm).setGroup(renderGroup),
    cool: uniform(l.cool).setGroup(renderGroup),
  };
}

/** the lamps' indices (+ 1, 0 = none; and 0.5 added) that the cell of the place `P` (world) lists: the first slot is filled first */
export function cellIds(light: LampField, P: N, u: FieldUniforms): N {
  const { frame } = u;
  const cell: N = ivec2(clamp(floor(P.xz.sub(frame.xy).mul(frame.z)) as N, 0, FIELD_SIZE - 1) as N).add(ivec2(0, CELLS_ROW));
  return (textureLoad(light.atlas.texture, cell) as N).mul(255).add(0.5).toVar();
}

/**
 * The lamps a cell names (`ids`: `cellIds`): the table says where each fixture hangs and which of the two colours
 * it has. A cell that lists fewer has "no lamp" in the rest (`tint` black), so nothing branches.
 */
export function cellLamps(light: LampField, ids: N, u: FieldUniforms): { fixture: N; tint: N }[] {
  const atlas = light.atlas.texture;
  const { frame, scale } = u;
  // two bytes of a texel as one number (0 … 65535)
  const WORD: N = vec2(255 * 256, 255);
  const out: { fixture: N; tint: N }[] = [];
  for (let k = 0; k < FIELD_LAMPS; k++) {
    const id: N = int(ids[('xyzw' as const)[k]]);
    const a: N = (textureLoad(atlas, ivec2(id, TABLE_ROW)) as N).toVar(), b: N = (textureLoad(atlas, ivec2(id, TABLE_ROW + 1)) as N).toVar();
    const fixture: N = vec3(frame.x.add(a.rg.dot(WORD).mul(scale.x)), scale.y.add(b.rg.dot(WORD).mul(scale.z)), frame.y.add(a.ba.dot(WORD).mul(scale.x))).toVar();
    out.push({ fixture, tint: mix(u.warm, u.cool, b.b).mul(b.a).toVar() });
  }
  return out;
}

/**
 * The pool under a lamp on a surface: `up` leads from the surface to the fixture. Cos² of the angle from straight
 * down, times the surface's own cosine, as a share of `LampField.beam`; nothing far below the lamp.
 */
export function lampPool(up: N, normal: N, tint: N): N {
  const d2: N = up.dot(up).toVar();
  const shape: N = max(up.y, 0).mul(max(up.y, 0)).div(d2).mul(max((normal as N).dot(up), 0)).div(d2.sqrt()).mul(BEAM_SHAPE).div(d2.add(4));
  const here: N = smoothstep(float(20), float(14), up.y);
  return min(tint.mul(shape), vec3(1)).mul(here);
}

/** Tells the renderer what draws a `LampField` (once per renderer, before anything is compiled). */
export function registerLampField(renderer: Renderer) {
  const library = renderer.library as unknown as { getLightNodeClass(c: unknown): unknown; addLight(n: unknown, c: unknown): void };
  if (!library.getLightNodeClass(LampField)) library.addLight(LampFieldNode, LampField);
}
