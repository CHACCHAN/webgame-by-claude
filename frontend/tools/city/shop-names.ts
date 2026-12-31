/**
 * Rebuild the whole city's shopNames.json or just the changed tiles.
 * Run from frontend after generating the pack. Examples
 *   bun tools/city/shop-names.ts
 *   bun tools/city/shop-names.ts --tiles=-8_5,-7_5 --survey
 *   bun tools/city/shop-names.ts --tiles=-8_5,-7_5
 *   bun tools/city/shop-names.ts --tiles=-8_5,-7_5 --check
 * --survey prints one row per tile in the order shops ask for a name,
 * so two revisions can be compared before choosing which tiles to write.
 * --check computes the same allocation without writing and fails on drift.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { PER, TILE, decodeSheet, type CityIndex } from '../../src/game/city/format';
import * as names from '../../src/game/city/giveNames';
import { asked } from '../../src/game/city/shops';
import { withStations } from '../../src/game/city/stations';
import { lifeOf } from '../../src/game/city/towns';

const args = process.argv.slice(2), check = args.includes('--check'), survey = args.includes('--survey');
const selections = args.filter(arg => arg.startsWith('--tiles='));
if ((check && survey) || selections.length > 1 || args.some(arg => arg !== '--check' && arg !== '--survey' && !selections.includes(arg))) {
  throw Error('Usage: shop-names.ts [--tiles=-8_5,-7_5] [--check | --survey]');
}
const targets = selections.length ? new Set(selections[0].slice(8).split(',')) : undefined;
const pack = new URL('../../public/city/shinjuku/', import.meta.url).pathname;
const output = new URL('../../src/game/city/shopNames.json', import.meta.url);
const old = JSON.parse(readFileSync(output,'utf8')) as Record<string,string>;
const index = JSON.parse(readFileSync(pack+'index.json','utf8')) as CityIndex;
const life = index.towns.map(t => lifeOf(t.name));
const fronts: names.Asked[] = [], fixed = new Map<number,number>();
const tiles: { name: string; from: number; to: number }[] = [], order: string[] = [];

// A front of a large building may stand outside its own tile. Keep
// an extra ring around the search distance used in the allocator.
const selected = targets && new Set<string>();
const radius = survey ? 0 : Math.ceil(names.REACH/TILE)+1;
for (const name of targets ?? []) {
  const [i,j] = name.split('_').map(Number);
  if (!Number.isSafeInteger(i) || !Number.isSafeInteger(j) || i+'_'+j !== name) throw Error('Invalid tile '+name);
  for (let a = -radius; a <= radius; a++) for (let b = -radius; b <= radius; b++) selected!.add((i+a)+'_'+(j+b));
}

for (const n of index.sheets) {
  const [i,j] = n.split('_').map(Number);
  const keys = Array.from({length: PER*PER}, (_,k) => (i*PER+k%PER)+'_'+(j*PER+Math.floor(k/PER)));
  order.push(...keys);
  if (selected && !keys.some(key => selected.has(key))) continue;
  const s = withStations(decodeSheet(gunzipSync(readFileSync(pack+n+'.bin'))));
  const start = fronts.length;
  for (const [k,name] of keys.entries()) {
    if (selected && !selected.has(name)) continue;
    const target = !targets || targets.has(name);
    const at = fronts.length, manual: names.Asked[] = [];
    asked.by = (x,z,kind,r,art) => {
      if (!target) fixed.set(fronts.length,names.nameCode(kind,r,art));
      fronts.push([x,z,kind]);
    };
    // A hand-made front is already named and is outside the list
    // of automatic requests. Hold it fixed even on a changed tile.
    const pinned: { front: names.Asked; code: number }[] = [];
    asked.fixed = (x,z,kind,r,art) => {
      manual.push([x,z,kind]);
      if (!survey) pinned.push({front:[x,z,kind],code:names.nameCode(kind,r,art)});
    };
    buildNear(s,k,t => life[t] ?? 0.3,undefined,undefined,undefined,true);
    if (survey) {
      console.log(name, JSON.stringify({asked:fronts.slice(at),manual}));
      fronts.length = 0;
      continue;
    }
    if (target && (fronts.length > at || old[name])) tiles.push({name,from:at,to:fronts.length});
    for (const {front,code} of pinned) {
      fixed.set(fronts.length,code);
      fronts.push(front);
    }
  }
  if (!survey) console.log(n,fronts.length-start);
}
asked.by = null;
delete asked.fixed;
for (const name of targets ?? []) if (!order.includes(name)) throw Error('Outside the city pack: '+name);

if (!survey) {
  const result: Record<string,string> = targets ? {...old} : {};
  const codes = names.giveNames(fronts,6,fixed);
  let changed = 0;
  for (const {name,from,to} of tiles) {
    const text = names.written(codes.slice(from,to));
    if (text) result[name] = text;
    else delete result[name];
    if (text !== (old[name] ?? '')) {
      changed++;
      if (targets) console.log(name,(old[name]?.length ?? 0)/2,'->',text.length/2);
    }
  }
  // Keep untouched entries even if this checkout no longer has a sheet.
  if (targets) for (const name of Object.keys(old)) if (!order.includes(name)) order.push(name);
  const keys = order.filter(k => result[k]);
  const body = '{\n'+keys.map(k => '"'+k+'": "'+result[k]+'"').join(',\n')+'\n}\n';
  if (check) {
    if (body !== readFileSync(output,'utf8')) throw Error('Update shopNames.json for the requested tiles');
  } else writeFileSync(output, body);
  console.log(tiles.length,'target tiles with names,',changed,'changed,',fixed.size,'fixed names');
  const near = (r: number, of: (c: number) => number) => {
    let n = 0;
    for (const [i,a] of fronts.entries()) if (!fixed.has(i) && fronts.some((b,j) => i !== j && a[2] === b[2] && of(codes[i]) === of(codes[j]) && Math.hypot(a[0]-b[0],a[1]-b[1]) < r)) n++;
    return (100*n/Math.max(1,fronts.length-fixed.size)).toFixed(1)+' %';
  };
  console.log(fronts.length-fixed.size,'fronts; same name within 60 m:',near(60,c => Math.floor(c/12)), 'in the same colours:',near(60,c => c), 'within 100 m:',near(100,c => c));
}
