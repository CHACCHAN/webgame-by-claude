import type { Clusters } from '../parts';
import { Leopard2 } from './leopard';
import { M1a2 } from './m1a2';
import { T14Capsule } from './t14';
import { Type10 } from './type10';
import { Type16 } from './type16';

export const clusters: Clusters = { type10: Type10, type16: Type16, leopard2a5: Leopard2, m1a2: M1a2, t14: T14Capsule };
export { hands } from './hands';
