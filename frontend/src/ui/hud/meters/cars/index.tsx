import type { Clusters } from '../parts';
import { Ae86 } from './ae86';
import { Bnr34 } from './bnr34';
import { Cybertruck } from './cybertruck';
import { Fd3s } from './fd3s';
import { Gdb } from './gdb';
import { Jza80 } from './jza80';
import { S15Cluster } from './s15';
import { Su7 } from './su7';
import { U9 } from './u9';

/** The cars' instruments (a chunk of its own: `VehicleCluster`). */
export const clusters: Clusters = { hayate: Ae86, s15: S15Cluster, shiden: Fd3s, supra: Jza80, raijin: Gdb, r34: Bnr34, cybertruck: Cybertruck, u9: U9, su7: Su7 };
export { hands } from './hands';
