// The survey's bridges (`gml/*_brid_6697_op.gml`, LOD2): 48 of the ward's bigger ones with their real shapes and heights
// above the sea. The elevation model knows no bridges, so where one of these is, it says how high a deck lies, how
// thick it is and where its piers stand. Only those numbers go on from here.
//   CITY_SRC=… CITY_WORK=… npx tsx tools/city/bridges.ts → bridges.json
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toCity } from './geo';
import { files } from './plateau';

export interface Bridge {
  /** the first eight digits of its id */
  id: string;
  /** 01 a road's, 02 a railway's, 07 for walkers over a street, 08 a deck for walkers, 99 not said */
  fn: string;
  /** `top` what one can stand on, `under` its undersides, `wall`, `ground` where it stands, `pier<n>` the parts of its n-th pier */
  parts: { kind: string; pts: number[] }[];
}

const KINDS: Record<string, string> = { OuterFloorSurface: 'top', RoofSurface: 'roof', OuterCeilingSurface: 'under', GroundSurface: 'ground', WallSurface: 'wall', ClosureSurface: 'wall' };

function read(src: string): Bridge[] {
  const out: Bridge[] = [];
  for (const f of files(path.join(src, 'gml'), 'brid')) for (const m of readFileSync(f, 'utf8').matchAll(/<brid:Bridge gml:id="([^"]+)"[\s\S]*?<\/brid:Bridge>/g)) {
    const s = m[0], b: Bridge = { id: m[1].slice(5, 13), fn: /<brid:function[^>]*>([^<]*)</.exec(s)?.[1] ?? '', parts: [] };
    // each polygon belongs to the innermost named surface before it
    const stack: string[] = [];
    let el = 0;
    for (const q of s.matchAll(/<(\/?)brid:(OuterFloorSurface|WallSurface|GroundSurface|OuterCeilingSurface|RoofSurface|ClosureSurface|BridgeConstructionElement|BridgeInstallation)[ >]|<gml:posList>([^<]*)<\/gml:posList>/g)) {
      if (q[3] !== undefined) {
        const v = q[3].trim().split(/\s+/).map(Number), pts: number[] = [];
        let n = Math.floor(v.length / 3);
        if (n > 1 && v[0] === v[3 * n - 3] && v[1] === v[3 * n - 2] && v[2] === v[3 * n - 1]) n--;
        for (let i = 0; i < n; i++) {
          const [x, z] = toCity(v[3 * i], v[3 * i + 1]);
          pts.push(+x.toFixed(2), +v[3 * i + 2].toFixed(2), +z.toFixed(2));
        }
        const inPier = stack.find((k) => k.startsWith('pier'));
        if (n >= 3) b.parts.push({ kind: inPier ?? KINDS[stack.at(-1) ?? ''] ?? 'other', pts });
      } else if (q[1]) stack.pop();
      else stack.push(q[2] === 'BridgeConstructionElement' ? `pier${el++}` : q[2]);
    }
    if (b.parts.length) out.push(b);
  }
  return out;
}

/** Asks the surveyed bridges how high something lies at a place. */
export class Survey {
  private readonly cells = new Map<number, { b: Bridge; kind: string; pts: number[]; n: [number, number, number, number] }[]>();
  constructor(readonly bridges: Bridge[], private readonly cell = 4) {
    for (const b of bridges) for (const { kind, pts } of b.parts) {
      // (its plane, by Newell's way: the survey's faces are flat but for a few centimetres)
      let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
      const m = pts.length / 3;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m, [ax, ay, az, bx, by, bz] = [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2], pts[3 * j], pts[3 * j + 1], pts[3 * j + 2]];
        (nx += (ay - by) * (az + bz)), (ny += (az - bz) * (ax + bx)), (nz += (ax - bx) * (ay + by)), (cx += ax / m), (cy += ay / m), (cz += az / m);
      }
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-6 || Math.abs(ny / l) < 0.35) continue;
      const face = { b, kind, pts, n: [nx / ny, nz / ny, cx * (nx / ny) + cy + cz * (nz / ny), 0] as [number, number, number, number] };
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < pts.length; i += 3) (x0 = Math.min(x0, pts[i])), (x1 = Math.max(x1, pts[i])), (z0 = Math.min(z0, pts[i + 2])), (z1 = Math.max(z1, pts[i + 2]));
      for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) (this.cells.get(j * 8192 + i) ?? this.cells.set(j * 8192 + i, []).get(j * 8192 + i)!).push(face);
    }
  }
  static load(work: string) {
    const f = path.join(work, 'bridges.json');
    return new Survey(existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Bridge[]) : []);
  }
  /** every face over a place, the highest first */
  at(x: number, z: number, of: (kind: string, b: Bridge) => boolean = () => true) {
    const out: { y: number; kind: string; b: Bridge }[] = [];
    for (const f of this.cells.get(Math.floor(z / this.cell) * 8192 + Math.floor(x / this.cell)) ?? []) {
      if (!of(f.kind, f.b)) continue;
      let inside = false;
      const p = f.pts, m = p.length;
      for (let i = 0, j = m - 3; i < m; j = i, i += 3) if (p[i + 2] > z !== p[j + 2] > z && x < ((p[j] - p[i]) * (z - p[i + 2])) / (p[j + 2] - p[i + 2]) + p[i]) inside = !inside;
      if (inside) out.push({ y: f.n[2] - x * f.n[0] - z * f.n[1], kind: f.kind, b: f.b });
    }
    return out.sort((a, b) => b.y - a.y);
  }
  /** the height of a deck over a place: the highest that can be stood on, below a limit; and how far down its underside is */
  deck(x: number, z: number, below = Infinity): { y: number; under: number | null; b: Bridge } | null {
    const top = this.at(x, z, (k) => k === 'top').find((f) => f.y < below);
    if (!top) return null;
    const under = this.at(x, z, (k, b) => k === 'under' && b === top.b).find((f) => f.y < top.y - 0.1);
    return { y: top.y, under: under?.y ?? null, b: top.b };
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t0 = performance.now(), work = process.env.CITY_WORK ?? '.', all = read(process.env.CITY_SRC ?? '.');
  writeFileSync(path.join(work, 'bridges.json'), JSON.stringify(all));
  console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), `${all.length} surveyed bridges, ${all.reduce((s, b) => s + b.parts.length, 0)} faces, ${all.reduce((s, b) => s + new Set(b.parts.filter((p) => p.kind.startsWith('pier')).map((p) => p.kind)).size, 0)} piers`);
}
