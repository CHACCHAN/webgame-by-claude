// OpenStreetMap (© OpenStreetMap contributors, ODbL) as Overpass gives it (`out body geom`), in the game's metres:
// the road network with its lanes, directions and signals, rails, parks, water, names.
import { readFileSync } from 'node:fs';
import { toCity } from './geo';
import type { Ring } from './plateau';

type Tags = Record<string, string>;
interface Raw {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  geometry?: ({ lat: number; lon: number } | null)[];
  members?: { type: string; ref: number; role: string; geometry?: { lat: number; lon: number }[] }[];
  tags?: Tags;
}
export interface OsmWay {
  id: number;
  tags: Tags;
  /** node ids and x, z per node */
  nodes: number[];
  line: Ring;
}
export interface OsmNode {
  id: number;
  tags: Tags;
  x: number;
  z: number;
}
export interface OsmArea {
  id: number;
  tags: Tags;
  outer: Ring[];
  inner: Ring[];
}

const flat = (g: { lat: number; lon: number }[]) => {
  const out: Ring = [];
  for (const p of g) {
    const [x, z] = toCity(p.lat, p.lon);
    out.push(Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000);
  }
  return out;
};

export function readOsm(file: string) {
  const raw = (JSON.parse(readFileSync(file, 'utf8')) as { elements: Raw[] }).elements;
  const ways: OsmWay[] = [], nodes: OsmNode[] = [], areas: OsmArea[] = [];
  for (const e of raw) {
    const tags = e.tags ?? {};
    if (e.type === 'node') {
      const [x, z] = toCity(e.lat!, e.lon!);
      nodes.push({ id: e.id, tags, x, z });
    } else if (e.type === 'way' && e.geometry && e.nodes) {
      const g = e.geometry.filter((p): p is { lat: number; lon: number } => !!p);
      if (g.length !== e.nodes.length) continue;
      ways.push({ id: e.id, tags, nodes: e.nodes, line: flat(g) });
    } else if (e.type === 'relation' && e.members) {
      const outer = stitch(e.members.filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => flat(m.geometry!)));
      const inner = stitch(e.members.filter((m) => m.type === 'way' && m.role === 'inner' && m.geometry).map((m) => flat(m.geometry!)));
      areas.push({ id: e.id, tags, outer, inner });
    }
  }
  return { ways, nodes, areas };
}

/** The ways of a multipolygon joined end to end into closed rings. */
function stitch(parts: Ring[]): Ring[] {
  const rest = parts.filter((p) => p.length >= 4).map((p) => p.slice()), out: Ring[] = [];
  const same = (a: number, b: number, c: number, d: number) => Math.hypot(a - c, b - d) < 0.05;
  while (rest.length) {
    const r = rest.pop()!;
    for (let grown = true; grown && !same(r[0], r[1], r.at(-2)!, r.at(-1)!); ) {
      grown = false;
      for (let i = 0; i < rest.length; i++) {
        const p = rest[i], ex = r.at(-2)!, ez = r.at(-1)!;
        if (same(p[0], p[1], ex, ez)) r.push(...p.slice(2));
        else if (same(p.at(-2)!, p.at(-1)!, ex, ez)) for (let k = p.length - 4; k >= 0; k -= 2) r.push(p[k], p[k + 1]);
        else continue;
        rest.splice(i, 1);
        grown = true;
        break;
      }
    }
    if (same(r[0], r[1], r.at(-2)!, r.at(-1)!)) r.length -= 2;
    if (r.length >= 6) out.push(r);
  }
  return out;
}

export const isClosed = (w: OsmWay) => w.nodes.length > 3 && w.nodes[0] === w.nodes.at(-1);
