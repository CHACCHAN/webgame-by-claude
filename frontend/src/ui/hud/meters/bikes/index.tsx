import type { Clusters } from '../parts';
import { Hayabusa } from './hayabusa';
import { NinjaH2 } from './h2';
import { Nsr } from './nsr';

/** The motorcycles' instruments (a chunk of its own: `VehicleCluster`). */
export const clusters: Clusters = { nsr250r: Nsr, ninjah2: NinjaH2, hayabusa: Hayabusa };
export { hands } from './hands';
