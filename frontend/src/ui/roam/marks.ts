/**
 * How somebody is marked in the free mode: over their vehicle, on the maps, in the lists. A town has 24 seats, more
 * than there are colours one can tell apart at a glance: eight hues (`--c-seat-0` … in tokens.css), each as a lozenge, a
 * disc and a wedge. The player's own mark is always the cyan arrow.
 */
export const HUES = 8;
export type SeatShape = 'lozenge' | 'disc' | 'wedge';
const SHAPES: readonly SeatShape[] = ['lozenge', 'disc', 'wedge'];

export const seatHue = (slot: number) => ((slot % HUES) + HUES) % HUES;
export const seatShape = (slot: number): SeatShape => SHAPES[Math.floor(Math.abs(slot) / HUES) % SHAPES.length];
/** the classes of `<i>`: theme/roam.css draws it */
export const seatClass = (slot: number) => `seat h${seatHue(slot)} ${seatShape(slot)}`;

/** a design token's colour for the canvases (`--c-cyan` → "56 232 255") */
export const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** the seats' colours for the canvases, in the order of their hues */
export const seatColours = () => Array.from({ length: HUES }, (_, k) => token(`--c-seat-${k}`));

/** how much larger a map's names and marks are than on a screen of 1080 lines: they grow with the page's lettering (base.css) */
export const growth = () => Math.max(1, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);

/** the mark on a canvas, `r` px from its middle to its edge, with a dark rim so that it stands on any street */
export function drawSeat(g: CanvasRenderingContext2D, x: number, y: number, r: number, slot: number, colours: readonly string[], rim: string, alpha = 1) {
  g.beginPath();
  const shape = seatShape(slot);
  if (shape === 'disc') g.arc(x, y, r * 0.92, 0, Math.PI * 2);
  else if (shape === 'lozenge') g.moveTo(x, y - r * 1.15), g.lineTo(x + r * 1.15, y), g.lineTo(x, y + r * 1.15), g.lineTo(x - r * 1.15, y), g.closePath();
  else g.moveTo(x, y - r * 1.15), g.lineTo(x + r * 1.1, y + r * 0.85), g.lineTo(x - r * 1.1, y + r * 0.85), g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = Math.max(2, r * 0.7);
  g.strokeStyle = `rgb(${rim} / ${0.85 * alpha})`;
  g.stroke();
  g.fillStyle = `rgb(${colours[seatHue(slot)]} / ${alpha})`;
  g.fill();
}
