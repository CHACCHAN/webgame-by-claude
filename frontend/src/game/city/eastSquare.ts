// The forecourt and the opening inside the walls of the covered stair
// before 新宿駅. Work in metres from the station, across and outwards.
import { KIND, TILE } from './format';
import { small, type Buffers } from './mesh';
import { MARK, type Layer } from './paving';
import { placeOf, STATIONS } from './stations';

export const EAST = STATIONS.find((s) => s.name === 'east')!;

/** Dark paving with a lattice of pale stone. The grid continues over
 * the tile edge and the boundary between the survey's two hard surfaces.
 * Lay each strip on the actual slope and leave the road and planting
 * uncovered. The layer belongs to the picture, never the contact mesh. */
export function eastPaving(layer: Layer, [x, z]: readonly [number, number]) {
  if (x > EAST.x + 19 || x + TILE < EAST.x - 19 || z > EAST.z + 2 || z + TILE < EAST.z - 39) return;
  const pitch = 3.6, half = 0.15, left = -17.65, right = left + 8 * pitch, end = 38.35;
  const mask = (1 << KIND.tarred) | (1 << KIND.tiled), angle = Math.atan2(EAST.dz, EAST.dx);
  const p = (u: number, v: number) => {
    const [a, b] = placeOf(EAST, u, v);
    return [(a - x) * 100, (b - z) * 100];
  };
  const lay = (u: number, v: number, w: number, h: number, pale: boolean) => {
    // Styles 4 and 0 in the existing forecourt palette (2 and 0
    // in the plain material). Both directions of the inlay match.
    const uv = [angle, 0, 0, (pale ? 0.5 : 4.5) / 8, 0, 0];
    layer.lay([...p(u, v), ...p(w, v), ...p(w, h), ...p(u, h)], uv, mask, MARK.none, 0, pale ? 0.44 : 0.18, KIND.tiled);
  };
  lay(left - half, 0, right + half, end, false);
  for (let i = 0; i <= 8; i++) {
    const u = left + i * pitch;
    lay(u - half, 0, u + half, end, true);
  }
  for (let v = 2.2; v < end; v += pitch) lay(left - half, v - half, right + half, v + half, true);
}

// Clip just the visible triangles. A body's ground is the original
// index array and its first 'points' vertices, in the original order.

interface Vertex {
  u: number;
  v: number;
  index: number;
  values: number[];
}

/** A rectangle in local metres. The cut edges lie under the returns,
 * landing and back wall. One outline on one near tile uses this. */
export function openWell(ground: Buffers, x: number, z: number, y: number,
  dx: number, dz: number, width: number, back: number, front: number) {
  const { attributes, index } = ground;
  const fields = Object.values(attributes), pos = attributes.position.array;
  const first = pos.length / 3, extra = fields.map(() => [] as number[]);
  const visible: number[] = [], rr = dx * dx + dz * dz;
  const vertex = (i: number): Vertex => {
    const a = pos[i * 3] - x, b = pos[i * 3 + 2] - z;
    const values = fields.flatMap(({ array, size }) => Array.from(array.subarray(i * size, (i + 1) * size)));
    return { u: (a * dx + b * dz) / rr, v: (b * dx - a * dz) / rr, index: i, values };
  };
  const put = (p: Vertex) => {
    if (p.index >= 0) return p.index;
    p.index = first + extra[0].length / fields[0].size;
    let q = 0;
    for (let i = 0; i < fields.length; i++) {
      for (let j = 0; j < fields[i].size; j++) extra[i].push(p.values[q++]);
    }
    return p.index;
  };
  const draw = (ring: Vertex[]) => {
    for (let k = 2; k < ring.length; k++) {
      const a = ring[0], b = ring[k - 1], c = ring[k];
      if (Math.abs((b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u)) > 1e-8)
        visible.push(put(a), put(b), put(c));
    }
  };
  // Each cut leaves the outside part in place. Only the inside part
  // goes on to the next edge. The last inside polygon is the hole.
  const edges = [(p: Vertex) => p.u + width / 2, (p: Vertex) => width / 2 - p.u,
    (p: Vertex) => p.v - back, (p: Vertex) => front - p.v];
  const r = Math.hypot(width / 2, Math.max(-back, front)) + 0.05;
  for (let k = 0; k < index.length; k += 3) {
    const i = index[k], j = index[k + 1], l = index[k + 2];
    const a = i * 3, b = j * 3, c = l * 3;
    if (Math.min(pos[a], pos[b], pos[c]) > x + r || Math.max(pos[a], pos[b], pos[c]) < x - r ||
      Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) > z + r || Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) < z - r ||
      Math.abs(pos[a + 1] - y) > 1.5 || Math.abs(pos[b + 1] - y) > 1.5 || Math.abs(pos[c + 1] - y) > 1.5) {
      visible.push(i, j, l);
      continue;
    }
    let ring = [vertex(i), vertex(j), vertex(l)];
    if (edges.some((distance) => ring.every((p) => distance(p) <= 0))) {
      visible.push(i, j, l);
      continue;
    }
    for (const distance of edges) {
      if (!ring.length) break;
      const inside: Vertex[] = [], outside: Vertex[] = [];
      let prev = ring[ring.length - 1], d = distance(prev);
      for (const p of ring) {
        const e = distance(p);
        if (d * e < 0) {
          const t = d / (d - e);
          const cut = {
            u: prev.u + t * (p.u - prev.u), v: prev.v + t * (p.v - prev.v), index: -1,
            values: prev.values.map((w, i) => w + t * (p.values[i] - w)),
          };
          inside.push(cut);
          outside.push(cut);
        }
        if (e <= 0) outside.push(p);
        if (e >= 0) inside.push(p);
        prev = p;
        d = e;
      }
      draw(outside);
      ring = inside;
    }
  }
  fields.forEach((attribute, i) => {
    const { array } = attribute;
    const n = array.length + extra[i].length;
    const extended = array instanceof Uint8Array ? new Uint8Array(n) : new Float32Array(n);
    extended.set(array);
    extended.set(extra[i], array.length);
    attribute.array = extended;
  });
  ground.drawIndex = small(Uint32Array.from(visible), attributes.position.array.length / 3);
}
