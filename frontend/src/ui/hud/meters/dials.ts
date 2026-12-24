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

/** NSR250R (MC21): both big dials begin at six o'clock; the rev counter's figures do not stand evenly */
export const NSR = {
  speed: [[0, -180], [20, -160], [60, -105], [80, -78], [140, 8], [180, 63]],
  tach: [[0, -180], [1, -172], [2, -155], [3, -136], [4, -118], [5, -97], [6, -75], [7, -57], [8, -38], [9, -20], [10, -2], [11, 16], [12, 37], [13, 58], [14, 82]],
  red: 12, over: 8,
} satisfies Dials;

/** Ninja H2: only a rev counter; it begins at five o'clock, squeezed together to 4000, and ends just past twelve */
export const H2 = { tach: [[0, 151], [4, 203], [8, 255], [12, 312], [16, 375]] as Scale, red: 14 };

/** GSX1300R (1999): twin dials from six o'clock, the speedometer marked to 340 (ticks to 350) */
export const HAYABUSA = { speed: [[0, -184], [350, 155]], tach: [[0, -184], [13, 122]], red: 11 } satisfies Dials;

/** The commuter trains' speedometers (km/h → degrees); a train has no rev counter, its lever's notches are in cab.tsx */
export const E209: Scale = [[0, -118], [120, 118]];
export const E231: Scale = [[0, -118], [160, 118]];
export const E233: Scale = [[0, -118], [140, 118]];
export const E235: Scale = [[0, -120], [120, 120]];
export const KQ1000: Scale = [[0, -120], [140, 120]];
export const TOBU: Scale = [[0, -120], [120, 120]];
export const T80000: Scale = [[0, -112], [120, 112]];
export const T90000: Scale = [[0, -125], [130, 125]];
/** the Shinkansen's: to 360, and the maglev's display to 550 */
export const E5: Scale = [[0, -120], [360, 120]];
export const L0: Scale = [[0, -120], [550, 120]];

/** The tanks' round instruments (the others show figures on screens): km/h, and the engine in 100 rpm */
export const LEO2 = { speed: [[0, -130], [80, 130]], tach: [[0, -130], [30, 130]], red: 26 } satisfies Dials;
export const MCV16 = { speed: [[0, -130], [120, 130]], tach: [[0, -130], [30, 130]], red: 21 } satisfies Dials;
/** the T-14's half dial on its screen */
export const T14: Scale = [[0, -105], [90, 105]];

/** The Eagle's round instruments: the airspeed (knots: wide to 300, closer above), the engines' speed (%), the nozzles' opening (%) */
export const F15_KT: Scale = [[0, 0], [50, 17], [100, 59], [150, 98], [200, 138], [300, 186], [400, 223], [500, 248], [600, 271], [700, 290], [800, 309], [900, 324], [1000, 338]];
export const F15_RPM: Scale = [[0, 58], [110, 322]];
export const F15_NOZ: Scale = [[0, 57], [100, 298]];
/** The Su-27's: the speed (100 km/h), the two-needle rev counter (10 %), the gas temperature (100 °C) */
export const SU_KMH: Scale = [[0, 0], [1, 11], [2, 40], [3, 75], [4, 112], [5, 146], [6, 173], [8, 216], [10, 250], [12, 281], [14, 307], [16, 332]];
export const SU_RPM: Scale = [[0, 32], [2, 104], [4, 180], [6, 240], [8, 297], [10, 347], [11, 373]];
export const SU_EGT: Scale = [[0, -150], [12, 134]];
/** The cockroach's kitchen scale, in km/h instead of grams: to 1300, its Mach 1 (1226) just before the end */
export const ROACH: Scale = [[0, -138], [1300, 138]];
