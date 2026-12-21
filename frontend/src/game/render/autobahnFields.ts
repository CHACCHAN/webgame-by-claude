import * as THREE from 'three';
import type { Track } from '../track/Track';
import type { HeightGrid, TerrainData } from '../track/terrain';
import { clamp, lerp, noise2, smoothstep } from '../util/math';
import { cityWeight } from './vegetationPlanting';

// Each block shares an access direction. Split it lengthways into two or three
// holdings with grass headlands. Stagger the blocks so tracks end at a T.
function parcel(x: number, z: number) {
  const v = 0.96 * z - 0.28 * x, j = Math.floor(v / 312);
  const u = 0.96 * x + 0.28 * z + 139 * j, i = Math.floor(u / 336);
  const seed = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801);
  const across = (seed & 4) !== 0;
  const short = across ? 312 : 336, long = across ? 336 : 312;
  const a = across ? v - 312 * j : u - 336 * i;
  const b = across ? u - 336 * i : v - 312 * j;
  const first = 86 + ((seed >>> 8) & 63), last = short - 80 - ((seed >>> 16) & 31);
  const start = a < first ? 0 : a < last || (seed & 8) ? first : last;
  const end = a < first ? first : a < last && !(seed & 8) ? last : short;
  const crop = Math.imul(seed ^ start, 1103515245) >>> 0;
  return { crop, row: a - start, margin: Math.min(a - start, end - a, b, long - b) };
}

// Multipliers of the grass photo in linear light. Red and green distinguish
// the fresh leaves, ripening grain, cut stubble and strips of hay meadow.
const CROPS = [
  // red, green, contrast (+ crop, − hay), working width (m)
  [0.33, 0.58, 0.92, 24],
  [0.57, 0.69, 0.65, 18],
  [1.52, 0.94, 0.74, 21],
  [0.97, 0.57, 0.84, 18],
  [0.45, 0.51, -0.8, 18],
  [0.32, 0.46, -0.72, 24],
] as const;

/** The motorway alone uses this attribute instead of the old light-map UVs.
 * R/G = grass tint, B = signed strength biased to 0.5 (hay below, crop
 * above), A = distance across the crop in swaths.
 * 16 bits keep rows steady to within 6 mm even on the widest field. */
export function meadow(g: THREE.BufferGeometry) {
  const n = g.attributes.position.count;
  const a = new Uint16Array(n * 4);
  for (let i = 0; i < a.length; i += 4) {
    a[i] = 0.18 * 65535;
    a[i + 1] = 0.46 * 65535;
    a[i + 2] = 32768;
  }
  const field = new THREE.BufferAttribute(a, 4, true);
  g.deleteAttribute('uv1').setAttribute('field', field);
  return field;
}

interface Clearing { x: number; z: number; r: number }

/** One layout for the planted forest, the gaps in it and the ground seen through them. */
export function autobahnFields(track: Track, terrain: TerrainData, edge: number, outer: number, sites: Clearing[]) {
  // The road runs east throughout. Let the woods extend obliquely across
  // its forest sections, with separate clearings on either side.
  const woods = track.zoneRanges('forest').map(([a, b]) => [track.pos[a * 3], track.pos[b * 3]]);
  const canopy = (x: number, z: number) => {
    const back = Math.max(Math.abs(x + 330) - 4280, Math.abs(z + 620) - 1050);
    if (back > 540) return 1;
    const along = x + (z + 650) * 0.24 + 112 * noise2(x / 330, z / 350);
    let depth = -Infinity;
    for (const [a, b] of woods) depth = Math.max(depth, Math.min(along - a, b - along));
    const stand = noise2(x / 230 + 0.7, z / 186 - 0.24) + 0.37 * noise2(x / 61 - 4, z / 72);
    // Dense high woods on the plateau, more meadows as the road descends
    // towards the valley. Leave the hills behind the farmland wooded.
    const high = smoothstep(-250, -1800, x);
    return smoothstep(0.21, 0.44, stand + (0.26 + 0.19 * high) * smoothstep(-68, 110, depth) + smoothstep(0, 540, back));
  };
  // Index the ramp, bridge approaches, farmsteads and wind farm by easting.
  const columns = new Map<number, Clearing[]>();
  for (const s of sites) for (let i = Math.floor((s.x - s.r - 9) / 96); i <= (s.x + s.r + 9) / 96; i++) {
    if (!columns.has(i)) columns.set(i, []);
    columns.get(i)!.push(s);
  }
  const clear = (x: number, z: number, pad: number) =>
    !columns.get(Math.floor(x / 96))?.some(s => (x - s.x) ** 2 + (z - s.z) ** 2 < (s.r + pad) ** 2);

  const keep = (x: number, z: number) => {
    if (!clear(x, z, 1.5)) return false;
    const trees = canopy(x, z);
    if (trees > 0.42) return true;
    // Short, broken hedgerows along a few parcel boundaries.
    return parcel(x, z).margin < 3.5 && noise2(x / 94 + 3, z / 120) > 0.16;
  };

  // See over the hedges and the younger trees at a wood's margin.
  const views = (x: number, z: number) => {
    const trees = canopy(x, z);
    return trees > 0.91 ? Infinity : terrain.heightAt(x, z) + 5.5 + 16 * smoothstep(0.22, 0.91, trees);
  };

  const dress = (geo: THREE.BufferGeometry, grid: HeightGrid) => {
    const { position, normal, surf, color } = geo.attributes;
    const field = surf ? meadow(geo) : null;
    const rows = grid.roadDist ? field : null;
    const inset = terrain.near.cell;
    const formation = track.design.formation!;
    const middle = track.width[0] / 2 + 1.2 + (formation.left + formation.right) / 2;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      const d = grid.roadDist?.[i] ?? Infinity;
      // Both flat aprons are much wider than the asphalt. Measure gravel and
      // mown grass from the actual outside edges of the carriageways.
      const left = d < 100 && d - grid.edgeDist![i] > middle;
      const verge = d - (left ? -outer : edge);
      const forest = canopy(x, z) * smoothstep(5, 16, verge);
      if (surf && d < 100) surf.setX(i, clamp((verge + 2) / 34, 0, 1));
      if (surf && forest < 1) surf.setW(i, surf.getW(i) * forest);
      const open = forest < 0.42 && verge >= 12 && clear(x, z, 9)
        && (surf ? surf.getZ(i) : cityWeight(terrain.landform, x, z)) <= 0.1;
      if (!open && !rows) continue;
      const { crop, row, margin } = parcel(x, z);
      const [r, g, strength, width] = CROPS[(crop >>> 8) % CROPS.length];
      // Keep the phase on the unworked corner of a near triangle too.
      // Fading the strength towards zero must not bend the last rows.
      rows?.setW(i, row / (16 * width));
      if (!open) continue;
      // Leave steep banks to grass. Keep the cultivated rows back from the
      // tree line and the outside of the verge even on the coarse 8 m grid.
      const land = smoothstep(0.42, 0, forest) * smoothstep(12, 23, verge) * smoothstep(0.966, 0.993, normal.getY(i))
        * smoothstep(249, 255, position.getY(i));
      const weight = land * smoothstep(4, grid.cell + 2, margin);
      const red = lerp(0.36, r, weight), green = lerp(0.46, g, weight);
      if (field) {
        // The 8 m grid spans up to (0.96 + 0.28) * 8 m across a boundary.
        // Set back the first rows (strength 0.34) by at least that much.
        // Leave darker grass on the headland where the machines turn.
        const worked = land * smoothstep(inset, inset + width / 4, margin);
        const headland = land - worked;
        // Slightly different harvest dates even on adjoining plots.
        const dry = (crop >>> 24) / 255 - 0.5;
        const hay = strength < 0 ? 1 : 0;
        // The crest sheds water, the hollows stay green. Use the survey's
        // curvature only on open land, clear of the separately meshed ramp.
        const crest = (surf.getY(i) - 0.5) * (1 - weight);
        const redCrop = red + weight * (0.34 * r * dry + 0.08 * hay) - 0.09 * headland + 0.2 * crest;
        const greenCrop = green + weight * (0.12 * g * dry + 0.11 * hay) - 0.08 * headland + 0.11 * crest;
        field.setXYZ(i, redCrop / 2, greenCrop, 0.5 + 0.5 * strength * worked);
      } else {
        const t = land * 0.85;
        color.setXYZ(i, lerp(color.getX(i), 0.125 * red, t), lerp(color.getY(i), 0.16 * green, t), lerp(color.getZ(i), 0.018, t));
      }
    }
    return geo;
  };
  return { keep, views, dress };
}
