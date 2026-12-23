import type { Clusters } from '../VehicleCluster';
import { Ae86 } from './ae86';

/** The cars' instruments (a chunk of its own: `VehicleCluster`). */
export const clusters: Clusters = { hayate: Ae86 };
