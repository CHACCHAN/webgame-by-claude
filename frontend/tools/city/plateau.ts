// PLATEAU's CityGML (3D都市モデル, Ministry of Land, Infrastructure, Transport and Tourism, PDL 1.0) read as what it is
// for us: survey data. Outlines, heights, storeys, uses and the surveyed surfaces of the roads; none of its models or
// textures reach the game, whose buildings are made by our own generator (src/game/city/).
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { toCity } from './geo';

/** a closed ring, first point not repeated: x0, z0, x1, z1, … (metres in the game's frame) */
export type Ring = number[];
/** a surveyed surface: x, y, z triplets, first point not repeated */
export type Ring3 = number[];

export interface RawBuilding {
  id: string;
  ring: Ring;
  holes: Ring[];
  /** the ground at the building and its roof, metres above the sea */
  base: number;
  top: number;
  /** the survey's own figure for the height (the median of the roof), m */
  measured: number;
  storeys: number;
  /** Building_usage code (401 offices, 402 shops, 403 hotels, 411 houses, 412 flats, 413 shops below flats …) */
  usage: number;
  /** BuildingDetailAttribute_detailedUsage code */
  detail: number;
  /** 1001 fireproof (concrete, steel), 1002 quasi, 1003 other (timber) */
  fire: number;
  name?: string;
  town?: string;
  /** surveyed roof surfaces (LOD2), where there are any */
  roofs?: Ring3[];
}

export interface RoadArea {
  /** TrafficArea_function / AuxiliaryTrafficArea_function: 1000 carriageway, 1020 junction, 2000 pavement, 3000 island; 0 the whole road */
  kind: number;
  lod: 1 | 2 | 3;
  ring: Ring;
  holes: Ring[];
  /** heights above the sea per point of `ring` (LOD3 only) */
  y?: number[];
  /** the expressway's own (Road_function 5, 都市高速道路), wherever it runs; how that stretch of road is built if not on plain ground (RoadStructureAttribute_sectionType: 2, 7 viaduct, 3 bridge, 5 underpass, 6 tunnel) */
  express?: true;
  built?: number;
}

export interface Furniture {
  /** CityFurniture_function code (1110 crossing, 1120 stop line, 3xxx signs, 4200 lamp, 4840 pole, 4900 signal …) */
  kind: number;
  /** the object's box: least and greatest x, y, z */
  min: [number, number, number];
  max: [number, number, number];
  /** its lowest surface's outline, for things painted on the road */
  rings?: Ring[];
  id: string;
}

function list(text: string): { ring: Ring; y: number[] } {
  const v = text.trim().split(/\s+/);
  const ring: Ring = [], y: number[] = [];
  let count = Math.floor(v.length / 3);
  if (count > 1 && v[0] === v[3 * count - 3] && v[1] === v[3 * count - 2] && v[2] === v[3 * count - 1]) count--;
  for (let i = 0; i < count; i++) {
    const [x, z] = toCity(+v[3 * i], +v[3 * i + 1]);
    ring.push(Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000);
    y.push(+v[3 * i + 2]);
  }
  return { ring, y };
}

const LIST = /<gml:posList>([^<]*)<\/gml:posList>/g;

/** Every polygon of a stretch of GML: exterior and interiors. */
function polygons(s: string) {
  const out: { ring: Ring; y: number[]; holes: Ring[] }[] = [];
  let i = 0;
  while ((i = s.indexOf('<gml:Polygon', i)) >= 0) {
    const j = s.indexOf('</gml:Polygon>', i);
    const p = s.slice(i, j);
    const lists = [...p.matchAll(LIST)].map((m) => list(m[1]));
    if (lists.length && lists[0].y.length >= 3) out.push({ ...lists[0], holes: lists.slice(1).filter((l) => l.y.length >= 3).map((l) => l.ring) });
    i = j;
  }
  return out;
}

const pick = (s: string, tag: string) => new RegExp(`<${tag}[^>]*>([^<]*)<`).exec(s)?.[1];

function* members(file: string, open: string, close: string) {
  const t = readFileSync(file, 'utf8');
  let i = 0;
  while ((i = t.indexOf(open, i)) >= 0) {
    const j = t.indexOf(close, i);
    yield t.slice(i, j);
    i = j;
  }
}

export const files = (dir: string, theme: string) =>
  readdirSync(dir).filter((f) => f.includes(`_${theme}_`) && f.endsWith('.gml')).sort().map((f) => path.join(dir, f));

export function* buildings(file: string): Generator<RawBuilding> {
  for (const s of members(file, '<bldg:Building ', '</bldg:Building>')) {
    const cut = (tag: string) => {
      const i = s.indexOf(`<${tag}>`);
      return i < 0 ? '' : s.slice(i, s.indexOf(`</${tag}>`, i));
    };
    const foot = polygons(cut('bldg:lod0FootPrint') || cut('bldg:lod0RoofEdge'));
    const solid = polygons(cut('bldg:lod1Solid'));
    if (!foot.length || !solid.length) continue;
    let base = Infinity, top = -Infinity;
    for (const p of solid) for (const y of p.y) base = Math.min(base, y), (top = Math.max(top, y));
    const storeys = +(pick(s, 'bldg:storeysAboveGround') ?? 0);
    const b: RawBuilding = {
      id: /gml:id="bldg_([0-9a-f]+)/.exec(s)?.[1] ?? '', ring: foot[0].ring, holes: foot[0].holes, base, top,
      measured: +(pick(s, 'bldg:measuredHeight') ?? 0), storeys: storeys > 200 ? 0 : storeys,
      usage: +(pick(s, 'bldg:usage') ?? 0), detail: +(pick(s, 'uro:detailedUsage') ?? 0), fire: +(pick(s, 'uro:fireproofStructureType') ?? 0),
    };
    const name = pick(s, 'gml:name'), town = pick(s, 'xAL:LocalityName');
    if (name) b.name = name;
    if (town) b.town = town;
    if (s.includes('<bldg:RoofSurface')) {
      b.roofs = [];
      let i = 0;
      while ((i = s.indexOf('<bldg:RoofSurface', i)) >= 0) {
        const j = s.indexOf('</bldg:RoofSurface>', i);
        for (const p of polygons(s.slice(i, j))) {
          const r: Ring3 = [];
          for (let k = 0; k < p.y.length; k++) r.push(p.ring[2 * k], p.y[k], p.ring[2 * k + 1]);
          b.roofs.push(r);
        }
        i = j;
      }
    }
    yield b;
  }
}

export function* roadAreas(file: string): Generator<RoadArea> {
  for (const s of members(file, '<tran:Road ', '</tran:Road>')) {
    const at = (tag: string) => {
      const out: string[] = [];
      let i = 0;
      while ((i = s.indexOf(`<tran:${tag} `, i)) >= 0) {
        const j = s.indexOf(`</tran:${tag}>`, i);
        out.push(s.slice(i, j));
        i = j;
      }
      return out;
    };
    const how = +(pick(s, 'uro:sectionType') ?? 1), of = { ...(+(pick(s, 'tran:function') ?? 0) === 5 ? { express: true as const } : {}), ...(how === 1 || how === 4 ? {} : { built: how }) };
    const i1 = s.indexOf('<tran:lod1MultiSurface>');
    if (i1 >= 0) for (const p of polygons(s.slice(i1, s.indexOf('</tran:lod1MultiSurface>', i1)))) yield { kind: 0, lod: 1, ring: p.ring, holes: p.holes, ...of };
    for (const a of [...at('TrafficArea'), ...at('AuxiliaryTrafficArea')]) {
      const kind = +(pick(a, 'tran:function') ?? 0);
      const lod = a.includes('<tran:lod3MultiSurface') ? 3 : 2;
      for (const p of polygons(a)) yield { kind, lod, ring: p.ring, holes: p.holes, ...(lod === 3 ? { y: p.y } : {}), ...of };
    }
  }
}

export function* furniture(file: string): Generator<Furniture> {
  for (const s of members(file, '<frn:CityFurniture ', '</frn:CityFurniture>')) {
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    const kind = +(pick(s, 'frn:function') ?? 0);
    const flat = kind >= 1000 && kind < 2000;
    const rings: Ring[] = [];
    for (const p of polygons(s)) {
      for (let i = 0; i < p.y.length; i++) {
        const q = [p.ring[2 * i], p.y[i], p.ring[2 * i + 1]];
        for (let k = 0; k < 3; k++) min[k] = Math.min(min[k], q[k]), (max[k] = Math.max(max[k], q[k]));
      }
      if (flat) rings.push(p.ring);
    }
    if (min[0] < Infinity) yield { kind, min, max, id: /gml:id="([^"]+)/.exec(s)?.[1] ?? '', ...(flat ? { rings } : {}) };
  }
}
