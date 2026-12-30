import type { CityFiles } from '../../game/city/City';
import { BOX } from '../../game/city/far';
import { ROAD } from '../../game/city/format';
import { tilesOf, toScreen, type MapView, type TileGrid } from '../../game/roam/mapView';
import type { RoamTown } from '../../game/roam/RoamTown';
import { token } from './marks';

/**
 * The town drawn as a map, for the small one beside the instruments and the big one alike: square pictures at a few
 * scales, each painted once from the street network and kept (`TownMap.draw` puts them under a view, turned or not).
 * What moves or can be chosen (players, the way, names) is not in them. 2D canvases only.
 */

/** where the map's data come from: shown wherever a map is (docs/SHINJUKU.md §1), and in About */
export const MAP_CREDIT = '出典：国土交通省 PLATEAU（https://www.mlit.go.jp/plateau/）・国土地理院 標高タイルを加工して作成 ／ © OpenStreetMap contributors';
/** … and the city's laser survey, from which buildings, bridges, kerbs and signs were measured: beside MAP_CREDIT everywhere */
export const CLOUD_CREDIT = '東京都デジタルツイン実現プロジェクト 区部点群データ（2024年度、CC BY 4.0）を加工して作成';
/** … both, short enough for the corner, in every photograph of the town (`ui/photo/`): a line each */
export const PHOTO_CREDIT = '東京都デジタルツイン 区部点群データ（CC BY 4.0）を加工\n出典：国土交通省 PLATEAU・国土地理院標高タイルを加工／© OpenStreetMap contributors';
/** … and that it is a game's: nobody may take it for the ward's own */
export const MAP_NOTE = 'ゲーム用に作った地図です。実際の道路・施設とは異なるところがあります。';

const GRID: TileGrid = { px: 512, scales: [0.125, 0.25, 0.5, 1, 2] };
/** pictures kept (1 MB each) */
const KEPT = 44;
/** metres a cell of the look-up takes */
const CELL = 256;
/** parks and water are known every 32 m: drawn so much finer, with an edge */
const FINER = 4;

interface Pen {
  /** the line's colour: laid on solid, or every place where two pieces of a street meet would stand out as a bead */
  ink: string;
  /** (px) at least so wide */
  least: number;
  /** (m) never wider than this: the pieces inside a junction are as wide as the junction */
  most: number;
  /** drawn from this scale on */
  from: number;
}
/** `t` of a colour laid over another (rgb triplets, as the tokens are) */
const over = (under: string, ink: string, t: number) => {
  const a = under.split(' ').map(Number), b = ink.split(' ').map(Number);
  return a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(' ');
};
const pens = (c: Record<'steel' | 'text' | 'amber', string>, land: string): Partial<Record<number, Pen>> => ({
  [ROAD.walk]: { ink: over(land, c.steel, 0.2), least: 0.8, most: 5, from: 1 },
  [ROAD.lane]: { ink: over(land, c.steel, 0.32), least: 0.8, most: 6, from: 0.25 },
  [ROAD.street]: { ink: over(land, c.steel, 0.46), least: 0.9, most: 9, from: 0.2 },
  [ROAD.tertiary]: { ink: over(land, c.steel, 0.74), least: 1.4, most: 13, from: 0 },
  [ROAD.secondary]: { ink: over(land, c.text, 0.6), least: 1.8, most: 17, from: 0 },
  [ROAD.primary]: { ink: over(land, c.text, 0.72), least: 2.3, most: 20, from: 0 },
  [ROAD.trunk]: { ink: over(land, c.text, 0.8), least: 2.6, most: 22, from: 0 },
  [ROAD.motorway]: { ink: over(land, c.amber, 0.66), least: 1.5, most: 14, from: 0 },
});

/** (m) shorter than this, a street may be a piece inside a junction */
const PIECE = 45;
/**
 * The pieces inside a junction are as wide as the whole of it (they are its asphalt): drawn so, every junction is a
 * lump. They get a little more than what leads into them, enough to close the square between four carriageways.
 */
function widths(net: RoamTown['net']): Float32Array {
  const out = Float32Array.from(net.streets, (_, k) => net.width(k)), into = new Float32Array(net.roads.nodes.length);
  net.streets.forEach((s, k) => {
    if (net.length[k] < PIECE) return;
    into[s.a] = Math.max(into[s.a], out[k]);
    into[s.b] = Math.max(into[s.b], out[k]);
  });
  net.streets.forEach((s, k) => {
    const w = Math.max(into[s.a], into[s.b]);
    if (net.length[k] < PIECE && w) out[k] = Math.min(out[k], w * 1.25);
  });
  return out;
}

interface Picture {
  canvas: HTMLCanvasElement;
  used: number;
}

export class TownMap {
  private static known = new WeakMap<RoamTown, TownMap>();
  static of(files: CityFiles, town: RoamTown) {
    let m = this.known.get(town);
    if (!m) this.known.set(town, (m = new TownMap(files, town)));
    return m;
  }

  private readonly pictures = new Map<string, Picture>();
  private readonly waiting = new Map<string, { level: number; i: number; j: number }>();
  private readonly cells = new Map<number, number[]>();
  private readonly boxes = new Map<number, number[]>();
  private readonly c = { ink: token('--c-ink'), land: token('--c-ink-2'), steel: token('--c-steel'), text: token('--c-text'), amber: token('--c-amber'), green: token('--c-green'), cyan: token('--c-cyan'), void: token('--c-void') };
  private readonly land = over(this.c.ink, this.c.land, 0.62);
  private readonly pens = pens(this.c, this.land);
  /** (m) each street's width as it is drawn */
  private readonly wide: Float32Array;
  private readonly wild: HTMLCanvasElement;
  private readonly border = new Path2D();
  private tick = 0;
  /** ms the dearest picture took (for a probe) */
  worst = 0;

  private constructor(private readonly files: CityFiles, private readonly town: RoamTown) {
    const put = (map: Map<number, number[]>, k: number, x0: number, z0: number, x1: number, z1: number) => {
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const key = (i + 512) * 1024 + j + 512, list = map.get(key);
        if (list) list.push(k);
        else map.set(key, [k]);
      }
    };
    town.net.streets.forEach((s, k) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < s.line.length; i += 2) (x0 = Math.min(x0, s.line[i])), (x1 = Math.max(x1, s.line[i])), (z0 = Math.min(z0, s.line[i + 1])), (z1 = Math.max(z1, s.line[i + 1]));
      put(this.cells, k, x0 / 10 - 12, z0 / 10 - 12, x1 / 10 + 12, z1 / 10 + 12);
    });
    this.wide = widths(town.net);
    const b = files.far.boxes;
    for (let k = 0; k < b.length; k += BOX) put(this.boxes, k, b[k] - 20, b[k + 1] - 20, b[k] + 20, b[k + 1] + 20);
    for (const ring of town.ward.border) {
      for (let i = 0; i < ring.length; i += 2) i ? this.border.lineTo(ring[i], ring[i + 1]) : this.border.moveTo(ring[i], ring[i + 1]);
      this.border.closePath();
    }
    this.wild = this.greens();
  }

  /** Parks and water as one picture of the whole town. */
  private greens() {
    const { far } = this.files, w = (far.nx - 1) * FINER, h = (far.nz - 1) * FINER, c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!, img = g.createImageData(w, h), rgb = (s: string) => s.split(' ').map(Number);
    const green = rgb(this.c.green), cyan = rgb(this.c.cyan), d = img.data;
    const edge = (v: number) => Math.min(1, Math.max(0, (v - 0.42) / 0.16));
    for (let j = 0, o = 0; j < h; j++) {
      const v = (j + 0.5) / FINER, z = Math.floor(v), b = v - z;
      for (let i = 0; i < w; i++, o += 4) {
        const u = (i + 0.5) / FINER, x = Math.floor(u), a = u - x, k = z * far.nx + x;
        const at = (f: Float32Array) => (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + far.nx] * (1 - a) + f[k + far.nx + 1] * a) * b;
        const wet = edge(at(far.water) * 1.3), leaf = edge(at(far.green)) * (1 - wet), t = wet + leaf;
        if (!t) continue;
        for (let n = 0; n < 3; n++) d[o + n] = (cyan[n] * 0.62 * wet + green[n] * 0.7 * leaf) / t;
        d[o + 3] = 255 * (0.34 * wet + 0.24 * leaf);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  /** The map under a view, on a canvas `w` × `h` (px). What is not painted yet is drawn from a coarser picture meanwhile. */
  draw(g: CanvasRenderingContext2D, v: MapView, w: number, h: number) {
    g.fillStyle = `rgb(${this.c.ink})`;
    g.fillRect(0, 0, w, h);
    const at = { x: 0, y: 0 };
    this.tick++;
    this.waiting.clear();
    for (const key of tilesOf(v, w, h, GRID)) {
      let { level, i, j } = key, p = this.pictures.get(`${level}/${i}/${j}`);
      if (!p) {
        this.waiting.set(`${level}/${i}/${j}`, key);
        // (the nearest coarser one that is there: the part of it this tile covers)
        let k = 1;
        while (!p && level > 0) p = this.pictures.get(`${--level}/${Math.floor(i / (k *= 2))}/${Math.floor(j / k)}`);
        if (!p) continue;
        i /= k;
        j /= k;
        const size = GRID.px / GRID.scales[key.level], part = GRID.px / k, sx = (i - Math.floor(i)) * GRID.px, sy = (j - Math.floor(j)) * GRID.px;
        this.put(g, v, p.canvas, key.i * size, key.j * size, size, sx, sy, part, at);
      } else {
        const size = GRID.px / GRID.scales[level];
        this.put(g, v, p.canvas, i * size, j * size, size, 0, 0, GRID.px, at);
      }
      p.used = this.tick;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  private put(g: CanvasRenderingContext2D, v: MapView, from: HTMLCanvasElement, x: number, z: number, size: number, sx: number, sy: number, part: number, at: { x: number; y: number }) {
    toScreen(v, x, z, at);
    const c = Math.cos(v.turn) * v.scale, s = Math.sin(v.turn) * v.scale;
    g.setTransform(c, s, -s, c, at.x, at.y);
    // (a hair larger: no seam between two)
    g.drawImage(from, sx, sy, part, part, 0, 0, size + 0.6 / v.scale, size + 0.6 / v.scale);
  }

  /** Paints one picture that was missed at the last `draw`, the one in the middle first. False: there is nothing to do. */
  work(): boolean {
    const next = this.waiting.entries().next();
    if (next.done) return false;
    const [id, key] = next.value, t0 = performance.now();
    this.waiting.delete(id);
    this.pictures.set(id, { canvas: this.paint(key.level, key.i, key.j), used: this.tick });
    if (this.pictures.size > KEPT) {
      const old = [...this.pictures.entries()].reduce((a, b) => (b[1].used < a[1].used ? b : a));
      if (old[1].used < this.tick) this.pictures.delete(old[0]);
    }
    this.worst = Math.max(this.worst, performance.now() - t0);
    return true;
  }

  private paint(level: number, i: number, j: number) {
    const scale = GRID.scales[level], size = GRID.px / scale, x0 = i * size, z0 = j * size, c = document.createElement('canvas');
    c.width = c.height = GRID.px;
    const g = c.getContext('2d')!, k = this.c, { far, index } = this.files;
    g.setTransform(scale, 0, 0, scale, -x0 * scale, -z0 * scale);
    g.fillStyle = `rgb(${this.land})`;
    g.fillRect(x0, z0, size, size);
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.wild, far.x0, far.z0, (far.nx - 1) * far.step, (far.nz - 1) * far.step);
    g.lineJoin = g.lineCap = 'round';
    if (scale >= 0.5) this.houses(g, x0, z0, size, scale);

    const streets = this.near(this.cells, x0, z0, size), net = this.town.net.streets, by: number[][] = Array.from({ length: 8 }, () => []);
    for (const s of streets) if (net[s].level >= 0) by[net[s].cls].push(s);
    const order = [ROAD.walk, ROAD.lane, ROAD.street, ROAD.tertiary, ROAD.secondary, ROAD.primary, ROAD.trunk] as number[];
    const wide = (s: number, pen: Pen) => Math.max(pen.least / scale, Math.min(pen.most, this.wide[s]));
    const line = (s: number) => {
      const p = net[s].line;
      g.moveTo(p[0] / 10, p[1] / 10);
      for (let n = 2; n < p.length; n += 2) g.lineTo(p[n] / 10, p[n + 1] / 10);
    };
    // the bigger ones' dark edge first, then all of them, the biggest on top
    const strokes = (cls: number, pass: 'edge' | 'fill') => {
      const pen = this.pens[cls]!;
      if (scale < pen.from) return;
      // (as many strokes as there are widths: one path for all that are drawn at the least width)
      const widths = new Map<number, number[]>();
      for (const s of by[cls]) {
        const w = Math.round(wide(s, pen) * 2) / 2 || 0.5;
        (widths.get(w) ?? widths.set(w, []).get(w)!).push(s);
      }
      for (const [w, list] of widths) {
        g.beginPath();
        for (const s of list) line(s);
        g.lineWidth = pass === 'edge' ? w + 2.4 / scale : Math.max(w, pen.least / scale);
        g.strokeStyle = pass === 'edge' ? `rgb(${k.void} / 0.75)` : `rgb(${pen.ink})`;
        g.stroke();
      }
    };
    for (const cls of order) if (cls >= ROAD.tertiary) strokes(cls, 'edge');
    for (const cls of order) strokes(cls, 'fill');
    this.rails(g, index, x0, z0, size, scale);
    strokes(ROAD.motorway, 'edge');
    strokes(ROAD.motorway, 'fill');

    // beyond the ward the map goes dark: one is brought back from there
    const out = new Path2D();
    out.rect(x0 - 10, z0 - 10, size + 20, size + 20);
    out.addPath(this.border);
    g.fillStyle = `rgb(${k.void} / 0.62)`;
    g.fill(out, 'evenodd');
    g.lineWidth = 1.6 / scale;
    g.setLineDash([9 / scale, 5 / scale]);
    g.strokeStyle = `rgb(${k.cyan} / 0.5)`;
    g.stroke(this.border);
    g.setLineDash([]);
    return c;
  }

  private near(map: Map<number, number[]>, x0: number, z0: number, size: number) {
    const out = new Set<number>();
    for (let i = Math.floor(x0 / CELL); i <= Math.floor((x0 + size) / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor((z0 + size) / CELL); j++) for (const k of map.get((i + 512) * 1024 + j + 512) ?? []) out.add(k);
    return out;
  }

  private houses(g: CanvasRenderingContext2D, x0: number, z0: number, size: number, scale: number) {
    const b = this.files.far.boxes;
    g.beginPath();
    for (const k of this.near(this.boxes, x0, z0, size)) {
      const hw = b[k + 2], hd = b[k + 3], t = b[k + 4], c = Math.cos(t), s = Math.sin(t);
      if (scale < 1 && hw * hd < 60) continue;
      // (turned as `far.ts` turns its boxes: x' = x·cos + z·sin, z' = −x·sin + z·cos)
      const at = (x: number, z: number) => [b[k] + x * c + z * s, b[k + 1] - x * s + z * c] as const;
      const p = [at(-hw, -hd), at(hw, -hd), at(hw, hd), at(-hw, hd)];
      g.moveTo(...p[0]);
      for (let n = 1; n < 4; n++) g.lineTo(...p[n]);
      g.closePath();
    }
    g.fillStyle = `rgb(${this.c.steel} / 0.13)`;
    g.fill();
  }

  private rails(g: CanvasRenderingContext2D, index: CityFiles['index'], x0: number, z0: number, size: number, scale: number) {
    g.beginPath();
    for (const t of index.tracks) {
      // (not those in a tunnel)
      if (!t.main || t.level < 0) continue;
      let near = false;
      for (let n = 0; n < t.pts.length && !near; n += 3) near = t.pts[n] > x0 - 200 && t.pts[n] < x0 + size + 200 && t.pts[n + 1] > z0 - 200 && t.pts[n + 1] < z0 + size + 200;
      if (!near) continue;
      for (let n = 0; n < t.pts.length; n += 3) n ? g.lineTo(t.pts[n], t.pts[n + 1]) : g.moveTo(t.pts[n], t.pts[n + 1]);
    }
    g.lineCap = 'butt';
    g.lineWidth = Math.max(1.1 / scale, 1.4);
    g.strokeStyle = `rgb(${this.c.steel} / 0.8)`;
    g.stroke();
    g.lineWidth = Math.max(0.6 / scale, 0.8);
    g.setLineDash([Math.max(5 / scale, 7), Math.max(5 / scale, 7)]);
    g.strokeStyle = `rgb(${this.c.void} / 0.85)`;
    g.stroke();
    g.setLineDash([]);
    g.lineCap = 'round';
  }

  /** Everything a view needs, at once (the loading screen, where a picture may take its time). */
  prepare(v: MapView, w: number, h: number) {
    for (const key of tilesOf(v, w, h, GRID)) this.waiting.set(`${key.level}/${key.i}/${key.j}`, key);
    while (this.work());
  }
}

/** A way over the network as the maps show it: what lies behind is faint. `s`: how far along it one is (m). */
export class WayLine {
  private seq = -1;
  private far: Float32Array = new Float32Array(0);
  private points: readonly (readonly [number, number])[] = [];

  draw(g: CanvasRenderingContext2D, v: MapView, line: readonly (readonly [number, number])[], seq: number, s: number, width: number, ink: string, edge: string) {
    if (seq !== this.seq || line !== this.points) {
      this.seq = seq;
      this.points = line;
      this.far = new Float32Array(line.length);
      for (let i = 1; i < line.length; i++) this.far[i] = this.far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    }
    if (line.length < 2) return;
    let k = 0;
    while (k < line.length - 2 && this.far[k + 1] <= s) k++;
    const u = Math.min(1, Math.max(0, (s - this.far[k]) / Math.max(0.01, this.far[k + 1] - this.far[k])));
    const at = { x: 0, y: 0 }, here = { x: line[k][0] + (line[k + 1][0] - line[k][0]) * u, z: line[k][1] + (line[k + 1][1] - line[k][1]) * u };
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    toScreen(v, here.x, here.z, at);
    g.moveTo(at.x, at.y);
    for (let i = k + 1; i < line.length; i++) toScreen(v, line[i][0], line[i][1], at), g.lineTo(at.x, at.y);
    g.strokeStyle = `rgb(${edge} / 0.8)`;
    g.lineWidth = width * 1.9;
    g.stroke();
    g.strokeStyle = `rgb(${ink})`;
    g.lineWidth = width;
    g.stroke();
  }
}
