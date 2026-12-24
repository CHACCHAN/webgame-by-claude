// Names on the way: the blue signs over the road before the big junctions (方面及び方向, 108 of the order on road
// signs) with the places the ways out really lead to, and the named places for the map. No shop's, company's or
// brand's name is among them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PROP, type CityIndex } from '../../src/game/city/format';
import { AREA } from './area';
import { rankAt, type Hold, type streetsOf } from './crossings';
import { FAST_SIGNS } from './exits';
import { toCity } from './geo';
import { streetName } from './names';
import { RANK } from './network';
import type { readOsm } from './osm';
import { area } from './raster';
import type { Side, Stand, Thing } from './stand';
import { nearest, type Strand } from './strands';
import { hash, tileOf, work } from './streets';

type Base = ReturnType<typeof streetsOf>;
export type GuideText = CityIndex['guides'][number];
export type Place = CityIndex['places'][number];

// ---- where the roads lead: places in their order along each road (latitude, longitude; a kilometre more or less far
// out is good enough, inside the ward they are the junctions the names belong to)
const AT: Record<string, [number, number]> = {
  渋谷: [35.659, 139.7016], 新宿: [35.6907, 139.706], 新宿駅: [35.6906, 139.7003], 高田馬場: [35.7126, 139.704], 池袋: [35.73, 139.7135], 市ケ谷: [35.6912, 139.7356], 九段下: [35.6957, 139.7513],
  四谷: [35.6862, 139.7303], 半蔵門: [35.6852, 139.7424], 四谷三丁目: [35.6879, 139.7205], 初台: [35.6812, 139.6862], 調布: [35.652, 139.544], 中野坂上: [35.6971, 139.6829], 荻窪: [35.7044, 139.62], 六本木: [35.6629, 139.7314],
  青山: [35.6715, 139.7225], 牛込柳町: [35.6995, 139.725], 早稲田: [35.7062, 139.7205], 江戸川橋: [35.7096, 139.7335], 飯田橋: [35.7021, 139.745], 水道橋: [35.7021, 139.7534], 赤坂: [35.677, 139.737], 目白: [35.7212, 139.7062],
  練馬: [35.7373, 139.654], 板橋: [35.7455, 139.7005], 要町: [35.7333, 139.6987], 中井: [35.7147, 139.6845], 小滝橋: [35.7083, 139.6903], 大久保: [35.7008, 139.6972], 若松町: [35.6995, 139.7165], 神楽坂: [35.7022, 139.738], 中野: [35.7057, 139.6657],
  方南町: [35.6835, 139.6575], 西麻布: [35.66, 139.724], 富久町: [35.6932, 139.7137], 護国寺: [35.719, 139.7275], 田無: [35.7279, 139.539], 哲学堂: [35.7258, 139.6735], 下落合: [35.7165, 139.6965], 信濃町: [35.68, 139.7204], 千駄ケ谷: [35.6813, 139.7113],
  代々木: [35.683, 139.702], 北新宿: [35.6968, 139.6935], 東新宿: [35.698, 139.7077], 曙橋: [35.6923, 139.7228], 西早稲田: [35.7095, 139.709], 都庁: [35.6896, 139.692], 春日: [35.7085, 139.7525], 大塚: [35.7265, 139.7285], 千石: [35.728, 139.7447],
  甲州街道: [35.686, 139.692], 青梅街道: [35.6945, 139.6925],
};
const LEADS: [RegExp, string[]][] = [
  [/明治通り|芝新宿王子線|^御苑通り/, ['渋谷', '新宿', '高田馬場', '池袋']],
  [/靖国通り/, ['中野坂上', '新宿駅', '市ケ谷', '九段下']],
  [/^新宿通り/, ['新宿駅', '四谷', '半蔵門']],
  [/甲州街道/, ['調布', '初台', '新宿駅', '四谷', '半蔵門']],
  [/^青梅街道/, ['荻窪', '中野坂上', '新宿駅']],
  [/外苑東通り/, ['六本木', '青山', '四谷三丁目', '牛込柳町', '早稲田', '江戸川橋']],
  [/外苑西通り/, ['西麻布', '青山', '富久町']],
  [/早稲田通り|神楽坂通り/, ['中野', '小滝橋', '高田馬場', '早稲田', '神楽坂', '飯田橋', '九段下']],
  [/大久保通り|神楽坂高円寺線/, ['中野', '大久保', '若松町', '牛込柳町', '神楽坂', '飯田橋']],
  [/新目白通り/, ['練馬', '下落合', '早稲田', '江戸川橋', '飯田橋']],
  [/^目白通り|千代田練馬田無線/, ['練馬', '目白', '江戸川橋', '飯田橋', '九段下']],
  [/山手通り/, ['渋谷', '初台', '中野坂上', '中井', '要町', '板橋']],
  [/小滝橋通り/, ['新宿駅', '大久保', '小滝橋']],
  [/四谷角筈線|安鎮坂/, ['四谷', '信濃町', '千駄ケ谷', '代々木', '新宿駅']],
  [/職安通り|抜弁天通り|余丁町通り|税務署通り/, ['中野坂上', '北新宿', '東新宿', '曙橋']],
  [/外堀通り/, ['赤坂', '四谷', '市ケ谷', '飯田橋', '水道橋']],
  [/^諏訪通り/, ['高田馬場', '西早稲田', '早稲田']],
  [/^方南通り|淀橋渋谷本町線/, ['方南町', '都庁']],
  [/^中央通り|^北通り|^ふれあい通り|^南通り/, ['都庁', '新宿駅']],
  [/^公園通り|^都庁通り|^議事堂通り|^東通り|^十二社通り|新宿副都心八号線/, ['甲州街道', '青梅街道']],
  [/春日通り/, ['大塚', '春日']],
  [/音羽通り/, ['江戸川橋', '護国寺', '池袋']],
  [/不忍通り/, ['目白', '護国寺', '千石']],
  [/中野通り/, ['中野', '哲学堂']],
  [/新青梅街道/, ['目白', '哲学堂', '田無']],
  [/青山通り/, ['渋谷', '青山', '赤坂']],
  [/夏目坂通り/, ['若松町', '早稲田']],
  [/区役所通り/, ['新宿駅', '東新宿']],
  [/江戸川橋通り/, ['神楽坂', '江戸川橋']],
  [/牛込中央通り/, ['神楽坂', '市ケ谷']],
];
interface Lead { names: string[]; pts: [number, number][]; at: number[] }
const roads = LEADS.map(([test, names]): { test: RegExp; lead: Lead } => {
  const pts = names.map((n) => toCity(...AT[n])), at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { test, lead: { names, pts, at } };
});
const leadOf = (name: string) => (name ? roads.find((r) => r.test.test(name))?.lead : undefined);
/** how far along a road's row of places a spot lies (m; before the first and beyond the last as well) */
function along(l: Lead, x: number, z: number) {
  let best = Infinity, out = 0;
  for (let i = 1; i < l.pts.length; i++) {
    const [ax, az] = l.pts[i - 1], dx = l.pts[i][0] - ax, dz = l.pts[i][1] - az, L = Math.hypot(dx, dz);
    let t = ((x - ax) * dx + (z - az) * dz) / L;
    t = Math.max(i === 1 ? -Infinity : 0, Math.min(i === l.pts.length - 1 ? Infinity : L, t));
    const d = Math.hypot(ax + (dx * t) / L - x, az + (dz * t) / L - z);
    if (d < best) (best = d), (out = l.at[i - 1] + t);
  }
  return out;
}

export function guides({ c, courses, js, net, holds, mouths }: Base, S: Stand) {
  const nameOn = (st: Strand, s: number, dir: 1 | -1, far = 420): string => {
    // (a piece without a name: what the street is called a little farther on, or the one it goes over into)
    for (let d = 5; d < far; d += 15) {
      const at = s + dir * d;
      if (at < 0 || at > st.s[st.n - 1]) {
        const i = dir > 0 ? st.n - 1 : 0, k = i - dir, L = Math.hypot(st.x[i] - st.x[k], st.z[i] - st.z[k]) || 1, dx = (st.x[i] - st.x[k]) / L, dz = (st.z[i] - st.z[k]) / L;
        for (const m of net.near(st.x[i] + 14 * dx, st.z[i] + 14 * dz, 18)) {
          if (m.st === st) continue;
          const j = Math.min(m.st.n - 2, m.i), w = (m.st.x[j + 1] - m.st.x[j]) * dx + (m.st.z[j + 1] - m.st.z[j]) * dz, q = w > 0 ? 1 : -1;
          const n = Math.abs(w) > 0.75 * (m.st.s[j + 1] - m.st.s[j]) ? nameOn(m.st, m.st.s[j], q, far - d) : '';
          if (n) return n;
        }
        break;
      }
      const e = st.parts[st.part[nearest(st, at)]].q.e;
      if (e.name) return e.name;
    }
    return '';
  };
  const refOn = (st: Strand, s: number, dir: 1 | -1) => {
    for (let d = 5; d < 160; d += 15) {
      const t = s + dir * d >= 0 && s + dir * d <= st.s[st.n - 1] ? st.parts[st.part[nearest(st, s + dir * d)]].tags.ref : '';
      if (t) {
        const n = t.split(/[;,]/)[0];
        return /^\d+$/.test(n) ? ([20, 246, 254, 17].includes(+n) ? `国道${n}` : `都道${n}`) : '';
      }
    }
    return '';
  };
  /** the places a street leads to if one goes along it that way (nearest first), for a driver who comes to it heading (hx, hz) */
  const leads = (st: Strand, s: number, dir: 1 | -1, hx: number, hz: number) => {
    const l = leadOf(nameOn(st, s, dir)), out: string[] = [];
    if (!l) return { road: l, out };
    const a = nearest(st, s), b = nearest(st, s + dir * 240), t0 = along(l, st.x[a], st.z[a]), t1 = along(l, st.x[b], st.z[b]);
    if (Math.abs(t1 - t0) < 25) return { road: l, out };
    const up = t1 > t0 ? 1 : -1, last = up > 0 ? l.at.length - 1 : 0, D = Math.hypot(st.x[b] - st.x[a], st.z[b] - st.z[a]) || 1, ax = (st.x[b] - st.x[a]) / D, az = (st.z[b] - st.z[a]) / D;
    for (let k = up > 0 ? 0 : l.at.length - 1; k >= 0 && k < l.at.length; k += up) {
      if ((l.at[k] - t0) * up < (k === last ? 150 : l.names[k].endsWith('駅') ? 200 : 370)) continue;
      // not what lies beside the way out rather than along it, nor what the driver has come from
      const x = l.pts[k][0] - st.x[a], z = l.pts[k][1] - st.z[a], d = Math.hypot(x, z), on = (x * ax + z * az) / d, by = (x * hx + z * hz) / d;
      if (on > 0.35 && by > (on < 0.7 ? -0.3 : k === last ? -0.92 : -0.8)) out.push(l.names[k]);
    }
    return { road: l, out };
  };
  // (the ward's own junctions before those in its neighbours)
  const ward = readFileSync(path.join(work, 'ward.bin')), W = (AREA.x1 - AREA.x0) / 8;
  const home = (x: number, z: number) => ward[Math.floor((z - AREA.z0) / 8) * W + Math.floor((x - AREA.x0) / 8)] > 0;
  const wanted: { h: Hold; text: GuideText; worth: number }[] = [];
  for (const h of holds) {
    if (h.kind !== 'signal' || h.core < 0 || h.level !== 0) continue;
    const i = nearest(h.st, h.S), rank = rankAt(h.st, i), k = js.cores[h.core];
    if (rank < 4 || k.arms.filter((a) => a.rank >= 3).length < 3) continue;
    const text: GuideText = {}, best = { ahead: 0, left: 0, right: 0 }, ways: Record<keyof typeof best, string[]> = { ahead: [], left: [], right: [] }, road: Partial<Record<keyof typeof best, Lead>> = {};
    const out = k.arms.filter((a) => a.away && a.rank >= 3).flatMap((a) => {
      const q = courses[a.edge]!, m = net.on(a.edge, a.end ? q.e.length - q.mb : q.ma), f = a.dx * h.dx + a.dz * h.dz;
      if (!m || f < -0.8) return [];
      const dir = ((a.end === 1) === !m.back ? -1 : 1) as 1 | -1;
      return [{ rank: a.rank, f, side: -a.dx * h.dz + a.dz * h.dx > 0 ? ('right' as const) : ('left' as const), to: leads(m.st, m.S, dir, h.dx, h.dz), ref: refOn(m.st, m.S, dir) }];
    });
    // straight on is the way that turns least (a big road before a small one), the others are to its sides
    const on = out.filter((a) => a.f > 0.6).sort((a, b) => b.f + 0.08 * b.rank - a.f - 0.08 * a.rank)[0];
    for (const a of out) {
      const way = a === on ? 'ahead' : a.f > 0.8 ? null : a.side;
      if (!way || !a.to.out.length || a.rank <= best[way]) continue;
      (ways[way] = a.to.out), (best[way] = a.rank), (road[way] = a.to.road);
      if (way === 'ahead' && a.ref) text.route = a.ref;
    }
    // (a road that goes on ahead is not named again for a way round to it)
    if (road.left && road.left === road.ahead) ways.left = [];
    if (road.right && road.right === road.ahead) ways.right = [];
    // the nearest place of each way, a farther one where two would say the same
    let n = 0, far = 9;
    for (const [i, a] of [...ways.ahead.slice(0, 2), ''].entries()) for (const [j, l] of [...ways.left.slice(0, 2), ''].entries()) for (const [q, r] of [...ways.right.slice(0, 2), ''].entries()) {
      const said = [a, l, r].filter(Boolean), sum = i + j + q;
      if (new Set(said).size < said.length || said.length < n || (said.length === n && sum >= far)) continue;
      (n = said.length), (far = sum), (text.ahead = a || undefined), (text.left = l || undefined), (text.right = r || undefined);
    }
    if (!text.ahead) delete text.route;
    if (n < 2 || Math.max(best.left, best.right) < 4) continue;
    const name = k.name.replace(/[（(].*$/, '').replace(/[A-Za-z].*$/, '').replace(/[0-9０-９](?=丁目)/g, (d) => '〇一二三四五六七八九'[d.charCodeAt(0) & 15]).trim();
    if (name) text.name = name;
    wanted.push({ h, text, worth: rank * 2 + Math.max(best.left, best.right) * 2 + n + (home(k.x, k.z) ? 2 : 0) + 0.5 * hash('guide', Math.round(h.x), Math.round(h.z)) });
  }
  wanted.sort((a, b) => b.worth - a.worth);
  // (the expressway's come first: `floors.ts` has put those up already)
  const texts: GuideText[] = [...FAST_SIGNS], list: Thing[] = [], done: { h: Hold; text: GuideText }[] = [];
  for (const { h, text } of wanted) {
    if (texts.length >= 81) break;
    const { st, dir } = h;
    // (one sign for one junction, and not the same words again a little farther on)
    const said = (t: GuideText) => `${t.ahead}/${t.left}/${t.right}`;
    if (done.some((o) => { const d = Math.hypot(o.h.x - h.x, o.h.z - h.z); return o.h.dx * h.dx + o.h.dz * h.dz > 0.5 && (d < 110 || (d < 800 && said(o.text) === said(text))); })) continue;
    // 60 to 100 m before the stop line, but behind the junction before this one
    const back = Math.min(110, ...(mouths.get(st) ?? []).filter((m) => js.cores[m.core].signal && (h.S - m.S) * dir > 4).map((m) => (h.S - m.S) * dir - 8));
    for (const d of [85, 75, 95, 65, 105, 55, 45, 38]) {
      if (d > back) continue;
      const o = S.roadside(PROP.guide, st, h.S - dir * d, -dir as Side, 0.75, texts.length, (q) => [-q.dx * dir, -q.dz * dir], { slides: [0, 3, -3], outs: [0, 0.3, 0.7] });
      if (!o) continue;
      texts.push(text), list.push(o), done.push({ h, text });
      break;
    }
  }
  void c;
  return { texts, list };
}

/**
 * The names on the plates beside the signals (主要地点, 114 of the order): which controllers show which junction's name.
 * What is named after a private school, hospital or hall is left out.
 */
export function crossingNames({ js }: Base): Record<string, number[]> {
  const PRIVATE = /民音|東京医大|女子医大|工芸大学|女子大|国際高校|保善|幼稚園|日本青年会館/, out: Record<string, number[]> = {};
  for (const k of js.cores) {
    const name = k.name.trim();
    if (k.signal && name && !PRIVATE.test(name) && !/[A-Za-z]{3}/.test(name)) (out[name] ??= []).push(k.signal);
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Stations, parks, shrines, public buildings and streets with a name, for the map and for finding the way. */
export function places({ c, net }: Base, misc: ReturnType<typeof readOsm>, sights: ReturnType<typeof readOsm>): Place[] {
  const out: Place[] = [], inside = (x: number, z: number) => {
    const t = tileOf(x, z);
    return t >= 0 && c.zone[t] === 1;
  };
  const same = (s: string) => s.replace(/[ヶケが]/g, 'ケ').replace(/\s/g, '');
  const add = (name: string, kind: Place['kind'], x: number, z: number, apart = 260) => {
    if (!name || !inside(x, z) || out.some((o) => o.kind === kind && same(o.name) === same(name) && Math.hypot(o.x - x, o.z - z) < apart)) return;
    out.push({ name, kind, x: Math.round(x), z: Math.round(z) });
  };
  // stations: the lines' own platforms are one station where they carry one name
  const stops = new Map<string, { name: string; x: number; z: number; tram: boolean }[]>();
  for (const n of misc.nodes) if (n.tags.railway === 'station' || n.tags.railway === 'tram_stop') {
    const name = (n.tags['name:ja'] ?? n.tags.name ?? '').replace(/^新線新宿$/, '新宿').replace(/^四ッ谷$/, '四ツ谷');
    if (!name) continue;
    const l = stops.get(same(name)) ?? stops.set(same(name), []).get(same(name))!;
    l.push({ name, x: n.x, z: n.z, tram: n.tags.tram === 'yes' || n.tags.railway === 'tram_stop' });
  }
  for (const l of stops.values()) while (l.length) {
    const g = [l.pop()!];
    for (let i = 0; i < g.length; i++) for (let k = l.length - 1; k >= 0; k--) if (Math.hypot(l[k].x - g[i].x, l[k].z - g[i].z) < 420) g.push(...l.splice(k, 1));
    add(g[0].name + (g.some((p) => p.tram) ? '停留場' : '駅'), 'station', g.reduce((s, p) => s + p.x, 0) / g.length, g.reduce((s, p) => s + p.z, 0) / g.length);
  }
  // parks, gardens, squares, shrines and temples
  const BAD = /計画|工事|ホテル|グラウンド|テニス|フットサル|ポケットパーク|空地|区民の森|内閣|新築|仮称|[A-Za-z].*[a-z]|創価|獅子吼|椿山荘|市谷の杜|高校|迎賓館.庭/;
  const tidy = (n: string) => n.split(/[/;]/)[0].replace(/^(新宿区立|中野区立|渋谷区立|豊島区立|文京区立|港区立|千代田区立|新宿区|区立|都立|渋谷区)\s*/, '').replace(/\s+/g, '').trim();
  const centre = (r: number[]) => {
    const A = area(r);
    let x = 0, z = 0;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length, w = r[i] * r[j + 1] - r[j] * r[i + 1];
      (x += (r[i] + r[j]) * w), (z += (r[i + 1] + r[j + 1]) * w);
    }
    return Math.abs(A) < 1 ? [r[0], r[1]] : [x / (6 * A), z / (6 * A)];
  };
  const lands = [...misc.ways.filter((w) => w.nodes[0] === w.nodes.at(-1)).map((w) => ({ tags: w.tags, ring: w.line })), ...misc.areas.filter((a) => a.outer.length).map((a) => ({ tags: a.tags, ring: a.outer.reduce((p, q) => (Math.abs(area(q)) > Math.abs(area(p)) ? q : p)) }))];
  lands.sort((p, q) => Math.abs(area(q.ring)) - Math.abs(area(p.ring)));
  for (const { tags: t, ring } of lands) {
    const name = tidy(t['name:ja'] ?? t.name ?? ''), size = Math.abs(area(ring));
    if (!name || BAD.test(t.name ?? '') || BAD.test(name) || name.length < 3) continue;
    const [x, z] = centre(ring);
    if (t.landuse === 'religious' && !t.amenity) add(name, 'sight', x, z);
    else if ((t.leisure === 'park' || t.leisure === 'garden') && size >= (t.leisure === 'garden' ? 2500 : 1300)) add(name, 'park', x, z, 600);
    else if (t.place === 'square') add(name.replace(/^新宿西口$/, '新宿駅西口広場'), 'sight', x, z);
  }
  // shrines and temples: those that are large or well known enough to stand in an encyclopedia, and a few sights
  const holy = (t: Record<string, string>, x: number, z: number, size: number) => {
    const n = (t['name:ja'] ?? t.name ?? '').trim(), shinto = t.religion === 'shinto';
    if (t.amenity !== 'place_of_worship' || !/^(shinto|buddhist)$/.test(t.religion ?? '') || BAD.test(n) || /[;；]/.test(n)) return;
    if (shinto ? !(t.wikipedia || size > 1500) : !(size > (t.wikipedia ? 2400 : 4000) || n === '善國寺')) return;
    // (a temple's mountain and its school stand before its name)
    const w = n.split(/[\s　]+/);
    add(shinto ? w.join('') : w[w.length - 1], 'sight', x, z);
  };
  for (const n of sights.nodes) holy(n.tags, n.x, n.z, 0);
  for (const w of sights.ways) if (w.line.length > 5) holy(w.tags, ...(centre(w.line) as [number, number]), Math.abs(area(w.line)));
  const KNOWN = /^(?:新宿区立)?(漱石山房記念館|林芙美子記念館|佐伯祐三アトリエ記念館|中村彝アトリエ記念館|新宿文化センター|新国立劇場|国立能楽堂|聖徳記念絵画館|明治神宮聖徳記念絵画館|早稲田大学大隈記念講堂)$/;
  for (const o of [...sights.nodes, ...sights.ways.map((w) => ({ tags: w.tags, x: w.line[0], z: w.line[1] }))]) {
    const m = KNOWN.exec(o.tags.name ?? '');
    if (m) add(m[1].replace(/^明治神宮/, ''), 'sight', o.x, o.z);
  }
  // what the survey calls by name: public buildings, schools, museums
  const PUBLIC = /(区役所|警察署|消防署|税務署|図書館|小学校|中学校|高等学校|中等教育学校|養護学校|支援学校|大学|キャンパス|病院|医療センター|メディカルセンター|統計局|研究所|美術館|博物館|文庫|迎賓館|宝物殿|歴史博物館|演劇博物館)$/;
  const PRIVATE = /SOMPO|切手|グロービス|ブレークスルー|ホーム|JR|春山|柳町病院|大同|目白病院|としま昭和|高田馬場病院|宝塚|京都|桜美林|政策|交通|民音|草間/;
  for (const m of readFileSync(path.join(work, 'buildings.ndjson'), 'utf8').matchAll(/"ring":\[(-?[\d.]+),(-?[\d.]+)[^\n]*?"name":"([^"]+)"/g)) {
    let name = m[3].replace(/[（(][^）)]*[）)]/g, '').replace(/^(東京消防庁|東京国税局|区立|私立|都立|国立(?=筑波))/, '').replace(/^新宿区立/, '').replace(/^早稲田大学坪内博士記念/, '早稲田大学').trim();
    if (/^東京都庁第一/.test(name)) add('東京都庁', 'public', +m[1], +m[2]);
    if (!PUBLIC.test(name) || PRIVATE.test(name)) continue;
    add(name, /美術館|博物館|文庫|迎賓館|宝物殿/.test(name) ? 'sight' : 'public', +m[1], +m[2], 400);
  }
  // streets: their name where they are widest known, again every kilometre and a half
  const runs = new Map<string, { x: number; z: number; rank: number; L: number }[]>();
  for (const st of net.strands) for (const p of st.parts) {
    const name = streetName(p.q.e.name);
    if (!name || !/(通り|街道|坂|横丁|小路|小道|街|ロード|道|銀座)$/.test(name) || p.q.e.level < 0 || /線$|歩道橋|番街通り$^/.test(name)) continue;
    const i = Math.floor((p.from + p.to) / 2);
    (runs.get(name) ?? runs.set(name, []).get(name)!).push({ x: st.x[i], z: st.z[i], rank: RANK[p.q.e.cls], L: p.q.e.length });
  }
  for (const [name, l] of runs) {
    const mine = l.filter((p) => inside(p.x, p.z)), L = mine.reduce((s, p) => s + p.L, 0), here: { x: number; z: number }[] = [];
    if (L < 90) continue;
    // from the middle of what lies here outwards
    const mx = mine.reduce((s, p) => s + p.x * p.L, 0) / L, mz = mine.reduce((s, p) => s + p.z * p.L, 0) / L;
    mine.sort((p, q) => Math.hypot(p.x - mx, p.z - mz) - Math.hypot(q.x - mx, q.z - mz));
    for (const p of mine) if (here.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > 1500)) here.push(p), add(name, 'street', p.x, p.z, 1400);
  }
  for (const n of sights.nodes) if (n.tags.name === '思い出横丁') add(n.tags.name, 'sight', n.x, n.z);
  for (const a of misc.areas) if (a.tags.name === '新宿ゴールデン街' && a.outer[0]) add(a.tags.name, 'sight', ...(centre(a.outer[0]) as [number, number]));
  return out;
}
