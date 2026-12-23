/**
 * The beat of what is read in a race: the clock and every figure, lamp and counter of the instruments change in the
 * same frames, 30 times a second. A changed figure makes the browser paint, and that costs as much for one as for ten,
 * so they had better change together, and no quicker than an eye can follow. (34 ms: two frames of a 60 Hz screen
 * and a little for their jitter.) `at`: the time `requestAnimationFrame` gives.
 */
export const readingBeat = (at: number) => Math.floor(at / 34);
