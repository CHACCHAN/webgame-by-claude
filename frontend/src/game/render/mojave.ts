import { Fn, If, abs, dFdx, dFdy, dot, float, fwidth, length, max, min, mix, normalize, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Track } from '../track/Track';
import { rng } from '../util/math';
import RANGES from './edwardsRanges.json';
import { layerTexture } from './surfaceTextures';
import { vnoise, type Float, type Vec2, type Vec3 } from './tslNoise';

/**
 * Edwards at arm's length and on its horizon, for quality ultra (`desertMaterial` and `pavementMaterial` with `fine`):
 * what makes a desert look hard and dry instead of soft and out of focus.
 *
 * **The ground** reads one tile of ours (tools/desert-ground.ts: r = cracked clay, g = stones on sand, b = the soil's
 * unevenness) at 3.8 m, 37 m and 260 m. The noises of before were faded by the longer side of a pixel's footprint, which
 * across a plain is a hundred times the shorter: everything beyond 15 m went soft. A texture is filtered along that
 * side by the card, so cracks and stones stay sharp across the view. Underfoot (a pixel under `NEAR_PIXEL`) the same
 * tile gives the surface's normal: a sun 9° up throws a light and a dark side on every stone.
 *
 * **The ranges** (`rangeRock`) take their ravines, spurs and beds from a worn-down copy of their own heights
 * (tools/edwards-ranges.ts): the mesh's cell is 48 m, the picture's 10 m. Outline and mesh are those of every quality.
 */
// (the clay of the lake breaks into plates a hand to a forearm wide)
const TILE = 3.8;
/** what the tile's channels are on the whole (printed by its tool): where it is averaged away the colour must not move */
const MEAN = { clay: 0.634, stone: 0.362, soil: 0.46 };
const NEAR_PIXEL = 0.07;
const F = (n: unknown) => n as Float;
const V2 = (n: unknown) => n as Vec2;
const V3 = (n: unknown) => n as Vec3;

/** a place turned by `turn` and measured in tiles of `size` m */
const turned = (at: Vec2, turn: number, size: number) => V2(vec2(
  at.x.mul(Math.cos(turn) / size).sub(at.y.mul(Math.sin(turn) / size)),
  at.x.mul(Math.sin(turn) / size).add(at.y.mul(Math.cos(turn) / size)),
));
const TURN = 0.41;

const over = vec3(1 / MEAN.clay, 1 / MEAN.stone, 1 / MEAN.soil);

/** the tile underfoot and at arm's length, each channel over its own mean */
export function desertTile(at: Vec2) {
  const tile = layerTexture('desert_ground');
  const uv = turned(at, TURN, TILE).toVar();
  return {
    uv,
    near: V3(texture(tile, uv).rgb.mul(over).toVar()),
    mid: V3(texture(tile, turned(at, 1.23, 37)).rgb.mul(over).toVar()),
    wide: V3(texture(tile, turned(at, 2.1, 260)).rgb.mul(over).toVar()),
  };
}
type Tile = ReturnType<typeof desertTile>;

/** how the ground leans under a pixel from the tile's heights (`lake` 1: the clay's plates, 0: the stones), in the world's x and z */
export function groundSlope(tile: Tile, lake: Float, pixel: Float) {
  const map = layerTexture('desert_ground'), along = V2(dFdx(tile.uv).toVar()), down = V2(dFdy(tile.uv).toVar());
  return V2(Fn(() => {
    const slope = vec2(0).toVar();
    If(pixel.lessThan(NEAR_PIXEL), () => {
      const d = 1.3 / 1024, metres = V2(vec2(0.006, 0.0095)), share = V2(vec2(lake, lake.oneMinus()).mul(metres));
      const height = (du: number, dv: number) => F(dot((texture(map, tile.uv.add(vec2(du, dv))) as unknown as { grad(x: Vec2, y: Vec2): Vec3 }).grad(along, down).xy, share));
      const here = height(0, 0);
      const s = vec2(height(d, 0).sub(here), height(0, d).sub(here)).div(d * TILE).toVar();
      const c = Math.cos(TURN), q = Math.sin(TURN);
      slope.assign(vec2(s.x.mul(c).add(s.y.mul(q)), s.y.mul(c).sub(s.x.mul(q))).mul(smoothstep(NEAR_PIXEL, NEAR_PIXEL * 0.25, pixel)));
    });
    return slope;
  })());
}

/**
 * The desert's floor: pale sand, and over the most of it the dark pavement of stones that the wind leaves when it has
 * carried the sand off, in patches with ragged edges. `graded` (0…1): scraped level beside the pavements, in rows along them (`a`, `b`).
 */
export function desertFloor(tile: Tile, big: { n1: Float; n2: Float; wash: Float }, graded: Float, a: Float, b: Float) {
  const { near, mid, wide } = tile;
  const patch = mid.z.mul(0.44).add(near.z.mul(0.2)).add(wide.z.mul(0.24)).add(big.n1.mul(0.3)).toVar();
  const swept = smoothstep(0.86, 1.1, patch).mul(big.wash.mul(0.7).add(0.3)).mul(graded.mul(0.55).oneMinus());
  const sand = V3(mix(vec3(0.365, 0.294, 0.2), vec3(0.462, 0.382, 0.27), smoothstep(0.55, 1.5, near.z.mul(0.35).add(mid.z.mul(0.65)))));
  const stones = V3(mix(vec3(0.248, 0.196, 0.142), vec3(0.292, 0.236, 0.174), big.n2));
  // (the grader's rows and the wheels that follow them: lines that run with the pavement)
  const rows = vnoise(vec2(b.mul(1.9), a.div(70)) as Vec2).sub(0.5).mul(0.2).add(vnoise(vec2(b.mul(0.37), a.div(210)) as Vec2).sub(0.5).mul(0.16)).mul(graded);
  return V3(mix(sand.mul(mix(float(1), near.y, 0.42)), stones.mul(near.y.mul(1.08).sub(0.08)), swept).mul(rows.add(1)));
}

/** wheels have gone over the lake ever since it was flown on: long bends of two tracks, laid out once for the course */
export function lakeTracks(track: Track) {
  const random = rng(95), out: { x: number; z: number; r: number; px: number; pz: number; half: number; long: number }[] = [];
  const from = track.zone.indexOf('lakebed'), to = track.count - 200;
  for (let k = 0; k < 9; k++) {
    const i = Math.round(from + ((to - from) * (k + 0.2 + 0.6 * random())) / 9), p = track.pointAt(i, (random() - 0.5) * 60);
    const side = random() < 0.5 ? -1 : 1, r = 260 + 1900 * random() ** 2, lean = track.headingAt(i) + side * (0.1 + 0.5 * random());
    out.push({ x: p.x + Math.cos(lean) * r * side, z: p.z - Math.sin(lean) * r * side, r, px: p.x, pz: p.z, half: 0.75 + 0.35 * random(), long: 260 + 420 * random() });
  }
  return out;
}

/** how much of a pixel lies in one of the wheels' tracks */
export function trackCover(at: Vec2, tracks: ReturnType<typeof lakeTracks>) {
  let all: Float = float(0);
  for (const t of tracks) {
    const off = F(abs(abs(length(at.sub(vec2(t.x, t.z))).sub(t.r)).sub(t.half)));
    const blur = F(max(0.05, fwidth(off).mul(0.75)));
    const line = smoothstep(blur.add(0.13), float(0.13).sub(blur), off).mul(min(1, float(0.3).div(blur)));
    all = F(max(all, line.mul(smoothstep(t.long, t.long * 0.6, length(at.sub(vec2(t.px, t.pz)))))));
  }
  return all;
}

/** the lake's clay: plates and cracks where no dust lies on them, the wide old fissures, and dust in thin sheets */
export function lakeClay(tile: Tile, big: { n1: Float; n2: Float }, wet: Float) {
  const { near, mid, wide } = tile;
  const bare = smoothstep(0.72, 1.16, mid.z.mul(0.6).add(big.n2.mul(0.5)).add(near.z.mul(0.12)));
  const base = V3(mix(vec3(0.455, 0.4, 0.312), vec3(0.555, 0.5, 0.405), big.n1.mul(1.1)));
  const sheets = wide.z.sub(1).mul(0.15).add(mid.z.sub(1).mul(0.1)).add(near.z.sub(1).mul(0.05));
  return V3(base.mul(mix(float(1), near.x, bare.mul(0.62).add(0.14))).mul(mix(float(1), mid.x, 0.15)).mul(mix(float(1), wide.x, 0.13)).mul(sheets.mul(wet.oneMinus()).add(1)));
}

/**
 * Sand blown over a pavement's edge: tongues some metres long, none where wheels run. `inside`: metres from the edge.
 * The tile is read there only: over a runway that fills the picture two reads that far along the view cost 0.3 ms.
 */
export function blownSand(at: Vec2, inside: Float, reach: number) {
  const map = layerTexture('desert_ground');
  return F(Fn(() => {
    const places = [turned(at, TURN, TILE), turned(at, 1.23, 37)].map((uv) => {
      const place = uv.toVar(), along = vec2(0, 0).toVar(), down = vec2(0, 0).toVar();
      along.assign(dFdx(place));
      down.assign(dFdy(place));
      return { place, along, down };
    });
    const sand = float(0).toVar(), from = float(inside).toVar();
    If(from.lessThan(reach + 0.12), () => {
      const [near, mid] = places.map(({ place, along, down }) =>
        F((texture(map, place) as unknown as { grad(x: unknown, y: unknown): Vec3 }).grad(along, down).z.mul(over.z)).toVar());
      const tongue = smoothstep(0.95, 1.6, mid).mul(reach).add(0.12);
      sand.assign(smoothstep(tongue, tongue.mul(0.25), from).mul(smoothstep(0.45, 0.95, near.mul(0.75).add(mid.mul(0.25)))));
    });
    return sand;
  })());
}
export const BLOWN = vec3(0.35, 0.275, 0.182);

/** the ranges' colour and normal, `foot`: 0 on the basin's floor */
export function rangeRock(at: Vec2, foot: Float, n1: Float) {
  const uv = vec2(at.x.sub(RANGES.x0).div(RANGES.w), float(1).sub(at.y.sub(RANGES.z0).div(RANGES.d)));
  const worn = V3(texture(layerTexture('desert_ranges'), uv).rgb.toVar());
  const slope = V2(worn.xy.mul(2).sub(255 / 254).mul(1.18).mul(foot));
  const normal = V3(normalize(vec3(slope.x, max(0.05, float(1).sub(dot(slope, slope))).sqrt(), slope.y)));
  const y = (positionWorld as unknown as Vec3).y;
  // (knobs and brush under the picture's own texel; the beds lie in it, a little tilted)
  const rough = V3(texture(layerTexture('desert_ground'), turned(at, 0.8, 610)).rgb.toVar());
  const fine = F(texture(layerTexture('desert_ground'), turned(at, 2.6, 215)).b);
  const beds = vnoise(vec2(y.div(23).add(n1.mul(3)), at.x.add(at.y).div(2600)) as Vec2);
  const steep = smoothstep(0.93, 0.8, normal.y);
  const t = worn.z.add(beds.sub(0.5).mul(0.24).mul(steep)).add(rough.z.sub(MEAN.soil).mul(0.3)).add(rough.y.sub(MEAN.stone).mul(0.5)).add(fine.sub(MEAN.soil).mul(0.42).mul(steep.mul(0.7).add(0.3))).clamp();
  const bare = V3(mix(vec3(0.098, 0.071, 0.054), mix(vec3(0.225, 0.158, 0.112), vec3(0.2, 0.168, 0.132), smoothstep(0.35, 0.65, n1)), smoothstep(0.02, 0.4, t)));
  return { normal, colour: V3(mix(bare, vec3(0.39, 0.312, 0.218), smoothstep(0.34, 0.92, t))) };
}
