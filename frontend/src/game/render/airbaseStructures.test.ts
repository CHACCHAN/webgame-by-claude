import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { EDWARDS, EDWARDS_FIELD, edwardsFrame, edwardsHeight } from '../track/courseDesign';
import { MOJAVE } from '../track/landforms';
import { buildTerrain } from '../track/terrain';
import { Track } from '../track/Track';
import { LIFT_SLAB, pavementBed, taxiwayStrips } from './airbasePavement';
import { buildAirbaseStructures } from './airbaseStructures';
import { AMBER, WHITE, type AirbaseLight } from './airfieldLights';
import { FIELD_LAMPS, layoutLamps } from './lampField';
import { buildLampDepth } from './lampDepth';
import { LAMP_ACROSS, LAMP_TILE } from './lightAtlas';
import type { Lamp } from './TrackScenery';
import { rootingPoint } from './vegetationPlanting';
import { RainShafts } from '../fx/rainShafts';
import { fieldCovers, operations } from './airfieldSites';

afterEach(() => { vi.unstubAllGlobals(); });

it('seats the Edwards signs, lamps and equipment on the drawn ground and joins their supports', () => {
  // Only the sign atlas needs a canvas.
  const pen = { beginPath() {}, moveTo() {}, lineTo() {}, fill() {}, fillRect() {}, strokeRect() {}, fillText() {}, save() {}, drawImage() {}, restore() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  const track = new Track(EDWARDS), field = edwardsFrame();
  const { near, heightAt: ground } = buildTerrain(track, MOJAVE);
  const bed = pavementBed(near);
  const place = (a: number, b: number, up = 0) => {
    const [x, z] = field.at(a, b);
    return new THREE.Vector3(x, ground(x, z) + up, z);
  };
  const lane = field.of(track.pos[0], track.pos[2])[1];
  const iRunway = track.zone.indexOf('runway'), hdg = track.headingAt(track.finishS);
  const lights: AirbaseLight[] = [];
  const lamps: Lamp[] = [];
  const { group, update } = buildAirbaseStructures({
    track, ground, place, lane, iRunway, iLake: track.zone.indexOf('lakebed'), strips: taxiwayStrips(track),
    heading: Math.PI - EDWARDS_FIELD.bearing * Math.PI / 180,
    fin: track.pointAt(track.finishS), finDir: { dx: Math.sin(hdg), dz: Math.cos(hdg) },
    quality: { treeDensity: 1, treeLod: 560, shadows: true, photoTextures: true, surfaceDetail: 2 },
    lamps, lights, roofLamps: [], mastLamps: [], casters: [],
  });
  const metal = (group.getObjectByName('airbase-metal') as THREE.Mesh).geometry.getAttribute('position');
  const flag = group.getObjectByName('operations-flag') as THREE.Mesh;
  const sleeves = group.getObjectsByProperty('name', 'windsock') as THREE.Mesh[];
  expect(sleeves).toHaveLength(2);
  expect(sleeves[0].geometry).toBe(sleeves[1].geometry);
  const cloth = flag.geometry.attributes.position as THREE.BufferAttribute;
  update(1, flag.position);
  const version = cloth.version;
  update(1, flag.position);
  update(2, new THREE.Vector3(2000, 2000, 2000));
  expect(cloth.version).toBe(version);
  update(2, flag.position);
  expect(cloth.version).toBeGreaterThan(version);
  expect(flag.rotation.y).toBe(sleeves[0].rotation.y);
  const walls = (group.getObjectByName('buildings') as THREE.Mesh).geometry.getAttribute('position');
  const fieldLight = layoutLamps(lamps);
  const fittings = lamps.filter(l => l.color.b < 1 && l.color.r < 1);
  expect(fittings).toHaveLength(6 + 4 + 3 + 4);
  // The six shade fittings and four lights in the open hangars must
  // illuminate the concrete without adding a column of indoor rain.
  const covers = fieldCovers(lane), shafts = new RainShafts();
  const dry = fittings.filter(l => field.of(l.position.x, l.position.z)[1] > EDWARDS_FIELD.apron.b0);
  expect(dry).toHaveLength(10);
  for (const { position: p, color } of dry) {
    const view = new THREE.Vector3(field.bx, 0, field.bz);
    const eye = p.clone().addScaledVector(view, -50);
    shafts.setStreet([{ position: p, color }], new Float32Array());
    expect(shafts.pick(eye, view)).toBe(1);
    shafts.setStreet([{ position: p, color }], covers);
    expect(shafts.pick(eye, view)).toBe(0);
  }
  expect(fieldLight.most).toBeLessThanOrEqual(FIELD_LAMPS);
  // Use the triangle under each merged foot vertex, or the surface carrying it.
  function check(pos: typeof metal, p: THREE.Vector3, radius: number, top: number, seat?: number) {
    let bottom = Infinity, highest = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if ((x - p.x) ** 2 + (z - p.z) ** 2 > radius ** 2) continue;
      const surface = seat ?? rootingPoint(bed, x, z).y;
      bottom = Math.min(bottom, pos.getY(i) - surface);
      highest = Math.max(highest, pos.getY(i));
    }
    const where = `x=${p.x.toFixed(2)} z=${p.z.toFixed(2)}`;
    expect(bottom, where).toBeLessThan(0);
    expect(highest, where).toBeGreaterThanOrEqual(ground(p.x, p.z) + top - 0.005);
  }
  function sign(s: number, lateral: number, span: number, bottom: number) {
    const p = track.pointAt(s, lateral), h = track.headingAt(s);
    for (const x of [-span, span]) {
      check(metal, new THREE.Vector3(p.x + Math.cos(h) * x, 0, p.z - Math.sin(h) * x), 0.1, bottom);
    }
  }
  for (const d of [580, 1400, 2100]) sign(iRunway - d, -16, 1.1, 0.325);
  const hold = iRunway - 125;
  const guard = lights.filter(l => l.anim === 2 || l.anim === 2.5);
  expect(guard.map(l => l.anim)).toEqual([2, 2.5, 2, 2.5]);
  const targets = guard.map(({ x, y, z }) => new THREE.Vector3(x, y, z));
  for (const side of [-1, 1]) {
    sign(hold, side * 19.2, 1.35, 0.375);
    check(metal, track.pointAt(hold, side * 15.2), 0.1, 0.3);
    for (const x of [17.45, 19.2, 20.95]) {
      const p = track.pointAt(hold - 0.2, side * x);
      p.y = ground(p.x, p.z) + 0.54;
      targets.push(p);
    }
  }
  // Test the drawn fronts. A sprite placed inside its housing blinked in
  // the data but failed depth testing. The old box also hid the sign.
  group.updateMatrixWorld();
  const depth = buildLampDepth(lamps, group);
  // A light inside the lattice blocked its own pool. The central part of
  // every mast's map looks down onto its pedestal and bare pavement.
  for (const [i, lamp] of lamps.entries()) {
    const { x, y, z } = lamp.position;
    if (y - ground(x, z) < 10) continue;
    const startX = (i >> 2) % LAMP_ACROSS * LAMP_TILE;
    const startY = Math.floor((i >> 2) / LAMP_ACROSS) * LAMP_TILE;
    const origin = (LAMP_TILE >> 1) - 7;
    let nearest = 255;
    for (let r = origin; r < origin + 14; r++) for (let c = origin; c < origin + 14; c++) {
      const pixel = (startY + r) * LAMP_ACROSS * LAMP_TILE + startX + c;
      nearest = Math.min(nearest, depth[pixel * 4 + i % 4]);
    }
    expect(nearest, `mast ${i}`).toBe(255);
  }
  const blockers = ['buildings', 'airbase-metal', 'airbase-cladding'].map(name => group.getObjectByName(name)!);
  const beacon = lights.filter(l => l.anim >= 5 && l.anim < 10);
  expect(beacon).toHaveLength(3);
  expect(beacon[1].anim - beacon[0].anim).toBeGreaterThan(0.07);
  expect(beacon[2].anim - beacon[1].anim).toBeGreaterThan(0.07);
  const source = new THREE.Vector3().copy(beacon[0]);
  const panels = (blockers[2] as THREE.Mesh).geometry;
  expect(panels.attributes.panel.count).toBe(panels.attributes.position.count);
  expect(panels.attributes.panel.array.every(Number.isFinite)).toBe(true);
  expect(blockers[2].userData.lampCasterEnd).toBe(panels.index!.count);
  expect(metal.count).toBeLessThan(0.7 * (blockers[1] as THREE.Mesh).geometry.index!.count);
  for (const b of [724, 635, 0]) for (const side of [-0.5, 0, 0.5]) {
    const camera = place(operations.a + side * (operations.b - b), b, 1.2);
    const ray = new THREE.Raycaster(camera, source.clone().sub(camera).normalize(), 0, camera.distanceTo(source));
    const hits = ray.intersectObjects([...blockers, group.getObjectByName('tower-glass')!]);
    // From behind the parked aircraft the intervening hangars and
    // flagstaff can hide the light. The tower itself must never do so.
    if (b === 724) expect(hits.every(hit => hit.point.distanceTo(source) > 65)).toBe(true);
    else expect(hits, `tower beacon b=${b} side=${side}`).toHaveLength(0);
  }
  for (const distance of [20, 40, 80]) {
    const eye = track.pointAt(hold - distance);
    eye.y += 1.15;
    for (const target of targets) {
      const ray = new THREE.Raycaster(eye, target.clone().sub(eye).normalize(), 0, eye.distanceTo(target) - 0.002);
      expect(ray.intersectObjects(blockers).length, `approach ${distance} m to ${target.toArray()}`).toBe(0);
    }
  }
  const blue = lights.filter((l) => l.color[2] > 2);
  const runway = lights.filter((l) => l.size === 2.3 || l.size === 2.6);
  expect(blue.length).toBeGreaterThan(180);
  expect(runway).toHaveLength(152 + 2 * 11);
  const papi = lights.filter(l => l.split !== undefined);
  expect(papi).toHaveLength(4);
  expect(papi.map(l => Math.round(Math.atan(l.split!) * 10800 / Math.PI))).toEqual([210, 190, 170, 150]);
  // A descent slightly left of centre used to put the 14 board
  // immediately in front of the innermost red light.
  for (const b of [0, 74]) for (const angle of [1.5, 3, 4.65]) {
    const eye = place(160, b, 134 * Math.tan(angle * Math.PI / 180));
    for (const lamp of papi) {
      const to = new THREE.Vector3().copy(lamp).sub(eye);
      const ray = new THREE.Raycaster(eye, to.clone().normalize(), 0, to.length());
      expect(ray.intersectObjects(blockers)).toHaveLength(0);
    }
  }
  for (const lamp of [...runway, ...papi]) expect(lamp.axis).toEqual([-field.ax, -field.az]);
  for (const lamp of runway) {
    const [a] = field.of(lamp.x, lamp.z);
    if (lamp.size === 2.6) {
      const [inside, outside] = a < 0 ? [lamp.reverse!, lamp.color] : [lamp.color, lamp.reverse!];
      expect(inside[0]).toBeGreaterThan(inside[1] * 5);
      expect(outside[1]).toBeGreaterThan(outside[0] * 5);
    } else {
      expect(lamp.color).toEqual(a > EDWARDS_FIELD.runway.length - 609.6 ? AMBER : WHITE);
      expect(lamp.reverse).toEqual(a < 609.6 - 1e-6 ? AMBER : WHITE);
    }
  }
  let low = 0;
  for (const l of [...blue, ...runway]) {
    const [a, b] = field.of(l.x, l.z);
    const p = place(a, b);
    const taxi = l.color[2] > 2;
    if (taxi) {
      // No blue post over the white runway marking at station 3124.
      expect(a < 0 || Math.abs(b) > EDWARDS_FIELD.runway.width / 2).toBe(true);
      expect(b).toBeLessThan(EDWARDS_FIELD.apron.b0);
    }
    // Also catch the apron rim crossing the exit and the first runway
    // light over the taxiway. Use the whole approach, independent of strips.
    let clearance = Infinity;
    for (let i = 0; i < iRunway; i++) if (track.zone[i] === 'taxiway') {
      const d = Math.hypot(l.x - track.pos[3 * i], l.z - track.pos[3 * i + 2]);
      clearance = Math.min(clearance, d - track.pave[i] / 2);
    }
    const inset = a > EDWARDS_FIELD.runway.length || clearance < 0;
    if (inset) {
      low++;
      expect(taxi).toBe(false);
      expect(l.y).toBeCloseTo(edwardsHeight(a) + 0.025, 4);
      check(metal, p, 0.19, edwardsHeight(a) - p.y + 0.012, edwardsHeight(a));
    } else {
      expect(l.y - p.y).toBeCloseTo(taxi ? 0.38 : 0.45, 4);
      check(metal, p, 0.21, taxi ? 0.36 : 0.42);
      expect(clearance, `a=${a} b=${b}`).toBeGreaterThan(0.2);
    }
  }
  expect(low).toBe(11 + 3 + 1); // 22L overrun, 04R threshold, 04R edge
  const { a0, b0 } = EDWARDS_FIELD.apron;
  const mast = place(a0 + 61, b0 - 4);
  check(walls, mast, 1.1, 1.2);
  check(metal, mast, 0.33, 12.5 + 1.325, mast.y + 12.5 + 1.09);
  const yaw = 0.22;
  for (const x of [-1.22, 1.22]) for (const z of [-0.9, 0.9]) {
    const p = place(a0 + 18.5 + z * Math.cos(yaw) - x * Math.sin(yaw), lane + 71.5 + x * Math.cos(yaw) + z * Math.sin(yaw));
    check(walls, p, 0.16, 0.125, edwardsHeight(field.of(p.x, p.z)[0]) + LIFT_SLAB);
  }
}, 30000);
