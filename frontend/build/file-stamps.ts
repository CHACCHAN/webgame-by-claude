import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { crc32 } from 'node:zlib';
import type { Plugin } from 'vite';

/** Under public/, with fixed names, and kept for a week by browsers and at the edge (docker/…/default.conf.template). */
const KEPT = ['audio', 'img', 'models', 'textures'];

/** Every file kept like that, by the address the page asks for, with a stamp of its content. */
export function fileStamps(dir: string): Record<string, string> {
  const stamps: Record<string, string> = {};
  for (const kind of KEPT) {
    const files = readdirSync(join(dir, kind), { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    for (const f of files) {
      const path = join(f.parentPath, f.name);
      stamps[path.slice(dir.length).replaceAll('\\', '/')] = crc32(readFileSync(path)).toString(16).padStart(8, '0');
    }
  }
  return stamps;
}

/** Tells the page the stamps (`src/files.ts` puts them into its requests). Only a build: a dev server keeps nothing. */
export function stampedFiles(): Plugin {
  return {
    name: 'file-stamps',
    apply: (config, env) => env.command === 'build' && config.publicDir !== false,
    config: (config) => ({
      define: { __FILE_STAMPS__: JSON.stringify(fileStamps(resolve(config.root ?? '.', config.publicDir || 'public'))) },
    }),
  };
}
