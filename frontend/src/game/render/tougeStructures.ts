import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { SHOULDER, type classifySides } from '../track/roadGeometry';
import { clamp, lerp, rng } from '../util/math';
import type { CourseId } from '../track/courses';
import { step, uv } from 'three/tsl';
import { retroreflective } from './retroreflect';

type Sides = ReturnType<typeof classifySides>;

export interface TougeStructuresResult {
  group: THREE.Group;
  keepOut: { x: number; z: number; r: number }[];
  update(time: number): void;
}

interface AtlasTextures {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

// ---------------------------------------------------------------------------
// 1024 x 1024 sign atlas (colour + emissive)
// ---------------------------------------------------------------------------
// Layout (pixels on the 1024 x 1024 canvas):
//   [0, 0, 1024, 160]    START gate banner (6.4:1)
//   [0, 160, 1024, 160]  FINISH gate banner
//   [0, 320, 512, 160]   rock shed name plate (扁額: name, 延長, roman; not lit)
//   [512, 320, 512, 160] LED road information board (道路情報板)
//   [512, 480, 512, 128] yellow / black hazard stripes (ゼブラ板)
//   [0, 480, 128, 384]   bridge post plate, kanji (親柱, vertical)
//   [128, 480, 128, 384] bridge post plate, kana
// Realism first (owner 12-03): what is written here is what such a sign says on a Japanese mountain road; no
// English slogans, nothing that claims a live condition.
type Rect = [number, number, number, number];
const RECTS = {
  start: [0, 0, 1024, 160] as Rect,
  finish: [0, 160, 1024, 160] as Rect,
  tunnel: [0, 320, 512, 160] as Rect,
  ledInfo: [512, 320, 512, 160] as Rect,
  zebra: [512, 480, 512, 128] as Rect,
  bridgeKanji: [0, 480, 128, 384] as Rect,
  bridgeKana: [128, 480, 128, 384] as Rect,
};

/** the rock sheds as `roadside.ts` `layRocksheds` builds them (its trim of the zone) */
function shedRanges(track: Track) {
  return track.zoneRanges('rockshed').map(([a0, b0]) => [a0 + 20, b0 - 10] as const).filter(([a, b]) => b - a >= 8);
}

const NAMES: Record<string, { shed: string; shedEn: string; bridge: string; bridgeKana: string; info: [string, string] }> = {
  'oboro-downhill': { shed: '朧洞門', shedEn: 'Oboro Rock Shed', bridge: '朧谷橋', bridgeKana: 'おぼろだにばし', info: ['この先 急カーブ連続', '速度落とせ'] },
  'kirifuri-lakeside': { shed: '霧降洞門', shedEn: 'Kirifuri Rock Shed', bridge: '霧降大橋', bridgeKana: 'きりふりおおはし', info: ['この先 カーブ連続', '霧に注意'] },
  'tenrou-skyline': { shed: '天狼洞門', shedEn: 'Tenrou Rock Shed', bridge: '天狼橋', bridgeKana: 'てんろうばし', info: ['この先 横風注意', '速度落とせ'] },
};

function buildTougeSignAtlas(courseId: CourseId, track: Track, board?: { name: string; roman: string }): AtlasTextures {
  const S = 1024;
  const col = document.createElement('canvas');
  col.width = col.height = S;
  const g = col.getContext('2d')!;
  const em = document.createElement('canvas');
  em.width = em.height = S;
  const eg = em.getContext('2d')!;

  g.fillStyle = '#14171c';
  g.fillRect(0, 0, S, S);
  eg.fillStyle = '#000000';
  eg.fillRect(0, 0, S, S);

  const jpFont = '"Zen Kaku Gothic New", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
  const serif = '"Shippori Mincho", "Noto Serif CJK JP", "Noto Serif JP", serif';
  const enFont = '"Saira", "Segoe UI", sans-serif';
  const names = NAMES[courseId] ?? NAMES['oboro-downhill'];
  const courseJp = board?.name ?? '朧峠';
  const courseEn = board?.roman ?? 'OBORO PASS';
  const accent = courseId === 'kirifuri-lakeside' ? '#26a8b8' : courseId === 'tenrou-skyline' ? '#e88e24' : '#d62839';

  // the race's own start and finish gates (a closed-road event's banner): the one thing here that is the game's
  const drawGantry = (rect: Rect, tag: 'START' | 'FINISH', sub: string) => {
    const [x, y, w, h] = rect;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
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
  drawGantry(RECTS.start, 'START', 'TOUGE NOCTURNE');
  drawGantry(RECTS.finish, 'FINISH', 'TOUGE NOCTURNE');

  // the rock shed's name plate on the portal: cast plate, name, 延長 as built, the roman name (not lit)
  {
    const [x, y, w, h] = RECTS.tunnel;
    const shed = shedRanges(track)[0];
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
    const [x, y, w, h] = RECTS.ledInfo;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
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

  const mkTex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  return { map: mkTex(col), emissiveMap: mkTex(em) };
}

// ---------------------------------------------------------------------------
// Geometry & Color Helpers (matches airbaseStructures.ts low-draw-call design)
// ---------------------------------------------------------------------------
function toNonIndexedColored(raw: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  // Ensure consistent attribute set (position, normal, color) for clean merging
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
  }
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function makeSignQuad(w: number, h: number, rect: Rect): THREE.BufferGeometry {
  const S = 1024;
  const [rx, ry, rw, rh] = rect;
  const u0 = rx / S, u1 = (rx + rw) / S;
  const v1 = 1 - ry / S, v0 = 1 - (ry + rh) / S;
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // PlaneGeometry vertex order: TL(0), TR(1), BL(2), BR(3)
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  const ni = g.toNonIndexed();
  if (!ni.getAttribute('normal')) ni.computeVertexNormals();
  return ni;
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
  opts: { courseId?: CourseId; board?: { name: string; roman: string }; shadows: boolean },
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
  const putW = (bucket: THREE.BufferGeometry[], raw: THREE.BufferGeometry, col: THREE.ColorRepresentation, x: number, y: number, z: number, yaw = 0) => {
    const g = toNonIndexedColored(raw, col);
    if (yaw !== 0) g.rotateY(yaw);
    g.translate(x, y, z);
    bucket.push(g);
  };

  /** Place a colored primitive in track coordinates: s along road, lat (+ = right), h above road y, extraYaw relative to road heading. */
  const putT = (bucket: THREE.BufferGeometry[], raw: THREE.BufferGeometry, col: THREE.ColorRepresentation, s: number, lat: number, h: number, extraYaw = 0) => {
    const sc = clamp(s, 0, track.count - 1);
    const p = track.pointAt(sc, lat, new THREE.Vector3());
    putW(bucket, raw, col, p.x, p.y + h, p.z, track.headingAt(sc) + extraYaw);
  };

  /** Place a sign quad in world space facing local +Z after yaw rotation. */
  const putSignW = (w: number, h: number, rect: Rect, x: number, y: number, z: number, yaw: number) => {
    const g = makeSignQuad(w, h, rect);
    g.rotateY(yaw);
    g.translate(x, y, z);
    signs.push(g);
  };

  /** Place a sign quad facing oncoming traffic at track (s, lat, h). */
  const putSignT = (w: number, h: number, rect: Rect, s: number, lat: number, yOff: number, extraYaw = 0, bothSides = false) => {
    const sc = clamp(s, 0, track.count - 1);
    const p = track.pointAt(sc, lat, new THREE.Vector3());
    const hdg = track.headingAt(sc);
    putSignW(w, h, rect, p.x, p.y + yOff, p.z, hdg + Math.PI + extraYaw);
    if (bothSides) {
      const f = new THREE.Vector3(Math.sin(hdg), 0, Math.cos(hdg));
      putSignW(w, h, rect, p.x + f.x * 0.24, p.y + yOff, p.z + f.z * 0.24, hdg + extraYaw);
    }
  };

  /** Place a 3D strut cylinder connecting two world points a → b. */
  const putStrut = (bucket: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, r: number, col: THREE.ColorRepresentation, segs = 6) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    if (len < 0.05) return;
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const g = toNonIndexedColored(new THREE.CylinderGeometry(r, r, len, segs), col);
    tmpQ.setFromUnitVectors(UP, d.normalize());
    tmpM.compose(mid, tmpQ, tmpS);
    g.applyMatrix4(tmpM);
    bucket.push(g);
  };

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
      putW(solid, new THREE.BoxGeometry(1.15, footH, 1.35), '#7a7e84', baseP.x, gY + footH / 2, baseP.z, track.heading[i]);

      // 4 vertical steel chords per tower
      for (const dx of [-0.36, 0.36]) {
        for (const dz of [-0.38, 0.38]) {
          putT(metal, new THREE.BoxGeometry(0.11, towerH, 0.11).translate(dx, 0, dz), '#9aa2ac', i, lat, 0.65 + towerH / 2);
        }
      }
      // Horizontal truss braces every 1.4 m
      for (let y = 1.4; y <= towerH; y += 1.4) {
        putT(metal, new THREE.BoxGeometry(0.84, 0.09, 0.88), '#848c96', i, lat, 0.65 + y);
      }
    }

    // Overhead steel truss bridge chords (top + bottom + front/back)
    for (const dy of [-0.65, 0.65]) {
      for (const dz of [-0.42, 0.42]) {
        putT(metal, new THREE.BoxGeometry(span + 1.2, 0.14, 0.14).translate(0, dy, dz), '#9aa2ac', i, 0, hDeck);
      }
    }
    // Vertical & diagonal overhead truss webs across the span
    const bays = Math.max(6, Math.round(span / 1.8));
    for (let k = 0; k <= bays; k++) {
      const lat = lerp(-hw, hw, k / bays);
      for (const dz of [-0.42, 0.42]) {
        putT(metal, new THREE.BoxGeometry(0.10, 1.32, 0.10).translate(0, 0, dz), '#868e98', i, lat, hDeck);
      }
      putT(metal, new THREE.BoxGeometry(0.10, 0.10, 0.86), '#868e98', i, lat, hDeck + 0.65);
      putT(metal, new THREE.BoxGeometry(0.10, 0.10, 0.86), '#868e98', i, lat, hDeck - 0.65);
    }

    // Backlit proper-aspect-ratio course banner cleanly mounted IN FRONT of the -0.42 truss chords!
    const bw = Math.min(span - 0.8, 11.4);
    const bh = bw * (160 / 1024); // exact 6.4:1 aspect ratio -> ZERO text stretching!
    putT(metal, new THREE.BoxGeometry(bw + 0.24, bh + 0.18, 0.22), '#1a1e26', i - 0.56, 0, hDeck + 0.12);
    putSignT(bw, bh, isStart ? RECTS.start : RECTS.finish, i - 0.69, 0, hDeck + 0.12, 0, false);
    // Matching rear banner face on the far side of the truss (+0.56)
    putSignT(bw, bh, isStart ? RECTS.start : RECTS.finish, i + 0.56, 0, hDeck + 0.12, Math.PI, false);

    // Overhead white LED gantry floodlights illuminating the road start/finish line
    for (const lx of [-3.2, 3.2]) {
      putT(metal, new THREE.BoxGeometry(0.65, 0.18, 0.42), '#303640', i - 0.35, lx, hDeck + 0.82);
      putT(litCool, new THREE.BoxGeometry(0.54, 0.10, 0.32), '#eef6ff', i - 0.35, lx, hDeck + 0.72);
    }

  }

  // =========================================================================
  // 2. SUMMIT VENDING SHELTER CANOPY + BENCH (upgrades existing vending spot!)
  // =========================================================================
  {
    const vi = 12;
    const vSide = sides.right.valley[vi] ? -1 : 1;
    const out = track.width[vi] / 2 + SHOULDER + 0.48;
    const vp = track.pointAt(vi + 1.3, vSide * out, new THREE.Vector3());
    const topY = Math.max(vp.y + 0.05, terrain.heightAt(vp.x, vp.z) + 0.03);
    const vYaw = track.heading[vi] + (vSide > 0 ? Math.PI / 2 : -Math.PI / 2);
    // Steel shelter canopy over the 3 vending machines + fluorescent overhead light tube
    putW(metal, new THREE.BoxGeometry(4.5, 0.14, 1.45), '#3c424c', vp.x, topY + 2.48, vp.z, vYaw);
    putW(metal, new THREE.BoxGeometry(4.56, 0.24, 0.10).translate(0, 0, 0.72), '#252a32', vp.x, topY + 2.42, vp.z, vYaw);
    for (const sx of [-2.05, 2.05]) {
      putW(metal, new THREE.BoxGeometry(0.10, 2.5, 0.10).translate(sx, 0, -0.45), '#555c68', vp.x, topY + 1.24, vp.z, vYaw);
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
    putSignT(boardW, boardH, RECTS.ledInfo, i - 0.19, signLat, hArm);
    keepOut.push({ x: baseP.x, z: baseP.z, r: 3.5 });
  }

  // =========================================================================
  // 4. ROCK SHEDS (洞門): the name plate on the entry portal, hazard boards on the end piers. The ceiling lamps and
  //    their fittings are `layRocksheds` / `buildLampMeshes`.
  // =========================================================================
  const roofH = 5.6;
  for (const [a, b] of shedRanges(track)) {
    for (const [ps, isEntry] of [[a, true], [b, false]] as const) {
      const pHw = track.width[ps] / 2 + SHOULDER;
      const zOff = isEntry ? -0.14 : 0.14;
      const yawOff = isEntry ? 0 : Math.PI;
      for (const sgn of [-1, 1]) putSignT(0.65, 2.6, RECTS.zebra, ps + zOff, sgn * (pHw + 0.32), 2.1, yawOff);
      if (isEntry) {
        putT(metal, new THREE.BoxGeometry(3.1, 1.03, 0.12), '#2c2f2d', ps - 0.08, 0, roofH + 1.42);
        putSignT(3.0, 0.94, RECTS.tunnel, ps - 0.15, 0, roofH + 1.42);
      }
    }
  }

  // =========================================================================
  // 5. BRIDGE POSTS (親柱) at both ends of each bridge: the name in kanji and in kana on the entry's posts. The
  //    bridge itself (parapets, girders, piers) is `layBridges`.
  // =========================================================================
  for (const [a, b] of track.zoneRanges('bridge')) {
    if (b - a < 40) continue;
    for (const [ps, isEntry] of [[a + 2, true], [b - 2, false]] as const) {
      const pHw = track.width[ps] / 2 + SHOULDER + 0.32;
      for (const side of [-1, 1]) {
        putT(solid, new THREE.BoxGeometry(0.76, 1.95, 0.92), '#8b8e92', ps, side * pHw, 0.96);
        putT(solid, new THREE.BoxGeometry(0.88, 0.22, 1.04), '#6c7076', ps, side * pHw, 1.98);
        if (isEntry) putSignT(0.34, 1.02, side < 0 ? RECTS.bridgeKanji : RECTS.bridgeKana, ps - 0.47, side * pHw, 1.05);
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
    bands.forEach((col, bi) => {
      const r0 = 0.48 - bi * 0.065, r1 = 0.48 - (bi + 1) * 0.065;
      const seg = new THREE.Mesh(toNonIndexedColored(new THREE.CylinderGeometry(r1, r0, 0.74, 10, 1, true).rotateZ(-Math.PI / 2), col), sockMat);
      seg.position.set(0.4 + bi * 0.72, -bi * 0.05, 0);
      pivot.add(seg);
    });
    group.add(pivot);
    windsock = pivot;
  }

  // =========================================================================
  // 9. MERGE ALL STATIC BUCKETS INTO ULTRA-LOW DRAW CALLS
  // =========================================================================
  const addMerged = (list: THREE.BufferGeometry[], mat: THREE.MeshStandardMaterial, name: string, castShadow = false) => {
    if (!list.length) return;
    const geo = mergeGeometries(list, false);
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = castShadow && opts.shadows;
    m.receiveShadow = true;
    group.add(m);
  };

  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 });
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.68 });
  const coolMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#cde6ff', emissiveIntensity: 2.2, roughness: 0.3 });
  const signMat = new THREE.MeshStandardMaterial({
    map: atlas.map,
    emissive: '#ffffff',
    emissiveMap: atlas.emissiveMap,
    emissiveIntensity: 1.15,
    roughness: 0.42,
    metalness: 0.05,
  });
  for (const m of [solidMat, metalMat]) m.userData.lampBeam = 1;
  // the hazard boards' part of the atlas is sheeting (the banners and the LED board glow, the plates are cast)
  // (a texel's margin round the rect: the boards' own uv lie on its edges)
  const [zx, zy, zw, zh] = RECTS.zebra.map((v, k) => (k < 2 ? v - 1 : v + 2) / 1024);
  const at = uv();
  retroreflective(signMat, 'sheet', step(zx, at.x).mul(step(at.x, zx + zw)).mul(step(1 - zy - zh, at.y)).mul(step(at.y, 1 - zy)));
  nightEmissive.push(coolMat, signMat);

  addMerged(solid, solidMat, 'touge-structures-solid', true);
  addMerged(metal, metalMat, 'touge-structures-metal', true);
  addMerged(litCool, coolMat, 'touge-structures-cool', false);
  addMerged(signs, signMat, 'touge-structures-signs', false);

  const r = rng(412);
  const sockBaseYaw = windsock ? windsock.rotation.y : 0;
  const sockPhase = r() * 6;

  return {
    group,
    keepOut,
    update(time: number) {
      if (windsock) {
        windsock.rotation.y = sockBaseYaw + Math.sin(time * 1.6 + sockPhase) * 0.22 + Math.sin(time * 3.7) * 0.08;
        windsock.rotation.z = Math.sin(time * 4.5 + sockPhase) * 0.06;
      }
    },
  };
}
