import * as THREE from 'three';
import { mergedBounds } from './sceneryBounds';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { SHOULDER, type classifySides } from '../track/roadGeometry';
import { clamp, lerp, rng } from '../util/math';
import type { CourseId } from '../track/courses';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, materialEmissive, texture, uv } from 'three/tsl';
import { bendBoards, MACHINES, machinesSide, Shape, roofSpans, type LampBase } from './roadside';
import { concreteMaterial, metalMaterial } from './structureMaterials';
import { drawSignFace, type SignKind } from './textures';
import { wetness } from './weather';
import { retroreflective } from './retroreflect';

type Sides = ReturnType<typeof classifySides>;

/** One level for the three vending machines, their foundation and the shelter.
 * The backs stand just short of the retaining wall's foot at out = 0.95. */
export function vendingSite(track: Track, terrain: TerrainData, sides: Sides) {
  const i = MACHINES.at, side = machinesSide(sides.right);
  const yaw = track.heading[i] + side * Math.PI / 2;
  const out = track.width[i] / 2 + SHOULDER + 0.48;
  let top = -Infinity;
  for (let k = 0; k < 3; k++) {
    const p = track.pointAt(i + k * 1.3, side * (out + 0.4));
    top = Math.max(top, terrain.heightAt(p.x, p.z) + 0.03, p.y + 0.05);
  }
  return { i, side, yaw, out, top, centre: track.pointAt(i + 1.3, side * out) };
}

export interface TougeStructuresResult {
  group: THREE.Group;
  keepOut: { x: number; z: number; r: number }[];
  update(time: number): void;
}

// One opaque atlas for both the sign faces and the separate night artwork. A face carries
// its own second UV and flags, so neither a mip nor a neighbouring tile can make it glow.
const AW = 1024, AH = 1536;
type Rect = [number, number, number, number];
const RECTS = {
  start: [0, 0, 1024, 160],
  finish: [0, 160, 1024, 160],
  tunnel: [0, 320, 512, 160],
  ledInfo: [512, 320, 512, 160],
  zebra: [512, 816, 512, 128],
  bridgeKanji: [0, 976, 128, 384],
  bridgeKana: [128, 976, 128, 384],
  chevronL: [264, 984, 240, 240],
  chevronR: [520, 984, 240, 240],
  kanban: [776, 984, 240, 240],
  bendL: [264, 1256, 240, 240],
  bendR: [520, 1256, 240, 240],
  speed40: [776, 1256, 240, 240],
} satisfies Record<string, Rect>;
type Face = keyof typeof RECTS;
const LIT: Partial<Record<Face, Rect>> = {
  start: [0, 480, 1024, 160],
  finish: [0, 640, 1024, 160],
  ledInfo: [0, 800, 512, 160],
};
const ROAD_FACES: SignKind[] = ['chevronL', 'chevronR', 'kanban', 'bendL', 'bendR', 'speed40'];

const NAMES: Record<string, { shed: string; shedEn: string; bridge: string; bridgeKana: string; info: [string, string] }> = {
  'oboro-downhill': { shed: '朧洞門', shedEn: 'Oboro Rock Shed', bridge: '朧谷橋', bridgeKana: 'おぼろだにばし', info: ['この先 急カーブ連続', '速度落とせ'] },
  'kirifuri-lakeside': { shed: '霧降洞門', shedEn: 'Kirifuri Rock Shed', bridge: '霧降大橋', bridgeKana: 'きりふりおおはし', info: ['この先 カーブ連続', '霧に注意'] },
  'tenrou-skyline': { shed: '天狼洞門', shedEn: 'Tenrou Rock Shed', bridge: '天狼橋', bridgeKana: 'てんろうばし', info: ['この先 横風注意', '速度落とせ'] },
};

function buildTougeSignAtlas(courseId: CourseId, track: Track, board?: { name: string; roman: string }) {
  const col = document.createElement('canvas');
  col.width = AW;
  col.height = AH;
  const g = col.getContext('2d')!;
  g.fillStyle = '#14171c';
  g.fillRect(0, 0, AW, AH);

  const jpFont = '"Zen Kaku Gothic New", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
  const serif = '"Shippori Mincho", "Noto Serif CJK JP", "Noto Serif JP", serif';
  const enFont = '"Saira", "Segoe UI", sans-serif';
  const names = NAMES[courseId] ?? NAMES['oboro-downhill'];
  const courseJp = board?.name ?? '朧峠';
  const courseEn = board?.roman ?? 'OBORO PASS';
  const accent = courseId === 'kirifuri-lakeside' ? '#26a8b8' : courseId === 'tenrou-skyline' ? '#e88e24' : '#d62839';

  // the race's own start and finish gates (a closed-road event's banner): the one thing here that is the game's
  const drawGantry = (face: 'start' | 'finish', tag: 'START' | 'FINISH', sub: string) => {
    const ctx = g;
    for (const isEm of [false, true]) {
      const [x, y, w, h] = isEm ? LIT[face]! : RECTS[face];
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = isEm ? '#0b0e14' : '#10141c';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, w, 12);
      const sq = 20;
      for (let rx = 0; rx < w; rx += sq) {
        const colIdx = Math.floor(rx / sq);
        ctx.fillStyle = colIdx % 2 === 0 ? (isEm ? '#b8c4d4' : '#eceef2') : '#12151a';
        ctx.fillRect(x + rx, y + h - 22, sq, 11);
        ctx.fillStyle = colIdx % 2 === 1 ? (isEm ? '#b8c4d4' : '#eceef2') : '#12151a';
        ctx.fillRect(x + rx, y + h - 11, sq, 11);
      }
      ctx.fillStyle = isEm ? '#dce8ff' : '#f4f6fa';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 32px ${jpFont}`;
      ctx.fillText(courseJp, x + 60, y + 58);
      ctx.fillStyle = isEm ? '#96b4dc' : '#a8b8d0';
      ctx.font = `700 20px ${enFont}`;
      ctx.fillText(courseEn, x + 60, y + 100);
      ctx.textAlign = 'center';
      ctx.fillStyle = tag === 'START' ? '#ffffff' : '#ffe478';
      ctx.font = `900 72px ${enFont}`;
      ctx.fillText(tag, x + w * 0.56, y + 76);
      ctx.textAlign = 'right';
      ctx.fillStyle = isEm ? '#a8c8f0' : '#cdd8e8';
      ctx.font = `700 20px ${enFont}`;
      ctx.fillText(sub, x + w - 60, y + 76);
      ctx.restore();
    }
  };
  drawGantry('start', 'START', 'TOUGE NOCTURNE');
  drawGantry('finish', 'FINISH', 'TOUGE NOCTURNE');

  // the rock shed's name plate on the portal: cast plate, name, 延長 as built, the roman name (not lit)
  {
    const [x, y, w, h] = RECTS.tunnel;
    const shed = roofSpans(track)[0];
    const len = shed ? Math.round((shed[1] - shed[0]) / 5) * 5 : 0;
    g.fillStyle = '#3b3e3c';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#8c908a';
    g.lineWidth = 6;
    g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    g.fillStyle = '#eeeee6';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 64px ${serif}`;
    g.fillText(names.shed, x + w / 2, y + 62);
    g.font = `600 24px ${jpFont}`;
    g.fillText(`${names.shedEn}    延長 ${len}m`, x + w / 2, y + 124);
  }

  // LED road information board (道路情報板): the standing warning of this road, nothing that claims a live condition
  {
    const ctx = g;
    for (const isEm of [false, true]) {
      const [x, y, w, h] = isEm ? LIT.ledInfo! : RECTS.ledInfo;
      ctx.fillStyle = isEm ? '#040507' : '#12151a';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isEm ? '#000000' : '#4a525e';
      ctx.lineWidth = 8;
      ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ff9d1c';
      ctx.font = `700 40px ${jpFont}`;
      ctx.fillText(names.info[0], x + w / 2, y + 54);
      ctx.fillText(names.info[1], x + w / 2, y + 110);
    }
  }

  // yellow & black hazard stripes on the rock shed's piers (ゼブラ板): retroreflective sheeting, not lit (its share
  // of `signMat` in `buildTougeStructures`, `retroreflect.ts`; until 12-16 the emissive map gave it a glow of its own)
  {
    const [x, y, w, h] = RECTS.zebra;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = '#f2c118';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#141518';
    for (let sx = -h; sx < w + h; sx += 64) {
      g.beginPath();
      g.moveTo(x + sx, y + h);
      g.lineTo(x + sx + 32, y + h);
      g.lineTo(x + sx + 32 + h, y);
      g.lineTo(x + sx + h, y);
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  // bridge post plates (親柱): the name in kanji on the left post, in kana on the right, written top to bottom
  // (cast bronze, not lit)
  const vertical = (rect: Rect, text: string, family: string) => {
    const [x, y, w, h] = rect;
    g.fillStyle = '#4a3f2c';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#a08a5a';
    g.lineWidth = 5;
    g.strokeRect(x + 7, y + 7, w - 14, h - 14);
    const chars = [...text];
    const step = Math.min(84, (h - 40) / chars.length);
    g.fillStyle = '#e8dcb8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(step * 0.86)}px ${family}`;
    chars.forEach((ch, k) => g.fillText(ch, x + w / 2, y + h / 2 + (k - (chars.length - 1) / 2) * step));
  };
  vertical(RECTS.bridgeKanji, names.bridge, serif);
  vertical(RECTS.bridgeKana, names.bridgeKana, jpFont);

  const pass = courseId === 'kirifuri-lakeside' ? { name: '霧降峠', roman: 'Kirifuri Pass' } : board;
  const text = pass && { ...pass, altitude: Math.round(track.pointAt(18).y) };
  for (const kind of ROAD_FACES) {
    const [x, y, w, h] = RECTS[kind];
    g.save();
    // The plate itself has the round or diamond outline. Extend its base colour into
    // the margins for smaller mip levels, including outside the old transparent corners.
    g.fillStyle = kind === 'speed40' ? '#fff' : kind === 'kanban' ? '#1d4f8f' : '#f2c21a';
    g.fillRect(x - 8, y - 8, w + 16, h + 16);
    g.translate(x, y);
    g.scale(w / 256, h / 256);
    g.textAlign = 'start';
    g.textBaseline = 'alphabetic';
    drawSignFace(g, kind, text);
    g.restore();
  }
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// All primitives arrive in their own frame. Project the boxes before rotating them;
// unwrap the pipe wall by its circumference and map the end caps in their plane.
function metricUV(g: THREE.BufferGeometry) {
  const { position: p, normal: n, uv } = g.attributes;
  if (g instanceof THREE.CylinderGeometry) {
    const { height, radiusBottom, radiusTop } = g.parameters;
    const circumference = Math.PI * (radiusTop + radiusBottom);
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(n.getY(i)) > 0.99) uv.setXY(i, p.getX(i), p.getZ(i));
      else uv.setXY(i, uv.getX(i) * circumference, uv.getY(i) * height);
    }
  } else if (g instanceof THREE.BoxGeometry) {
    const { width, height, depth } = g.parameters;
    for (let i = 0; i < p.count; i++)
      uv.setXY(i, uv.getX(i) * (n.getX(i) ? depth : width), uv.getY(i) * (n.getY(i) ? depth : height));
  }
}

// The low path and the lamp housings keep plain vertex colours. The detailed steel uses
// the roadside's packed colour, height, metalness and roughness, including painted members.
function surface(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, kind: 'plain' | 'metal' | 'concrete', base = 1) {
  const p = g.attributes.position;
  if (kind !== 'plain') metricUV(g);
  if (kind === 'concrete') return g;
  const c = new THREE.Color(color);
  const tint = new THREE.Uint8BufferAttribute(new Uint8Array(p.count * 4), 4, true);
  if (kind === 'metal') {
    const pbr = new THREE.Uint16BufferAttribute(new Uint16Array(p.count * 2), 2, true);
    const paint = c.r < 0.12;
    for (let i = 0; i < p.count; i++) {
      tint.setXYZW(i, c.r, c.g, c.b, clamp(base + p.getY(i), 0, 1));
      pbr.setXY(i, paint ? 0.17 : 0.63, paint ? 0.54 : 0.43);
    }
    return g.setAttribute('tint', tint).setAttribute('pbr', pbr);
  }
  for (let i = 0; i < p.count; i++) tint.setXYZW(i, c.r, c.g, c.b, 1);
  return g.deleteAttribute('uv').setAttribute('color', tint);
}

type Point = [number, number];
/** Horizontal rings of a cast post or coping. The profile gives (height, inset) in metres.
 * Run the formwork continuously around the clipped corners. */
function castPost(w: number, d: number, chamfer: number, profile: Point[]) {
  const shape = new Shape();
  const rings = profile.map(([y, inset]) => {
    const x = w / 2 - inset, z = d / 2 - inset, c = chamfer;
    return [[x, z - c], [x - c, z], [-x + c, z], [-x, z - c], [-x, -z + c], [-x + c, -z], [x - c, -z], [x, -z + c]]
      .map(([u, v]) => new THREE.Vector3(u, y, v));
  });
  for (let k = 1; k < rings.length; k++) {
    const a = rings[k - 1], b = rings[k];
    let u = 0;
    for (let i = a.length - 1; i >= 0; i--) {
      const j = (i + 1) % a.length;
      shape.quad(a[j], a[i], b[i], b[j], u, profile[k - 1][0]);
      u += a[j].distanceTo(a[i]);
    }
  }
  const top = rings[rings.length - 1], n = new THREE.Vector3(0, 1, 0);
  const start = shape.count;
  for (const p of top) {
    const i = shape.vertex(p, n, p.x + w / 2, p.z + d / 2 + p.y);
    if (i >= start + 2) shape.idx.push(start, i, i - 1);
  }
  return shape.geometry()!;
}

/** Counter-clockwise as seen by the driver. Match the artwork's original 256 px mask. */
function outline(face: Face): Point[] {
  if (face === 'speed40') return Array.from({ length: 32 }, (_, i) => {
    const a = Math.PI * i / 16;
    return [Math.cos(a) * 120 / 256, Math.sin(a) * 120 / 256];
  });
  if (face === 'bendL' || face === 'bendR') {
    const r = 88 * Math.SQRT2 / 256;
    return [[0, -r], [r, 0], [0, r], [-r, 0]];
  }
  return [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
}

function signFace(w: number, h: number, face: Face) {
  const [x, y, tw, th] = RECTS[face];
  const lit = LIT[face];
  const cast = face === 'bridgeKana' || face === 'bridgeKanji' || face === 'tunnel';
  const sheet = !lit && !cast && face !== 'kanban';
  const front = new Shape();
  const n = new THREE.Vector3(0, 0, 1);
  const uv1: number[] = [], response: number[] = [];
  for (const [u, v] of outline(face)) {
    // The hazard tape is a 4:1 strip fitted to a 1:4 pier. Keep the diagonals at 45 degrees.
    const s = face === 'zebra' ? 0.5 + v : 0.5 + u;
    const t = face === 'zebra' ? 0.5 - u : 0.5 - v;
    const i = front.vertex(new THREE.Vector3(w * u, h * v, 0), n, (x + tw * s) / AW, 1 - (y + th * t) / AH);
    if (i > 1) front.idx.push(0, i - 1, i);
    if (lit) uv1.push((lit[0] + lit[2] * s) / AW, 1 - (lit[1] + lit[3] * t) / AH);
    else uv1.push(0, 0);
    response.push(sheet ? 255 : 0, lit ? 255 : 0, cast ? 152 : 0, cast ? 125 : sheet ? 89 : 115);
  }
  return front.geometry()!
    .setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2))
    .setAttribute('response', new THREE.Uint8BufferAttribute(response, 4, true));
}

/** A folded edge and a plain closed back, in the steel mesh. No second copy of the face or its return. */
function backing(w: number, h: number, face: Face, depth: number) {
  const back = new Shape();
  const n = new THREE.Vector3(0, 0, -1);
  const path = outline(face).map(([u, v]) => new THREE.Vector3(u * w, v * h, -depth));
  for (const p of path) {
    const i = back.vertex(p, n, p.x, p.y);
    if (i > 1) back.idx.push(0, i, i - 1);
  }
  path.forEach((a, k) => {
    const b = path[(k + 1) % path.length];
    back.quad(a, b, b.clone().setZ(0), a.clone().setZ(0));
  });
  return back.geometry()!;
}

/** Folded channel with the strap bent around the back of the post. The plate closes its front. */
function signChannel(width: number, offset: number) {
  const x = width / 2, y = 0.024, z = -0.036;
  const edge: Point[] = [[-x, 0], [-x, z], [offset - 0.05, z], [offset - 0.04, -0.1], [offset, -0.122],
    [offset + 0.04, -0.1], [offset + 0.05, z], [x, z], [x, 0]];
  const channel = new Shape();
  const top = edge.map(([u, v]) => new THREE.Vector3(u, y, v));
  const bottom = top.map(p => p.clone().setY(-y));
  for (let i = 1; i < edge.length; i++) channel.quad(top[i - 1], top[i], bottom[i], bottom[i - 1]);
  channel.quad(top[0], top[8], top[7], top[1]);
  channel.quad(bottom[1], bottom[7], bottom[8], bottom[0]);
  return channel.geometry()!;
}

// The retro share is part of the shader key. Reuse the same node across all passes.
const signResponse = attribute('response', 'vec4');
const sheeting = signResponse.x;
function faceMaterial(map: THREE.Texture) {
  const mat = new MeshStandardNodeMaterial({ map, emissive: '#ffffff', emissiveIntensity: 1.15 });
  mat.name = 'touge-signs';
  mat.emissiveNode = materialEmissive.mul(texture(map, uv(1)).rgb).mul(signResponse.y);
  mat.metalnessNode = signResponse.z;
  mat.roughnessNode = signResponse.w.mul(wetness.mul(-0.27).add(1));
  return retroreflective(mat, 'sheet', sheeting);
}

/**
 * What the three Japanese passes have beyond the modelled roadside (`roadside.ts`): the race's start and finish
 * gates, the summit's vending shelter, one road information board at the pass' top, the rock sheds' name plates and
 * pier boards, the bridges' posts (親柱) with their plates, and Tenrou's crosswind sock.
 *
 * Realism first (owner 12-03): only what such a road in Japan has. Taken out after the strict check of that day:
 * the route guide sign with no junction, a second LED board with English, animated LED chevrons at every hairpin,
 * steel arches on the curved girder bridges, the bridge posts' lanterns, utility poles with no wires, the rock sheds'
 * beacons and lit "cat's-eyes", Oboro's lookout behind a closed guardrail, Kirifuri's torii standing in the lake, pier
 * (buried in the bank) and onsen inn, Tenrou's toll plaza (its booths behind the barriers, no lane to stop at),
 * observatory and relay tower (both on slopes below the road, with aviation lights). Merged per material: a handful
 * of draw calls.
 */
export function buildTougeStructures(
  track: Track,
  terrain: TerrainData,
  sides: Sides,
  nightEmissive: THREE.MeshStandardMaterial[],
  opts: { courseId?: CourseId; board?: { name: string; roman: string }; shadows: boolean; roadSigns?: boolean; detail?: number; bases?: readonly LampBase[] },
): TougeStructuresResult {
  const group = new THREE.Group();
  group.name = 'touge-structures';
  const keepOut: { x: number; z: number; r: number }[] = [];

  // Infer courseId cleanly even in unit tests where opts.courseId might be omitted
  const courseId: CourseId =
    opts.courseId ??
    (terrain.landform.features.turbines?.length
      ? 'tenrou-skyline'
      : terrain.landform.waterLevel !== null && terrain.landform.waterLevel > 100
        ? 'kirifuri-lakeside'
        : 'oboro-downhill');

  const atlas = buildTougeSignAtlas(courseId, track, opts.board);
  const detailed = !!opts.detail;

  // buckets merged into one mesh per material
  const solid: THREE.BufferGeometry[] = [];
  const metal: THREE.BufferGeometry[] = [];
  const litCool: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];

  const UP = new THREE.Vector3(0, 1, 0);
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3(1, 1, 1);

  /** Place a colored primitive in world space at (x, y, z) with yaw rotation around +Y. */
  const putW = (bucket: THREE.BufferGeometry[], raw: THREE.BufferGeometry, col: THREE.ColorRepresentation, x: number, y: number, z: number, yaw = 0, base = 1) => {
    const g = surface(raw, col, !detailed || bucket === litCool ? 'plain' : bucket === solid ? 'concrete' : 'metal', base);
    if (yaw !== 0) g.rotateY(yaw);
    g.translate(x, y, z);
    bucket.push(g);
  };

  /** Place a colored primitive in track coordinates: s along road, lat (+ = right), h above road y, extraYaw relative to road heading. */
  const putT = (bucket: THREE.BufferGeometry[], raw: THREE.BufferGeometry, col: THREE.ColorRepresentation, s: number, lat: number, h: number, extraYaw = 0) => {
    const sc = clamp(s, 0, track.count - 1);
    const p = track.pointAt(sc, lat, new THREE.Vector3());
    putW(bucket, raw, col, p.x, p.y + h, p.z, track.headingAt(sc) + extraYaw, h);
  };

  const putSign = (w: number, h: number, face: Face, p: THREE.Vector3, yaw: number, depth = 0) => {
    signs.push(signFace(w, h, face).rotateY(yaw).translate(p.x, p.y, p.z));
    if (depth > 0) {
      const rim = face === 'bridgeKanji' || face === 'bridgeKana' ? '#88683f' : LIT[face] ? '#242933' : '#9da3a6';
      putW(metal, backing(w, h, face, depth), rim, p.x, p.y, p.z, yaw);
    }
  };
  const putSignT = (w: number, h: number, face: Face, s: number, lat: number, yOff: number, extraYaw = 0, depth = 0) => {
    const p = track.pointAt(s, lat).addScaledVector(UP, yOff);
    putSign(w, h, face, p, track.headingAt(s) + Math.PI + extraYaw, depth);
  };

  /** Place a 3D strut cylinder connecting two world points a → b. */
  const putStrut = (bucket: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, r: number, col: THREE.ColorRepresentation, segs = 6) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    if (len < 0.05) return;
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    // Struts are above the spray zone. Their local Y is the length along the tube.
    const g = surface(new THREE.CylinderGeometry(r, r, len, segs, 1, true), col, detailed ? 'metal' : 'plain', 1 + len / 2);
    tmpQ.setFromUnitVectors(UP, d.normalize());
    tmpM.compose(mid, tmpQ, tmpS);
    g.applyMatrix4(tmpM);
    bucket.push(g);
  };

  // The post belongs behind the face. On a cut, seat it on the far lip of the open gutter.
  const bases = opts.bases ?? [];
  const roadsideSign = (s: number, side: number, face: SignKind, size: number, height: number, turn = 0) => {
    const i = clamp(Math.round(s), 0, track.count - 1);
    const p = track.pointAt(i, side * (track.width[i] / 2 + SHOULDER + 0.5));
    const yaw = track.heading[i] + Math.PI + turn;
    const depth = 0.018, postZ = -0.089;
    const valley = (side > 0 ? sides.right : sides.left).valley[i];
    const diamond = face === 'bendL' || face === 'bendR';
    const offset = valley ? 0 : (side * (diamond ? 0.185 : 0.21) - postZ * Math.sin(turn)) / Math.cos(turn);
    const centre = height + size * 0.4;
    const spacing = size * (diamond ? 0.13 : 0.19);
    // At low quality only the asphalt skirt or the sloping outer kerb sits under the pole.
    const foot = detailed ? (valley ? -0.46 : -0.06) : -0.9;
    const top = centre + spacing + 0.045;
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(UP, yaw).add(p);
    const pole = at(offset, (foot + top) / 2, postZ);
    putW(metal, new THREE.CylinderGeometry(0.036, 0.041, top - foot, 6), '#9aa0a6', pole.x, pole.y, pole.z, yaw, (foot + top) / 2);
    putSign(size, size, face, at(0, centre, 0), yaw, depth);
    const width = size * (diamond ? 0.61 : 0.8);
    for (const dy of [-spacing, spacing]) {
      const rail = at(0, centre + dy, -depth);
      putW(metal, signChannel(width, offset), '#858c92', rail.x, rail.y, rail.z, yaw);
    }
  };
  if (opts.roadSigns) {
    for (const { dir, stations, warning } of bendBoards(track, bases)) {
      // The outside chevrons turn in towards the approach. Keep the 202 warning
      // sign on the left, 45 m before the bend, with its arrow pointing into the bend.
      for (const s of stations) roadsideSign(s, dir, dir > 0 ? 'chevronL' : 'chevronR', 0.75, 0.9, -dir * 0.5);
      roadsideSign(warning, -1, dir > 0 ? 'bendL' : 'bendR', 0.8, 1.8);
    }
    for (const s of [track.startS + 60, (track.startS + track.finishS) / 2]) {
      let i = Math.round(s);
      while (i < track.finishS - 40 && (track.zone[i] === 'rockshed' || track.zone[i] === 'bridge' || Math.abs(track.curvature[i]) > 1 / 60)) i += 5;
      roadsideSign(i, -1, 'speed40', 0.7, 1.8);
    }
    roadsideSign(18, sides.right.valley[18] ? -1 : 1, 'kanban', 1.6, 1.4);
  }

  // =========================================================================
  // 1. START & FINISH GATES: the race's own markers (banner + two floodlights over the line). No start lights, kerbs,
  //    accent strips or cones: owner 12-03, a mountain road is not a circuit
  // =========================================================================
  for (const [s, isStart] of [[track.startS, true], [track.finishS, false]] as const) {
    const i = clamp(Math.round(s), 0, track.count - 1);
    const hw = track.width[i] / 2 + SHOULDER + 0.9;
    const span = hw * 2;
    const hDeck = 6.2;
    const towerH = 7.6;

    // Twin 4-leg steel lattice truss towers + concrete footings safely outside shoulders
    for (const side of [-1, 1]) {
      const lat = side * hw;
      const baseP = track.pointAt(i, lat, new THREE.Vector3());
      const gY = Math.min(baseP.y, terrain.heightAt(baseP.x, baseP.z)) - 0.5;
      const footH = baseP.y + 0.65 - gY;
      const footing = castPost(1.15, 1.35, 0.06, [[0, 0], [footH - 0.05, 0], [footH, 0.05]]);
      putW(solid, footing, '#7a7e84', baseP.x, gY, baseP.z, track.heading[i]);
      putT(metal, new THREE.BoxGeometry(0.95, 0.045, 0.98), '#737a82', i, lat, 0.67);

      // 4 vertical steel chords per tower
      for (const dx of [-0.36, 0.36]) {
        for (const dz of [-0.38, 0.38]) {
          putT(metal, new THREE.BoxGeometry(0.11, towerH, 0.11).translate(dx, 0, dz), '#9aa2ac', i, lat, 0.65 + towerH / 2);
        }
      }
      // The chords are tied together with alternating diagonal webs.
      // One finish tower shares its footing with a lamp. Seat the inboard
      // ties further along the same transverse beams, clear of the shaft.
      const shared = bases.some(b => b.s === i && b.side === side);
      const point = (x: number, y: number, z: number) => new THREE.Vector3(x, 0.65 + y, z).applyAxisAngle(UP, track.heading[i]).add(baseP);
      for (let k = 1; k <= 5; k++) {
        const y = k * 1.4, x = k % 2 ? 0.36 : -0.36;
        for (const z of [-0.38, 0.38]) {
          putT(metal, new THREE.BoxGeometry(0.84, 0.084, 0.092).translate(0, 0, z), '#848c96', i, lat, 0.65 + y);
          putStrut(metal, point(x, y - 1.4, z), point(-x, y, z), 0.036, '#848c96', 5);
        }
        for (const dx of [-0.36, 0.36]) {
          const tie = shared && side * dx > 0 && k < 5 ? side * 0.10 : dx;
          putStrut(metal, point(tie, y, -0.38), point(tie, y, 0.38), 0.04, '#848c96', 5);
        }
      }
    }

    // Overhead steel truss bridge chords (top + bottom + front/back)
    for (const dy of [-0.65, 0.65]) {
      for (const dz of [-0.42, 0.42]) {
        putT(metal, new THREE.BoxGeometry(span + 1.2, 0.14, 0.14).translate(0, dy, dz), '#9aa2ac', i, 0, hDeck);
      }
    }
    // Vertical and cross members along the top and bottom chords
    const bays = Math.max(6, Math.round(span / 1.8));
    for (let k = 0; k <= bays; k++) {
      const lat = lerp(-hw, hw, k / bays);
      for (const dz of [-0.42, 0.42]) {
        putT(metal, new THREE.BoxGeometry(0.10, 1.32, 0.10).translate(0, 0, dz), '#868e98', i, lat, hDeck);
      }
      putT(metal, new THREE.BoxGeometry(0.10, 0.10, 0.86), '#868e98', i, lat, hDeck + 0.65);
      putT(metal, new THREE.BoxGeometry(0.10, 0.10, 0.86), '#868e98', i, lat, hDeck - 0.65);
    }

    // Both faces keep the aspect ratio of the event artwork.
    const bw = Math.min(span - 0.8, 11.4);
    const bh = bw * (160 / 1024);
    putT(metal, new THREE.BoxGeometry(bw + 0.24, bh + 0.18, 0.22), '#1a1e26', i - 0.56, 0, hDeck + 0.12);
    putSignT(bw, bh, isStart ? 'start' : 'finish', i - 0.69, 0, hDeck + 0.12, 0, 0.025);
    // Matching rear banner face on the far side of the truss (+0.56)
    putSignT(bw, bh, isStart ? 'start' : 'finish', i + 0.56, 0, hDeck + 0.12, Math.PI, 0.08);

    // Overhead white LED gantry floodlights illuminating the road start/finish line
    for (const lx of [-3.2, 3.2]) {
      putT(metal, new THREE.BoxGeometry(0.65, 0.18, 0.42), '#303640', i - 0.35, lx, hDeck + 0.82);
      putT(litCool, new THREE.BoxGeometry(0.54, 0.10, 0.32), '#eef6ff', i - 0.35, lx, hDeck + 0.72);
    }
  }

  // =========================================================================
  // 2. Summit vending shelter
  // =========================================================================
  {
    const { centre: vp, top, yaw: vYaw } = vendingSite(track, terrain, sides);
    // Keep the roof and its tube at the original height. Adjust only the
    // uprights to the shared, level plinth beneath the machines.
    const topY = Math.max(vp.y + 0.05, terrain.heightAt(vp.x, vp.z) + 0.03);
    // Steel shelter canopy over the 3 vending machines + fluorescent overhead light tube
    putW(metal, new THREE.BoxGeometry(4.5, 0.14, 1.45), '#3c424c', vp.x, topY + 2.48, vp.z, vYaw);
    putW(metal, new THREE.BoxGeometry(4.56, 0.24, 0.10).translate(0, 0, 0.72), '#252a32', vp.x, topY + 2.42, vp.z, vYaw);
    const foot = top - 0.01, head = topY + 2.44;
    for (const sx of [-2.05, 2.05]) {
      putW(metal, new THREE.BoxGeometry(0.10, head - foot, 0.10).translate(sx, 0, -0.34), '#555c68', vp.x, (head + foot) / 2, vp.z, vYaw);
    }
    putW(litCool, new THREE.BoxGeometry(3.4, 0.08, 0.18).translate(0, 0, 0.35), '#f2f8ff', vp.x, topY + 2.38, vp.z, vYaw);
  }

  // =========================================================================
  // 3. ROAD INFORMATION BOARD (道路情報板) at the pass' top, on an F-type pole: where the downhill begins
  // =========================================================================
  {
    let i = clamp(Math.round(track.startS + 180), 20, track.count - 20);
    while (i < track.count - 20 && (track.zone[i] === 'rockshed' || track.zone[i] === 'bridge')) i += 10;
    // on the valley side the pole stands behind the guardrail on the fill; on a cut it stands between the rail and
    // the retaining wall's foot (0.95 m out: `roadside.ts` WALL_FOOT)
    const valley = sides.right.valley[i] ? 1 : sides.left.valley[i] ? -1 : 0;
    const poleSide = valley || -1;
    const hw = track.width[i] / 2 + SHOULDER;
    const poleLat = poleSide * (hw + (valley ? 1.0 : 0.5));
    const armEndLat = poleSide * (hw * 0.15);
    const hArm = 5.65;
    const boardW = 4.2, boardH = 1.32;

    const baseP = track.pointAt(i, poleLat, new THREE.Vector3());
    const gY = Math.min(baseP.y, terrain.heightAt(baseP.x, baseP.z)) - 0.6;
    const poleH = baseP.y + hArm + 0.5 - gY;
    putW(solid, new THREE.BoxGeometry(0.6, 1.2, 0.6), '#7d8084', baseP.x, gY + 0.6, baseP.z, track.heading[i]);
    putW(metal, new THREE.CylinderGeometry(0.14, 0.2, poleH, 8), '#9ba2aa', baseP.x, gY + poleH / 2, baseP.z);
    const armLen = Math.abs(poleLat - armEndLat);
    const armMidLat = (poleLat + armEndLat) / 2;
    putT(metal, new THREE.BoxGeometry(armLen, 0.18, 0.18), '#9ba2aa', i, armMidLat, hArm + 0.35);
    putT(metal, new THREE.BoxGeometry(armLen, 0.16, 0.16), '#9ba2aa', i, armMidLat, hArm - 0.35);
    const p1 = track.pointAt(i, poleLat, new THREE.Vector3());
    const p2 = track.pointAt(i, armEndLat, new THREE.Vector3());
    putStrut(metal, p1.clone().setY(p1.y + hArm - 0.9), p2.clone().setY(p2.y + hArm - 0.35), 0.06, '#899098');
    const signLat = lerp(poleLat, armEndLat, 0.58);
    putT(metal, new THREE.BoxGeometry(boardW + 0.16, boardH + 0.16, 0.34), '#1e2228', i, signLat, hArm);
    putSignT(boardW, boardH, 'ledInfo', i - 0.19, signLat, hArm, 0, 0.025);
    keepOut.push({ x: baseP.x, z: baseP.z, r: 3.5 });
  }

  // =========================================================================
  // 4. ROCK SHEDS (洞門): the name plate on the entry portal, hazard boards on the end piers. The ceiling lamps and
  //    their fittings are `layRocksheds` / `buildLampMeshes`.
  // =========================================================================
  const roofH = 5.6;
  for (const [a, b] of roofSpans(track)) {
    const mountain = sides.right.valley[Math.round((a + b) / 2)] ? -1 : 1;
    for (const [ps, isEntry] of [[a, true], [b, false]] as const) {
      const pHw = track.width[ps] / 2 + SHOULDER;
      const yawOff = isEntry ? 0 : Math.PI;
      // The repeating row of columns starts two metres inside the shed. The end
      // boards sit on the portal jambs and reach the edge beam on the open side.
      for (const sgn of [-1, 1]) {
        const lat = sgn * (pHw + 0.32);
        const yaw = track.heading[ps] + yawOff;
        const outward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const centre = track.pointAt(ps, lat);
        // Tie the mountain jamb into the back wall at 0.9 m. Keep the inner arris and the board fixed.
        const width = sgn === mountain ? 1.04 : 0.64;
        const post = track.pointAt(ps, sgn * (pHw + width / 2)).addScaledVector(outward, -0.12);
        putW(solid, castPost(width, 0.46, 0.035, [[-0.34, 0], [roofH + 0.04, 0]]), '#888b8b', post.x, post.y, post.z, yaw);
        putSign(0.65, 2.6, 'zebra', centre.addScaledVector(outward, 0.14).addScaledVector(UP, 2.1), yaw + Math.PI, 0.035);
      }
      if (isEntry) {
        putT(solid, new THREE.BoxGeometry(3.26, 0.14, 0.34), '#787d80', ps, 0, roofH + 0.91);
        putT(metal, new THREE.BoxGeometry(3.1, 1.03, 0.12), '#2c2f2d', ps - 0.08, 0, roofH + 1.42);
        putSignT(3.0, 0.94, 'tunnel', ps - 0.15, 0, roofH + 1.42, 0, 0.018);
      }
    }
  }

  // =========================================================================
  // 5. BRIDGE POSTS (親柱) at both ends of each bridge: the name in kanji and in kana on the entry's posts. The
  //    bridge itself (parapets, girders, piers) is `layBridges`.
  // =========================================================================
  for (const [a, b] of track.zoneRanges('bridge')) {
    if (b - a < 40) continue;
    // Terminate the parapet rail inside the post. Two metres in, it ran through the name plate.
    for (const [ps, isEntry] of [[a, true], [b, false]] as const) {
      const pHw = track.width[ps] / 2 + SHOULDER + 0.38;
      for (const side of [-1, 1]) {
        const stem = castPost(0.76, 0.92, 0.06, [[-0.54, 0], [0.28, 0], [0.34, 0.04], [1.77, 0.04], [1.85, 0], [1.89, 0]]);
        const cap = castPost(0.88, 1.04, 0.055, [[1.88, 0.045], [1.92, 0], [2.045, 0], [2.09, 0.055]]);
        putT(solid, stem, '#8b8e92', ps, side * pHw, 0);
        putT(solid, cap, '#6c7076', ps, side * pHw, 0);
        if (isEntry) {
          // Seat the bronze exactly on the post, also on a curved or graded approach.
          const yaw = track.heading[ps] + Math.PI;
          const p = track.pointAt(ps, side * pHw).add(new THREE.Vector3(Math.sin(yaw) * 0.444, 1.24, Math.cos(yaw) * 0.444));
          putSign(0.34, 1.02, side < 0 ? 'bridgeKanji' : 'bridgeKana', p, yaw, 0.027);
        }
      }
    }
  }

  // =========================================================================
  // 6. TENROU: the crosswind sock (吹き流し) on the ridge, red and white, unlit
  // =========================================================================
  let windsock: THREE.Object3D | null = null;
  const crest = courseId === 'tenrou-skyline' ? track.zoneRanges('crest')[0] : undefined;
  if (crest) {
    const ws = Math.round(lerp(crest[0], crest[1], 0.22));
    const wp = track.pointAt(ws, track.width[ws] / 2 + SHOULDER + 2.8, new THREE.Vector3());
    const wy = Math.min(wp.y, terrain.heightAt(wp.x, wp.z));
    putW(metal, new THREE.CylinderGeometry(0.1, 0.14, 7.6, 8), '#d6dae0', wp.x, wy + 3.8, wp.z);
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, wy + 7.5, wp.z);
    pivot.rotation.y = track.heading[ws] + 1.1;
    const bands = ['#d22a26', '#f2f4f6', '#d22a26', '#f2f4f6', '#d22a26'];
    const sockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
    const sock = bands.map((col, bi) => {
      const r0 = 0.48 - bi * 0.065, r1 = 0.48 - (bi + 1) * 0.065;
      const band = new THREE.CylinderGeometry(r1, r0, 0.74, 10, 1, true).rotateZ(-Math.PI / 2);
      return surface(band.translate(0.4 + bi * 0.72, -bi * 0.05, 0), col, 'plain');
    });
    pivot.add(new THREE.Mesh(mergeGeometries(sock), sockMat));
    group.add(pivot);
    windsock = pivot;
  }

  // =========================================================================
  // One static mesh per material
  // =========================================================================
  const addMerged = (list: THREE.BufferGeometry[], mat: THREE.Material, name: string, castShadow = false) => {
    if (!list.length) return;
    const geo = mergeGeometries(list, false);
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    mergedBounds(m, list);
    m.castShadow = castShadow && opts.shadows;
    m.receiveShadow = true;
    group.add(m);
  };

  const solidMat = detailed ? concreteMaterial('formed', { doubleSide: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 });
  const metalMat = detailed ? metalMaterial() : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.68 });
  const coolMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#cde6ff', emissiveIntensity: 2.2, roughness: 0.3 });
  const signMat = faceMaterial(atlas);
  metalMat.side = THREE.FrontSide;
  for (const m of [solidMat, metalMat]) m.userData.lampBeam = 1;
  nightEmissive.push(coolMat, signMat as unknown as THREE.MeshStandardMaterial);

  addMerged(solid, solidMat, 'touge-structures-solid', true);
  addMerged(metal, metalMat, 'touge-structures-metal', true);
  addMerged(litCool, coolMat, 'touge-structures-cool', false);
  addMerged(signs, signMat, 'touge-structures-signs', false);

  return { group, keepOut, update: animateWindsock(windsock) };
}

// Only the windsock moves. Leave the unmerged parts in the builder's scope.
function animateWindsock(windsock: THREE.Object3D | null): TougeStructuresResult['update'] {
  const sockBaseYaw = windsock ? windsock.rotation.y : 0;
  const sockPhase = rng(412)() * 6;
  return (time) => {
    if (windsock) {
      windsock.rotation.y = sockBaseYaw + Math.sin(time * 1.6 + sockPhase) * 0.22 + Math.sin(time * 3.7) * 0.08;
      windsock.rotation.z = Math.sin(time * 4.5 + sockPhase) * 0.06;
    }
  };
}
