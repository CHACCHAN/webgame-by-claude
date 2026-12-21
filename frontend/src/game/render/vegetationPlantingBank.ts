import { Vector3, type Matrix4 } from 'three';
import type { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { clamp, rng, smoothstep } from '../util/math';
import type { Planted } from './vegetation';
import type { rootingPoint, vergeGrowth } from './vegetationPlanting';

/** Intersecting seams on the cut banks. Work in 3D so even a near-vertical
 * face has pockets of soil. The ground material follows these same seams
 * and breaks their edges up with the local stone and moss textures. */
export const BANK_SEAMS = [
  [0.042, 0.012, -0.027],
  [0.018, 0.072, 0.023],
] as const;

export function soilPocket(x: number, y: number, z: number) {
  let soil = 0;
  for (const [a, b, c] of BANK_SEAMS) {
    const t = a * x + b * y + c * z;
    soil += Math.abs(t - Math.floor(t) - 0.5);
  }
  return soil;
}

export interface AutobahnBanks {
  edge: number;
  /** Inner slip-road apron, in loft order (toe, crown, asphalt lip). */
  fill: Vector3[][];
  slip: { left: Vector3; r: Vector3; w: number }[];
  posts: { m: Matrix4 }[];
}

/** Short grass in the mown strip and on the exit banks. Append to the
 * existing stand after planting so the other plants keep their places. */
export function plantBankGrass(
  track: Track, terrain: Pick<TerrainData, 'near' | 'roadDistAt'>,
  { edge, fill, slip, posts }: AutobahnBanks, under: Planted[], species: number,
  root: typeof rootingPoint, growth: typeof vergeGrowth,
) {
  if (species < 0) return;
  const p = new Vector3();
  // Each strip has its own seed. Changing the cut leaves the straight alone.
  let r = rng(9923);
  const sow = (g: ReturnType<typeof rootingPoint>, small: number, mown = false) => {
    const { x, y, z, nx, nz, steep } = g;
    if (steep > 0.9) return;
    const vigour = growth(x, z);
    if (r() > 0.44 + 0.53 * vigour) return;
    const scale = (mown ? 0.63 : 0.73) + 0.25 * vigour + r() * 0.21;
    under.push({
      species, variant: Math.floor(r() * 8), x, y: y - scale * (0.04 + 0.04 * steep), z, nx, nz,
      scale, yaw: r() * Math.PI * 2, girth: 1.08 + 0.32 * r(), tint: 0.16 + 0.45 * vigour + 0.35 * r(),
      seed: r(), casts: false, small,
    });
  };

  // Clumps along the open starting straight, beyond the 3.6 m apron.
  // The rail, signs and gantry all stand inboard of that line.
  for (const [a, b] of track.zoneRanges('start')) {
    for (let s = Math.max(a, track.startS + 16); s < b - 2; s++) {
      const side = edge + 4.45 + 4.65 * r() ** 1.5;
      for (let k = 0; k < 3; k++) {
        const offset = side + (r() - 0.5) * 1.7;
        track.pointAt(s + r() * 1.5, offset, p);
        sow(root(terrain.near, p.x, p.z), 1.9, true);
      }
    }
  }

  // Plant on the visible part of the apron, split from this crown to
  // the next toe just as in loft. Take the actual face normal for the roots.
  r = rng(7751);
  const diagonal = new Vector3(), side = new Vector3(), n = new Vector3();
  const feet = posts.map(post => new Vector3().setFromMatrixPosition(post.m));
  const rimGroups = 4, slopeGroups = 14;
  // Prefer the existing crossed cards (24 m changeover) even from
  // the hard shoulder. Let the grass across a broad face stay visible
  // for longer so the bottom of the slope does not open up at speed.
  const smallness = (dist: number, width = 0) =>
    clamp(24 / (dist - 5.8), 1.3, 3.1 - 1.2 * smoothstep(9, 13, width));
  for (let i = 1; i < fill.length; i++) {
    const [foot, top] = fill[i - 1], [toe, crest] = fill[i];
    const width = Math.hypot(foot.x - top.x, foot.z - top.z);
    if (width < 4 || terrain.roadDistAt(foot.x, foot.z) > 39) continue;
    diagonal.subVectors(toe, top);
    // Stagger short groups down the slope. A few just below the rim
    // break the long straight outline where the slip climbs into view.
    for (let j = 0; j < rimGroups + slopeGroups; j++) {
      const rim = j < rimGroups;
      const along = ((j % 3) + r()) / 3;
      const down = rim ? 0.22 + 0.29 * r()
        : 0.52 + ((j - rimGroups + r()) / slopeGroups) ** 1.3 * Math.min(width - 0.52, 8);
      for (let k = 0; k < 3; k++) {
        const t = along + (r() - 0.5) * 0.45;
        const u = (down + (r() - 0.5) * (rim ? 0.5 : 1)) / width;
        if (t < 0 || t > 1 || u > 1 || u * width < 0.16) continue;
        side.subVectors(u > t ? foot : crest, top);
        n.crossVectors(side, diagonal).normalize();
        if (n.y < 0) n.negate();
        if (n.y === 0) continue;
        p.copy(top).addScaledVector(diagonal, Math.min(u, t)).addScaledVector(side, Math.abs(u - t));
        const { x, y, z } = p;
        const dist = terrain.roadDistAt(x, z);
        if (dist < edge + 3.9 || dist > 40 || root(terrain.near, x, z).y > y) continue;
        if (feet.some(q => (q.x - x) ** 2 + (q.z - z) ** 2 < 1.6 ** 2)) continue;
        sow({ x, y, z, nx: n.x, nz: n.z, steep: Math.hypot(n.x, n.z) / n.y }, smallness(dist, width));
      }
    }
  }

  // The far side is cut into the grid. Stay beyond the whole 5 m apron,
  // its posts and lamp bases. Stop when the ramp leaves the near view.
  r = rng(1259);
  for (const { left, r: right, w } of slip) {
    if (w < 4 || terrain.roadDistAt(left.x, left.z) > edge + 8) continue;
    for (let j = 0; j < 2; j++) {
      const offset = w + 6.15 + 2.55 * r(), along = r() * 2;
      for (let k = 0; k < 4; k++) {
        const a = along + (r() - 0.5) * 1.35;
        p.copy(left).addScaledVector(right, offset + r() - 0.5);
        const g = root(terrain.near, p.x + a * right.z, p.z - a * right.x);
        sow(g, smallness(terrain.roadDistAt(g.x, g.z)));
      }
    }
  }
}
