import type { Clusters } from '../parts';
import { F15C, F15J } from './f15';
import { Su47 } from './su47';

export const clusters: Clusters = { f15j: F15J, f15c: F15C, su47: Su47 };
export { hands } from './hands';
