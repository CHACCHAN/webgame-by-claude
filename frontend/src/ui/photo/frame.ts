/**
 * What the photo mode saves: the picture cut to a frame, what is printed on it, the file's name. The screen's preview is
 * printed by the same hand (`letter`), so what one sees is what lies in the file.
 */

export const FRAMES: readonly { id: string; jp: string; ratio: number | null }[] = [
  { id: 'screen', jp: '画面どおり', ratio: null },
  { id: 'wide', jp: '16:9', ratio: 16 / 9 },
  { id: 'still', jp: '3:2', ratio: 3 / 2 },
  { id: 'film', jp: '2.39:1', ratio: 2.39 },
  { id: 'square', jp: '1:1', ratio: 1 },
  { id: 'portrait', jp: '4:5', ratio: 4 / 5 },
];

export interface Cut {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** the largest frame of a shape (width / height; null: the picture's own) in the middle of a picture, whole pixels */
export function cutOf(w: number, h: number, ratio: number | null): Cut {
  if (!ratio) return { x: 0, y: 0, w, h };
  const cw = Math.min(w, Math.round(h * ratio)), ch = Math.min(h, Math.round(w / ratio));
  return { x: Math.floor((w - cw) / 2), y: Math.floor((h - ch) / 2), w: cw, h: ch };
}

const two = (n: number) => String(n).padStart(2, '0');
/** by the machine's own clock, so that they lie in the order they were taken in */
export const fileName = (at: Date) =>
  `touge-nocturne-${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.jpg`;

/** the exposure as a camera shows it: +0.3, 0, −1.7 */
export const stops = (ev: number) => (Math.abs(ev) < 0.01 ? '0' : `${ev > 0 ? '+' : '−'}${Math.abs(ev).toFixed(1)}`);

/** what is printed on a picture: `title` and `facts` only when they are asked for, `credit` always, a line or several (null: none is owed) */
export interface Print {
  title: string;
  facts: string;
  credit: string | null;
}

/** a hundredth of the frame, as the lettering takes it: a narrow frame's is smaller */
export const unit = (cut: Pick<Cut, 'w' | 'h'>) => Math.min(cut.h, cut.w * 0.75) / 100;

const TITLE = "'Shippori Mincho', serif", TEXT = "'Saira Variable', 'Zen Kaku Gothic New', sans-serif", CREDIT = "'Zen Kaku Gothic New', sans-serif";

/**
 * Prints on a frame of `w` × `h` px what it carries, over whatever `ground` draws first. (The fonts come in pieces: those
 * these letters are in are fetched before anything is drawn.)
 */
export async function letter(out: HTMLCanvasElement, { w, h }: Pick<Cut, 'w' | 'h'>, print: Print, lettered: boolean, ground?: (c: CanvasRenderingContext2D) => void, wanted = () => true) {
  const u = unit({ w, h }), title = `800 ${4 * u}px ${TITLE}`, text = `500 ${2 * u}px ${TEXT}`, credit = `400 ${Math.max(9, 1.4 * u)}px ${CREDIT}`;
  const fonts: [string, string][] = [];
  if (lettered) fonts.push([title, print.title], [text, print.facts]);
  if (print.credit) fonts.push([credit, print.credit]);
  await Promise.all(fonts.map(([font, letters]) => document.fonts.load(font, letters).catch(() => null)));
  if (!wanted()) return;
  (out.width = w), (out.height = h);
  const c = out.getContext('2d')!;
  ground?.(c);
  c.textBaseline = 'alphabetic';
  if (lettered) {
    const high = 16 * u, dark = c.createLinearGradient(0, h - high, 0, h);
    dark.addColorStop(0, 'rgb(3 6 12 / 0)');
    dark.addColorStop(1, 'rgb(3 6 12 / 0.62)');
    c.fillStyle = dark;
    c.fillRect(0, h - high, w, high);
    c.fillStyle = 'rgb(255 255 255 / 0.95)';
    c.textAlign = 'left';
    c.font = title;
    c.fillText(print.title, 3.4 * u, h - 6.4 * u);
    c.font = text;
    c.fillText(print.facts, 3.4 * u, h - 3 * u);
  }
  if (print.credit) {
    c.font = credit;
    c.textAlign = 'right';
    c.fillStyle = 'rgb(255 255 255 / 0.78)';
    c.shadowColor = 'rgb(0 0 0 / 0.8)';
    c.shadowBlur = 0.5 * u;
    print.credit.split('\n').reverse().forEach((line, i) => c.fillText(line, w - 1.6 * u, h - (1.5 + 1.9 * i) * u));
    c.shadowBlur = 0;
  }
}

/** the picture as it is saved, on `out` */
export const develop = (out: HTMLCanvasElement, picture: HTMLCanvasElement, cut: Cut, print: Print, lettered: boolean) =>
  letter(out, cut, print, lettered, (c) => c.drawImage(picture, cut.x, cut.y, cut.w, cut.h, 0, 0, cut.w, cut.h));
