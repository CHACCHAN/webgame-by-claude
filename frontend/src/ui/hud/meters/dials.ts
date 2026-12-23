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

/** S15: silver faces, 0–180 and 0–9, the red zone an arc on the rim; the boost gauge on the pillar (×100 kPa) */
export const S15 = { speed: [[0, -115], [180, 115]], tach: [[0, -119], [9, 119]], red: 7.2, over: 6 } satisfies Dials;
export const S15_BOOST: Scale = [[-1, -120], [0, 0], [1, 120]];

/** FD3S: the rev counter in the middle, the largest; its red band ends the scale */
export const FD3S = { speed: [[0, -128], [180, 131]], tach: [[0, -135], [8, 109], [9, 139]], red: 8, over: 5 } satisfies Dials;

/** JZA80: both dials begin low, the rev counter at six o'clock */
export const JZA80 = { speed: [[0, -130], [180, 126]], tach: [[0, -180], [9, 84]], red: 6.8, over: 6 } satisfies Dials;
/** its boost gauge (kg/cm², vacuum to the left) */
export const JZA80_BOOST: Scale = [[-0.7, -132], [0, -62], [1, 48]];

/** GDB: red numerals; the zone from 8, and the REV lamp the driver sets (here: to the game's own limit) */
export const GDB = { speed: [[0, -124], [180, 117]], tach: [[0, -126], [9, 124]], red: 8, over: 6 } satisfies Dials;
export const GDB_BOOST: Scale = [[-1, -130], [0, -40], [2, 130]];

/** BNR34: the rev counter's first 3000 rpm are squeezed together */
export const BNR34 = {
  speed: [[0, -122], [180, 122]],
  tach: [[0, -123], [3, -86], [4, -57], [5, -28], [6, 1], [7, 32], [8, 62], [9, 93], [10, 123]],
  red: 8, over: 6,
} satisfies Dials;
