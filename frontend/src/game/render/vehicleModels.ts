import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import { kindOf } from '../vehicle/kinds';
import { trainLivery, trainModelKey } from '../vehicle/trains';
import { loadCarTemplates } from './carAssets';
import { loadBikeModels } from './BikeModel';
import { jetModelKey, loadJetModel } from './JetModel';
import { loadRoachModel } from './RoachModel';
import { loadTankModel } from './TankModel';
import { loadTrainModel } from './TrainModel';
import { cachedVehicle, prepareVehicleTemplates } from './vehicleCache';

export { ATTRACT_CAR, releaseUnusedVehicleModels } from './vehicleCache';

/** Full models for the title and vehicles about to be shown. Traffic uses its own compact files. */
export type VehicleModel = CarId | { carId: CarId; color?: string };

/** The file the rig will actually use. Most paints share a model, a train's line or a two-seat fighter can be its own. */
export function vehicleModelKey(id: CarId, color?: string): string {
  const spec = CAR_SPECS[id];
  if (spec.train) return trainModelKey(id, trainLivery(spec.train, color));
  return spec.jet ? jetModelKey(spec, color) : id;
}

interface ModelFile {
  id: CarId;
  key: string;
}

function file(model: VehicleModel): ModelFile {
  const { carId: id, color } = typeof model === 'string' ? { carId: model } : model;
  return { id, key: vehicleModelKey(id, color) };
}

// Failed files stay settled. If a line or two-seater failed, its base must still be available or have failed too.
const failed = new Set<string>();
const settled = ({ id, key }: ModelFile) => cachedVehicle(key) || (failed.has(key) && (cachedVehicle(id) || failed.has(id)));
export const vehicleModelReady = (model: VehicleModel) => settled(file(model));

async function fetchModel({ id, key }: ModelFile): Promise<unknown> {
  switch (kindOf(CAR_SPECS[id])) {
    case 'car':
      return loadCarTemplates([id]);
    case 'bike':
      return loadBikeModels([id]);
    case 'train':
      return loadTrainModel(key);
    case 'creature':
      return loadRoachModel();
    case 'jet':
      return loadJetModel(key);
    case 'tank':
      return loadTankModel(id);
  }
}

async function fetchWithFallback({ id, key }: ModelFile) {
  for (const candidate of key === id ? [id] : [key, id]) {
    if (cachedVehicle(candidate)) return;
    if (failed.has(candidate)) continue;
    await fetchModel({ id, key: candidate }).catch((err) => console.warn(`model of ${candidate} not loaded`, err));
    if (cachedVehicle(candidate)) return;
    failed.add(candidate);
  }
}

/** Bound simultaneous downloads and main-thread decodes even for the traffic and a full waiting room. */
const PARALLEL = 3;
type Options = { background?: boolean; stale?: () => boolean };
type Job = ModelFile & { stale?: () => boolean; done: () => void };
const queue: Job[] = [];
const fetching = new Map<string, Promise<void>>();

function pump() {
  while (queue.length && fetching.size < PARALLEL) {
    const job = queue.shift()!;
    const { key, done } = job;
    if (settled(job) || job.stale?.()) {
      done();
      continue;
    }
    let p = fetching.get(key);
    if (!p) {
      p = fetchWithFallback(job).then(() => {
        fetching.delete(key);
        pump();
      });
      fetching.set(key, p);
    }
    void p.then(done);
  }
}

/** how many `ensureVehicleModels` calls somebody is waiting on, for the "loading" mark (`onModelWait`) */
let waiting = 0;
const listeners = new Set<(waiting: number) => void>();
export function onModelWait(l: (waiting: number) => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/**
 * The latest selection or race goes ahead of queued work. A superseded choice never starts a download, and whoever
 * still wants an in-flight file shares it. Callers that supply `stale` must check it again before showing anything.
 */
export async function ensureVehicleModels(models: readonly VehicleModel[], { background, stale }: Options = {}): Promise<void> {
  const files = models.map(file);
  const finish = prepareVehicleTemplates(
    files.map(({ key, id }) => failed.has(key) ? id : key),
    files.filter(({ key, id }) => key !== id).map(({ id }) => id),
  );
  const todo = files.filter((f) => !settled(f));
  if (!todo.length) return finish();
  const jobs: Job[] = [];
  const loads = todo.map((file) => fetching.get(file.key) ?? new Promise<void>((done) => jobs.push({ ...file, stale, done })));
  if (background) queue.push(...jobs);
  else queue.unshift(...jobs);
  const tell = () => listeners.forEach((l) => l(waiting));
  waiting++;
  tell();
  pump();
  await Promise.all(loads);
  finish();
  waiting--;
  tell();
}
