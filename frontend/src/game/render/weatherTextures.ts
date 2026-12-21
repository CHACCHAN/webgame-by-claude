import * as THREE from 'three';
import { generators, SIDE, type Field } from './weatherFields';
import { CLOUD_DEPTH, CLOUD_SIDE } from './cloudVolume';

/** The four fields are the same for all courses. Prepare them alongside the terrain and downloads.
 * No loading dependency: if a worker was blocked, slow or absent, build just the missing tile on demand.
 * A late reply must never replace an existing material binding, even on a cached course. */
const maps = new Map<Field, THREE.DataTexture | THREE.Data3DTexture>();
let started = false;
export function prepareWeather(detail: number) {
  if (started || typeof Worker === 'undefined') return;
  started = true;
  const fields = (Object.keys(generators) as Field[]).filter((k) =>
    !maps.has(k) && (detail > 0 || k !== 'beads') && (detail >= 2 || k !== 'sky'));
  if (!fields.length) return;
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    worker?.terminate();
    clearTimeout(timer);
  };
  try {
    worker = new Worker(new URL('./weather.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ field: Field; data: Uint8Array }>) => {
      if (!maps.has(data.field)) store(data.field, data.data);
      if (fields.every((k) => maps.has(k))) stop();
    };
    worker.onerror = (event) => { event.preventDefault(); stop(); };
    timer = setTimeout(stop, 10000);
    worker.postMessage(fields);
  } catch { stop(); }
}

function store(field: Field, bytes: Uint8Array) {
  if (field === 'sky') {
    const layer = new THREE.Data3DTexture(bytes, CLOUD_SIDE, CLOUD_SIDE, CLOUD_DEPTH);
    layer.name = 'weather-sky';
    layer.wrapS = layer.wrapT = THREE.RepeatWrapping;
    layer.minFilter = layer.magFilter = THREE.LinearFilter;
    layer.needsUpdate = true;
    maps.set(field, layer);
    return layer;
  }
  const tile = new THREE.DataTexture(bytes, SIDE, SIDE);
  tile.name = 'weather-' + field;
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.generateMipmaps = true;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.needsUpdate = true;
  maps.set(field, tile);
  return tile;
}

export function weatherTexture(field: Field) {
  return maps.get(field) ?? store(field, generators[field]());
}
