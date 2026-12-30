// The town's trains as they are drawn: the game's own train models (`public/models/trains`), each car baked down to a
// few thousand triangles and one picture for all lines (`tools/traffic-trains.ts`). A line's livery is a square of that
// picture; in every square the parts of a car lie at the same places, so lines with the same train share their meshes
// (but for a leading car whose displays hang elsewhere: it has a mesh of its own, and shares the middle cars).
//
// Used by the game and by that tool: no DOM here.

/** texels of a livery's square; the picture is `SIDE` squares wide and high */
export const BLOCK = 1024, SIDE = 2;
/** m of a car a square shows: along it (−10 … 10), up (from `FOOT`), across */
export const LONG = 20, HIGH = 4.2, FOOT = -0.05, WIDE = 3.1;
/** where a car's parts lie in its square (texels: x, y, width, height) */
export const CHARTS = {
  /** the leading car from its left and from its right, a middle car (the same from both) */
  left: [0, 0, 1024, 256],
  right: [0, 256, 1024, 256],
  mid: [0, 512, 1024, 256],
  front: [0, 768, 256, 256],
  roof: [256, 768, 640, 96],
  midRoof: [256, 864, 640, 96],
  /** the lit displays, as the model's own picture holds them */
  led: [256, 960, 640, 64],
  end: [896, 768, 128, 256],
} as const;
export type Chart = keyof typeof CHARTS;

/**
 * Where a place of a car (x left, y up, z forward) lies in its square, 0 … 1 (v downwards). The sides are seen from
 * outside; a middle car's two sides are one picture, turned round.
 */
export function onChart(c: Chart, x: number, y: number, z: number): [number, number] {
  const [x0, y0, w, h] = CHARTS[c], up = 1 - (y - FOOT) / HIGH;
  let u = 0, v = up;
  if (c === 'left') u = 0.5 - z / LONG;
  else if (c === 'right') u = 0.5 + z / LONG;
  else if (c === 'mid') u = x > 0 ? 0.5 - z / LONG : 0.5 + z / LONG;
  else if (c === 'front') u = 0.5 + x / WIDE;
  else if (c === 'end') u = 0.5 - x / WIDE;
  else (u = 0.5 - z / LONG), (v = 0.5 - x / WIDE);
  const clip = (a: number, n: number) => Math.min(1 - 0.5 / n, Math.max(0.5 / n, a));
  return [(x0 + clip(u, w) * w) / BLOCK, (y0 + clip(v, h) * h) / BLOCK];
}

/** what a corner is part of: the body, a head lamp, a tail lamp, a lit display, the pantograph (not every car has one) */
export const PART = { body: 0, head: 1, tail: 2, led: 3, pantograph: 4 } as const;

export interface CarMesh {
  /** `<model>-<head or mid>-near`, or `<head or mid>-far` (one for all models); a head has its cab ahead */
  name: string;
  /** mm; ÷ 127, and the part; ÷ 65535 of the livery's square */
  position: Int16Array;
  normal: Int8Array;
  uv: Uint16Array;
  index: Uint16Array;
}
export interface TrainCars {
  stamp: string;
  /** the liveries in the order of their squares (`public/models/trains/<id>.glb`), and the model each is painted on (`e233`; `e233-saikyo`: a head of its own) */
  liveries: { id: string; model: string }[];
  /** the lamps of a leading car: x (both sides), y, z, half their size (m) */
  lamps: Record<string, { head: number[]; tail: number[] }>;
  meshes: CarMesh[];
}

const pad = (n: number) => (n + 3) & ~3;
export function packTrains(t: TrainCars): Uint8Array {
  const { meshes, ...head } = t, text = new TextEncoder().encode(JSON.stringify({ ...head, meshes: meshes.map((m) => ({ name: m.name, corners: m.position.length / 3, faces: m.index.length / 3 })) }));
  const parts = meshes.flatMap((m) => [m.position, m.normal, m.uv, m.index]), out = new Uint8Array(4 + pad(text.length) + parts.reduce((s, a) => s + pad(a.byteLength), 0));
  new DataView(out.buffer).setUint32(0, text.length, true);
  out.set(text, 4);
  let at = 4 + pad(text.length);
  for (const a of parts) out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at), (at += pad(a.byteLength));
  return out;
}
export function readTrains(b: Uint8Array): TrainCars {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as Omit<TrainCars, 'meshes'> & { meshes: { name: string; corners: number; faces: number }[] };
  let at = 4 + pad(n);
  const take = (bytes: number) => {
    const a = b.slice(at, at + bytes).buffer;
    at += pad(bytes);
    return a;
  };
  return { ...head, meshes: head.meshes.map(({ name, corners, faces }) => ({ name, position: new Int16Array(take(corners * 6)), normal: new Int8Array(take(corners * 4)), uv: new Uint16Array(take(corners * 4)), index: new Uint16Array(take(faces * 6)) })) };
}
