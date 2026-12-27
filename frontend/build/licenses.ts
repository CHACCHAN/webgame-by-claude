import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';

// The libraries and fonts in the build ask that their licence goes with every copy, and a browser gets a copy.
// `/licenses.txt` holds the texts, taken from the packages themselves at every build (linked from the About screen):
// walk the installed production dependencies, including nested versions from the frozen Bun install.

/** what is there for the compiler only and never reaches a browser */
const TYPES = /^(@types\/|csstype$|undici-types$)/;

interface Manifest {
  version: string;
  license?: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const manifest = (dir: string): Manifest => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));

/** Follow package directories even when a library's exports hide its own package.json. */
export function shipped(root: string) {
  const base = resolve(root);
  const shipped = new Map<string, { name: string; path: string; version: string; license: string }>();
  function visit(parent: string) {
    const pkg = manifest(parent);
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies })) {
      if (TYPES.test(name)) continue;
      let dir = parent;
      while (!existsSync(join(dir, 'node_modules', name, 'package.json'))) {
        if (dir === base) {
          if (pkg.dependencies?.[name] && !pkg.optionalDependencies?.[name]) throw Error(`Missing dependency ${name}`);
          break;
        }
        dir = dirname(dir);
      }
      const path = join(dir, 'node_modules', name);
      if (shipped.has(path) || !existsSync(join(path, 'package.json'))) continue;
      const { version, license } = manifest(path);
      shipped.set(path, { name, path: relative(base, path), version, license: license ?? '' });
      visit(path);
    }
  }
  visit(base);
  return [...shipped.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export function licenseText(root: string) {
  const parts = shipped(root).map(({ name, path, version, license }) => {
    const dir = join(root, path), file = existsSync(dir) ? readdirSync(dir).find((f) => /^licen[cs]e(\.|$)/i.test(f)) : undefined;
    let text = file ? readFileSync(join(dir, file), 'utf8').trim() : '';
    if (!text) {
      // (a package without the file says who made it and under what licence in its package.json)
      const own = existsSync(join(dir, 'package.json')) ? (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { author?: string | { name?: string }; homepage?: string; repository?: string | { url?: string } }) : {};
      const by = typeof own.author === 'string' ? own.author : own.author?.name, at = own.homepage ?? (typeof own.repository === 'string' ? own.repository : own.repository?.url);
      text = [`Licence: ${license}`, by && `Copyright (c) ${by}`, at && `The licence's text: ${at}`].filter(Boolean).join('\n');
    }
    return `${'='.repeat(78)}\n${name} ${version}  (${license})\n${'='.repeat(78)}\n\n${text}\n`;
  });
  // (the mark in front: it is read as UTF-8 whatever the server says of it)
  return `\uFEFFTOUGE NOCTURNE: licences of the libraries and fonts in this build\n\n${parts.join('\n')}`;
}

export function licenses(): Plugin {
  let root = '';
  return {
    name: 'touge-licenses',
    configResolved(c) {
      root = c.root;
    },
    configureServer(server) {
      server.middlewares.use('/licenses.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(licenseText(root));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: licenseText(root) });
    },
  };
}
