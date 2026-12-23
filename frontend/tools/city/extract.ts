// Step 1 of the city's data: the survey's files → plain JSON in the game's metres, one line per object.
//   CITY_SRC=<dir with gml/ (PLATEAU udx/*.gml)> CITY_WORK=<dir for the intermediates> npx tsx tools/city/extract.ts [bldg|tran|frn]
import { createWriteStream, mkdirSync } from 'node:fs';
import path from 'node:path';
import { buildings, files, furniture, roadAreas } from './plateau';

const src = path.join(process.env.CITY_SRC ?? '.', 'gml'), work = process.env.CITY_WORK ?? '.';
mkdirSync(work, { recursive: true });
const only = process.argv[2];

async function write<T>(theme: string, name: string, each: (file: string) => Iterable<T>) {
  if (only && only !== theme) return;
  const t0 = performance.now();
  const out = createWriteStream(path.join(work, name));
  let n = 0;
  for (const f of files(src, theme)) {
    let chunk = '';
    for (const o of each(f)) (chunk += JSON.stringify(o) + '\n'), n++;
    if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
  }
  await new Promise<void>((r) => out.end(() => r()));
  console.log(name, n, 'objects', ((performance.now() - t0) / 1000).toFixed(1), 's');
}

await write('bldg', 'buildings.ndjson', buildings);
await write('tran', 'roadareas.ndjson', roadAreas);
await write('frn', 'furniture.ndjson', furniture);
