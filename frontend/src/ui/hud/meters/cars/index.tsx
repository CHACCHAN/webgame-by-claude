import type { Clusters } from '../VehicleCluster';
import { Ae86 } from './ae86';
import { Bnr34 } from './bnr34';
import { Fd3s } from './fd3s';
import { Gdb } from './gdb';
import { Jza80 } from './jza80';
import { S15Cluster } from './s15';

/** The cars' instruments (a chunk of its own: `VehicleCluster`). */
export const clusters: Clusters = { hayate: Ae86, s15: S15Cluster, shiden: Fd3s, supra: Jza80, raijin: Gdb, r34: Bnr34 };
