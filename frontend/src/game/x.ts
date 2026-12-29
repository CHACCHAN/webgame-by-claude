/** scratch: what a trial leaves out (`?x=a,b`) */
const list = new Set((new URLSearchParams(globalThis.location?.search ?? '').get('x') ?? '').split(','));
export const X = (name: string) => list.has(name);
export const XN = (name: string, other: number) => { const f = [...list].find((s) => s.startsWith(name + ':')); return f ? +f.slice(name.length + 1) : other; };
