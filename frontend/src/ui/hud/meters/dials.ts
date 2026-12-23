import type { Scale } from './scale';

/**
 * The scales of the real instruments: where each figure stands on its dial, measured on photographs of the clusters
 * (docs/METERS.md has every source), and where its red zone begins. DOM-free: dials.test.ts checks them against the
 * vehicles' figures.
 */
export interface Dials {
  /** km/h → degrees clockwise from 12 o'clock */
  speed: Scale;
  /** 1000 rpm → degrees */
  tach: Scale;
  /** where the red zone begins (1000 rpm) */
  red: number;
  /** how far past the last figure the speedometer's needle can go before its stop (degrees) */
  over?: number;
}

export const AE86 = { speed: [[0, -112], [180, 99]], tach: [[0, -112], [8, 84]], red: 7.5, over: 5 } satisfies Dials;
