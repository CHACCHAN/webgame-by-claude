// Before the first step: gets the survey and the map the city is made from (docs/SHINJUKU.md says what they are and
// what their licences ask for): the ward's own survey whole, its neighbours' buildings and roads for the squares of the
// land round it. Once; what is there already is left alone.
//   CITY_SRC=<empty dir with ~5 GB free> npx tsx tools/city/fetch.ts
// The ground's heights come later, from `dem.ts`, a few hundred small tiles.
import { spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AREA } from './area';
import { toLatLon } from './geo';

const src = process.env.CITY_SRC;
if (!src) throw new Error('CITY_SRC names the directory for the downloads');
const headers = { 'User-Agent': 'map-data-fetch/1.0' };
const have = (f: string) => existsSync(path.join(src, f));
for (const d of ['gml', 'osm']) mkdirSync(path.join(src, d), { recursive: true });

// ---- the survey: PLATEAU's city model of Shinjuku-ku, 2025 (a page of the G-spatial information centre lists it)
const ZIP = 'citygml_2025.zip';
if (!have(ZIP)) {
  const res = await fetch('https://assets.cms.plateau.reearth.io/assets/db/2866b9-e3c2-4bc4-83d3-b7b42e9b85a1/13104_shinjuku-ku_pref_2025_citygml_1_op.zip', { headers });
  if (!res.ok || !res.body) throw new Error(`the survey: ${res.status}`);
  console.log(`the survey: ${(+(res.headers.get('content-length') ?? 0) / 1e6).toFixed(0)} MB`);
  await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(path.join(src, `${ZIP}.part`)));
  renameSync(path.join(src, `${ZIP}.part`), path.join(src, ZIP));
}
/** `unzip` with the names that are wanted: the outlines and heights, none of the pictures */
const take = (names: string[], into: string, flat: boolean) => {
  const r = spawnSync('unzip', ['-q', '-n', ...(flat ? ['-j'] : []), path.join(src, ZIP), ...names, '-d', path.join(src, into)], { stdio: 'inherit' });
  if (r.status) throw new Error(`unzip: ${r.status ?? r.error}`);
};
take(['bldg', 'brid', 'frn', 'tran', 'veg', 'wtr'].map((t) => `udx/${t}/*.gml`), 'gml', true);
take(['codelists/*'], '.', false);

// ---- what lies round the ward: the same survey of its neighbours, by the standard grid squares (45″ × 30″) the land
// covers. A square on a border is whole in the files of either ward, so only the missing ones are asked for.
const square = (lat: number, lon: number) => {
  const a = lat * 1.5, b = lon - 100, a2 = (a % 1) * 8, b2 = (b % 1) * 8;
  return `${Math.floor(a)}${Math.floor(b)}${Math.floor(a2)}${Math.floor(b2)}${Math.floor((a2 % 1) * 10)}${Math.floor((b2 % 1) * 10)}`;
};
const squares = new Set<string>();
for (let i = 0; i <= 32; i++) for (let j = 0; j <= 32; j++) squares.add(square(...toLatLon(AREA.x0 + ((AREA.x1 - AREA.x0) * i) / 32, AREA.z0 + ((AREA.z1 - AREA.z0) * j) / 32)));
type Listed = { cities: { year: number; files: Record<string, { code: string; url: string }[] | undefined> }[] };
const missing = [...squares].sort().filter((code) => !have(`gml/${code}_bldg_6697_op.gml`) || !have(`gml/${code}_tran_6697_op.gml`));
for (let i = 0; i < missing.length; i += 16) {
  const { cities } = (await (await fetch(`https://api.plateauview.mlit.go.jp/datacatalog/citygml/m:${missing.slice(i, i + 16).join()}`, { headers })).json()) as Listed;
  cities.sort((a, b) => b.year - a.year);
  for (const kind of ['bldg', 'tran']) for (const code of missing.slice(i, i + 16)) {
    const name = `gml/${code}_${kind}_6697_op.gml`, there = cities.flatMap((c) => c.files[kind] ?? []).find((f) => f.code === code);
    if (have(name) || !there) continue;
    const res = await fetch(there.url, { headers });
    if (!res.ok || !res.body) throw new Error(`${there.url}: ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(path.join(src, `${name}.part`)));
    renameSync(path.join(src, `${name}.part`), path.join(src, name));
    console.log(name);
  }
}

// ---- the map: OpenStreetMap by way of Overpass, one question after the other
const BOX = '35.6690,139.6680,35.7350,139.7500';
const ASK: Record<string, string> = {
  b_roads: '(way["highway"];);',
  b_misc: `(node["highway"~"traffic_signals|crossing|stop|give_way|bus_stop|street_lamp|turning_circle"];
 node["natural"="tree"]; way["natural"="tree_row"];
 way["leisure"~"park|garden|pitch|playground|track|stadium"]; relation["leisure"~"park|garden|stadium"];
 way["landuse"]; relation["landuse"];
 way["natural"~"water|wood|scrub|grassland"]; relation["natural"~"water|wood"];
 way["waterway"];
 way["railway"]; node["railway"]; way["public_transport"="platform"];
 way["man_made"~"bridge|embankment"]; way["barrier"~"wall|retaining_wall|guard_rail|fence|hedge"];
 node["railway"="subway_entrance"];
 node["place"]; way["place"];
 relation["type"="restriction"];);`,
  bound: 'relation["boundary"="administrative"]["admin_level"="7"]["name"="新宿区"];',
  sights: '(nwr["amenity"~"^(place_of_worship|theatre|library|townhall)$"]["name"]; nwr["tourism"~"museum|gallery|attraction|viewpoint"]["name"]; nwr["historic"]["name"];);',
};
for (const [name, ask] of Object.entries(ASK)) {
  const file = `osm/${name}.json`;
  if (have(file)) continue;
  const body = new URLSearchParams({ data: `[out:json][timeout:170][bbox:${BOX}];\n${ask}\nout body geom;` });
  for (let go = 1; ; go++) {
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers, body });
    const text = await res.text();
    if (res.ok && text.trimEnd().endsWith('}')) {
      writeFileSync(path.join(src, file), text);
      console.log(`${file}: ${(text.length / 1e6).toFixed(1)} MB`);
      break;
    }
    // (the service is busy: it asks to wait, and longer every time)
    if (go === 6 || ![429, 502, 503, 504].includes(res.status)) throw new Error(`${name}: ${res.status} ${text.slice(0, 300)}`);
    console.log(`${name}: ${res.status}, once more in ${15 * 2 ** go} s`);
    await new Promise((r) => setTimeout(r, 15_000 * 2 ** go));
  }
}
