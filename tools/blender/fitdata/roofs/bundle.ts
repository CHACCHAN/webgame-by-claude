// In models, run from the chosen frontend with Bun before starting the
// browser. Keep the original unsplit GLBs so loaded.cjs can audit them.
import { mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

if (!process.argv[2]) throw Error('Usage: bun bundle.ts NEW_PREVIEW_DIRECTORY');
const outDir = resolve(process.argv[2]);
const root = process.cwd();
const client = createRequire(resolve(root, 'package.json'));
const { build } = await import(client.resolve('vite'));
const { TRAIN_INFO } = await import(resolve(root, 'src/game/vehicle/trains.ts'));

mkdirSync(outDir);
await build({ root, publicDir: false, build: { outDir, emptyOutDir: false } });
for (const name of readdirSync(resolve(root, 'public'))) {
  symlinkSync(resolve(root, 'public', name), resolve(outDir, name));
}
// Read variant colours from the same checkout, just as in dev mode.
const palette = Object.fromEntries(Object.entries(TRAIN_INFO).map(([id, info]) => [
  id, { liveries: (info as { liveries?: unknown[] }).liveries },
]));
writeFileSync(resolve(outDir, 'lines.js'), 'export const TRAIN_INFO = '+JSON.stringify(palette)+';\n');
