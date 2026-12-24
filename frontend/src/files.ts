/**
 * What lies under public/ keeps its name when its content changes, and browsers and the edge keep it for a week: whoever
 * had played before got the last version's models and pictures with this version's code. So everything there is asked for
 * with a stamp of its content (the build works them out: build/file-stamps.ts). What has changed comes anew, the rest
 * out of the browser's own store.
 */
declare const __FILE_STAMPS__: Record<string, string>;
const stamps: Record<string, string> = typeof __FILE_STAMPS__ === 'undefined' ? {} : __FILE_STAMPS__;

/** The address to ask for a file at `path` (`/models/…`, `/textures/…`, `/audio/…`, `/img/…`). */
export const asset = (path: string): string => (stamps[path] ? `${path}?v=${stamps[path]}` : path);
