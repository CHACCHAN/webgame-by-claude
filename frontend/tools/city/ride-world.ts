// The local sheets and the part of the streamed city needed to survey roads.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildNear, latticeAt, type NearTile } from '../../src/game/city/build';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { PER, SHEET, TILE, decodeSheet, type CityIndex, type Sheet } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import { Track } from '../../src/game/track/Track';

export const opt = (n: string, d: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
export const PACK = opt('pack', fileURLToPath(new URL('../../public/city/shinjuku', import.meta.url)));

// Full-size bodies are made in the worker. In particular, loading a bare sheet misses raised buildings and the gates' posts.
export const index = JSON.parse(readFileSync(`${PACK}/index.json`, 'utf8')) as CityIndex;
const raw = process.argv.includes('--raw');
const boards = raw ? undefined : { ...boardsOf(index), marks: landmarksOf(PACK) };
const parks = !raw && index.parks ? decodeParks(gunzipSync(readFileSync(`${PACK}/parks.bin`))) : null;

// This survey uses CityPhysics.surface only. Holding the vertex buffers of
// sixty fully dressed tiles per worker costs over a gigabyte in the centre.
function contact({ stops, posts, feet, floors, kinds, raise }: NearTile) {
  return { stops, posts, feet, floors, kinds, raise };
}

/** the streamer's part the physics needs, a few dozen tiles at a time; what stands in them by place */
export class World {
  private readonly sheets = new Map<string, Sheet | null>();
  private readonly near = new Map<string, Near | null>();
  /** walls per 4 m of the city: the tile and the wall's number */
  readonly walls = new Map<number, { t: Near; k: number }[]>();
  readonly posts = new Map<number, { t: Near; k: number }[]>();
  readonly physics = new CityPhysics(new Track(SHINJUKU), this as unknown as CityStream);
  sheet(name: string) {
    let s = this.sheets.get(name);
    if (s === undefined) {
      s = index.sheets.includes(name) ? decodeSheet(gunzipSync(readFileSync(`${PACK}/${name}.bin`))) : null;
      if (s && !raw) s = withStations(withParks(s, parks));
      this.sheets.set(name, s);
      if (this.sheets.size > 12) this.sheets.delete(this.sheets.keys().next().value!);
    }
    return s;
  }
  land(name: string) {
    return this.sheet(name)?.y ?? null;
  }
  heightAt(x: number, z: number) {
    const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), s = this.sheet(`${i}_${j}`);
    return s ? latticeAt(s.y, x - i * SHEET, z - j * SHEET) : null;
  }
  static cell = (x: number, z: number) => (Math.floor(x / 4) + 4096) * 8192 + Math.floor(z / 4) + 4096;
  /** the tile at a place, with those round it; false where the city is not built */
  round(x: number, z: number): boolean {
    let own = false;
    for (const [a, b] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12], [12, 12], [12, -12], [-12, 12], [-12, -12]]) {
      const i = Math.floor((x + a) / TILE), j = Math.floor((z + b) / TILE), si = Math.floor(i / PER), sj = Math.floor(j / PER), k = (j - sj * PER) * PER + (i - si * PER), name = `${si}_${sj}`, key = `${name}_${k}`;
      let t = this.near.get(key);
      if (t === undefined) {
        const s = this.sheet(name), data = s && buildNear(s, k, () => 0.3, undefined, boards);
        t = data ? ({ key, x: i * TILE, z: j * TILE, sheet: name, k, data: contact(data) } as unknown as Near) : null;
        this.near.set(key, t);
        if (t) this.stand(t, true);
        if (this.near.size > 60) {
          const [old, gone] = this.near.entries().next().value!;
          this.near.delete(old);
          if (gone) this.stand(gone, false);
        }
      }
      if (!a && !b) own = !!t;
    }
    return own;
  }
  private stand(t: Near, on: boolean) {
    if (on) this.physics.add(t);
    else this.physics.remove(t);
    const { stops: s, posts: p } = t.data, put = (m: Map<number, { t: Near; k: number }[]>, q: number, k: number) => {
      const l = m.get(q);
      if (!on) {
        const next = l?.filter((o) => o.t !== t);
        if (next?.length) m.set(q, next);
        else m.delete(q);
      } else if (!l) m.set(q, [{ t, k }]);
      else if (!l.some((o) => o.t === t && o.k === k)) l.push({ t, k });
    };
    for (let k = 0; k < s.length; k += 6) for (let u = 0, n = Math.ceil(Math.hypot(s[k + 2] - s[k], s[k + 3] - s[k + 1])); u <= n; u++) put(this.walls, World.cell(t.x + s[k] + ((s[k + 2] - s[k]) * u) / (n || 1), t.z + s[k + 1] + ((s[k + 3] - s[k + 1]) * u) / (n || 1)), k);
    // A post can block the sample from the neighbouring cell, including diagonally.
    for (let k = 0; k < p.length; k += 4) {
      const x = t.x + p[k], z = t.z + p[k + 1], r = p[k + 2] + 0.8;
      for (let i = Math.floor((x - r) / 4); i <= Math.floor((x + r) / 4); i++)
        for (let j = Math.floor((z - r) / 4); j <= Math.floor((z + r) / 4); j++) put(this.posts, World.cell(4 * i, 4 * j), k);
    }
  }
}
