/**
 * How much one shader may bind on this machine. WebGPU promises every machine 16 sampled textures and 16 values from the
 * vertices; the cards the game is made for have far more (RX 5700 XT: 48 and 28), but only for who asks for it when the
 * device is made (`roomOf` → `RenderHost.create`). What needs more than the promised sixteen asks `gpuRoom` when its
 * material is built and has a way without: it is a plus of the machines that have it, never a condition.
 *  - `textures`: sampled textures a stage. **Samplers stay at 16 everywhere**, and three.js binds one with each texture that
 *    is not only read by `textureLoad`: pictures of one kind belong into one array (`surfaceArray.ts`: one sampler for all).
 *  - `varyings`: what the vertices hand to the fragments (`front_facing` counts).
 *  - `storage`: storage buffers a fragment shader may read (none on WebGL 2).
 */
export interface GpuRoom {
  textures: number;
  varyings: number;
  storage: number;
}

/** what every WebGPU machine has */
export const PROMISED: Readonly<GpuRoom> = { textures: 16, varyings: 16, storage: 8 };
/** what the game asks for at most: no more than it has a use for */
const WANTED: Readonly<GpuRoom> = { textures: 48, varyings: 28, storage: 12 };

/** as the running renderer has it (`RenderHost.create` sets it before any material is made) */
export const gpuRoom: GpuRoom = { ...PROMISED };

type Limits = Readonly<Record<string, number | undefined>>;

/** the room a device of an adapter with these limits is asked for */
export function roomOf(limits: Limits | undefined): GpuRoom {
  const most = (name: string, promised: number, wanted: number) => Math.max(promised, Math.min(wanted, limits?.[name] ?? promised));
  return {
    textures: most('maxSampledTexturesPerShaderStage', PROMISED.textures, WANTED.textures),
    varyings: most('maxInterStageShaderVariables', PROMISED.varyings, WANTED.varyings),
    storage: most('maxStorageBuffersPerShaderStage', PROMISED.storage, WANTED.storage),
  };
}

/** `room` in the words of `requestDevice` (only what goes beyond the promise: a device is refused for a limit it lacks) */
export function limitsFor(room: GpuRoom): Record<string, number> {
  const asked: Record<string, number> = {};
  if (room.textures > PROMISED.textures) asked.maxSampledTexturesPerShaderStage = room.textures;
  if (room.varyings > PROMISED.varyings) asked.maxInterStageShaderVariables = room.varyings;
  if (room.storage > PROMISED.storage) asked.maxStorageBuffersPerShaderStage = room.storage;
  return asked;
}
