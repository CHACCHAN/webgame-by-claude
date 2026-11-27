import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { clamp, lerp } from '../util/math';
import { LED, SODIUM, type Lamp } from './TrackScenery';

export interface AutobahnStructuresResult {
  group: THREE.Group;
  keepOut: { x: number; z: number; r: number }[];
  update(time: number): void;
}

type Rect = [number, number, number, number];
const RECTS = {
  vmsArrow: [0, 0, 256, 256] as Rect,
  vmsUnrestricted: [256, 0, 256, 256] as Rect,
  vmsBanner1: [512, 0, 512, 128] as Rect,
  vmsBanner2: [512, 128, 512, 128] as Rect,
  rastCanopy: [0, 256, 512, 128] as Rect,
  rastTotem: [512, 256, 256, 384] as Rect,
  rastBistro: [0, 384, 512, 128] as Rect,
  clearance: [0, 512, 512, 128] as Rect,
  barke300: [768, 256, 256, 256] as Rect,
  barke200: [768, 512, 256, 256] as Rect,
  barke100: [512, 640, 256, 256] as Rect,
  talbruecke: [0, 640, 512, 128] as Rect,
  startAccent: [0, 768, 512, 128] as Rect,
  finishAccent: [0, 896, 512, 128] as Rect,
  vmsBanner3: [512, 896, 512, 128] as Rect,
};

function buildAutobahnExtraAtlas() {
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

  const font = '"Saira", "Segoe UI", "Helvetica Neue", sans-serif';

  // 1. Overhead VMS Green Downward Lane Arrow (LED matrix)
  {
    const [x, y, w, h] = RECTS.vmsArrow;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#020405' : '#0f1216';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isEm ? '#1b242c' : '#3d4550';
      ctx.lineWidth = 8;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
      // Glowing green downward arrow
      ctx.fillStyle = '#28ff6a';
      ctx.beginPath();
      ctx.moveTo(x + 128, y + 218);
      ctx.lineTo(x + 54, y + 132);
      ctx.lineTo(x + 98, y + 132);
      ctx.lineTo(x + 98, y + 40);
      ctx.lineTo(x + 158, y + 40);
      ctx.lineTo(x + 158, y + 132);
      ctx.lineTo(x + 202, y + 132);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 2. Overhead VMS Glowing German Unrestricted Symbol (Zeichen 282 Aufhebung LED)
  {
    const [x, y, w, h] = RECTS.vmsUnrestricted;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#020405' : '#0f1216';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isEm ? '#1b242c' : '#3d4550';
      ctx.lineWidth = 8;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
      const cx = x + 128, cy = y + 128;
      ctx.strokeStyle = '#eef4ff';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, 88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 80, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = '#d8e6ff';
      ctx.lineWidth = 8;
      for (let d = -28; d <= 28; d += 14) {
        ctx.beginPath();
        ctx.moveTo(cx - 75 + d, cy + 75 + d);
        ctx.lineTo(cx + 75 + d, cy - 75 + d);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 3. Amber LED VMS Banners
  const drawVmsBanner = (rect: Rect, top: string, bot: string) => {
    const [x, y, w, h] = rect;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#040507' : '#101318';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isEm ? '#222830' : '#424a56';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffaa1e';
      ctx.font = `800 38px ${font}`;
      ctx.fillText(top, x + w / 2, y + 44);
      ctx.fillStyle = '#38f07c';
      ctx.font = `700 26px ${font}`;
      ctx.fillText(bot, x + w / 2, y + 92);
    }
  };
  drawVmsBanner(RECTS.vmsBanner1, 'A81  FREIE FAHRT', 'RASTSTÄTTE  1.2 km  ·  ALLE SPUREN FREI');
  drawVmsBanner(RECTS.vmsBanner2, 'TALBRÜCKE  SEITENWIND', 'ALLE SPUREN FREI  ·  UNBEGRENZT');
  drawVmsBanner(RECTS.vmsBanner3, 'ZIEL  1.0 km  ·  FLUSSTAL', 'UNBEGRENZT  ·  GUTE FAHRT');

  // 4. German Raststätte & Tankstelle 24h Canopy Fascia
  {
    const [x, y, w, h] = RECTS.rastCanopy;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#0c4078' : '#1058a4';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#f2b818';
      ctx.fillRect(x, y + h - 20, w, 20);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 44px ${font}`;
      ctx.fillText('TANKSTELLE  24h', x + w / 2, y + 50);
      ctx.fillStyle = '#ffe278';
      ctx.font = `700 20px ${font}`;
      ctx.fillText('RASTSTÄTTE  ·  SUPER  ·  DIESEL  ·  BISTRO', x + w / 2, y + 92);
    }
  }

  // 5. Tall Illuminated Fuel Price Totem (Autobahn 24h)
  {
    const [x, y, w, h] = RECTS.rastTotem;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#0a3264' : '#104688';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#f2b818';
      ctx.fillRect(x, y, w, 72);
      ctx.fillStyle = '#102444';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 32px ${font}`;
      ctx.fillText('RASTHOF', x + w / 2, y + 36);
      const rows = [
        ['SUPER E10', '1.78⁹'],
        ['SUPER PLUS', '1.92⁹'],
        ['DIESEL', '1.64⁹'],
        ['HPC 350kW', '0.59'],
      ];
      rows.forEach(([lbl, val], idx) => {
        const ry = y + 96 + idx * 66;
        ctx.fillStyle = '#080c12';
        ctx.fillRect(x + 14, ry, w - 28, 54);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#d4e6ff';
        ctx.font = `700 20px ${font}`;
        ctx.fillText(lbl, x + 22, ry + 28);
        ctx.textAlign = 'right';
        ctx.fillStyle = idx === 3 ? '#46ff88' : '#ffb82e';
        ctx.font = `900 28px ${font}`;
        ctx.fillText(val, x + w - 22, ry + 28);
      });
    }
  }

  // 6. Raststätte Bistro / Restaurant Sign
  {
    const [x, y, w, h] = RECTS.rastBistro;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#182436' : '#223248';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#ffd278';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
      ctx.fillStyle = '#fff2d0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 38px ${font}`;
      ctx.fillText('RASTSTÄTTE  ·  CAFE  ·  WC', x + w / 2, y + 48);
      ctx.fillStyle = '#ffc860';
      ctx.font = `700 22px ${font}`;
      ctx.fillText('OPEN 24 HOURS  ·  PARKEN  ·  LKW', x + w / 2, y + 94);
    }
  }

  // 7. Overpass Clearance & Hazard Board (4.5 m yellow/black)
  {
    const [x, y, w, h] = RECTS.clearance;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = isEm ? '#96740a' : '#f2c118';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#141518';
      for (let sx = -h; sx < w + h; sx += 56) {
        ctx.beginPath();
        ctx.moveTo(x + sx, y + h);
        ctx.lineTo(x + sx + 28, y + h);
        ctx.lineTo(x + sx + 28 + h, y);
        ctx.lineTo(x + sx + h, y);
        ctx.closePath();
        ctx.fill();
      }
      // Center white clearance badge
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + w / 2 - 74, y + 14, 148, h - 28);
      ctx.strokeStyle = '#d42020';
      ctx.lineWidth = 8;
      ctx.strokeRect(x + w / 2 - 70, y + 18, 140, h - 36);
      ctx.fillStyle = '#111418';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 44px ${font}`;
      ctx.fillText('4.5 m', x + w / 2, y + h / 2 + 2);
      ctx.restore();
    }
  }

  // 8. Authentic German Exit Countdown Beacons (Ankündigungsbaken 300m / 200m / 100m)
  const drawBarke = (rect: Rect, stripes: number, label: string) => {
    const [x, y, w, h] = rect;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#a8b6c8' : '#f2f4f7';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#104c9c';
      ctx.lineWidth = 8;
      ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
      // Top distance numerals in blue
      ctx.fillStyle = '#0e4898';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 50px ${font}`;
      ctx.fillText(label, x + w / 2, y + 46);
      // 3, 2, or 1 authentic diagonal blue stripes rising right-to-left
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 14, y + 76, w - 28, h - 90);
      ctx.clip();
      ctx.fillStyle = '#0e4898';
      for (let k = 0; k < stripes; k++) {
        const yOff = y + 96 + k * 48;
        ctx.beginPath();
        ctx.moveTo(x + 10, yOff + 48);
        ctx.lineTo(x + w - 10, yOff);
        ctx.lineTo(x + w - 10, yOff + 26);
        ctx.lineTo(x + 10, yOff + 74);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  };
  drawBarke(RECTS.barke300, 3, '300m');
  drawBarke(RECTS.barke200, 2, '200m');
  drawBarke(RECTS.barke100, 1, '100m');

  // 9. Viaduct Name Plaque (TALBRÜCKE)
  {
    const [x, y, w, h] = RECTS.talbruecke;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#0a3474' : '#0f4c9c';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 42px ${font}`;
      ctx.fillText('TALBRÜCKE  520m', x + w / 2, y + 48);
      ctx.fillStyle = '#cfe4ff';
      ctx.font = `700 22px ${font}`;
      ctx.fillText('A81  ·  VIADUKT  ·  SEITENWIND', x + w / 2, y + 96);
    }
  }

  // 10. Start & Finish Illuminated Sub-Banners mounted cleanly beneath Autobahn Gantry
  const drawStrip = (rect: Rect, text: string, accent: string) => {
    const [x, y, w, h] = rect;
    for (const [ctx, isEm] of [[g, false], [eg, true]] as const) {
      ctx.fillStyle = isEm ? '#080c14' : '#121720';
      ctx.fillRect(x, y, w, h);
      // German tricolor razor accent stripe on top
      ctx.fillStyle = '#181818';
      ctx.fillRect(x, y, w / 3, 14);
      ctx.fillStyle = '#dd1c1a';
      ctx.fillRect(x + w / 3, y, w / 3, 14);
      ctx.fillStyle = '#f8c300';
      ctx.fillRect(x + (w * 2) / 3, y, w / 3, 14);
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 28px ${font}`;
      ctx.fillText(text, x + w / 2, y + 74);
    }
  };
  drawStrip(RECTS.startAccent, 'A81  AUTOBAHN  ·  UNRESTRICTED', '#eef6ff');
  drawStrip(RECTS.finishAccent, 'FINISH  ·  RIVER VALLEY CHECKPOINT', '#ffe478');

  const mkTex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  return { map: mkTex(col), emissiveMap: mkTex(em) };
}

function toNonIndexedColored(raw: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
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
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  const ni = g.toNonIndexed();
  if (!ni.getAttribute('normal')) ni.computeVertexNormals();
  return ni;
}

/**
 * Builds rich, authentic German Bundesautobahn architectural structures & landmarks:
 *   - Illuminated 24h Autobahn Raststätte & Tankstelle service area (fuel canopy, 22 m price totem, restaurant, parked LKWs)
 *   - 3 Overhead LED Variable Message Sign (VBA / VMS) gantries with green lane arrows & unrestricted LED signs
 *   - Authentic German 300 m / 200 m / 100 m exit countdown beacons (Ankündigungsbaken)
 *   - Monumental Cable-Stayed Viaduct (Schrägseilbrücke) twin 34 m median pylons + fan cables + illuminated parapet rail
 *   - Illuminated Overpasses with 4.5 m yellow/black soffit clearance signs & crossing deck lamps
 *   - 5-pod motorsport start lights & illuminated sub-fascia on START / FINISH gantries
 *   - European 42 m high-voltage lattice power pylons & illuminated German Fernmeldeturm broadcast tower
 *
 * Strictly zero external fetches, 7 static merged draw calls, WebGPU + WebGL 2 compatible.
 */
export function buildAutobahnStructures(
  track: Track,
  terrain: TerrainData,
  lamps: Lamp[],
  nightEmissive: THREE.MeshStandardMaterial[],
  opts: { E: number; MEDIAN: number; OUT: number; e0: number; shadows: boolean },
): AutobahnStructuresResult {
  const group = new THREE.Group();
  group.name = 'autobahn-structures';
  const keepOut: { x: number; z: number; r: number }[] = [];
  const { E, MEDIAN, OUT, e0, shadows } = opts;
  const end = track.count - 1;
  const atlas = buildAutobahnExtraAtlas();

  const solid: THREE.BufferGeometry[] = [];
  const metal: THREE.BufferGeometry[] = [];
  const litWarm: THREE.BufferGeometry[] = [];
  const litCool: THREE.BufferGeometry[] = [];
  const litRed: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];

  const UP = new THREE.Vector3(0, 1, 0);
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3(1, 1, 1);

  const putW = (bucket: THREE.BufferGeometry[], raw: THREE.BufferGeometry, col: THREE.ColorRepresentation, x: number, y: number, z: number, yaw = 0) => {
    const g = toNonIndexedColored(raw, col);
    if (yaw !== 0) g.rotateY(yaw);
    g.translate(x, y, z);
    bucket.push(g);
  };
  const putT = (bucket: THREE.BufferGeometry[], raw: THREE.BufferGeometry, col: THREE.ColorRepresentation, s: number, lat: number, h: number, extraYaw = 0) => {
    const sc = clamp(s, 0, end);
    const p = track.pointAt(sc, lat, new THREE.Vector3());
    putW(bucket, raw, col, p.x, p.y + h, p.z, track.headingAt(sc) + extraYaw);
  };
  const putSignW = (w: number, h: number, rect: Rect, x: number, y: number, z: number, yaw: number) => {
    const g = makeSignQuad(w, h, rect);
    g.rotateY(yaw);
    g.translate(x, y, z);
    signs.push(g);
  };
  const putSignT = (w: number, h: number, rect: Rect, s: number, lat: number, yOff: number, extraYaw = 0) => {
    const sc = clamp(s, 0, end);
    const p = track.pointAt(sc, lat, new THREE.Vector3());
    putSignW(w, h, rect, p.x, p.y + yOff, p.z, track.headingAt(sc) + Math.PI + extraYaw);
  };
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
  // 1. START & FINISH MOTORSPORT GANTRY ENHANCEMENTS (5-Pod Start Lights + Illuminated Fascia)
  // =========================================================================
  for (const [s, isStart] of [[track.startS, true], [track.finishS, false]] as const) {
    // Crisp illuminated German Autobahn tricolor sub-banner above the truss & 5-pod start lights at 4.75 m (clear of trains!)
    putT(metal, new THREE.BoxGeometry(8.6, 1.05, 0.22), '#181c24', s - 0.78, 0, 7.65);
    putSignT(8.4, 0.96, isStart ? RECTS.startAccent : RECTS.finishAccent, s - 0.91, 0, 7.65);
    if (isStart) {
      putT(metal, new THREE.BoxGeometry(4.4, 0.56, 0.34), '#14171c', s - 0.85, 0, 4.76);
      for (let p = -2; p <= 2; p++) {
        putT(litRed, new THREE.CylinderGeometry(0.14, 0.14, 0.10, 10).rotateX(Math.PI / 2), p === 0 ? '#3aff78' : '#ff2e22', s - 1.04, p * 0.78, 4.76);
      }
    }
    for (const lx of [-4.2, 4.2]) {
      putT(litCool, new THREE.BoxGeometry(0.9, 0.12, 0.32), '#eef6ff', s - 0.88, lx, 5.15);
    }
  }

  // =========================================================================
  // 2. OVERHEAD GERMAN LED VARIABLE MESSAGE SIGN (VBA / VMS) BRIDGES
  // =========================================================================
  const addVmsGantry = (s: number, bannerRect: Rect) => {
    const i = clamp(Math.round(s), 80, end - 80);
    const leftLat = -(E + MEDIAN / 2);
    const rightLat = E + 2.2;
    const span = rightLat - leftLat;
    const midLat = (leftLat + rightLat) / 2;
    const beamH = 6.2;

    // Twin vertical galvanized steel truss towers
    for (const lat of [leftLat, rightLat]) {
      const bp = track.pointAt(i, lat, new THREE.Vector3());
      const gy = Math.min(bp.y - 0.45, terrain.heightAt(bp.x, bp.z)) - 0.5;
      const th = bp.y + beamH + 1.4 - gy;
      putW(solid, new THREE.BoxGeometry(0.95, 1.1, 1.1), '#7b7e84', bp.x, gy + 0.55, bp.z, track.heading[i]);
      for (const dz of [-0.36, 0.36]) {
        putW(metal, new THREE.BoxGeometry(0.16, th, 0.16).translate(0, 0, dz), '#9da4ad', bp.x, gy + th / 2, bp.z, track.heading[i]);
      }
    }
    // Overhead steel gantry box-truss beam spanning all 3 lanes + hard shoulder
    for (const dy of [-0.55, 0.55]) {
      for (const dz of [-0.42, 0.42]) {
        putT(metal, new THREE.BoxGeometry(span + 0.8, 0.16, 0.16).translate(0, dy, dz), '#9da4ad', i, midLat, beamH);
      }
    }
    for (let k = 0; k <= 10; k++) {
      const lat = lerp(leftLat, rightLat, k / 10);
      putT(metal, new THREE.BoxGeometry(0.11, 1.15, 0.86), '#858d96', i, lat, beamH);
    }

    // 3 Glowing LED lane pods centered directly over our 3 Autobahn lanes (left/mid/right)
    const laneLats = [-E + 3.225, -E + 6.975, -E + 10.725];
    laneLats.forEach((lat, idx) => {
      putT(metal, new THREE.BoxGeometry(1.75, 1.75, 0.34), '#161a20', i - 0.48, lat, beamH - 0.15);
      putSignT(1.58, 1.58, idx === 0 ? RECTS.vmsUnrestricted : RECTS.vmsArrow, i - 0.67, lat, beamH - 0.15);
    });
    // Wide Amber LED Matrix Status Board above the center lane
    putT(metal, new THREE.BoxGeometry(6.8, 1.55, 0.36), '#161a20', i - 0.48, -E + 6.975, beamH + 1.55);
    putSignT(6.5, 1.42, bannerRect, i - 0.68, -E + 6.975, beamH + 1.55);

    // Subtle cool white LED road light pool directly under the VMS gantry!
    const lp = track.pointAt(i, 0, new THREE.Vector3());
    lp.y += beamH - 0.5;
    lamps.push({ position: lp, color: LED.clone(), s: i });
  };

  addVmsGantry(960, RECTS.vmsBanner1);
  addVmsGantry(4320, RECTS.vmsBanner2);
  addVmsGantry(7380, RECTS.vmsBanner3);

  // =========================================================================
  // 3. AUTHENTIC GERMAN 300m / 200m / 100m EXIT COUNTDOWN BEACONS (ANKÜNDIGUNGSBAKEN)
  // =========================================================================
  if (e0 > 400 && e0 < end - 200) {
    for (const [dist, rect] of [[300, RECTS.barke300], [200, RECTS.barke200], [100, RECTS.barke100]] as const) {
      const s = e0 - dist;
      const lat = E + 1.95;
      putT(metal, new THREE.CylinderGeometry(0.05, 0.055, 2.2, 6), '#9da4ad', s, lat, 0.75);
      putT(metal, new THREE.BoxGeometry(1.18, 1.55, 0.08), '#c8ccd2', s, lat, 1.85);
      putSignT(1.12, 1.48, rect, s - 0.06, lat, 1.85);
    }
  }

  // =========================================================================
  // 4. ILLUMINATED 24h GERMAN AUTOBAHN RASTSTÄTTE & TANKSTELLE SERVICE AREA
  // =========================================================================
  // Placed along the wide open plateau straight at s = 2220..2360 on the right (+E + 18..56 m)
  {
    const rs = 2260;
    const baseRoad = track.pointAt(rs, E + 34, new THREE.Vector3());
    const groundY = Math.min(baseRoad.y - 0.35, terrain.heightAt(baseRoad.x, baseRoad.z));
    const placeRast = (latOff: number, sOff: number) => {
      const p = track.pointAt(rs + sOff, E + latOff, new THREE.Vector3());
      return { x: p.x, y: groundY, z: p.z, yaw: track.heading[clamp(Math.round(rs + sOff), 0, end)] };
    };

    // Paved service-station concrete apron pad (sits cleanly on plateau slope with deep skirt!)
    const pad = placeRast(34, 0);
    putW(solid, new THREE.BoxGeometry(44, 5.0, 124), '#545860', pad.x, groundY - 2.45, pad.z, pad.yaw);
    putW(solid, new THREE.BoxGeometry(42, 0.16, 120), '#646972', pad.x, groundY + 0.08, pad.z, pad.yaw);

    // (a) Monumental Brightly Lit Fuel Canopy (`TANKSTELLE 24h`)
    const can = placeRast(25, -24);
    const canH = 6.0;
    putW(solid, new THREE.BoxGeometry(18, 1.35, 36), '#1458a8', can.x, groundY + canH + 0.65, can.z, can.yaw);
    putW(solid, new THREE.BoxGeometry(18.3, 0.32, 36.3), '#f2b818', can.x, groundY + canH + 0.12, can.z, can.yaw);
    // Glowing bright white LED underside soffit (instantly recognizable from 1 km away at night!)
    putW(litCool, new THREE.BoxGeometry(16.4, 0.12, 34.0), '#f2f9ff', can.x, groundY + canH - 0.04, can.z, can.yaw);
    // 6 canopy steel columns + 4 fuel pump islands with glowing displays
    for (const dx of [-6.0, 6.0]) {
      for (const dz of [-12, 0, 12]) {
        putW(metal, new THREE.BoxGeometry(0.55, canH, 0.55).translate(dx, 0, dz), '#dfe4ea', can.x, groundY + canH / 2, can.z, can.yaw);
      }
    }
    for (const dz of [-10, -3.3, 3.3, 10]) {
      putW(solid, new THREE.BoxGeometry(1.1, 0.35, 4.8).translate(0, 0, dz), '#949aa4', can.x, groundY + 0.25, can.z, can.yaw);
      putW(solid, new THREE.BoxGeometry(0.85, 2.0, 1.4).translate(0, 0, dz), '#e8ecf0', can.x, groundY + 1.35, can.z, can.yaw);
      putW(litCool, new THREE.BoxGeometry(0.92, 0.55, 1.1).translate(0, 0, dz), '#d6f4ff', can.x, groundY + 1.75, can.z, can.yaw);
    }
    // Illuminated `TANKSTELLE 24h` canopy fascia facing BOTH oncoming traffic (-Z) and highway (+X = left)
    putSignW(16.0, 2.8, RECTS.rastCanopy, can.x - Math.sin(can.yaw) * 18.2, groundY + canH + 0.68, can.z - Math.cos(can.yaw) * 18.2, can.yaw + Math.PI);
    putSignW(18.0, 2.8, RECTS.rastCanopy, can.x + Math.cos(can.yaw) * 9.2, groundY + canH + 0.68, can.z - Math.sin(can.yaw) * 9.2, can.yaw + Math.PI / 2);

    // (b) 2-Story German Autobahn Raststätte Bistro / Shop Building with warm glowing panoramic windows!
    const bld = placeRast(43, 14);
    putW(solid, new THREE.BoxGeometry(15, 7.6, 34), '#d8dce2', bld.x, groundY + 3.8, bld.z, bld.yaw);
    putW(solid, new THREE.BoxGeometry(16.2, 1.2, 35.4), '#2c3340', bld.x, groundY + 8.0, bld.z, bld.yaw);
    // Warm glowing glass storefront facing the Autobahn (local +X faces left toward motorway!)
    putW(litWarm, new THREE.BoxGeometry(0.25, 2.8, 28.0).translate(7.58, 0, 0), '#ffd68a', bld.x, groundY + 2.3, bld.z, bld.yaw);
    putW(litWarm, new THREE.BoxGeometry(0.25, 1.8, 26.0).translate(7.58, 0, 0), '#ffe2a6', bld.x, groundY + 5.7, bld.z, bld.yaw);
    putSignW(12.0, 2.6, RECTS.rastBistro, bld.x + Math.cos(bld.yaw) * 7.8, groundY + 7.9, bld.z - Math.sin(bld.yaw) * 7.8, bld.yaw + Math.PI / 2);

    // (c) Towering 22 m Illuminated Autobahn Fuel Price Totem Pylon (visible >1.5 km away!)
    const tot = placeRast(17, -48);
    putW(metal, new THREE.CylinderGeometry(0.65, 0.9, 22, 10), '#cfd4dc', tot.x, groundY + 11, tot.z, tot.yaw);
    putW(metal, new THREE.BoxGeometry(4.4, 6.8, 0.85), '#103468', tot.x, groundY + 18.6, tot.z, tot.yaw);
    putSignW(4.2, 6.4, RECTS.rastTotem, tot.x - Math.sin(tot.yaw) * 0.48, groundY + 18.6, tot.z - Math.cos(tot.yaw) * 0.48, tot.yaw + Math.PI);
    putW(litRed, new THREE.SphereGeometry(0.32, 8, 6), '#ff3224', tot.x, groundY + 22.4, tot.z);

    // (d) 3 Parked European Semi-Trailer Trucks (LKWs) resting in the service area bays
    for (let k = 0; k < 3; k++) {
      const lp = placeRast(22 + k * 5.2, 34);
      const col = ['#e2e6ec', '#1e4c94', '#c83228'][k];
      putW(solid, new THREE.BoxGeometry(2.55, 2.85, 13.0), col, lp.x, groundY + 2.2, lp.z, lp.yaw);
      putW(solid, new THREE.BoxGeometry(2.5, 2.75, 2.8).translate(0, 0, -8.2), '#eef2f6', lp.x, groundY + 2.1, lp.z, lp.yaw);
      putW(solid, new THREE.BoxGeometry(2.3, 0.85, 14.8), '#1c1f24', lp.x, groundY + 0.52, lp.z, lp.yaw);
      putW(litWarm, new THREE.BoxGeometry(2.4, 0.14, 0.14).translate(0, 0, -9.65), '#ffd878', lp.x, groundY + 3.3, lp.z, lp.yaw);
    }

    // Add warm + cool lamps so the Raststätte spills real inviting light onto the highway shoulder!
    lamps.push({ position: new THREE.Vector3(can.x, groundY + 7.5, can.z), color: LED.clone(), s: rs - 24 });
    lamps.push({ position: new THREE.Vector3(bld.x, groundY + 8.0, bld.z), color: SODIUM.clone(), s: rs + 14 });
    keepOut.push({ x: pad.x, z: pad.z, r: 72 });
  }

  // =========================================================================
  // 5. DRAMATIC CABLE-STAYED VIADUCT (SCHRÄGSEILBRÜCKE) SUPERSTRUCTURE
  // =========================================================================
  for (const [a, b] of track.zoneRanges('bridge')) {
    if (b - a < 180) continue;
    const medLat = -(E + MEDIAN / 2);
    // Illuminated `TALBRÜCKE` name sign cleanly mounted before the viaduct entrance
    putT(metal, new THREE.BoxGeometry(4.4, 1.18, 0.16), '#182438', a - 18, E + 2.6, 2.55);
    putT(metal, new THREE.CylinderGeometry(0.06, 0.07, 2.5, 6), '#9da4ad', a - 18, E + 2.6, 1.0);
    putSignT(4.2, 1.08, RECTS.talbruecke, a - 18.12, E + 2.6, 2.55);

    // Twin 34 m Architectural White/Steel Cable-Stayed Pylons rising cleanly from the median gap!
    const pylonH = 34;
    const pylonSpots = [Math.round(lerp(a, b, 0.28)), Math.round(lerp(a, b, 0.72))];
    for (const ps of pylonSpots) {
      const pBase = track.pointAt(ps, medLat, new THREE.Vector3());
      const hdg = track.heading[ps];
      // Tapered architectural twin-blade concrete-and-steel median pylon + glowing accent strip + red aviation beacon
      putW(solid, new THREE.BoxGeometry(1.45, pylonH, 2.6), '#d8dde4', pBase.x, pBase.y + pylonH / 2 - 2.5, pBase.z, hdg);
      putW(solid, new THREE.BoxGeometry(1.15, 6.0, 2.0), '#edf1f6', pBase.x, pBase.y + pylonH + 0.5, pBase.z, hdg);
      putW(litCool, new THREE.BoxGeometry(1.52, pylonH - 6, 0.24), '#c8e4ff', pBase.x, pBase.y + pylonH / 2 + 1.0, pBase.z, hdg);
      putW(litRed, new THREE.SphereGeometry(0.42, 8, 6), '#ff2c24', pBase.x, pBase.y + pylonH + 3.9, pBase.z);

      // 7 pairs of taut steel stay-cables fanning symmetrically fore & aft along the median gap!
      for (const dir of [-1, 1]) {
        for (let k = 1; k <= 7; k++) {
          const anchorTop = pBase.clone();
          anchorTop.y += 14 + k * 2.85;
          const anchorDeck = track.pointAt(clamp(ps + dir * (16 + k * 14.5), a + 10, b - 10), medLat, new THREE.Vector3());
          anchorDeck.y += 0.2;
          putStrut(metal, anchorDeck, anchorTop, 0.11, '#dce2ea', 6);
        }
      }
      // Subtle cool LED deck lights flanking each pylon so the viaduct glows memorably at night!
      const lp = pBase.clone();
      lp.y += 8.2;
      lamps.push({ position: lp, color: LED.clone(), s: ps });
    }

    // Continuous illuminated bridge parapet LED guide markers along both outer bridge rails
    for (let s = a + 8; s < b - 8; s += 20) {
      putT(litWarm, new THREE.BoxGeometry(0.14, 0.14, 0.95), '#ffd280', s, E + 0.42, 1.15);
      putT(litCool, new THREE.BoxGeometry(0.14, 0.14, 0.95), '#b8dcff', s, -(E + 0.42), 1.15);
    }
  }

  // =========================================================================
  // 6. OVERPASS LIGHTING, 4.5 m SOFFIT CLEARANCE BOARDS & CROSSING DECK LAMPS
  // =========================================================================
  for (const [a, b] of track.zoneRanges('overpass')) {
    const m = Math.round((a + b) / 2);
    // Yellow/black 4.5 m bridge clearance hazard board centered on our carriageway soffit!
    putSignT(5.6, 1.15, RECTS.clearance, m - 6.08, 0, 5.92);
    // Amber safety edge marker bars lining the overpass underside girder
    for (const lx of [-5.2, 5.2]) {
      putT(litWarm, new THREE.BoxGeometry(1.1, 0.16, 0.14), '#ffae24', m - 6.06, lx, 5.42);
    }
    // Warm overhead street lamps mounted along the crossing bridge deck so the overpass silhouettes dramatically!
    for (const lat of [OUT - 2, -(E + MEDIAN / 2), E + 2]) {
      putT(metal, new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6), '#8d949e', m, lat, 6.8 + 3.1);
      putT(litWarm, new THREE.BoxGeometry(0.75, 0.18, 0.36), '#ffd484', m, lat, 6.8 + 6.2);
    }
    // Add an overhead sodium lamp pool right at the overpass portal
    const lp = track.pointAt(m - 10, 0, new THREE.Vector3());
    lp.y += 7.0;
    lamps.push({ position: lp, color: SODIUM.clone(), s: m - 10 });
  }

  // =========================================================================
  // 7. EUROPEAN 42 m HIGH-VOLTAGE POWER PYLONS & GERMAN FERNMELDETURM BROADCAST TOWER
  // =========================================================================
  // (a) German Telecom / Broadcast Tower (`Fernmeldeturm`) rising above the village noise-wall stretch!
  const vil = track.zoneRanges('village')[0];
  if (vil) {
    const vs = Math.round(lerp(vil[0], vil[1], 0.55));
    const vp = track.pointAt(vs, E + 135, new THREE.Vector3());
    const vy = terrain.heightAt(vp.x, vp.z);
    // Iconic German tapered concrete tower shaft + cantilevered illuminated observation gondola + red/white antenna mast!
    putW(solid, new THREE.CylinderGeometry(3.2, 6.2, 68, 12), '#cfd4da', vp.x, vy + 32, vp.z);
    putW(solid, new THREE.CylinderGeometry(11.5, 8.2, 9.5, 16), '#dde2e8', vp.x, vy + 66, vp.z);
    putW(litWarm, new THREE.CylinderGeometry(11.65, 10.6, 3.2, 16), '#ffd68a', vp.x, vy + 66.8, vp.z);
    putW(solid, new THREE.CylinderGeometry(10.8, 11.8, 3.0, 16), '#38404c', vp.x, vy + 71.8, vp.z);
    putW(metal, new THREE.CylinderGeometry(0.45, 1.35, 32, 8), '#d63228', vp.x, vy + 88, vp.z);
    putW(metal, new THREE.CylinderGeometry(0.72, 0.92, 9.0, 8), '#f0f2f5', vp.x, vy + 84, vp.z);
    putW(litRed, new THREE.SphereGeometry(0.85, 8, 6), '#ff261c', vp.x, vy + 104.5, vp.z);
    putW(litRed, new THREE.SphereGeometry(0.55, 8, 6), '#ff261c', vp.x, vy + 74.0, vp.z);
    keepOut.push({ x: vp.x, z: vp.z, r: 24 });

    // Illuminated acrylic-frame blue accent band running cleanly atop the right noise wall so village isn't pitch black
    for (let s = vil[0] + 65; s < vil[1] - 45; s += 24) {
      putT(litCool, new THREE.BoxGeometry(0.14, 0.22, 14.0), '#7eb8ff', s, E + 2.2, 4.12);
    }
  }

  // (b) 42 m European High-Voltage Steel Lattice Power Pylons marching across the open plateau hills
  const pylonCoords: [number, number][] = [
    [1350, E + 110],
    [1880, OUT - 115],
    [3780, E + 125],
    [5480, OUT - 120],
  ];
  for (const [ps, lat] of pylonCoords) {
    const p = track.pointAt(ps, lat, new THREE.Vector3());
    const py = terrain.heightAt(p.x, p.z);
    const hdg = track.heading[ps];
    const h = 42;
    // Tapered 4-leg galvanized steel tower + 2 wide European horizontal cross-arms
    for (const dx of [-2.4, 2.4]) {
      for (const dz of [-2.4, 2.4]) {
        const bot = new THREE.Vector3(dx, 0, dz).applyAxisAngle(UP, hdg).add(new THREE.Vector3(p.x, py - 1.5, p.z));
        const top = new THREE.Vector3(dx * 0.25, 0, dz * 0.25).applyAxisAngle(UP, hdg).add(new THREE.Vector3(p.x, py + h, p.z));
        putStrut(metal, bot, top, 0.22, '#868f98', 5);
      }
    }
    putW(metal, new THREE.BoxGeometry(16.0, 0.75, 1.4), '#8a939c', p.x, py + h - 8, p.z, hdg);
    putW(metal, new THREE.BoxGeometry(12.0, 0.65, 1.2), '#8a939c', p.x, py + h - 16, p.z, hdg);
    putW(litRed, new THREE.SphereGeometry(0.45, 6, 6), '#ff2c24', p.x, py + h + 0.6, p.z);
    keepOut.push({ x: p.x, z: p.z, r: 12 });
  }

  // =========================================================================
  // 8. MERGE INTO ULTRA-LOW DRAW CALLS
  // =========================================================================
  const addMerged = (list: THREE.BufferGeometry[], mat: THREE.MeshStandardMaterial, name: string, castShadow = false) => {
    if (!list.length) return;
    const geo = mergeGeometries(list, false);
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = castShadow && shadows;
    m.receiveShadow = true;
    group.add(m);
  };

  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.7 });
  const warmMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffbc60', emissiveIntensity: 2.2, roughness: 0.3 });
  const coolMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#d0ecff', emissiveIntensity: 2.4, roughness: 0.3 });
  const redMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ff3426', emissiveIntensity: 3.0, roughness: 0.25 });
  const signMat = new THREE.MeshStandardMaterial({
    map: atlas.map,
    emissive: '#ffffff',
    emissiveMap: atlas.emissiveMap,
    emissiveIntensity: 1.2,
    roughness: 0.4,
    metalness: 0.05,
  });
  for (const m of [solidMat, metalMat]) m.userData.lampBeam = 1;
  nightEmissive.push(warmMat, coolMat, redMat, signMat);

  addMerged(solid, solidMat, 'autobahn-structures-solid', true);
  addMerged(metal, metalMat, 'autobahn-structures-metal', true);
  addMerged(litWarm, warmMat, 'autobahn-structures-warm', false);
  addMerged(litCool, coolMat, 'autobahn-structures-cool', false);
  addMerged(litRed, redMat, 'autobahn-structures-red', false);
  addMerged(signs, signMat, 'autobahn-structures-signs', false);

  return {
    group,
    keepOut,
    update(_time: number) {
      // Static merged structures + emissive glow synced automatically via nightEmissive
    },
  };
}
