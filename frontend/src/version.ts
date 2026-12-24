// The game's version: written once, in package.json (vite.config.ts hands it in). AGENTS.md "Version" says when it moves.
declare const __APP_VERSION__: string;

// (a tool in Node has no build that says it)
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

/**
 * The address of a file that has to fit this build's code: a picture whose layout is in the code, files that belong
 * together. Under /models/ and /textures/ names are fixed and kept for a week, by browsers and at the edge: without the
 * version, whoever has played before gets the last one's.
 */
export const ofThisVersion = (url: string) => `${url}?v=${APP_VERSION}`;

/** as shown to the player: 2.0.0 → v2.0, 2.0.3 → v2.0.3 */
export function versionLabel(version = APP_VERSION): string {
  return 'v' + version.replace(/^(\d+\.\d+)\.0$/, '$1');
}
