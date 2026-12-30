import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { MOTORWAY } from '../city/traffic/fleet';
import { AutobahnTraffic } from './autobahnTraffic';
import { loadProps } from './props';

const oboro = COURSES['oboro-downhill'], lake = COURSES['kirifuri-lakeside'], ridge = COURSES['tenrou-skyline'];
const { autobahn, edwards } = COURSES;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function pictures(missing = '') {
  vi.resetModules(); // a cold cache per test
  const files: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    files.push(url.replace('/textures/', '').replace('.webp', ''));
    return { ok: !missing || !url.endsWith(missing), blob: async () => new Blob() };
  });
  vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
  vi.stubGlobal('Image', class {
    onload!: () => void;
    set src(url: string) {
      files.push(url.replace('/textures/', '').replace('.webp', ''));
      this.onload();
    }
  });
  return { files, ...await import('./surfaceTextures') };
}

describe('course downloads', () => {
  it('loads only placed props and adds the motorway atlas once', async () => {
    const files: string[] = [];
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
      files.push(url.split('/').pop()!);
      const scene = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
      return { scene } as GLTF;
    });
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
      files.push(url.split('/').pop()!);
      return new THREE.Texture<HTMLImageElement>();
    });
    await loadProps(edwards);
    expect(files).toEqual([]);
    await loadProps(lake);
    expect(files.splice(0).sort()).toEqual(['curve_mirror.glb', 'street_light.glb', 'town_hotel.glb', 'town_house_a.glb',
      'utility_pole.glb', 'utility_pole_transformer.glb', 'vending_machine.glb']);
    await loadProps(ridge);
    expect(files.splice(0)).toEqual(['wind_turbine.glb']);
    await loadProps(oboro);
    expect(files.splice(0).sort()).toEqual(['bus_stop.glb', 'stone_lantern.glb', 'torii.glb']);
    await loadProps(autobahn);
    expect(files.splice(0).sort()).toEqual(['autobahn_signs.webp', 'emergency_phone.glb', 'sign_gantry.glb', 'village_church.glb', 'village_farmhouse.glb', 'village_house.glb']);
    await loadProps(oboro);
    await loadProps(autobahn);
    expect(files).toEqual([]);
    // low has a smaller file of the drinks machines, fetched once at each change of quality
    await loadProps(oboro, 0);
    await loadProps(ridge, 0);
    expect(files.splice(0)).toEqual(['vending_machine.lite.glb']);
    await loadProps(oboro, 1);
    expect(files.splice(0)).toEqual(['vending_machine.glb']);
    await loadProps(oboro, 3);
    expect(files).toEqual([]);
  });

  it('takes just the compact road textures on low and only what each course uses', async () => {
    const { files, loadSurfaceTextures, layersLoaded, layerTexture } = await pictures();
    await loadSurfaceTextures(edwards, 0, false);
    expect(files).toEqual([]);
    expect(layersLoaded()).toBe(false);
    await loadSurfaceTextures(autobahn, 0, false);
    expect(files.splice(0).sort()).toEqual(['terrain/512/asphalt_n', 'terrain/512/roadmarks', 'terrain/macro']);
    await loadSurfaceTextures(lake, 0, false);
    expect(files.splice(0)).toEqual(['terrain/512/asphalt_c']);
    expect(layerTexture('asphalt_c').colorSpace).toBe(THREE.SRGBColorSpace);
    expect(layerTexture('asphalt_n').colorSpace).toBe(THREE.NoColorSpace);
    await loadSurfaceTextures(oboro, 0, false);
    expect(files).toEqual([]);
    expect(layersLoaded()).toBe(true);
  });

  it('falls back to a painted road if a compact scan is missing', async () => {
    const { loadSurfaceTextures, layersLoaded } = await pictures('asphalt_c.webp');
    await loadSurfaceTextures(oboro, 0, false);
    expect(layersLoaded()).toBe(false);
    await loadSurfaceTextures(autobahn, 0, false);
    expect(layersLoaded()).toBe(true);
  });

  it('fetches the desert its own two pictures at ultra only', async () => {
    const { files, loadSurfaceTextures, layersLoaded } = await pictures();
    await loadSurfaceTextures(edwards, 2, true);
    expect(files).toEqual([]);
    expect(layersLoaded()).toBe(false);
    await loadSurfaceTextures(edwards, 3, true);
    expect([...files].sort()).toEqual(['terrain/desert_ground', 'terrain/desert_ranges']);
  });

  it('matches the medium terrain inputs', async () => {
    const { files, loadSurfaceTextures, layersLoaded, layerTexture } = await pictures();
    await loadSurfaceTextures(oboro, 1, true);
    expect(files).toHaveLength(17);
    expect(files).toContain('terrain/512/moss_n');
    expect(files.some((n) => /grass|rock_n|gravel_n|ground_|1024/.test(n))).toBe(false);
    expect(layersLoaded()).toBe(true);
    expect(layerTexture('moss_n').flipY).toBe(false);
  });

  it('leaves out at ultra what the photographed grounds stand in for, unless they did not come', async () => {
    const { files, loadSurfaceTextures, layersLoaded } = await pictures();
    await loadSurfaceTextures(oboro, 3, true, Promise.resolve(true));
    expect(files.splice(0).sort()).toEqual(['terrain/1024/blockwall_c', 'terrain/1024/blockwall_n', 'terrain/1024/cracks', 'terrain/1024/floor_c', 'terrain/1024/moss_c', 'terrain/macro']);
    expect(layersLoaded()).toBe(true);
    await loadSurfaceTextures(oboro, 3, true, Promise.resolve(false));
    expect(files).toContain('terrain/1024/rock_n');
    expect(files).toContain('asphalt_albedo');
    expect(layersLoaded()).toBe(true);
  });

  it('shares loaded layers between courses and only fetches the difference', async () => {
    const { files, loadSurfaceTextures, layersLoaded, layerTexture } = await pictures();
    await loadSurfaceTextures(autobahn, 3, true);
    expect(files).toHaveLength(13);
    expect(files).toContain('asphalt_normal');
    expect(files).toContain('terrain/1024/grass_c');
    expect(files.some((n) => /moss|shotcrete|blockwall|asphalt_(albedo|rough)/.test(n))).toBe(false);
    const road = layerTexture('asphalt_normal');
    files.length = 0;
    await loadSurfaceTextures(ridge, 3, true);
    expect(files).toHaveLength(6);
    expect(files).toContain('asphalt_albedo');
    files.length = 0;
    await loadSurfaceTextures(lake, 3, true);
    await loadSurfaceTextures(oboro, 3, true);
    await loadSurfaceTextures(autobahn, 3, true);
    expect(files.sort()).toEqual(['terrain/1024/moss_c', 'terrain/1024/moss_n']);
    expect(layerTexture('asphalt_normal')).toBe(road);
    expect(layersLoaded()).toBe(true);
  });

  it('replaces size-specific layers on a quality change and keeps shared pictures', async () => {
    const { files, loadSurfaceTextures, layerTexture } = await pictures();
    await loadSurfaceTextures(lake, 1, true);
    const floor = layerTexture('floor_c');
    const macro = layerTexture('macro').image;
    files.length = 0;
    await loadSurfaceTextures(lake, 2, true);
    expect(files).toHaveLength(15);
    expect(files.every((n) => n.startsWith('terrain/1024/'))).toBe(true);
    expect(layerTexture('floor_c').image).not.toBe(floor.image);
    expect(layerTexture('macro').image).toBe(macro);
    files.length = 0;
    await loadSurfaceTextures(lake, 3, true);
    expect(files).toEqual([]);
  });

  it('falls back for a missing required picture without disabling other courses', async () => {
    const { files, loadSurfaceTextures, layersLoaded, surfaceImage } = await pictures('moss_n.webp');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await loadSurfaceTextures(oboro, 2, true);
    expect(layersLoaded()).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    expect(files).toContain('ground_detail');
    expect(surfaceImage('concrete_albedo')).not.toBeNull();
    await loadSurfaceTextures(autobahn, 2, true);
    expect(layersLoaded()).toBe(true);
  });

  it('sends every kind of the motorway, lorries on the right lane only, none on the road near the player', () => {
    const track = new Track(autobahn.design);
    const traffic = new AutobahnTraffic(track, [-18, -22, -26], [-4, 0, 4], undefined, 500);
    const seen = new Set<string>();
    let slowInFast = 0, near = Infinity, low = 0, askew = 0;
    for (let s = 0; s < track.finishS; s += 100) {
      const eye = track.pointAt(s);
      traffic.update(s / 40, eye);
      for (const v of (traffic as unknown as { vehicles: { lat: number; dir: number; s: number; car: { y: number; heading: number; pitch: number; kind: { id: string; heavy?: unknown } } }[] }).vehicles) {
        const { car } = v;
        if (Number.isNaN(car.y)) continue;
        seen.add(car.kind.id);
        if (car.kind.heavy && v.lat !== -26 && v.lat !== 4) slowInFast++;
        if (v.dir > 0) near = Math.min(near, v.s - s);
        // (each looks along its own carriageway)
        const at = track.pointAt(v.s, v.lat), ahead = track.pointAt(v.s + 2 * v.dir, v.lat);
        if (Math.sin(car.heading) * (ahead.x - at.x) + Math.cos(car.heading) * (ahead.z - at.z) < 1.9) askew++;
        if (Math.abs(car.y - at.y) > 0.01) low++;
      }
    }
    expect(seen).toEqual(new Set(MOTORWAY.map((k) => k.id)));
    expect({ slowInFast, low, askew }).toEqual({ slowInFast: 0, low: 0, askew: 0 });
    expect(near).toBeGreaterThan(380);
  });
});
