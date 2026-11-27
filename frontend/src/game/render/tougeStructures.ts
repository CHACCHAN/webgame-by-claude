import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { SHOULDER, type classifySides } from '../track/roadGeometry';
import { findCorners } from '../track/corners';
import { clamp, lerp, rng } from '../util/math';
import type { CourseId } from '../track/courses';
import { LED, type Lamp } from './TrackScenery';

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
// 1024 x 1024 Procedural Japanese Touge Sign & LED Atlas (color + emissive)
// ---------------------------------------------------------------------------
// Layout (pixels on 1024 x 1024 canvas):
//   [0, 0, 1024, 160]   -> START overhead motorsport gantry banner (wide 6.4:1!)
//   [0, 160, 1024, 160] -> FINISH overhead motorsport gantry banner (wide 6.4:1!)
//   [0, 320, 512, 160]  -> Japanese Green Tunnel / Rockshed Name Plaque
//   [512, 320, 512, 160]-> Japanese Amber/Green LED Road Information Board (道路情報板)
//   [0, 480, 512, 256]  -> Japanese Blue Overhead Route Guide Sign (青看)
//   [512, 480, 512, 128]-> Yellow/Black Diagonal Hazard Stripes (洞門ゼブラ板)
//   [512, 608, 512, 128]-> Bridge Name Plaque (朧渓谷大橋 / 霧降大橋)
//   [0, 736, 512, 144]  -> Course Signature Landmark Sign (峠の茶屋 / 霧降温泉 / 天狼天文台)
//   [512, 736, 256, 144]-> Purple ETC Lane Overhead Display
//   [768, 736, 256, 144]-> Green 一般 Lane Overhead Display
//   [0, 880, 512, 144]  -> Wind / Caution Secondary LED Board (強風注意 / 霧注意 / 落石注意)
//   [512, 880, 512, 144]-> Observation Deck / Shrine / Scenic Plaque
type Rect = [number, number, number, number];
const RECTS = {
  start: [0, 0, 1024, 160] as Rect,
  finish: [0, 160, 1024, 160] as Rect,
  tunnel: [0, 320, 512, 160] as Rect,
  ledInfo: [512, 320, 512, 160] as Rect,
  aokan: [0, 480, 512, 256] as Rect,
  zebra: [512, 480, 512, 128] as Rect,
  bridge: [512, 608, 512, 128] as Rect,
  landmark: [0, 736, 512, 144] as Rect,
  etc: [512, 736, 256, 144] as Rect,
  general: [768, 736, 256, 144] as Rect,
  cautionLed: [0, 880, 512, 144] as Rect,
  scenic: [512, 880, 512, 144] as Rect,
};

function buildTougeSignAtlas(courseId: CourseId, board?: { name: string; roman: string }, altitude = 430): AtlasTextures {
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
  const enFont = '"Saira", "Segoe UI", sans-serif';
  const courseJp = board?.name ?? (courseId === 'kirifuri-lakeside' ? '霧降湖' : courseId === 'tenrou-skyline' ? '天狼スカイライン' : '朧峠');
  const courseEn = board?.roman ?? (courseId === 'kirifuri-lakeside' ? 'KIRIFURI LAKESIDE' : courseId === 'tenrou-skyline' ? 'TENROU SKYLINE' : 'OBORO PASS');
  const accent = courseId === 'kirifuri-lakeside' ? '#26a8b8' : courseId === 'tenrou-skyline' ? '#e88e24' : '#d62839';

  const drawGantry = (rect: Rect, tag: 'START' | 'FINISH', sub: string) => {
    const [x, y, w, h] = rect;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      // Deep carbon/navy chassis
      ctx.fillStyle = isEm ? '#0b0e14' : '#10141c';
      ctx.fillRect(x, y, w, h);
      // Glowing motorsport top accent bar
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, w, 12);
      // Crisp bottom checkered band (proper square aspect!)
      const sq = 20;
      for (let rx = 0; rx < w; rx += sq) {
        const colIdx = Math.floor(rx / sq);
        ctx.fillStyle = colIdx % 2 === 0 ? (isEm ? '#b8c4d4' : '#eceef2') : '#12151a';
        ctx.fillRect(x + rx, y + h - 22, sq, 11);
        ctx.fillStyle = colIdx % 2 === 1 ? (isEm ? '#b8c4d4' : '#eceef2') : '#12151a';
        ctx.fillRect(x + rx, y + h - 11, sq, 11);
      }
      // Side accent speed-slashes
      ctx.fillStyle = accent;
      for (let s = 0; s < 3; s++) {
        ctx.beginPath();
        ctx.moveTo(x + 26 + s * 28, y + h - 28);
        ctx.lineTo(x + 42 + s * 28, y + h - 28);
        ctx.lineTo(x + 62 + s * 28, y + 20);
        ctx.lineTo(x + 46 + s * 28, y + 20);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + w - 26 - s * 28, y + h - 28);
        ctx.lineTo(x + w - 42 - s * 28, y + h - 28);
        ctx.lineTo(x + w - 62 - s * 28, y + 20);
        ctx.lineTo(x + w - 46 - s * 28, y + 20);
        ctx.closePath();
        ctx.fill();
      }
      // Left course title badge
      ctx.fillStyle = isEm ? '#dce8ff' : '#f4f6fa';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 32px ${jpFont}`;
      ctx.fillText(courseJp, x + 135, y + 58);
      ctx.fillStyle = isEm ? '#96b4dc' : '#a8b8d0';
      ctx.font = `700 20px ${enFont}`;
      ctx.fillText(courseEn, x + 135, y + 100);
      // Center monumental START / FINISH wordmark
      ctx.textAlign = 'center';
      ctx.fillStyle = tag === 'START' ? '#ffffff' : '#ffe478';
      ctx.font = `900 72px ${enFont}`;
      ctx.fillText(tag, x + w * 0.56, y + 76);
      // Right subtitle / elevation
      ctx.textAlign = 'right';
      ctx.fillStyle = isEm ? '#a8c8f0' : '#cdd8e8';
      ctx.font = `700 20px ${enFont}`;
      ctx.fillText(sub, x + w - 125, y + 58);
      ctx.fillStyle = accent;
      ctx.font = `700 22px ${enFont}`;
      ctx.fillText(`ELEV. ${altitude}m`, x + w - 125, y + 96);
      ctx.restore();
    }
  };
  drawGantry(RECTS.start, 'START', 'TOUGE NOCTURNE');
  drawGantry(RECTS.finish, 'FINISH', 'TIMING CHECKPOINT');

  // Tunnel / Rockshed green Japanese plaque
  {
    const [x, y, w, h] = RECTS.tunnel;
    const tName = courseId === 'kirifuri-lakeside' ? '霧降洞門' : '朧洞門';
    const tLen = courseId === 'kirifuri-lakeside' ? '長さ 180m' : '長さ 320m';
    const tEn = courseId === 'kirifuri-lakeside' ? 'KIRIFURI ROCKSHED' : 'OBORO ROCKSHED';
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#0b4a2b' : '#0f6a3c';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isEm ? '#c8ffe0' : '#f2f6f2';
      ctx.lineWidth = 7;
      ctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 46px ${jpFont}`;
      ctx.fillText(`${tName}   ${tLen}`, x + w / 2, y + 66);
      ctx.fillStyle = isEm ? '#b4f0cf' : '#d6eee0';
      ctx.font = `600 22px ${enFont}`;
      ctx.fillText(tEn, x + w / 2, y + 118);
    }
  }

  // Amber/Green LED Road Information Board (道路情報板)
  {
    const [x, y, w, h] = RECTS.ledInfo;
    const l1 = courseId === 'kirifuri-lakeside' ? '霧降湖畔  濃霧・湿潤注意' : courseId === 'tenrou-skyline' ? '天狼稜線  強風注意 12m/s' : 'この先 連続ヘアピン注意';
    const l2 = courseId === 'kirifuri-lakeside' ? 'スリップ注意  速度落とせ' : courseId === 'tenrou-skyline' ? '七曲り下り  エンジンブレーキ' : 'スピード落とせ  急カーブ';
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#040507' : '#12151a';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isEm ? '#28303a' : '#4a525e';
      ctx.lineWidth = 8;
      ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ff9d1c';
      ctx.font = `700 34px ${jpFont}`;
      ctx.fillText(l1, x + w / 2, y + 54);
      ctx.fillStyle = '#48ef78';
      ctx.font = `700 30px ${jpFont}`;
      ctx.fillText(l2, x + w / 2, y + 108);
    }
  }

  // Blue Japanese Route Guide Sign (青看)
  {
    const [x, y, w, h] = RECTS.aokan;
    const destJp = courseId === 'kirifuri-lakeside' ? '霧降温泉・湖畔' : courseId === 'tenrou-skyline' ? '天狼天文台・七曲り' : '朧港・市街地';
    const destEn = courseId === 'kirifuri-lakeside' ? 'Kirifuri Onsen / Lake' : courseId === 'tenrou-skyline' ? 'Tenrou Observatory' : 'Oboro Port / Bay';
    const routeNum = courseId === 'kirifuri-lakeside' ? '408' : courseId === 'tenrou-skyline' ? '712' : '299';
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#082c66' : '#0f4c9c';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isEm ? '#c8e2ff' : '#f4f7fb';
      ctx.lineWidth = 8;
      ctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
      // Upward route arrow
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x + 76, y + 48);
      ctx.lineTo(x + 114, y + 104);
      ctx.lineTo(x + 92, y + 104);
      ctx.lineTo(x + 92, y + 206);
      ctx.lineTo(x + 60, y + 206);
      ctx.lineTo(x + 60, y + 104);
      ctx.lineTo(x + 38, y + 104);
      ctx.closePath();
      ctx.fill();
      // Route shield
      ctx.fillStyle = '#1864c4';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x + 146, y + 52);
      ctx.lineTo(x + 210, y + 52);
      ctx.lineTo(x + 210, y + 92);
      ctx.lineTo(x + 178, y + 114);
      ctx.lineTo(x + 146, y + 92);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 24px ${enFont}`;
      ctx.fillText(routeNum, x + 178, y + 80);
      // Destination text
      ctx.textAlign = 'left';
      ctx.font = `700 34px ${jpFont}`;
      ctx.fillText(destJp, x + 142, y + 156);
      ctx.fillStyle = isEm ? '#b4d6ff' : '#dceaff';
      ctx.font = `600 22px ${enFont}`;
      ctx.fillText(destEn, x + 142, y + 198);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 28px ${enFont}`;
      ctx.fillText('3 km', x + w - 34, y + 82);
    }
  }

  // Yellow & Black Diagonal Rockshed Portal Hazard Stripes (ゼブラ板)
  {
    const [x, y, w, h] = RECTS.zebra;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = isEm ? '#8a6b08' : '#f2c118';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#141518';
      for (let sx = -h; sx < w + h; sx += 64) {
        ctx.beginPath();
        ctx.moveTo(x + sx, y + h);
        ctx.lineTo(x + sx + 32, y + h);
        ctx.lineTo(x + sx + 32 + h, y);
        ctx.lineTo(x + sx + h, y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Bridge Name Plaque
  {
    const [x, y, w, h] = RECTS.bridge;
    const bJp = courseId === 'kirifuri-lakeside' ? '霧 降 大 橋' : '朧 渓 谷 大 橋';
    const bEn = courseId === 'kirifuri-lakeside' ? 'KIRIFURI OHASHI BRIDGE' : 'OBORO GORGE BRIDGE';
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#2a2216' : '#3a3022';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isEm ? '#d8b468' : '#e4c278';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
      ctx.fillStyle = isEm ? '#ffdf92' : '#fff0c2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 42px ${jpFont}`;
      ctx.fillText(bJp, x + w / 2, y + 52);
      ctx.font = `600 20px ${enFont}`;
      ctx.fillText(bEn, x + w / 2, y + 98);
    }
  }

  // Course Signature Landmark Sign
  {
    const [x, y, w, h] = RECTS.landmark;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      if (courseId === 'kirifuri-lakeside') {
        ctx.fillStyle = isEm ? '#2e1612' : '#42201a';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#e85a3a';
        ctx.lineWidth = 6;
        ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
        ctx.fillStyle = '#ffe8b8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 48px ${jpFont}`;
        ctx.fillText('♨ 霧降温泉 旅館', x + w / 2, y + 58);
        ctx.fillStyle = '#ff9a68';
        ctx.font = `600 22px ${enFont}`;
        ctx.fillText('KIRIFURI ONSEN HOT SPRINGS', x + w / 2, y + 112);
      } else if (courseId === 'tenrou-skyline') {
        ctx.fillStyle = isEm ? '#101d38' : '#182c52';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#7cb8ff';
        ctx.lineWidth = 6;
        ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
        ctx.fillStyle = '#eef6ff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 44px ${jpFont}`;
        ctx.fillText('天狼天文台・展望館', x + w / 2, y + 58);
        ctx.fillStyle = '#9ac8ff';
        ctx.font = `600 22px ${enFont}`;
        ctx.fillText('TENROU ASTRONOMICAL OBSERVATORY', x + w / 2, y + 112);
      } else {
        ctx.fillStyle = isEm ? '#362212' : '#4a301a';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#f2c474';
        ctx.lineWidth = 6;
        ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
        ctx.fillStyle = '#fff0cc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 46px ${jpFont}`;
        ctx.fillText('峠の茶屋  朧', x + w / 2, y + 58);
        ctx.fillStyle = '#ffd080';
        ctx.font = `600 22px ${enFont}`;
        ctx.fillText('OBORO PASS REST HOUSE & CAFE', x + w / 2, y + 112);
      }
    }
  }

  // Toll Gate ETC (purple) & General (green) Displays (used on Tenrou Skyline Toll Gate)
  {
    const [x, y, w, h] = RECTS.etc;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#361278' : '#4e1ca8';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#e8d8ff';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 54px ${enFont}`;
      ctx.fillText('ETC', x + w / 2, y + 54);
      ctx.font = `700 26px ${jpFont}`;
      ctx.fillText('専用 · NON-STOP', x + w / 2, y + 108);
    }
  }
  {
    const [x, y, w, h] = RECTS.general;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#0a5228' : '#10783c';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#d4ffe4';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 48px ${jpFont}`;
      ctx.fillText('一 般', x + w / 2, y + 56);
      ctx.font = `700 22px ${enFont}`;
      ctx.fillText('SKYLINE TOLL', x + w / 2, y + 108);
    }
  }

  // Caution Secondary LED Board
  {
    const [x, y, w, h] = RECTS.cautionLed;
    const msg = courseId === 'tenrou-skyline' ? '▲ 稜線 強風注意  横風警戒' : courseId === 'kirifuri-lakeside' ? '▲ 霧降湖 濃霧・濡れ路面注意' : '▲ 急勾配・連続ヘアピン注意';
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#06070a' : '#14171d';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#d98a18';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
      ctx.fillStyle = '#ffb020';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 32px ${jpFont}`;
      ctx.fillText(msg, x + w / 2, y + 54);
      ctx.fillStyle = '#ff5432';
      ctx.font = `700 24px ${enFont}`;
      ctx.fillText('SLOW DOWN · CHECK BRAKES', x + w / 2, y + 106);
    }
  }

  // Scenic Observation Deck Plaque
  {
    const [x, y, w, h] = RECTS.scenic;
    const tJp = courseId === 'kirifuri-lakeside' ? '霧降湖 桟橋・展望処' : courseId === 'tenrou-skyline' ? '天狼スカイライン 料金所' : '朧峠 展望台';
    const tEn = courseId === 'kirifuri-lakeside' ? 'KIRIFURI LAKE PIER' : courseId === 'tenrou-skyline' ? 'TENROU SKYLINE TOLL PLAZA' : 'OBORO BAY OBSERVATORY DECK';
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#182430' : '#243444';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#d8e4f0';
      ctx.lineWidth = 5;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 36px ${jpFont}`;
      ctx.fillText(tJp, x + w / 2, y + 54);
      ctx.fillStyle = '#a8c8e8';
      ctx.font = `600 20px ${enFont}`;
      ctx.fillText(tEn, x + w / 2, y + 106);
    }
  }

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
 * Builds rich, course-authentic architectural structures, motorsport start/finish trusses,
 * sequential LED hairpin chevrons, rockshed portals, steel arch bridges, Japanese route signs,
 * and unmistakable per-course landmarks for all 3 Japanese Touge courses:
 *   - oboro-downhill (朧峠)
 *   - kirifuri-lakeside (霧降湖)
 *   - tenrou-skyline (天狼スカイライン)
 *
 * Strictly zero external fetches, ~6 static merged draw calls, WebGPU + WebGL 2 compatible,
 * and 100% outside drivable lanes and sightline tests.
 */
export function buildTougeStructures(
  track: Track,
  terrain: TerrainData,
  sides: Sides,
  lamps: Lamp[],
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

  const altitude = Math.round(track.pointAt(18).y);
  const atlas = buildTougeSignAtlas(courseId, opts.board, altitude);

  // Buckets merged into 1 mesh per material (6 static draw calls total!)
  const solid: THREE.BufferGeometry[] = [];
  const metal: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const litWarm: THREE.BufferGeometry[] = [];
  const litCool: THREE.BufferGeometry[] = [];
  const litAccent: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];
  // Animated sequential hairpin LED chevrons (4 phase buckets!)
  const seqArrows: THREE.BufferGeometry[][] = [[], [], [], []];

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
  // 1. MONUMENTAL STEEL SPACE-FRAME START & FINISH MOTORSPORT GANTRIES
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
      // Yellow/black safety bumper collar on concrete plinth
      putT(solid, new THREE.BoxGeometry(1.22, 0.22, 1.42), '#e8b620', i, lat, 0.55);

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
      // Glowing vertical accent strip on inner tower face (+side local X faces road center)
      putT(litAccent, new THREE.BoxGeometry(0.08, 4.4, 0.16).translate(side * 0.42, 0, -0.35), isStart ? '#ff4444' : '#ffe066', i, lat, 3.2);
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

    // 5-Pod Motorsport Start Lights (on START) or Twin Checkered Timing Floodlights (on FINISH)
    if (isStart) {
      putT(metal, new THREE.BoxGeometry(3.8, 0.62, 0.36), '#181b20', i - 0.28, 0, hDeck - 1.02);
      for (let p = -2; p <= 2; p++) {
        putT(metal, new THREE.CylinderGeometry(0.16, 0.16, 0.24, 10).rotateX(Math.PI / 2), '#101216', i - 0.44, p * 0.68, hDeck - 1.02);
        putT(litAccent, new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10).rotateX(Math.PI / 2), p === 0 ? '#40ff78' : '#ff3228', i - 0.54, p * 0.68, hDeck - 1.02);
      }
    } else {
      for (const lx of [-2.6, 0, 2.6]) {
        putT(litWarm, new THREE.BoxGeometry(0.95, 0.22, 0.28), '#ffe6a0', i - 0.28, lx, hDeck - 0.92);
      }
    }
    // Overhead white LED gantry floodlights illuminating the road start/finish line
    for (const lx of [-3.2, 3.2]) {
      putT(metal, new THREE.BoxGeometry(0.65, 0.18, 0.42), '#303640', i - 0.35, lx, hDeck + 0.82);
      putT(litCool, new THREE.BoxGeometry(0.54, 0.10, 0.32), '#eef6ff', i - 0.35, lx, hDeck + 0.72);
    }

    // Crisp red & white race shoulder curbing blocks flanking the start/finish zone
    for (const side of [-1, 1]) {
      for (let ds = -14; ds <= 14; ds += 2.2) {
        const k = clamp(Math.round(s + ds), 0, track.count - 1);
        const col = Math.abs(Math.round(ds / 2.2)) % 2 === 0 ? '#cc2424' : '#eceef0';
        putT(solid, new THREE.BoxGeometry(0.32, 0.11, 2.1), col, k, side * (track.width[k] / 2 + 0.18), 0.05);
      }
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
  // 3. SEQUENTIAL ANIMATED LED HAIRPIN CHEVRON BOARDS & CRASH BARRELS
  // =========================================================================
  const tightCorners = findCorners(track, 32);
  for (const c of tightCorners) {
    if (c.start < 40 || c.end > track.count - 40) continue;
    const outside = c.dir;
    const count = clamp(Math.round((c.end - c.start) / 9), 4, 8);
    for (let m = 0; m < count; m++) {
      const s = lerp(c.start + 4, c.end - 4, count > 1 ? m / (count - 1) : 0.5);
      const lat = outside * (track.widthAt(s) / 2 + SHOULDER + 0.62);
      const facing = outside * 0.42;
      // Dark galvanized steel pole & sleek black LED chevron housing slightly higher than guardrail
      putT(metal, new THREE.CylinderGeometry(0.045, 0.055, 1.75, 6), '#7c828a', s, lat, 0.85);
      putT(metal, new THREE.BoxGeometry(0.95, 0.78, 0.12), '#1a1e24', s, lat, 1.85, facing);
      // Yellow reflective border frame
      putT(solid, new THREE.BoxGeometry(0.99, 0.07, 0.13).translate(0, 0.39, 0), '#f2c218', s, lat, 1.85, facing);
      putT(solid, new THREE.BoxGeometry(0.99, 0.07, 0.13).translate(0, -0.39, 0), '#f2c218', s, lat, 1.85, facing);

      // Animated sequential amber LED arrow chevron on front face (phase = m % 4)
      const phase = m % 4;
      const p = track.pointAt(s, lat, new THREE.Vector3());
      const yaw = track.headingAt(s) + Math.PI + facing;
      const dirSign = outside > 0 ? -1 : 1; // points into the turn!
      for (const dy of [-0.14, 0.14]) {
        const bar = toNonIndexedColored(new THREE.BoxGeometry(0.46, 0.10, 0.05), '#ffaa18');
        bar.rotateZ(dy > 0 ? dirSign * 0.62 : -dirSign * 0.62);
        bar.translate(0, dy, 0.08);
        bar.rotateY(yaw);
        bar.translate(p.x, p.y + 1.85, p.z);
        seqArrows[phase].push(bar);
      }
    }

    // Orange & white striped water-filled crash barrels tucked neatly behind the apex guardrail
    for (let b = -1; b <= 1; b++) {
      const bs = clamp(c.apex + b * 2.2, 10, track.count - 10);
      const blat = outside * (track.widthAt(bs) / 2 + SHOULDER + 0.55);
      putT(solid, new THREE.CylinderGeometry(0.36, 0.38, 0.92, 10), '#e85a14', bs, blat, 0.46);
      putT(solid, new THREE.CylinderGeometry(0.375, 0.375, 0.22, 10), '#f0f2f4', bs, blat, 0.58);
      putT(solid, new THREE.CylinderGeometry(0.37, 0.37, 0.10, 10), '#1a1c20', bs, blat, 0.91);
    }
  }

  // =========================================================================
  // 4. OVERHEAD CANTILEVERED JAPANESE ROUTE SIGNS (青看) & LED INFO BOARDS (道路情報板)
  // =========================================================================
  const addCantileverSign = (s: number, rect: Rect, boardW: number, boardH: number, isLed = false) => {
    const i = clamp(Math.round(s), 20, track.count - 20);
    if (track.zone[i] === 'rockshed' || track.zone[i] === 'bridge') return;
    // Anchor pole on mountain side (or left if both sides valley) so it never ruins valley vistas!
    const poleSide = sides.right.valley[i] ? -1 : 1;
    const hw = track.width[i] / 2 + SHOULDER;
    const poleLat = poleSide * (hw + 1.15);
    const armEndLat = poleSide * (hw * 0.15);
    const hArm = 5.65;

    const baseP = track.pointAt(i, poleLat, new THREE.Vector3());
    const gY = Math.min(baseP.y, terrain.heightAt(baseP.x, baseP.z)) - 0.6;
    const poleH = baseP.y + hArm + 0.5 - gY;
    // Galvanized concrete pedestal + tapered F-type cantilever steel mast & double-chord arm
    putW(solid, new THREE.BoxGeometry(0.85, 1.2, 0.85), '#7d8084', baseP.x, gY + 0.6, baseP.z, track.heading[i]);
    putW(metal, new THREE.CylinderGeometry(0.14, 0.20, poleH, 8), '#9ba2aa', baseP.x, gY + poleH / 2, baseP.z);
    const armLen = Math.abs(poleLat - armEndLat);
    const armMidLat = (poleLat + armEndLat) / 2;
    putT(metal, new THREE.BoxGeometry(armLen, 0.18, 0.18), '#9ba2aa', i, armMidLat, hArm + 0.35);
    putT(metal, new THREE.BoxGeometry(armLen, 0.16, 0.16), '#9ba2aa', i, armMidLat, hArm - 0.35);
    // Diagonal arm struts
    const p1 = track.pointAt(i, poleLat, new THREE.Vector3());
    const p2 = track.pointAt(i, armEndLat, new THREE.Vector3());
    putStrut(metal, p1.clone().setY(p1.y + hArm - 0.9), p2.clone().setY(p2.y + hArm - 0.35), 0.06, '#899098');

    // Sign backing housing + crisp front backlit sign quad facing oncoming traffic
    const signLat = lerp(poleLat, armEndLat, 0.58);
    putT(metal, new THREE.BoxGeometry(boardW + 0.16, boardH + 0.16, isLed ? 0.34 : 0.14), isLed ? '#1e2228' : '#7f858d', i, signLat, hArm);
    putSignT(boardW, boardH, rect, i - (isLed ? 0.19 : 0.09), signLat, hArm);
    if (isLed) {
      // Twin amber warning flasher domes atop LED road information board
      for (const ox of [-boardW * 0.38, boardW * 0.38]) {
        putT(litAccent, new THREE.SphereGeometry(0.14, 8, 6), '#ff9c18', i - 0.1, signLat + ox, hArm + boardH / 2 + 0.22);
      }
    }
    keepOut.push({ x: baseP.x, z: baseP.z, r: 3.5 });
  };

  // Place 3 well-spaced Japanese overhead signs per course (Route Guide + Primary LED + Caution LED)
  addCantileverSign(track.startS + 180, RECTS.aokan, 3.6, 1.8, false);
  const firstHp = track.zoneRanges('hairpins')[0];
  if (firstHp) {
    addCantileverSign(firstHp[0] - 55, RECTS.ledInfo, 4.2, 1.32, true);
  }
  const lateMark = courseId === 'kirifuri-lakeside'
    ? (track.zoneRanges('lakeside')[0]?.[0] ?? track.finishS - 420) - 45
    : courseId === 'tenrou-skyline'
      ? (track.zoneRanges('crest')[0]?.[0] ?? 180) + 320
      : track.finishS - 320;
  addCantileverSign(lateMark, RECTS.cautionLed, 4.0, 1.15, true);

  // =========================================================================
  // 5. ROCKSHED (洞門) ARCHITECTURAL PORTAL DRESSING, NAME PLAQUES & CEILING LUMINAIRES
  // =========================================================================
  const roofH = 5.6;
  for (const [a0, b0] of track.zoneRanges('rockshed')) {
    const a = a0 + 20, b = b0 - 10;
    if (b - a < 8) continue;
    const mid = Math.round((a + b) / 2);
    const mountain = sides.right.valley[mid] ? -1 : 1;

    // Entrance portal (a) and Exit portal (b): yellow/black zebra hazard stripes + tunnel name plaque + beacons
    for (const [ps, isEntry] of [[a, true], [b, false]] as const) {
      const pHw = track.width[ps] / 2 + SHOULDER;
      const zOff = isEntry ? -0.14 : 0.14;
      const yawOff = isEntry ? 0 : Math.PI;
      // Overhead horizontal yellow/black zebra hazard strip along portal lintel
      putSignT(pHw * 2 + 1.0, 0.72, RECTS.zebra, ps + zOff, 0, roofH + 0.36, yawOff);
      // Vertical hazard bumper boards on both side piers
      for (const sgn of [-1, 1]) {
        putSignT(0.65, 2.6, RECTS.zebra, ps + zOff, sgn * (pHw + 0.32), 2.1, yawOff);
      }
      // Illuminated green Japanese tunnel name plaque centered above entrance portal!
      if (isEntry) {
        putT(metal, new THREE.BoxGeometry(4.4, 1.38, 0.22), '#1a221d', ps - 0.12, 0, roofH + 1.48);
        putSignT(4.2, 1.24, RECTS.tunnel, ps - 0.25, 0, roofH + 1.48);
        // Amber portal warning beacons flanking the name plaque
        for (const ox of [-2.45, 2.45]) {
          putT(metal, new THREE.BoxGeometry(0.28, 0.28, 0.28), '#262930', ps - 0.18, ox, roofH + 1.48);
          putT(litAccent, new THREE.SphereGeometry(0.16, 8, 6), '#ff9818', ps - 0.32, ox, roofH + 1.48);
        }
      }
    }

    // Physical overhead sodium light housings + bright glowing diffuser tubes inside rockshed
    for (let i = a + 6; i <= b; i += 14) {
      putT(metal, new THREE.BoxGeometry(1.15, 0.16, 0.44), '#3a4048', i, 0, roofH - 0.08);
      putT(litWarm, new THREE.BoxGeometry(0.98, 0.09, 0.30), '#ffd278', i, 0, roofH - 0.16);
    }

    // Amber cat's-eye reflector markers on valley-side columns & mountain wall facing oncoming drivers
    for (let i = a + 7; i <= b - 5; i += 10) {
      const ch = track.width[i] / 2 + SHOULDER;
      putT(litAccent, new THREE.BoxGeometry(0.10, 0.55, 0.08), '#ff9c1a', i - 0.34, -mountain * (ch + 0.28), 1.35);
      putT(litCool, new THREE.BoxGeometry(0.08, 0.42, 0.08), '#e0f0ff', i, mountain * (ch + 0.82), 1.25);
    }
  }

  // =========================================================================
  // 6. ICONIC JAPANESE STEEL ARCH BRIDGE SUPERSTRUCTURE (ローゼ橋)
  // =========================================================================
  // Kirifuri: signature Hakone/Ashinoko crimson-vermilion steel arch (`霧降大橋`)
  // Oboro: signature coastal steel cobalt-blue arch (`朧渓谷大橋`)
  const archColor = courseId === 'kirifuri-lakeside' ? '#b82222' : '#284d82';
  const archTrim = courseId === 'kirifuri-lakeside' ? '#8c1616' : '#1b355c';
  for (const [a, b] of track.zoneRanges('bridge')) {
    const spanLen = b - a;
    if (spanLen < 40) continue;

    // Concrete bridge entrance pillars (親柱) with glowing pedestal lanterns & bridge name plaques
    for (const [ps, isEntry] of [[a + 2, true], [b - 2, false]] as const) {
      const pHw = track.width[ps] / 2 + SHOULDER + 0.32;
      for (const side of [-1, 1]) {
        putT(solid, new THREE.BoxGeometry(0.76, 1.95, 0.92), '#8b8e92', ps, side * pHw, 0.96);
        putT(solid, new THREE.BoxGeometry(0.88, 0.22, 1.04), '#6c7076', ps, side * pHw, 1.98);
        // Warm glowing Japanese bridge-post lantern globe
        putT(metal, new THREE.BoxGeometry(0.36, 0.46, 0.36), '#2a2e36', ps, side * pHw, 2.32);
        putT(litWarm, new THREE.BoxGeometry(0.28, 0.34, 0.28), '#ffd890', ps, side * pHw, 2.32);
      }
      if (isEntry) {
        // Bridge name plaque mounted on the left entrance pillar facing oncoming traffic
        putSignT(1.85, 0.48, RECTS.bridge, ps - 0.50, -(pHw + 0.05), 1.45);
      }
    }

    // Twin parabolic steel arch ribs rising gracefully over the bridge deck (completely clear of all vehicles!)
    const archStart = a + Math.min(18, spanLen * 0.12);
    const archEnd = b - Math.min(18, spanLen * 0.12);
    const archSpan = archEnd - archStart;
    const archMaxH = clamp(archSpan * 0.13, 10.5, 16.5);
    const segs = clamp(Math.round(archSpan / 6), 14, 34);

    const archPts: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const s = lerp(archStart, archEnd, t);
      const yLift = 4 * t * (1 - t) * archMaxH;
      const hw = track.widthAt(s) / 2 + SHOULDER + 0.48;
      for (let si = 0; si < 2; si++) {
        const side = si === 0 ? -1 : 1;
        const pt = track.pointAt(s, side * hw, new THREE.Vector3());
        pt.y += 0.75 + yLift;
        archPts[si].push(pt);
      }
    }

    for (let k = 0; k < segs; k++) {
      // Main curved steel arch box-rib segments on both sides
      for (let si = 0; si < 2; si++) {
        putStrut(metal, archPts[si][k], archPts[si][k + 1], 0.38, archColor, 8);
      }
      const t = (k + 0.5) / segs;
      const s = lerp(archStart, archEnd, t);
      const yLift = 4 * t * (1 - t) * archMaxH;
      const hw = track.widthAt(s) / 2 + SHOULDER + 0.48;

      // Vertical steel hanger cables connecting arch rib down to parapet deck
      if (k > 0 && k < segs && k % 2 === 0) {
        for (let si = 0; si < 2; si++) {
          const side = si === 0 ? -1 : 1;
          const topP = archPts[si][k];
          const botP = track.pointAt(lerp(archStart, archEnd, k / segs), side * hw, new THREE.Vector3());
          botP.y += 0.92;
          putStrut(metal, botP, topP, 0.08, '#d4d8de', 6);
        }
      }

      // Overhead cross-wind bracing struts where arch is high above traffic (> 7.2 m clearance!)
      if (yLift > 6.8 && k % 2 === 1 && k < segs - 1) {
        putStrut(metal, archPts[0][k], archPts[1][k], 0.22, archTrim, 6);
        putStrut(metal, archPts[0][k], archPts[1][k + 1], 0.13, archTrim, 6);
        putStrut(metal, archPts[1][k], archPts[0][k + 1], 0.13, archTrim, 6);
      }
    }

    // Subtle warm architectural accent marker lights along the bridge arch crown & parapet
    for (let k = 2; k < segs - 1; k += 3) {
      for (let si = 0; si < 2; si++) {
        const pt = archPts[si][k];
        putW(litWarm, new THREE.SphereGeometry(0.14, 6, 6), '#ffd898', pt.x, pt.y - 0.36, pt.z);
      }
    }
  }

  // =========================================================================
  // 7. JAPANESE MOUNTAIN UTILITY POLES (電柱) ALONG SCENIC MOUNTAIN STRETCHES
  // =========================================================================
  {
    const poleStep = 65;
    for (let i = 75; i < track.count - 75; i += poleStep) {
      const z = track.zone[i];
      if (z === 'rockshed' || z === 'bridge' || z === 'vista' || z === 'crest') continue;
      // Place strictly on mountain side so valley/lake views stay 100% open!
      const side = sides.right.valley[i] ? -1 : 1;
      if (sides[side > 0 ? 'right' : 'left'].valley[i]) continue;
      const lat = side * (track.width[i] / 2 + SHOULDER + 1.55);
      const p = track.pointAt(i, lat, new THREE.Vector3());
      const gY = terrain.heightAt(p.x, p.z);
      if (gY - p.y > 4.5) continue; // skip high vertical rock cut walls
      const base = Math.min(p.y, gY) - 0.6;
      const h = 10.2;
      const yaw = track.heading[i];
      putW(solid, new THREE.CylinderGeometry(0.12, 0.19, h, 7), '#7c7b74', p.x, base + h / 2, p.z, yaw);
      // Twin steel crossarms + ceramic white insulators
      putW(metal, new THREE.BoxGeometry(1.75, 0.10, 0.10), '#6d737a', p.x, base + h - 0.55, p.z, yaw);
      putW(metal, new THREE.BoxGeometry(1.45, 0.09, 0.09), '#6d737a', p.x, base + h - 1.35, p.z, yaw);
      for (const ix of [-0.72, 0, 0.72]) {
        putW(solid, new THREE.CylinderGeometry(0.055, 0.065, 0.16, 6).translate(ix, 0, 0), '#e8ecee', p.x, base + h - 0.42, p.z, yaw);
      }
      // Every 3rd pole carries a classic grey Japanese cylindrical pole transformer can
      if ((i / poleStep) % 3 === 0) {
        putW(metal, new THREE.CylinderGeometry(0.24, 0.24, 0.78, 8).translate(0.32, 0, 0), '#7a8088', p.x, base + h - 2.2, p.z, yaw);
      }
    }
  }

  // =========================================================================
  // 8. COURSE-SPECIFIC SIGNATURE LANDMARKS (UNMISTAKABLE IDENTITY PER STAGE!)
  // =========================================================================

  // -------------------------------------------------------------------------
  // 8A. OBORO PASS (朧峠): Bay-View Observation Pavilion + Finish Touge Rest House
  // -------------------------------------------------------------------------
  if (courseId === 'oboro-downhill') {
    // (1) Bay-View Wooden Observation Deck & Pavilion (`朧峠展望台`) overlooking the harbor at vista!
    const vista = track.zoneRanges('vista')[0];
    if (vista) {
      const s = Math.round(lerp(vista[0], vista[1], 0.48));
      const vSide = sides.right.valley[s] ? 1 : -1;
      const lat = vSide * (track.width[s] / 2 + SHOULDER + 4.8);
      const p = track.pointAt(s, lat, new THREE.Vector3());
      const yaw = track.heading[s];
      const deckY = p.y - 0.15;
      // Sturdy concrete/timber stilts reaching cleanly down the cliff face
      for (const ox of [-3.2, 0, 3.2]) {
        for (const oz of [-5.5, 0, 5.5]) {
          const wp = new THREE.Vector3(ox, 0, oz).applyAxisAngle(UP, yaw).add(p);
          const gy = terrain.heightAt(wp.x, wp.z) - 2.0;
          const sh = Math.max(2.5, deckY - gy);
          putW(solid, new THREE.BoxGeometry(0.42, sh, 0.42), '#5a4d40', wp.x, gy + sh / 2, wp.z, yaw);
        }
      }
      // Timber observation deck & perimeter wooden safety balustrade
      putW(solid, new THREE.BoxGeometry(7.2, 0.32, 13.0), '#6d5036', p.x, deckY, p.z, yaw);
      putW(solid, new THREE.BoxGeometry(0.18, 1.05, 13.0).translate(-vSide * 3.45, 0, 0), '#563e29', p.x, deckY + 0.55, p.z, yaw);
      putW(solid, new THREE.BoxGeometry(7.2, 1.05, 0.18).translate(0, 0, -6.38), '#563e29', p.x, deckY + 0.55, p.z, yaw);
      putW(solid, new THREE.BoxGeometry(7.2, 1.05, 0.18).translate(0, 0, 6.38), '#563e29', p.x, deckY + 0.55, p.z, yaw);
      // Traditional Japanese hipped-roof timber rest pavilion (東屋) on the deck
      for (const ox of [-2.0, 2.0]) {
        for (const oz of [-2.4, 2.4]) {
          putW(solid, new THREE.BoxGeometry(0.24, 3.1, 0.24).translate(ox, 0, oz), '#4e3724', p.x, deckY + 1.65, p.z, yaw);
        }
      }
      putW(solid, new THREE.ConeGeometry(4.2, 1.65, 4).rotateY(Math.PI / 4), '#2c3138', p.x, deckY + 3.95, p.z, yaw);
      // Warm hanging pavilion lantern + glowing scenic observation plaque facing the road
      putW(litWarm, new THREE.SphereGeometry(0.32, 8, 8), '#ffd078', p.x, deckY + 2.85, p.z);
      putW(metal, new THREE.BoxGeometry(0.16, 0.95, 3.2).translate(vSide * 3.1, 0, 0), '#242930', p.x, deckY + 1.45, p.z, yaw);
      putSignW(3.0, 0.85, RECTS.scenic, p.x + Math.cos(yaw) * vSide * 2.98, deckY + 1.45, p.z - Math.sin(yaw) * vSide * 2.98, yaw + (vSide > 0 ? Math.PI / 2 : -Math.PI / 2));
      // Coin-operated brass-steel sightseeing binoculars pointing out over the harbor
      putW(metal, new THREE.CylinderGeometry(0.08, 0.11, 1.35, 8).translate(-vSide * 2.8, 0, 3.8), '#9298a0', p.x, deckY + 0.72, p.z, yaw);
      putW(metal, new THREE.BoxGeometry(0.36, 0.24, 0.42).translate(-vSide * 2.8, 0, 3.8), '#c4cbd4', p.x, deckY + 1.42, p.z, yaw);
      keepOut.push({ x: p.x, z: p.z, r: 10 });
    }

    // (2) Finish Touge Rest House / Diner (`峠の茶屋 朧`) perched cleanly on hillside terrace beside the finish!
    const fs = clamp(Math.round(track.finishS - 18), 40, track.count - 40);
    const fSide = sides.right.valley[fs] ? -1 : 1; // mountain side
    const fLat = fSide * (track.width[fs] / 2 + SHOULDER + 6.8);
    const fp = track.pointAt(fs, fLat, new THREE.Vector3());
    const fYaw = track.heading[fs];
    const baseY = Math.max(fp.y - 0.1, terrain.heightAt(fp.x, fp.z) - 0.15);
    // Deep foundation plinth into slope so it never floats
    putW(solid, new THREE.BoxGeometry(8.2, 8.0, 14.5), '#686b6e', fp.x, baseY - 4.0, fp.z, fYaw);
    // Warm cream plaster & dark timber Japanese Touge Tea-House body
    putW(solid, new THREE.BoxGeometry(7.6, 3.8, 13.6), '#d8cfc0', fp.x, baseY + 1.9, fp.z, fYaw);
    putW(solid, new THREE.BoxGeometry(7.8, 1.15, 13.8), '#4a3525', fp.x, baseY + 0.58, fp.z, fYaw);
    // Dark-tiled Japanese gable roof + overhanging eave
    putW(solid, new THREE.ConeGeometry(8.4, 2.6, 4).rotateY(Math.PI / 4).scale(0.85, 1, 1.32), '#262b33', fp.x, baseY + 5.0, fp.z, fYaw);
    // Warm glowing storefront shoji/glass windows facing the road (+fSide local X faces road center)
    putW(litWarm, new THREE.BoxGeometry(0.18, 1.65, 9.8).translate(fSide * 3.82, 0, 0), '#ffc86e', fp.x, baseY + 2.05, fp.z, fYaw);
    // Row of 4 glowing crimson Japanese chochin lanterns under the eave!
    for (const lz of [-4.2, -1.4, 1.4, 4.2]) {
      putW(litAccent, new THREE.CylinderGeometry(0.20, 0.20, 0.56, 8).translate(fSide * 4.3, 0, lz), '#ff4626', fp.x, baseY + 3.15, fp.z, fYaw);
    }
    // Illuminated `峠の茶屋 朧` roof signboard facing oncoming racers!
    putW(metal, new THREE.BoxGeometry(4.4, 1.32, 0.24), '#261a12', fp.x - Math.sin(fYaw) * 5.2, baseY + 4.4, fp.z - Math.cos(fYaw) * 5.2, fYaw);
    putSignW(4.2, 1.18, RECTS.landmark, fp.x - Math.sin(fYaw) * 5.4, baseY + 4.4, fp.z - Math.cos(fYaw) * 5.4, fYaw + Math.PI);
    keepOut.push({ x: fp.x, z: fp.z, r: 12 });
  }

  // -------------------------------------------------------------------------
  // 8B. KIRIFURI LAKESIDE (霧降湖): Floating Lake Torii + Wooden Boat Pier + Onsen Ryokan
  // -------------------------------------------------------------------------
  if (courseId === 'kirifuri-lakeside') {
    const waterY = terrain.landform.waterLevel ?? 344;
    const lakeRange = track.zoneRanges('lakeside')[0];
    if (lakeRange) {
      // Determine which side faces the caldera lake water (lowest terrain)
      const midS = Math.round(lerp(lakeRange[0], lakeRange[1], 0.45));
      const pR = track.pointAt(midS, 28, new THREE.Vector3());
      const pL = track.pointAt(midS, -28, new THREE.Vector3());
      const lakeSide = terrain.heightAt(pR.x, pR.z) < terrain.heightAt(pL.x, pL.z) ? 1 : -1;

      // (1) ICONIC FLOATING LAKE TORII (`湖上鳥居` — Lake Ashi / Hakone Shrine style!)
      const toriiS = Math.round(lerp(lakeRange[0], lakeRange[1], 0.48));
      const tp = track.pointAt(toriiS, lakeSide * 28, new THREE.Vector3());
      // Angled 40° toward oncoming lakeside drivers so the grand vermilion silhouette reads dead-on!
      const tYaw = track.heading[toriiS] + Math.PI - lakeSide * 0.45;
      const vermilion = '#d62a1c';
      const darkCap = '#1d1f24';
      // Twin massive vermilion columns standing cleanly into the moonlit caldera lake
      for (const ox of [-4.2, 4.2]) {
        putW(solid, new THREE.CylinderGeometry(0.46, 0.56, 12.5, 10).translate(ox, 0, 0), vermilion, tp.x, waterY + 4.8, tp.z, tYaw);
        putW(solid, new THREE.CylinderGeometry(0.68, 0.78, 1.8, 10).translate(ox, 0, 0), '#24272c', tp.x, waterY + 0.5, tp.z, tYaw);
      }
      // Lower nuki beam + curved upper kasagi lintel with dark roof cap + gold center plaque
      putW(solid, new THREE.BoxGeometry(11.6, 0.65, 0.75), vermilion, tp.x, waterY + 8.6, tp.z, tYaw);
      putW(solid, new THREE.BoxGeometry(13.8, 0.85, 1.05), vermilion, tp.x, waterY + 10.8, tp.z, tYaw);
      putW(solid, new THREE.BoxGeometry(14.6, 0.36, 1.28), darkCap, tp.x, waterY + 11.35, tp.z, tYaw);
      putW(solid, new THREE.BoxGeometry(0.95, 1.65, 0.35), '#1e2024', tp.x, waterY + 9.7, tp.z, tYaw);
      putW(litWarm, new THREE.BoxGeometry(0.68, 1.25, 0.42), '#ffcf66', tp.x, waterY + 9.7, tp.z, tYaw);
      // Twin stone water-lantern pedestals flanking the floating torii with warm glowing fireboxes!
      for (const ox of [-7.8, 7.8]) {
        putW(solid, new THREE.BoxGeometry(1.1, 3.8, 1.1).translate(ox, 0, 2.2), '#6d7074', tp.x, waterY + 0.8, tp.z, tYaw);
        putW(litWarm, new THREE.BoxGeometry(0.62, 0.68, 0.62).translate(ox, 0, 2.2), '#ffc458', tp.x, waterY + 3.05, tp.z, tYaw);
        putW(solid, new THREE.ConeGeometry(0.95, 0.65, 4).rotateY(Math.PI / 4).translate(ox, 0, 2.2), '#5b5e63', tp.x, waterY + 3.68, tp.z, tYaw);
      }

      // (2) TRADITIONAL LAKESIDE WOODEN BOAT PIER (`霧降湖 桟橋`) WITH MOORED ROWBOATS & WARM LANTERNS
      const pierS = Math.round(lerp(lakeRange[0], lakeRange[1], 0.34));
      const pierHdg = track.heading[pierS];
      const outDir = new THREE.Vector3(-Math.cos(pierHdg) * lakeSide, 0, Math.sin(pierHdg) * lakeSide);
      const pYaw = Math.atan2(outDir.x, outDir.z);
      const pierBase = track.pointAt(pierS, lakeSide * (track.width[pierS] / 2 + SHOULDER + 6), new THREE.Vector3());
      const deckY = waterY + 0.95;
      // 26 m timber pier deck jutting cleanly out into the water
      const pierMid = pierBase.clone().addScaledVector(outDir, 14);
      putW(solid, new THREE.BoxGeometry(4.4, 0.28, 28.0), '#6d5036', pierMid.x, deckY, pierMid.z, pYaw);
      putW(solid, new THREE.BoxGeometry(10.5, 0.28, 4.6), '#6d5036', pierBase.x + outDir.x * 27, deckY, pierBase.z + outDir.z * 27, pYaw);
      // Timber pilings + 4 warm glowing Japanese wooden dock lantern posts
      for (let d = 2; d <= 28; d += 5.2) {
        const dp = pierBase.clone().addScaledVector(outDir, d);
        for (const side of [-1.9, 1.9]) {
          putW(solid, new THREE.CylinderGeometry(0.14, 0.16, 4.2, 6).translate(side, 0, 0), '#4a3524', dp.x, deckY - 1.5, dp.z, pYaw);
        }
        if (d > 6) {
          putW(solid, new THREE.BoxGeometry(0.16, 2.2, 0.16).translate(1.9, 0, 0), '#3b2a1c', dp.x, deckY + 1.1, dp.z, pYaw);
          putW(litWarm, new THREE.BoxGeometry(0.32, 0.42, 0.32).translate(1.9, 0, 0), '#ffd070', dp.x, deckY + 2.32, dp.z, pYaw);
        }
      }
      // 3 Moored Traditional Wooden Rowboats floating gently beside the pier
      for (let b = 0; b < 3; b++) {
        const bp = pierBase.clone().addScaledVector(outDir, 15 + b * 4.5);
        const sideShift = new THREE.Vector3(-outDir.z, 0, outDir.x).multiplyScalar((b % 2 === 0 ? -1 : 1) * 4.2);
        bp.add(sideShift);
        const byaw = pYaw + (b - 1) * 0.22;
        putW(solid, new THREE.BoxGeometry(1.5, 0.55, 4.0), b === 1 ? '#d8dce0' : '#7d4c2c', bp.x, waterY + 0.32, bp.z, byaw);
        putW(solid, new THREE.BoxGeometry(1.25, 0.18, 0.35), '#a6764c', bp.x, waterY + 0.56, bp.z, byaw);
      }
      // Lakeside Pier signboard cleanly anchored on twin timber posts right beside the lakeside shoulder!
      const signLat = lakeSide * (track.width[pierS] / 2 + SHOULDER + 1.5);
      const sp = track.pointAt(pierS - 6, signLat, new THREE.Vector3());
      const sHdg = track.heading[pierS - 6];
      for (const ox of [-1.25, 1.25]) {
        putW(solid, new THREE.BoxGeometry(0.16, 4.6, 0.16).translate(ox, 0, 0), '#4a3524', sp.x, sp.y - 0.1, sp.z, sHdg);
      }
      putW(metal, new THREE.BoxGeometry(3.4, 1.0, 0.16), '#20262e', sp.x, sp.y + 1.95, sp.z, sHdg + Math.PI);
      putSignW(3.2, 0.88, RECTS.scenic, sp.x - Math.sin(sHdg) * 0.12, sp.y + 1.95, sp.z - Math.cos(sHdg) * 0.12, sHdg + Math.PI);
      keepOut.push({ x: pierBase.x, z: pierBase.z, r: 9 });
    }

    // (3) LAKESIDE HOT-SPRING ONSEN RYOKAN (`霧降温泉 旅館`) perched cleanly on the terrace beside the finish!
    const os = clamp(Math.round(track.finishS - 35), 40, track.count - 40);
    const oSide = sides.right.valley[os] ? -1 : 1;
    const oLat = oSide * (track.width[os] / 2 + SHOULDER + 9.5);
    const op = track.pointAt(os, oLat, new THREE.Vector3());
    const oYaw = track.heading[os];
    const oY = Math.max(op.y - 0.1, terrain.heightAt(op.x, op.z) - 0.15);
    // Deep foundation retaining wall + 2-story traditional timber & cream plaster Japanese Onsen Inn
    putW(solid, new THREE.BoxGeometry(11.0, 10.0, 22.0), '#5d6064', op.x, oY - 5.0, op.z, oYaw);
    putW(solid, new THREE.BoxGeometry(10.4, 7.2, 21.0), '#ded4c2', op.x, oY + 3.6, op.z, oYaw);
    putW(solid, new THREE.BoxGeometry(10.8, 0.55, 21.4), '#3d2c1e', op.x, oY + 3.6, op.z, oYaw);
    putW(solid, new THREE.BoxGeometry(10.8, 1.2, 21.4), '#4a3624', op.x, oY + 0.6, op.z, oYaw);
    // Sweeping dark-slate Japanese hip-and-gable roof (入母屋風)
    putW(solid, new THREE.ConeGeometry(12.2, 3.6, 4).rotateY(Math.PI / 4).scale(0.82, 1, 1.38), '#222730', op.x, oY + 8.9, op.z, oYaw);
    // Warm glowing shoji windows on BOTH floors facing the road (+oSide local X faces road center)
    for (const fy of [1.9, 5.2]) {
      for (const wz of [-7.5, -2.5, 2.5, 7.5]) {
        putW(litWarm, new THREE.BoxGeometry(0.18, 1.55, 3.4).translate(oSide * 5.25, 0, wz), '#ffca72', op.x, oY + fy, op.z, oYaw);
        putW(solid, new THREE.BoxGeometry(0.24, 1.65, 0.12).translate(oSide * 5.28, 0, wz), '#3a2818', op.x, oY + fy, op.z, oYaw);
      }
    }
    // Glowing red onsen lanterns + illuminated `♨ 霧降温泉 旅館` roof signboard!
    for (const lz of [-6.5, -2.2, 2.2, 6.5]) {
      putW(litAccent, new THREE.CylinderGeometry(0.24, 0.24, 0.65, 8).translate(oSide * 5.75, 0, lz), '#ff4824', op.x, oY + 3.1, op.z, oYaw);
    }
    putSignW(4.8, 1.35, RECTS.landmark, op.x - Math.sin(oYaw) * 10.7, oY + 6.4, op.z - Math.cos(oYaw) * 10.7, oYaw + Math.PI);
    keepOut.push({ x: op.x, z: op.z, r: 16 });
  }

  // -------------------------------------------------------------------------
  // 8C. TENROU SKYLINE (天狼スカイライン): Toll Gate Plaza + Observatory Dome + Relay Tower + Windsock
  // -------------------------------------------------------------------------
  let windsock: THREE.Object3D | null = null;
  if (courseId === 'tenrou-skyline') {
    // (1) SKYLINE TOLL GATE PLAZA CANOPY (`天狼スカイライン 料金所`) — wide full-clear-span canopy after start straight!
    const ts = clamp(Math.round(track.startS + 115), 80, track.count - 80);
    const tHw = track.width[ts] / 2 + SHOULDER + 1.1;
    const tSpan = tHw * 2;
    const canopyY = 6.35;
    // Toll booths & concrete islands strictly OUTSIDE the road barriers (ZERO obstruction to cars, trains, or tanks!)
    for (const side of [-1, 1]) {
      const lat = side * (tHw + 0.9);
      const bp = track.pointAt(ts, lat, new THREE.Vector3());
      const gY = Math.min(bp.y, terrain.heightAt(bp.x, bp.z)) - 1.2;
      const fh = bp.y + 0.35 - gY;
      putW(solid, new THREE.BoxGeometry(2.4, fh, 6.6), '#767a82', bp.x, gY + fh / 2, bp.z, track.heading[ts]);
      // Toll booth cabin + glowing interior window + canopy support columns
      putT(solid, new THREE.BoxGeometry(1.9, 2.9, 4.2), '#d8dce2', ts, lat, 1.8);
      putT(litCool, new THREE.BoxGeometry(1.98, 1.25, 3.2), '#d6eeff', ts, lat, 2.2);
      putT(metal, new THREE.CylinderGeometry(0.28, 0.32, canopyY, 8), '#9aa2ac', ts, side * (tHw + 0.25), canopyY / 2);
    }
    // Sweeping modern toll canopy fascia + bright overhead LED soffit + glowing ETC / 一般 signs!
    putT(solid, new THREE.BoxGeometry(tSpan + 4.4, 1.35, 6.8), '#e2e6ec', ts, 0, canopyY + 0.65);
    putT(solid, new THREE.BoxGeometry(tSpan + 4.6, 0.34, 7.0), '#1458a8', ts, 0, canopyY + 1.15);
    for (const lx of [-3.2, 0, 3.2]) {
      putT(litCool, new THREE.BoxGeometry(1.8, 0.12, 4.4), '#f0f8ff', ts, lx, canopyY - 0.05);
    }
    // Backlit `天狼スカイライン 料金所` center plaque + purple `ETC` (left lane) & green `一般` (right lane)
    putSignT(5.0, 1.12, RECTS.scenic, ts - 3.45, 0, canopyY + 0.62);
    putSignT(2.1, 1.15, RECTS.etc, ts - 3.45, -2.85, canopyY - 0.82);
    putSignT(2.1, 1.15, RECTS.general, ts - 3.45, 2.85, canopyY - 0.82);
    // Add overhead LED light pool right under the toll plaza canopy (at canopy height +6.2 m)
    const lpCenter = track.pointAt(ts, 0, new THREE.Vector3());
    lpCenter.y += canopyY - 0.1;
    lamps.push({ position: lpCenter, color: LED.clone(), s: ts });

    // (2) TENROU ASTRONOMICAL OBSERVATORY DOME (`天狼天文台`) & STAR-GAZING LODGE perched boldly on the high ridge!
    const crest = track.zoneRanges('crest')[0];
    if (crest) {
      const os = Math.round(lerp(crest[0], crest[1], 0.42));
      const oLat = -30; // high ridge shoulder clearly visible above the guardrail!
      const op = track.pointAt(os, oLat, new THREE.Vector3());
      const roadY = track.pointAt(os, 0, new THREE.Vector3()).y;
      const oy = Math.max(terrain.heightAt(op.x, op.z), roadY - 3.5);
      const oYaw = track.heading[os];
      // Deep concrete cliffside foundation drum + 18 m white geodesic observatory dome + dark telescope shutter slit
      putW(solid, new THREE.CylinderGeometry(9.6, 11.2, 24.0, 16), '#767a82', op.x, oy - 12.0, op.z, oYaw);
      putW(solid, new THREE.CylinderGeometry(8.5, 9.6, 11.5, 16), '#c8ccd2', op.x, oy + 5.2, op.z, oYaw);
      putW(solid, new THREE.SphereGeometry(8.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), '#eef2f6', op.x, oy + 10.6, op.z, oYaw);
      putW(metal, new THREE.BoxGeometry(2.2, 6.2, 8.9).translate(0, 2.6, 0), '#242934', op.x, oy + 11.6, op.z, oYaw + 0.5);
      // Warm glowing panoramic observation ring window around the drum
      putW(litWarm, new THREE.CylinderGeometry(8.68, 8.68, 1.65, 16), '#ffd480', op.x, oy + 7.4, op.z, oYaw);
      // Adjacent modern glass-and-timber Visitor Center / Star-Gazing Lodge
      const lp = track.pointAt(os + 22, oLat + 10, new THREE.Vector3());
      const ly = Math.max(terrain.heightAt(lp.x, lp.z), roadY - 1.5);
      putW(solid, new THREE.BoxGeometry(12.6, 18.0, 16.6), '#666a72', lp.x, ly - 9.0, lp.z, oYaw);
      putW(solid, new THREE.BoxGeometry(12, 5.5, 16), '#484e58', lp.x, ly + 2.6, lp.z, oYaw);
      putW(litWarm, new THREE.BoxGeometry(12.2, 2.2, 13.5), '#ffd98a', lp.x, ly + 3.4, lp.z, oYaw);
      putW(metal, new THREE.BoxGeometry(13.4, 0.55, 17.4), '#22262e', lp.x, ly + 5.5, lp.z, oYaw);
      // Illuminated `天狼天文台・展望館` signboard facing oncoming crest traffic
      putSignW(6.6, 1.85, RECTS.landmark, lp.x - Math.sin(oYaw) * 8.9, ly + 6.6, lp.z - Math.cos(oYaw) * 8.9, oYaw + Math.PI);
      // Red aviation beacon atop observatory dome
      putW(litAccent, new THREE.SphereGeometry(0.45, 8, 6), '#ff2c24', op.x, oy + 19.6, op.z);
      keepOut.push({ x: op.x, z: op.z, r: 22 });
      keepOut.push({ x: lp.x, z: lp.z, r: 16 });

      // (3) 38 m HIGH-ALTITUDE RED/WHITE MICROWAVE RELAY LATTICE TOWER (`天狼無線中継所`) near crest end / vista!
      const rs = Math.round(lerp(crest[0], crest[1], 0.85));
      const rp = track.pointAt(rs, 36, new THREE.Vector3());
      const ry = terrain.heightAt(rp.x, rp.z);
      const rH = 38;
      for (const dx of [-2.2, 2.2]) {
        for (const dz of [-2.2, 2.2]) {
          putW(metal, new THREE.BoxGeometry(0.34, rH, 0.34), '#d23228', rp.x + dx, ry + rH / 2 - 1.5, rp.z + dz);
        }
      }
      for (let y = 4; y <= rH; y += 5.2) {
        putW(metal, new THREE.BoxGeometry(4.6, 0.36, 4.6), y % 10.4 < 5 ? '#eef0f4' : '#d23228', rp.x, ry + y - 1.5, rp.z);
      }
      // Dual white microwave horn drums + equipment hut + blinking red aviation beacon
      putW(metal, new THREE.CylinderGeometry(1.6, 1.6, 1.1, 12).rotateZ(Math.PI / 2), '#eceff4', rp.x + 2.8, ry + rH - 5.0, rp.z);
      putW(metal, new THREE.CylinderGeometry(1.3, 1.3, 1.0, 12).rotateX(Math.PI / 2), '#eceff4', rp.x, ry + rH - 9.5, rp.z + 2.8);
      putW(solid, new THREE.BoxGeometry(6.5, 3.6, 8.0), '#a8aeb6', rp.x + 7, ry + 1.2, rp.z);
      putW(litAccent, new THREE.SphereGeometry(0.55, 8, 6), '#ff2a20', rp.x, ry + rH - 0.5, rp.z);
      keepOut.push({ x: rp.x, z: rp.z, r: 12 });

      // (4) Animated Windsock Mast on the windswept ridge shoulder!
      const ws = Math.round(lerp(crest[0], crest[1], 0.22));
      const wp = track.pointAt(ws, track.width[ws] / 2 + SHOULDER + 2.8, new THREE.Vector3());
      const wy = Math.min(wp.y, terrain.heightAt(wp.x, wp.z));
      putW(metal, new THREE.CylinderGeometry(0.10, 0.14, 7.6, 8), '#d6dae0', wp.x, wy + 3.8, wp.z);
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, wy + 7.5, wp.z);
      pivot.rotation.y = track.heading[ws] + 1.1;
      const bands = ['#ea4f14', '#f2f4f6', '#ea4f14', '#f2f4f6', '#ea4f14'];
      const sockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
      bands.forEach((col, bi) => {
        const r0 = 0.48 - bi * 0.065, r1 = 0.48 - (bi + 1) * 0.065;
        const seg = new THREE.Mesh(toNonIndexedColored(new THREE.CylinderGeometry(r1, r0, 0.74, 10, 1, true).rotateZ(-Math.PI / 2), col), sockMat);
        seg.position.set(0.4 + bi * 0.72, -bi * 0.05, 0);
        pivot.add(seg);
      });
      group.add(pivot);
      windsock = pivot;
      putW(litAccent, new THREE.SphereGeometry(0.14, 6, 6), '#ff2c24', wp.x, wy + 7.85, wp.z);
    }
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
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.75, envMapIntensity: 1.4 });
  const warmMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffbb5c', emissiveIntensity: 2.2, roughness: 0.3 });
  const coolMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#cde6ff', emissiveIntensity: 2.2, roughness: 0.3 });
  const accentMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ff5226', emissiveIntensity: 2.8, roughness: 0.25 });
  const signMat = new THREE.MeshStandardMaterial({
    map: atlas.map,
    emissive: '#ffffff',
    emissiveMap: atlas.emissiveMap,
    emissiveIntensity: 1.15,
    roughness: 0.42,
    metalness: 0.05,
  });
  for (const m of [solidMat, metalMat]) m.userData.lampBeam = 1;
  nightEmissive.push(warmMat, coolMat, accentMat, signMat);

  addMerged(solid, solidMat, 'touge-structures-solid', true);
  addMerged(metal, metalMat, 'touge-structures-metal', true);
  addMerged(glass, glassMat, 'touge-structures-glass', false);
  addMerged(litWarm, warmMat, 'touge-structures-warm', false);
  addMerged(litCool, coolMat, 'touge-structures-cool', false);
  addMerged(litAccent, accentMat, 'touge-structures-accent', false);
  addMerged(signs, signMat, 'touge-structures-signs', false);

  // 4 sequential phase materials for animated sweeping hairpin LED arrows
  const seqMats: THREE.MeshStandardMaterial[] = [];
  for (let p = 0; p < 4; p++) {
    if (!seqArrows[p].length) continue;
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: '#ffaa18',
      emissive: '#ff9610',
      emissiveIntensity: 1.0,
      roughness: 0.3,
    });
    seqMats.push(mat);
    const geo = mergeGeometries(seqArrows[p], false);
    if (geo) {
      const m = new THREE.Mesh(geo, mat);
      m.name = `touge-seq-arrows-${p}`;
      group.add(m);
    }
  }
  // Track night lamp brightness via a light-level carrier (same pattern as buildTurbines)
  const nightCarrier = new THREE.MeshStandardMaterial();
  nightCarrier.emissiveIntensity = 1;
  nightEmissive.push(nightCarrier);

  const r = rng(412);
  const sockBaseYaw = windsock ? windsock.rotation.y : 0;
  const sockPhase = r() * 6;

  return {
    group,
    keepOut,
    update(time: number) {
      // Smooth sequential sweeping pulse around hairpins (bright at night/rain, crisp even at dawn!)
      const level = Math.max(0.35, nightCarrier.emissiveIntensity);
      for (let p = 0; p < seqMats.length; p++) {
        const wave = Math.sin(time * 5.2 - p * (Math.PI / 2));
        const pulse = wave > 0.15 ? 0.8 + 2.4 * ((wave - 0.15) / 0.85) : 0.25;
        seqMats[p].emissiveIntensity = pulse * level;
      }
      if (windsock) {
        windsock.rotation.y = sockBaseYaw + Math.sin(time * 1.6 + sockPhase) * 0.22 + Math.sin(time * 3.7) * 0.08;
        windsock.rotation.z = Math.sin(time * 4.5 + sockPhase) * 0.06;
      }
    },
  };
}
