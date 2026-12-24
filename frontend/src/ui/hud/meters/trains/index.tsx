import type { Clusters } from '../parts';
import { E5Cab, L0Room } from './express';
import { E231Cab, E233Cab, E235Cab, Jr209 } from './jr';
import { Keikyu, T30000, T50000, T80000Cab, T90000Cab } from './private';

/** The trains' cabs (a chunk of its own: `VehicleCluster`). */
export const clusters: Clusters = {
  jr209: Jr209, e231: E231Cab, e233: E233Cab, e235: E235Cab,
  keikyu1000: Keikyu, tobu30000: T30000, tobu50000: T50000, tobu80000: T80000Cab, tobu90000: T90000Cab, e5: E5Cab, l0: L0Room,
};
export { hands } from './hands';
