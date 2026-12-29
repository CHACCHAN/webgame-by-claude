import { AnalyticLightNode, type NodeBuilder, type Renderer } from 'three/webgpu';
import { Break, If, normalWorld, Loop, abs, ambientOcclusion, cameraViewMatrix, clamp, float, floor, getDistanceAttenuation, int, ivec2, ivec4, max, min, mix, positionWorld, renderGroup, smoothstep, step, textureLoad, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { cityGlow } from './cityLight';
import { BEAM_SHAPE, FIELD_LAMPS, LAMP_CUT, LAMP_DECAY, LAMP_LIGHT_DROP, LAMP_REACH, LampField, TOWN_LAMPS, UNDER_LAMPS } from './lampField';
import { CELLS_ROW, FIELD_SIZE, TABLE_ROW } from './lightAtlas';
import { HALL_REACH } from './lampFacts';
import { lampOcclusion } from './lampDepthNode';
import { lampShade, takesVehicleShade, vehicleSky } from './vehicleShade';
import { filmImages, isFilm } from './wetRoad';
import { rearIrradiance } from './rearGround';
import { keptByShadow, oneSided } from './coatGlint';
import { lightFromTown } from './townLight';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** the moon's shadow is gone where the lamps give so many times the moon's light (`keptByShadow`) */
const MOON_GONE = 3;
/** how bright a lamp's image in a window is at most (its lens is drawn with 22: `City.setLook`) */
export const LAMP_GLINT = 6;

/**
 * The shader side of `LampField`: the pixel's cell of the grid names up to four lamps (in a town eight), and each of
 * them lights it
 *  - downwards and to the sides as a point light with a reflector over it does (the same fall-off and cut-off as
 *    three.js' own, through the material's lighting model: diffuse, the wet road's shine, a car's paint under its
 *    coat), from a little under the fixture; above the lamp's own horizontal next to nothing (`LAMP_CUT`);
 *  - downwards with its pool, on the materials that ask for it (`userData.lampBeam`): light on the surface, no
 *    shine, not on what lies far below the lamp (the road under a bridge: a lamp throws no shadow of the deck).
 * The grid packs active lamps first. A cell that lists none (most of the picture: the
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
  private shadow: N;
  private near: N;
  private level: N;
  private round: N;

  constructor(light: LampField | null = null) {
    super(light);
    const l = light!;
    this.field = fieldUniforms(l);
    // (read from the light at every render: `LampField.beam` is a plain number)
    this.beam = uniform(0).setGroup(renderGroup).onRenderUpdate(() => l.beam);
    this.shadow = uniform(0).setGroup(renderGroup).onRenderUpdate(() => l.hasDepth ? l.shade : 0);
    this.spill = uniform(0).setGroup(renderGroup).onRenderUpdate(() => l.spill);
    this.level = uniform(0).setGroup(renderGroup).onRenderUpdate(() => l.intensity * Math.max(l.color.r, l.color.g, l.color.b));
    this.round = uniform(1).setGroup(renderGroup).onRenderUpdate(() => l.round);
    this.near = uniform(0).setGroup(renderGroup).onRenderUpdate(() => l.near);
  }

  override setup(builder: NodeBuilder): undefined {
    const P: N = positionWorld;
    const colour: N = (this as unknown as { colorNode: N }).colorNode;
    const material = builder.material;
    const userData = material.userData as { lampBeam?: number; lampBack?: number; lampImage?: boolean; lampSoft?: number; lampGlint?: number; stands?: boolean };
    const pool = Number(userData.lampBeam ?? 0);
    // An upright face with its back to the lamps still sees the lit street at its foot (`userData.lampBack`: the share of
    // the pool on level ground that comes back from there). Without it a kerb seen against the lamps is black.
    const back = Number(userData.lampBack ?? 0);
    // A street tree's crown reaches round the lamp's head. It is no wall: what little stands right there is shaded by
    // the leaves about it and did not burn out white (`userData.lampSoft`, m: as if the lamp hung that far to its side).
    const soft = Number(userData.lampSoft ?? 0);
    // A window pane or a car's clear coat shows a lamp as a point light's highlight: a spot eighty times as bright as the
    // lamp's own lens is drawn, and the bloom made a sun of it. (`userData.lampGlint`: the most its image can have)
    const glint = Number(userData.lampGlint ?? 0);
    const context = builder.context as unknown as { irradiance: N; lightingModel: { clearcoat?: boolean; clearcoatSpecularDirect: N }; reflectedLight: { directSpecular: N } };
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
    // the moon's shadow is whole where no lamp shines and gone from `MOON_GONE` times the moon's own light on
    const moon = keptByShadow(model), glow: N | null = moon ? float(0).toVar() : null;
    // The loop goes over up to twelve lamps for every pixel. What it carries from one to the next, and what it works out for a lamp that
    // gives this pixel nothing, is what the lamps cost: so a lamp at the back of the surface, past
    // its reach or behind a house is left as soon as that is known. (All in the world's axes: only the lighting model's own direction is in the
    // view's, and nothing on the way to that, or the compiler keeps the half of the sum through the vehicles' shade.)
    const plain = oneSided(model) && !back, lies: N = (normalWorld as N).y, reach = LAMP_REACH + LAMP_LIGHT_DROP;
    // (the rear lamps' light on the road first: what it needs of the surface need not wait through the lamps)
    if (shaded || material.userData.contactShade) context.irradiance.addAssign(rearIrradiance);
    eachLamp(this.light!, P, this.field, (fixture, tint, id, hall) => {
      const up: N = fixture.sub(P).toVar(), faces: N = (normalWorld as N).dot(up).toVar();
      const lit = () => {
        // (a tunnel's lamp hangs over its ceiling: the street that runs a hand over that gets none of it)
        tint = tint.mul(float(1).sub(step(up.y, 2.6).mul(step(0.4, lies)).mul(hall))).toVar();
        const to: N = up.sub(vec3(0, LAMP_LIGHT_DROP, 0));
        const far: N = to.length().toVar();
        if (this.light!.atlas.lampShadows) tint = tint.mul(float(1).sub(lampOcclusion(this.light!, to, far, id).mul(this.shadow))).toVar();
        const shine = () => {
          const fade: N = getDistanceAttenuation({ lightDistance: soft ? far.mul(far).add(soft * soft).sqrt() : far.max(this.near), cutoffDistance: float(LAMP_REACH), decayExponent: float(LAMP_DECAY) } as never);
          // (how far below the lamp's horizontal the pixel lies, as a sine)
          const cut: N = mix(this.spill, 1, smoothstep(0, LAMP_CUT.sine, to.y.div(far.max(1e-3))));
          const strength: N = fade.mul(cut).mul(this.round.add(hall.mul(float(1).sub(this.round)))).toVar();
          if (glow) glow.addAssign(max(max(tint.x, tint.y), tint.z).mul(this.level).mul(fade).mul(cut).mul(faces.sub(lies.mul(LAMP_LIGHT_DROP)).div(far.max(1e-3)).clamp()));
          let light: N = null;
          if (pool > 0) {
            const falls: N = lampPool(up, faces, tint);
            light = (back ? falls.add(lampPool(up, up.y, tint).mul(float(1).sub(abs(lies)).mul(back))) : falls).mul(this.beam.mul(pool)).toVar();
            if (glow) glow.addAssign(max(max(light.x, light.y), light.z));
          }
          // (the vehicles' shade is a loop of its own and the shader's fullest place: nothing waits through it but the way to the lamp, its
          // colour and strength and the pool's light. `docs/realism/round-2.md`: what waits is what decides how many pixels are worked on at once)
          const through: N = shaded ? lampShade(P, fixture) : null;
          // (the pool is the lamp's own light, not light from around: the occlusion three.js lays on the sum of
          // `irradiance` afterwards, the vehicles' shade from the sky, is taken out of it again)
          if (light) context.irradiance.addAssign(through ? light.mul(through).div(ambientOcclusion) : light);
          if (coat) model.clearcoat = false;
          const lobes: N[] = glint ? [context.reflectedLight.directSpecular, ...(model.clearcoat ? [model.clearcoatSpecularDirect] : [])] : [], before = lobes.map((lobe) => lobe.toVar());
          lightsNode.setupDirectLight(builder, this, {
            // (from the fixture and turned round: written as `to` is, the compiler would keep that waiting)
            lightDirection: (cameraViewMatrix as N).mul(vec4(vec3(0, LAMP_LIGHT_DROP, 0).sub(up), 0)).xyz.normalize().negate(),
            lightColor: colour.mul(tint).mul(through ? strength.mul(through) : strength),
          });
          if (coat) model.clearcoat = true;
          lobes.forEach((lobe, i) => {
            const image: N = lobe.sub(before[i]).toVar(), over: N = max(max(image.x, image.y), image.z).div(glint);
            lobe.assign(before[i].add(image.div(over.mul(over).add(1).sqrt())));
          });
        };
        If(max(max(tint.x, tint.y), tint.z).greaterThan(0), shine);
      };
      if (plain) If(up.dot(up).lessThan(reach * reach).and(faces.greaterThan(min(0, lies.mul(LAMP_LIGHT_DROP)))), lit);
      else lit();
    });
    if (moon && glow) If(moon.share.greaterThan(0).and(glow.greaterThan(0)), () => {
      (context.reflectedLight as unknown as { directDiffuse: N }).directDiffuse.addAssign(moon.light().mul(smoothstep(0, 1, glow.div(moon.full().mul(MOON_GONE).max(1e-4)))));
    });
    // (the free mode's town: what its shops and signs throw on everything, `cityLight.ts`; not dimmed by the shade
    // from the sky, as above)
    // (a vehicle on the ground stands in its way as in the sky's: without that every car in the town stood over a lit road)
    context.irradiance.addAssign((takesVehicleShade(material) ? cityGlow().mul(vehicleSky()) : cityGlow()).div(ambientOcclusion));
    // (… and near the player at quality ultra all that light from its real side and shape, `townLight.ts`)
    // (`userData.stands`: whoever stands on the ground is no floor. Shoulders look up as a pavement does, and were in the shade of the body under them)
    lightFromTown(builder, pool > 0 && !userData.stands);
    if (film) filmImages(model as never);
  }
}

/** what a shader needs of a `LampField` besides its texture, as uniforms that follow it */
export interface FieldUniforms {
  size: N;
  frame: N;
  scale: N;
  warm: N;
  cool: N;
}

export function fieldUniforms(l: LampField): FieldUniforms {
  return {
    size: uniform(l.size).setGroup(renderGroup).onRenderUpdate(() => l.size),
    frame: uniform(l.frame).setGroup(renderGroup),
    scale: uniform(l.scale).setGroup(renderGroup),
    warm: uniform(l.warm).setGroup(renderGroup),
    cool: uniform(l.cool).setGroup(renderGroup),
  };
}

/**
 * Look up a world position in the lamp grid, then visit only its active entries.
 * Keep the lookup and table walk together. A particle used to read its world
 * coordinates as indices, so a street lamp rarely lit the rain beneath it.
 * One copy of the lighting model in the shader covers all of a cell's lamps
 * (`most`: no more than these). The named loop variable must stay distinct from
 * the vehicle boxes' inner loop.
 */
export function eachLamp(light: LampField, P: N, u: FieldUniforms, visit: (fixture: N, tint: N, id: N, hall: N) => void, most = TOWN_LAMPS + UNDER_LAMPS) {
  const atlas = light.atlas.texture;
  const { frame, scale, size } = u;
  const cell: N = ivec2(clamp(floor(P.xz.sub(frame.xy).mul(frame.z)) as N, 0, size.sub(1)) as N).add(ivec2(0, CELLS_ROW)).toVar();
  // (four lamps in one number: what the loop carries round is dear)
  const four = (t: N): N => { const b: N = ivec4(t.mul(255).add(0.5)).toVar(); return b.x.bitOr(b.y.shiftLeft(8)).bitOr(b.z.shiftLeft(16)).bitOr(b.w.shiftLeft(24)); };
  const ids: N = four(textureLoad(atlas, cell)).toVar(), place: N = cell.x.bitOr(cell.y.shiftLeft(16)).toVar();
  const word: N = vec2(255 * 256, 255);
  If(ids.bitAnd(255).greaterThan(0), () => {
    // r186 supports named indices. @types/three currently types the callback as just { i }.
    const slots = { name: 'lamp', start: int(0), end: int(most), type: 'int', condition: '<' } as const;
    Loop(slots, ({ lamp }: Record<string, N>) => {
      // (a course's list ends with its texel, a town's goes on in the one so many columns further on, and in a third)
      if (most > FIELD_LAMPS) If(lamp.greaterThan(0).and(lamp.bitAnd(FIELD_LAMPS - 1).equal(0)), () => {
        If(size.greaterThan(FIELD_SIZE - 1), () => { Break(); });
        ids.assign(four(textureLoad(atlas, ivec2(place.bitAnd(65535).add(int(size).mul(lamp.div(int(FIELD_LAMPS)))), place.shiftRight(16)))));
      });
      const id: N = ids.shiftRight(lamp.bitAnd(FIELD_LAMPS - 1).mul(8)).bitAnd(255).toVar();
      If(id.equal(0), () => { Break(); });
      const a: N = (textureLoad(atlas, ivec2(id, TABLE_ROW)) as N).toVar();
      const b: N = (textureLoad(atlas, ivec2(id, TABLE_ROW + 1)) as N).toVar();
      const fixture: N = vec3(frame.x.add(a.rg.dot(word).mul(scale.x)), scale.y.add(b.rg.dot(word).mul(scale.z)), frame.y.add(a.ba.dot(word).mul(scale.x))).toVar();
      // (a tone in the middle says: a tunnel's lamp. It is put over the ceiling, for the evenness of a row of them, and
      // what lies up there gets none of its light: `city/tunnels.ts` `RISE`)
      const hall: N = step(abs(b.b.sub(0.5)), 0.25), below: N = mix(float(1), smoothstep(1.8, 2.05, fixture.y.sub(P.y)).mul(smoothstep(HALL_REACH - 2, HALL_REACH - 16, fixture.xz.sub(P.xz).length())), hall);
      visit(fixture, mix(u.warm, u.cool, b.b).mul(b.a).mul(below).toVar(), id, hall);
    });
  });
}

/**
 * The pool under a lamp on a surface: `up` leads from the surface to the fixture, `faces` is the surface's normal · `up`. Cos² of the angle
 * from straight down, times the surface's own cosine, as a share of `LampField.beam`; nothing far below the lamp.
 */
export function lampPool(up: N, faces: N, tint: N): N {
  const d2: N = up.dot(up).toVar();
  const shape: N = max(up.y, 0).mul(max(up.y, 0)).div(d2).mul(max(faces, 0)).div(d2.sqrt()).mul(BEAM_SHAPE).div(d2.add(4));
  const here: N = smoothstep(float(14), float(20), up.y).oneMinus();
  return min(tint.mul(shape), vec3(1)).mul(here);
}

/** Tells the renderer what draws a `LampField` (once per renderer, before anything is compiled). */
export function registerLampField(renderer: Renderer) {
  const library = renderer.library as unknown as { getLightNodeClass(c: unknown): unknown; addLight(n: unknown, c: unknown): void };
  if (!library.getLightNodeClass(LampField)) library.addLight(LampFieldNode, LampField);
}
