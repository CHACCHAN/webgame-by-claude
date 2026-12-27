import { BufferAttribute, type BufferGeometry } from 'three';
import { noise2, rng, smoothstep } from '../util/math';
import type { Side } from '../track/roadGeometry';
import type { Track } from '../track/Track';

/**
 * Water from the hillside (quality ultra). A pass is cut into the mountain, and here and there the mountain drains onto it:
 * under a wall or a bank the asphalt stays damp for days, a dark tongue out into the lane, and what runs off keeps to the
 * edge down the grade until the next drain. The road's vertices carry how far it reaches (m from the edge; 0: dry), as the
 * third number of their `road` attribute; `roadMaterial.ts` tears its rim and darkens it.
 */

export interface Seep {
  /** m along the course: its middle */
  s: number;
  /** +1: the right edge */
  side: 1 | -1;
  /** m along the edge, half of it */
  half: number;
  /** m into the road at its middle */
  reach: number;
  /** m that the edge below it stays damp */
  runs: number;
}

/** where the hill drains: on its side of the road only, never on a bridge or in a rock shed */
export function seeps(track: Track, sides: { left: Side; right: Side }): Seep[] {
  const r = rng(6151), list: Seep[] = [];
  for (const [side, { valley }] of [[1, sides.right], [-1, sides.left]] as const) {
    for (let s = track.startS + 30 + r() * 60; s < track.finishS - 20; s += 60 + 170 * r()) {
      const i = Math.round(s), half = 2.5 + 5.5 * r(), reach = 0.7 + 2.3 * r() ** 1.6, runs = 8 + 22 * r();
      const open = [-9, 0, 9].some((d) => valley[i + d] !== 0 || track.zone[i + d] === 'bridge' || track.zone[i + d] === 'rockshed');
      if (!open) list.push({ s, side, half, reach, runs });
    }
  }
  return list;
}

/** m the damp reaches into the road from its edge on `side` at `s` */
export function dampAt(list: readonly Seep[], track: Track, s: number, side: number): number {
  let most = 0;
  for (const p of list) {
    if (p.side !== side) continue;
    const d = s - p.s;
    if (Math.abs(d) > p.half + p.runs) continue;
    most = Math.max(most, p.reach * smoothstep(p.half, p.half * 0.2, Math.abs(d)));
    // (downhill along the edge it goes on as a narrow strip)
    const i = Math.min(Math.max(Math.round(p.s), 4), track.count - 5), down = track.pos[(i + 4) * 3 + 1] < track.pos[(i - 4) * 3 + 1] ? 1 : -1;
    const along = d * down;
    if (along > 0) most = Math.max(most, 0.42 * smoothstep(p.half + p.runs, p.half, along) * (0.7 + 0.6 * noise2(s / 3.1, p.s)));
  }
  return most;
}

/** the road's vertices with their fourth number */
export function dampen(geometry: BufferGeometry, track: Track, sides: { left: Side; right: Side }) {
  const road = geometry.getAttribute('road'), uv = geometry.getAttribute('uv'), list = seeps(track, sides);
  const out = new Float32Array(road.count * 4);
  let at = -1, left = 0, right = 0;
  for (let i = 0; i < road.count; i++) {
    const s = uv.getY(i), lat = road.getX(i);
    if (s !== at) at = s, left = dampAt(list, track, s, -1), right = dampAt(list, track, s, 1);
    out.set([lat, road.getY(i), road.getZ(i), Math.abs(lat) < 0.01 ? 0 : lat > 0 ? right : left], i * 4);
  }
  geometry.setAttribute('road', new BufferAttribute(out, 4));
  return geometry;
}
