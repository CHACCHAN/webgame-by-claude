// The panel and its letters have different owners (a worker and the one city-wide
// mesh), so they read the same dimensions. Metres in the gate's plane, centre of
// the road at zero, y above the survey datum of the gate. d to either glass face.
import type { Gate } from './landmarks';

export type Label = 'ichiban' | 'district' | 'sakura' | 'sakuraCrown' | 'azuma' | 'central' | 'centralArm';
export interface Panel {
  label: Label;
  u: number;
  y: number;
  w: number;
  h: number;
  d: number;
}

/** The boards with words, seen in the same order from either direction. */
export function panelsOf(g: Gate): Panel[] {
  const panels: Panel[] = [];
  const add = (label: Label, u: number, y: number, w: number, h: number, d: number) => panels.push({ label, u, y, w, h, d });
  switch (g.style) {
    case 'ichiban':
      add('ichiban', 0, 6.64, 5.23, 0.93, 0.24);
      for (const side of [-1, 1]) add('district', side * g.half, 1.85, 0.39, 1.84, 0.30);
      break;
    case 'sakura':
      // Four separate channel letters follow the bow, above the smaller street name.
      for (let k = 0; k < 4; k++) add('sakuraCrown', (k - 1.5) * 1.20, k === 0 || k === 3 ? 6.30 : 6.84, 0.675, 0.675, 0.22);
      add('sakura', 0, 5.68, 2.41, 0.52, 0.22);
      break;
    case 'central':
      for (const side of [-1, 1]) {
        add('central', side * g.half, 4.57, 0.31, 4.47, 0.23);
        add('centralArm', side * (g.half - 0.89), 7.06, 1.36, 0.28, 0.23);
      }
      break;
    case 'azuma':
      for (const side of [-1, 1]) add('azuma', side * (g.half - 0.67), 5.77, 1.20, 0.26, 0.13);
  }
  return panels;
}

// The four existing designs we take letters from have pale lettering on a
// darker ground (the fifth, 東通り, the other way round). Use the green
// channel, which has the greatest contrast. min and max are in linear light.
// The large screens never use this ink. The signs need no new bitmap or draw.
type Paper = readonly [background: string, letters: string, min: number, max: number];
const RED: Paper = ['#fff5e3', '#a00910', 0.008, 0.97];
const GOLD: Paper = ['#124575', '#ffeb62', 0.015, 0.93];
const BLUE: Paper = ['#f9df68', '#122f64', 0.27, 0.91];
const CYAN: Paper = ['#19a8e5', '#091624', 0.15, 0.59];
const WHITE: Paper = ['#851d28', '#ffeccc', 0.14, 0.84];

/** A cut from tools/city/visions.cjs's own 682 × 128 artwork, in pixels
 * from the left and from below. A vertical word is stored on its side. */
export interface Lettering {
  cell: number;
  paper: Paper;
  v: number;
  height: number;
  left: number;
  bottom: number;
  widthPx: number;
  heightPx: number;
  turn: boolean;
}

export function lettering(panel: Panel, side: number, draw: (word: Lettering) => void) {
  const place = (cell: number, paper: Paper, left = 0, widthPx = 682, bottom = 0, heightPx = 128, turn = false, v = 0, height = panel.h) =>
    draw({ cell, paper, left, widthPx, bottom, heightPx, turn, v, height });
  switch (panel.label) {
    case 'ichiban': place(0, RED); break;
    case 'district': place(4, RED, 0, 682, 0, 128, true); break;
    case 'sakuraCrown': {
      // The four letters go from left to right on BOTH faces.
      const k = Math.round(1.5 + side * panel.u / 1.20);
      place(4, GOLD, 98 + 162 * k - 64, 128, 0, 128, true);
      break;
    }
    // The flowers reach x=125 on the left and start at 557 on the right.
    case 'sakura': place(1, BLUE, 129, 418, 15, 98); break;
    case 'azuma': place(2, WHITE); break;
    case 'centralArm': place(0, CYAN, 27, 357, 13, 102); break;
    case 'central': {
      // Typeset the horizontal name down a post. Turn only the long vowel mark.
      const word = 'セントラルロード', step = panel.h / word.length;
      for (let i = 0; i < word.length; i++) {
        place(3, CYAN, 29 + 78 * i, 78, 23, 82, word[i] === 'ー', (3.5 - i) * step, panel.w);
      }
    }
  }
}
