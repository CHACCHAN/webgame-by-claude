import * as THREE from 'three';
import { cloudLayer } from './clouds';
import { photoLight, photographed } from './skyPhoto';
import { setAirLight, throughAir } from './atmosphere';
import { Fn, If, cameraPosition, clamp, dot, exp, float, floor, fract, fwidth, length, luminance, max, mix, normalize, pow, renderGroup, sin, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl';
import { renderTable } from './renderTable';
import { fbm, hash3 } from './tslNoise';
import type { CityDef } from '../track/landforms';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The sky: one function of the direction (`skyRadiance`) for the dome (`Environment.skyMaterial`, with every
 * detail), the reflection environment (the dome drawn into the PMREM) and the cars' glass (`carSurface.ts`, the
 * broad light only), on ONE set of uniforms for the page's life (`SKY`): what the glass mirrors is the dome as drawn.
 * The time of day sets them (`setSky`, from the preset and the course), the camera's place each frame (`aimSky`: the
 * towns' glow stands over the towns, wherever the road has gone).
 *
 * What a sky of these hours has, and this one draws (12-16; the critics of 12-15 against photographs):
 *  - By night a sky lit by the moon is a little brighter and bluer towards the horizon than overhead, never red: a
 *    town's light on the air is a low, pale, dull warm dome over that town only (`towns`: per town, as wide as the
 *    town is seen plus a little, as high as the air it lights is seen from here), and nothing elsewhere. Stars from
 *    a power law (few bright, many faint), lost in that glow, near the moon and low in the haze; the moon is up on
 *    every night course, so no milky way (the band's noise stood as vertical curtains on every course, too).
 *    Thin clouds take the moon's light and the towns' from below; they have no light of their own.
 *  - In rain the cloud is closed down to the horizon: no moon, no glow where it stands, no stars, no clear band
 *    under the deck. The deck is lit from below where a town is, and is nearly black with a little grey elsewhere;
 *    it is seen through the rain under it, as fogged as land at the same distance (`deckUp`, `throughAir`), so
 *    towards the horizon it is the murk the far ridges fade into. A town's light on the air lies in front of the
 *    deck: the sky over a town brightens down to its horizon.
 *  - At dawn the sky changes with the bearing as much as with the height: warm and bright towards the sun (most of
 *    it the glare round the sun, `aureole`), a cooler blue opposite with the pink of the band above the earth's
 *    shadow while the sun is low (`belt`, gone by 14 degrees up), the zenith between.
 *  - The sun and the moon are discs of their real size (0.53 degrees across) times `SKY_LOOK.disc`, the owner's
 *    choice (docs/QUALITY_PLAN.md §6); the sun's glare is drawn as glare round a small blown-out disc, not as a
 *    bigger disc.
 */

/** the sun's and the moon's angular radius (rad): 0.53 degrees across */
export const REAL_DISC = ((0.53 / 2) * Math.PI) / 180;

/**
 * What is the owner's to choose, live for a probe (`game.sky`): `disc`, the size of the sun's and the moon's discs as
 * a multiple of the real one (1 = real; 2.5 between; 6.5 the size they had up to v3.4.1). 2.5 is the owner's choice
 * (12-16, from a strip at 1 / 2.5 / 6.5): the chase camera sees 60 degrees from top to bottom, so a real moon is 9 px of a 1080-line screen and
 * reads as a bright star; at 2.5 it is the share of the frame a photograph with a normal lens (27 degrees) gives it.
 */
export const SKY_LOOK = { disc: 2.5 };

/** towns whose glow the sky shows (the landform with the most has five) */
const TOWNS = 5;
/** how much wider than the town itself its glow stands (rad) */
const TOWN_SPREAD = 0.1;
/**
 * a town of this radius (m) or more lights the air up to the preset's `glowHeight`; a smaller one lower, in proportion
 * (the light on the air over a lit patch falls off at a height of about the patch's size: a village's glow at the
 * preset's full height stood as a column over the ridge at Kirifuri)
 */
const TOWN_FULL = 1000;
/** the cloud base over a town, above the town (m): what its light shows on, when there is cloud */
const DECK_HEIGHT = 600;

const towns = Array.from({ length: TOWNS }, () => new THREE.Vector4(1, 0, 1, 0));
const townsUp = Array.from({ length: TOWNS }, () => new THREE.Vector4(1, 0, 1, 0));
const townsDeck = Array.from({ length: TOWNS }, () => new THREE.Vector4(0, 0, 1, 0));

/** the sky's uniforms: one set, for every material that draws or mirrors the sky */
export const SKY = {
  zenith: uniform(new THREE.Color(0, 0, 0)),
  /** the horizon towards the sun (all round when no sun is up) */
  horizon: uniform(new THREE.Color(0, 0, 0)),
  /** the horizon opposite the sun */
  horizonAway: uniform(new THREE.Color(0, 0, 0)),
  /** height (0 … 1, the direction's y) to the power of this: how fast the horizon's colour gives way to the zenith's */
  curve: uniform(0.42),
  /** the band above the earth's shadow opposite a low sun: colour × strength */
  belt: uniform(new THREE.Color(0, 0, 0)),
  /** towards the sun or the moon, and its glare's colour × strength (0 under closed cloud) */
  keyDir: uniform(new THREE.Vector3(0, 1, 0)),
  glare: uniform(new THREE.Color(0, 0, 0)),
  /** two directions across the disc (the moon's maria are drawn in them) */
  discU: uniform(new THREE.Vector3(1, 0, 0)),
  discV: uniform(new THREE.Vector3(0, 0, 1)),
  /** the disc's angular radius (rad), its colour × brightness (0: not seen), 1 for the sun, 0 for the moon */
  discR: uniform(REAL_DISC),
  disc: uniform(new THREE.Color(0, 0, 0)),
  isSun: uniform(0),
  /**
   * The towns' light: its colour × strength. In the air per town (direction x, z, 1 / (1 - cos of its half width),
   * peak) and (1 / its height, the depth it starts at, the cloud base's height over the eye); on the cloud base per
   * town (x, z from the eye in metres, the town's radius, peak), fading over `reach` metres of air; `deck`: the cloud
   * base's light over a town against the air's at that town's horizon (live for a probe: `game.skyUniforms.deck`).
   * (`glow` and `overcast` are the renderer's: every material's haze reads them (`townsInRain`), also the plain ones three.js leaves at rest)
   */
  glow: uniform(new THREE.Color(0, 0, 0)).setGroup(renderGroup),
  towns: renderTable(towns),
  townsUp: renderTable(townsUp),
  townsDeck: renderTable(townsDeck),
  reach: uniform(20000),
  deck: uniform(0.5),
  /** 1: the horizon's colours are a photographed sky's (`photoAir`) */
  airy: uniform(0),
  /** the clouds: how much of the sky (0 … 1), how closed (0 wisps … 1 a closed deck), their own colour, the key's light on them */
  clouds: uniform(0),
  cloudOrigin: uniform(new THREE.Vector2()),
  overcast: uniform(0).setGroup(renderGroup),
  /** Base of the closed deck over the eye (m). */
  deckUp: uniform(DECK_HEIGHT),
  cloudColor: uniform(new THREE.Color(0, 0, 0)),
  cloudLit: uniform(new THREE.Color(0, 0, 0)),
  stars: uniform(0),
  time: uniform(0),
  /** below the horizon: distant land in the haze */
  ground: uniform(new THREE.Color(0, 0, 0)),
};

/** what a time of day gives the sky (`Environment.Preset` has these, and more) */
export interface SkyPreset {
  zenith: string;
  horizon: string;
  horizonAway?: string;
  skyCurve?: number;
  belt?: string;
  glow: string;
  cityGlow: number;
  /** how high (m) the air a town lights is seen to reach: its glow's height over the town */
  glowHeight: number;
  /** distance (m) over which a town's glow fades in the air between (the haze, the rain) */
  glowReach: number;
  fog: string;
  fogDensity: number;
  keyColor: string;
  keyDir: THREE.Vector3;
  stars: number;
  clouds: number;
  cloudColor: string;
  disc: number;
  overcast: number;
}

interface Town { x: number; y: number; z: number; rx: number; rz: number; angle: number; share: number; radius: number }
let townList: Town[] = [];
let townLook = { strength: 0, height: 800, reach: 20000 };

const _white = new THREE.Color(1, 1, 1), _u = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const deg = Math.PI / 180;

/**
 * The time of day's sky for the course: `heightAt` gives the towns their ground. `sun`: the key is the sun (dawn), else
 * the moon.
 */
export function setSky(p: SkyPreset, sun: boolean, cities: readonly CityDef[], landGlow: number, heightAt: (x: number, z: number) => number) {
  SKY.zenith.value.set(p.zenith);
  SKY.horizon.value.set(p.horizon);
  SKY.horizonAway.value.set(p.horizonAway ?? p.horizon);
  SKY.curve.value = p.skyCurve ?? 0.42;
  SKY.keyDir.value.copy(p.keyDir).normalize();
  const clear = 1 - p.overcast;
  // (the band above the earth's shadow is the sun's own colour scattered back low: strongest with the sun on the
  // horizon, gone by 14 degrees up)
  const up = Math.asin(THREE.MathUtils.clamp(p.keyDir.y, -1, 1));
  SKY.belt.value.set(p.belt ?? '#000000').multiplyScalar(sun ? (1 - THREE.MathUtils.smoothstep(up, 2 * deg, 14 * deg)) * clear : 0);
  // the glare round the sun, whiter than its light on the land (the moon's: its light, scattered faintly)
  SKY.glare.value.set(p.keyColor);
  if (sun) SKY.glare.value.lerp(_white, 0.45);
  SKY.glare.value.multiplyScalar((sun ? 1 : 0.02) * clear * p.disc);
  SKY.isSun.value = sun ? 1 : 0;
  SKY.disc.value.set(sun ? '#fff1dc' : '#fff8ee').multiplyScalar((sun ? 40 : 2.6) * p.disc * clear);
  _u.crossVectors(SKY.keyDir.value, _up);
  if (_u.lengthSq() < 1e-6) _u.set(1, 0, 0);
  SKY.discU.value.copy(_u.normalize());
  SKY.discV.value.crossVectors(SKY.discU.value, SKY.keyDir.value).normalize();
  SKY.glow.value.set(p.glow);
  SKY.clouds.value = p.clouds;
  SKY.overcast.value = p.overcast;
  SKY.cloudColor.value.set(p.cloudColor);
  // (moonlight on a thin cloud: the moon's colour, as faint as the moon's light on the land is to the eye)
  SKY.cloudLit.value.set(p.keyColor).multiplyScalar((sun ? 0.5 : 0.035) * clear * p.disc);
  SKY.stars.value = p.stars;
  SKY.ground.value.set(p.fog);
  // the towns: each by its share of the lights (`density`), the brightest the landform's own strength
  const most = Math.max(1e-6, ...cities.map((c) => c.density));
  townList = cities.slice(0, TOWNS).map((c) => ({
    x: c.x, y: heightAt(c.x, c.z), z: c.z, rx: c.rx, rz: c.rz, angle: c.angle, share: c.density / most, radius: Math.sqrt(c.rx * c.rz),
  }));
  townLook = { strength: p.cityGlow * landGlow, height: p.glowHeight, reach: p.glowReach };
  SKY.reach.value = p.glowReach;
}

/** The air at the horizon and the haze over the land in the light of the photographed sky (null: the preset's own). After `setSky` and `setAtmosphere`. */
export function photoAir(air: { away: readonly [number, number, number]; toward: readonly [number, number, number] } | null | undefined) {
  SKY.airy.value = air ? 1 : 0;
  if (!air) return;
  SKY.horizonAway.value.setRGB(...air.away);
  SKY.horizon.value.setRGB(...air.toward);
  SKY.ground.value.lerpColors(SKY.horizonAway.value, SKY.horizon.value, 0.4);
  setAirLight(SKY.horizonAway.value, SKY.horizon.value);
}

/**
 * Per frame, from where the camera is (`eye`): each town's glow stands over that town, as wide as the town is seen
 * from here (plus `TOWN_SPREAD`) and as high as the air above it (`glowHeight`, less over a small town: `TOWN_FULL`)
 * is seen from here; it begins where the town lies under the horizon, and fades with the distance (`glowReach`). Also
 * the disc's size (`SKY_LOOK`) and the clock (the stars' twinkle, the clouds' drift).
 */
export function aimSky(eye: THREE.Vector3, time?: number) {
  if (time !== undefined) SKY.time.value = time;
  SKY.discR.value = REAL_DISC * Math.max(0.05, SKY_LOOK.disc);
  // (the closed deck's base: `DECK_HEIGHT` over the lowest town, or over the sea without towns; at least 150 m over the eye)
  const base = townList.length ? Math.min(...townList.map((t) => t.y)) : 0;
  SKY.deckUp.value = Math.max(base + DECK_HEIGHT - eye.y, 150);
  for (let i = 0; i < TOWNS; i++) {
    const t = townList[i];
    if (!t || townLook.strength <= 0) {
      towns[i].set(1, 0, 1, 0);
      townsUp[i].set(1, 0, 1, 0);
      townsDeck[i].set(0, 0, 1, 0);
      continue;
    }
    const dx = t.x - eye.x, dz = t.z - eye.z;
    const d = Math.max(Math.hypot(dx, dz), 1);
    // the town's half width across the line of sight (its ellipse, turned by its street grid's angle)
    const ux = -dz / d, uz = dx / d;
    const ca = Math.cos(t.angle), sa = Math.sin(t.angle);
    const half = Math.hypot(t.rx * (ux * ca + uz * sa), t.rz * (-ux * sa + uz * ca));
    const wide = Math.min(Math.atan2(half, d) + TOWN_SPREAD, 3);
    towns[i].set(dx / d, dz / d, 1 / (1 - Math.cos(wide)), townLook.strength * t.share * Math.exp(-d / townLook.reach));
    // seen from above the town, its air begins under the horizon
    const height = townLook.height * Math.min(1, t.radius / TOWN_FULL);
    townsUp[i].set(d / height, Math.max(eye.y - t.y, 0) / d, Math.max(t.y + DECK_HEIGHT - eye.y, 150), 0);
    // the cloud base over it: a patch of the town's size, wherever the eye sees it from, as bright as a lit disc of
    // that size lights a ceiling `DECK_HEIGHT` over its middle (a village's light spreads thin before it gets there)
    const r2 = t.radius * t.radius;
    townsDeck[i].set(dx, dz, t.radius, townLook.strength * t.share * (r2 / (r2 + DECK_HEIGHT * DECK_HEIGHT)));
  }
}

/** the luminance of the towns' light in the air in the direction `flat` (horizontal) at height `h`: a low dome over each */
function townGlow(flat: N, h: N): N {
  let sum: N = float(0);
  for (let i = 0; i < TOWNS; i++) {
    const a: N = (SKY.towns as N).element(i), b: N = (SKY.townsUp as N).element(i);
    const across: N = exp(float(1).sub(dot(flat, vec3(a.x, 0, a.y))).mul(a.z).negate());
    const up: N = exp(max(h.add(b.y), 0).mul(b.x).negate());
    sum = sum.add(a.w.mul(across).mul(up));
  }
  return sum;
}

/**
 * The towns' light in the rain in the direction `d`, `share` of it: nothing in other weather (then the haze over the land is clear of it, and
 * only the sky has it) and not worked out where the share is 0 (all that is near).
 */
export function townsInRain(d: N, share: N): N {
  return Fn(() => {
    const lit: N = vec3(0).toVar();
    const much: N = SKY.overcast.mul(share).toVar();
    If(much.greaterThan(0), () => {
      const way: N = vec3(d).toVar();
      lit.assign(SKY.glow.mul(townGlow(normalize(vec3(way.x, 0, way.z).add(vec3(1e-5, 0, 0))), way.y)).mul(smoothstep(-0.58, -0.02, way.y)).mul(much));
    });
    return lit;
  })();
}

/**
 * The luminance of the towns' light on the cloud base in the direction `d`: where the ray meets the base over each
 * town (`townsUp.z` over the eye), full over the town and falling off beyond its edge as a lamp's light does on a
 * ceiling `DECK_HEIGHT` up, dimmed by the air on the way (`reach`). (Up to 12-16 the deck took the air's dome
 * stretched upwards: a narrow pillar of light over each town, in rain on every course; a first patch that fell off as
 * 1 / distance² from the town's middle lit the whole deck over a town 2 km away.)
 */
function townDeck(d: N): N {
  const rise: N = max(d.y, 0.02);
  const h2 = float(DECK_HEIGHT * DECK_HEIGHT);
  let sum: N = float(0);
  for (let i = 0; i < TOWNS; i++) {
    const a: N = (SKY.townsDeck as N).element(i), b: N = (SKY.townsUp as N).element(i);
    const far: N = b.z.div(rise);
    const beyond: N = max(length(d.xz.mul(far).sub(a.xy)).sub(a.z), 0);
    const fall: N = h2.div(h2.add(beyond.mul(beyond)));
    sum = sum.add(a.w.mul(fall.mul(fall)).mul(exp(far.div(SKY.reach).negate())));
  }
  return sum;
}

/** the clear sky `col` in the direction `d` with the drawn clouds over it (`kd`, `off`: how near the sun or the moon that is, as a cosine and as a distance) */
function clouded(d: N, col: N, kd: N, off: N, detail: number): N {
  const h: N = d.y, key: N = SKY.keyDir;
  const lit: N = SKY.cloudLit.mul(pow(kd, 4).mul(1.5).add(0.5));
  // (a town lights the cloud over it from below)
  const fromBelow: N = SKY.glow.mul(townDeck(d)).mul(SKY.deck);
  // (wisps under a clear sky thin out towards the horizon; a closed deck comes down to it)
  const low: N = mix(smoothstep(0, 0.18, h), 1, SKY.overcast);
  // (A closed deck is seen through the rain under it: the base `deckUp` over the eye is as far off along the ray as
  // land at that distance, through the same air. Overhead it is the deck; towards the horizon it is
  // the fog's colour, as the far land under it is. Up to 12-16 the deck was drawn unfogged down to the horizon: a
  // grey lid over the blue fogged ridges, and the town's patch on it ended in a hard edge a few degrees up.)
  const far: N = SKY.deckUp.div(max(h, 0.002));
  const through: N = mix(1, throughAir(far, cameraPosition.y.add(SKY.deckUp.mul(0.5))), SKY.overcast);
  if (detail < 0) {
    const cover: N = SKY.clouds.mul(SKY.overcast.mul(0.6).add(0.3));
    const deck: N = SKY.cloudColor.mul(0.75).add(lit.mul(0.5)).add(fromBelow);
    return mix(col, mix(SKY.ground, deck, through), cover.mul(low));
  }
  // Project the moving layers on a gently curved deck. The soft horizon limit keeps its
  // finite thickness at grazing incidence. The higher, sheared layer catches light at dawn.
  const dir = d.xz.div(max(h, 0).add(0.115));
  const wind = vec2(SKY.time.mul(0.00034), SKY.time.mul(-0.00017));
  const { density, exposed, top, veil: cirrus } =
    cloudLayer(dir.mul(0.154).add(wind).add(SKY.cloudOrigin), key.xz, SKY.time);
  const cover = smoothstep(0.462, 0.63, density);
  const closed = SKY.overcast;
  const veil = smoothstep(0.51, 0.73, density.add(top.mul(0.05)));
  const alpha = mix(cover.mul(1.25).add(veil.mul(0.33)).mul(SKY.clouds), 1, closed);
  const shade = mix(top.mul(-0.47).add(0.91), density.mul(1.3).add(0.35), closed);
  // Sunlit edges are amber at low sun, most strongly on the sunward side. The underside
  // of a rain deck takes light only from below. Keep the thin cloud round the disc translucent.
  const light = lit.mul(exposed.mul(1.55).add(0.05)).mul(mix(vec3(1), vec3(1.2, 0.85, 0.66), SKY.isSun));
  const deck = SKY.cloudColor.add(fromBelow).mul(shade).add(light);
  const behind = mix(1, smoothstep(0.018, 0.17, off).mul(0.59).add(0.41), SKY.isSun);
  const thin = smoothstep(0.475, 0.7, cirrus).mul(0.34);
  const high = mix(col, SKY.cloudColor.add(lit), thin.mul(SKY.isSun).mul(low));
  return mix(high, mix(SKY.ground, deck, through), alpha.mul(low).mul(behind));
}

/**
 * How much of the light in the air before a thing `distance` metres off is that of the horizon behind it (the towns' glow with it), not the air's own.
 * In rain the thick air shines nearer by; it does so before the land and the sea alike, or the shore is a straight cut between a dark and a lit fog.
 */
export const farShare = (distance: N): N => mix(smoothstep(1350, 6150, distance), smoothstep(900, 3200, distance), SKY.overcast);

/**
 * The sky's light in world direction d. The dome gets the disc, stars and clouds
 * at the selected level of detail. Mirror images use mean cloud cover.
 */
export function skyRadiance(d: N, view: number | 'mirror' | 'sea'): N {
  const detail = typeof view === 'number' ? view : -1;
  const h: N = d.y;
  const flat: N = normalize(vec3(d.x, 0, d.z).add(vec3(1e-5, 0, 0))).toVar();
  const key: N = SKY.keyDir;
  const keyFlat: N = normalize(vec3(key.x, 0, key.z).add(vec3(1e-5, 0, 0)));
  // ---- the clear sky: by height, and at the horizon by the bearing from the sun
  const toward: N = dot(flat, keyFlat).toVar();
  // (under a photographed sky as its own air is, and as the haze over the land is: `airLight`)
  const horizon: N = mix(SKY.horizonAway, SKY.horizon, mix(smoothstep(-0.6, 1, toward), toward.max(0).pow2(), SKY.airy));
  const col: N = mix(horizon, SKY.zenith, pow(clamp(h, 0, 1), SKY.curve)).toVar();
  col.assign(mix(horizon.mul(0.55), col, smoothstep(-0.25, 0, h)));
  // the band above the earth's shadow, opposite a low sun
  const bh: N = h.sub(0.07).div(0.06);
  col.addAssign(SKY.belt.mul(exp(bh.mul(bh).negate())).mul(smoothstep(-1, 0, toward).oneMinus()));
  // ---- the glare round the sun or the moon: broad in the haze, and as the solar aureole falls (as 1 / angle²) near it
  const kd: N = max(dot(d, key), 0).toVar();
  const off: N = length(d.sub(key)).toVar();
  const core = float(0.03);
  const glare: N = pow(kd, 6).mul(0.3).add(pow(kd, 48).mul(0.6)).add(core.mul(core).div(off.mul(off).add(core.mul(core))).mul(1.4));
  col.addAssign(SKY.glare.mul(glare));
  // ---- the towns' light on the air (added after the clouds: it is in front of them)
  // (In rain the drops under the horizon are lit as well: the glow goes down over the sea and fades there. Ending at the
  // horizon as in clear air, it stood as an orange band on a blue sea.)
  const under: N = mix(0, -0.42, SKY.overcast).toVar();
  const towns: N = townGlow(flat, h).mul(smoothstep(under.sub(0.16), -0.02, h)).toVar();
  // Looking down from the pass, the far edge of the sea is several degrees
  // below horizontal. The eye-to-water path passes through the same lit air
  // as the dome. Use exactly the dome's below-horizon limit on both sides of
  // that edge. A closed cloud deck is fully fogged at this angle.
  const horizonAir: N = max(smoothstep(-0.18, -0.006, h), SKY.overcast);
  if (view === 'sea') return mix(SKY.ground, mix(col, SKY.ground, SKY.overcast).add(SKY.glow.mul(towns)), horizonAir);
  const above: N = step(0, h);
  let orb: N = float(0);
  const stars: N = vec3(0).toVar();
  if (detail >= 0) {
    // ---- the disc: its size from `discR`, its edge one pixel wide
    const edge: N = max(fwidth(off), 1e-5);
    const disc: N = smoothstep(SKY.discR.sub(edge.mul(0.5)), SKY.discR.add(edge.mul(0.5)), off).oneMinus().mul(above).toVar();
    orb = disc;
    If(disc.greaterThan(0), () => {
      // the moon's maria, in the disc's own frame (they keep their place on it whatever its size)
      const q: N = vec2(dot(d.sub(key), SKY.discU), dot(d.sub(key), SKY.discV)).div(SKY.discR);
      const maria: N = smoothstep(0.42, 0.62, fbm(q.mul(1.3).add(vec2(3.1, 1.7)), 3, 2.1)).mul(0.32).mul(float(1).sub(SKY.isSun));
      col.assign(mix(col, SKY.disc.mul(float(1).sub(maria)), disc));
    });
    // ---- stars: one in ~70 cells of a lattice on the dome, brightness from a power law; a star shows by how much it
    // stands above the sky around it (the towns' glow and the moon's put out all but the brightest), less low in the haze
    const sp: N = d.mul(200);
    const px: N = length(fwidth(sp));
    const cell: N = floor(sp);
    const r: N = hash3(cell);
    const bright: N = pow(hash3(cell.add(17.31)), 6).mul(step(0.986, r));
    const sky: N = luminance(col.add(SKY.glow.mul(towns)));
    const seen: N = max(bright.sub(sky.mul(9)).sub(0.05), 0).mul(smoothstep(0.02, 0.3, h));
    const dotR: N = max(px.mul(0.7), 0.16);
    const star: N = smoothstep(dotR, dotR.mul(0.25), length(fract(sp).sub(0.5)));
    const tw: N = sin(SKY.time.mul(r.mul(5).add(2)).add(r.mul(90))).mul(float(0.12).mul(float(1).sub(smoothstep(0.05, 0.4, h)))).add(1);
    stars.assign(vec3(r.mul(60).fract().mul(0.25).add(0.75), 0.88, 1).mul(seen).mul(star).mul(tw).mul(2.2).mul(SKY.stars).mul(above));
    col.addAssign(stars);
  }
  // ---- clouds: their own colour, the key's light on them (bright near it), and the towns' from below
  if (detail >= 2) {
    // A photograph of a dawn or a night where there is one (`skyPhoto.ts`). The haze at the horizon stays the drawn sky's, which
    // the far land fades into; the glare close to the sun or the moon and the disc lie over the picture's own.
    If(photographed.greaterThan(0), () => {
      const near: N = core.mul(core).div(off.mul(off).add(core.mul(core))).mul(0.9).add(pow(kd, 48).mul(0.15));
      const photo: N = photoLight(d, key).toVar();
      // (the towns' light on the clouds: as the air's over them. The closed deck's patch lay under these clouds as a disc)
      const all: N = photo.rgb.add(SKY.glare.mul(near)).add(stars.mul(photo.w.oneMinus())).add(SKY.glow.mul(towns).mul(photo.w));
      col.assign(mix(col, all, smoothstep(0.0, mix(0.2, 0.12, SKY.isSun), h).mul(orb.oneMinus())));
    }).Else(() => {
      col.assign(clouded(d, col, kd, off, detail));
    });
  } else col.assign(clouded(d, col, kd, off, detail));
  // ---- the towns' light on the air between the eye and the clouds: brightest towards the horizon over a town, under
  // a deck as under a clear sky (up to 12-16 the deck was laid over it: in rain a dark band stood over the town's
  // horizon, under a lit ceiling)
  col.addAssign(SKY.glow.mul(towns));
  // ---- below the horizon the dome stands in for distant, hazy land (past the edge of the terrain)
  col.assign(mix(SKY.ground, col, horizonAir));
  return col;
}
