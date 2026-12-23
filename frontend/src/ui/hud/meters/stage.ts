/**
 * A board's turning parts, on a canvas.
 *
 * Everything a cluster shows is SVG, painted once. But a needle turned by CSS costs the main thread more than all the
 * rest of a cluster: Chrome takes a changed rotation for a change of the page's layers and sorts every one of them
 * again in that frame (`will-change` does not help; a shift or a change of size is cheap). Seven turning parts took
 * 0.5 ms a frame, pictures of them on one canvas 0.08 ms (measured on the development machine, 12-24).
 *
 * So a board comes up as plain SVG, and a moment later a picture is made of each part that moves, once, and the part
 * itself is hidden; from then on the transform that would have moved the part moves its picture. What lies over a
 * moving part goes on lying over it: still drawings and lamps without lettering become pictures on the same canvas,
 * anything else (a figure in the middle of a dial) ends that canvas, which stands in the page just before it.
 * A drawing need not know: every `Moving` is taken, and the `Glow`s that follow (not one with lettering in it, or one
 * that is carried by another). If the pictures cannot be made the parts simply stay what they are.
 */

type Mat = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
type Rect = readonly [x0: number, y0: number, x1: number, y1: number];
/** where a part's paint may be: anywhere in a disc it turns in, or in the boxes of its shapes */
type Area = { disc: readonly [x: number, y: number, r: number] } | { rects: Rect[] };
type Part = HTMLElement | SVGSVGElement;

interface Planned {
  el: Part;
  /** (none: it may go anywhere on the board) */
  area?: Area;
  /** its paint's box at rest (page pixels), its own box, the point it turns about */
  ink: Rect;
  own: Rect;
  pivot: readonly [number, number];
  /** its drawing's units on the page: x = u.a · units + u.e, y = u.d · units + u.f */
  u: { a: number; d: number; e: number; f: number };
}
/** one canvas to be: in `parent`, before `before` (or last in it) */
interface Group {
  parts: Planned[];
  parent: Element;
  before: Element | null;
}
interface Sprite {
  el: Part;
  sheet: Sheet;
  pic: ImageBitmap | HTMLCanvasElement;
  /** the picture's box, its part's size and the pivot, in the canvas' pixels */
  x: number;
  y: number;
  w: number;
  h: number;
  own: readonly [w: number, h: number];
  pivot: readonly [number, number];
  /** the part's transform as it was last written, and what the canvas makes of it */
  t: string;
  m: Mat | null;
  alpha: number;
}
interface Sheet {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  sprites: Sprite[];
  dirty: boolean;
}

const sprites = new WeakMap<Element, Sprite>();

/** Gives a part its transform: on the canvas if it is there, else on the page. */
export function turn(el: HTMLElement, t: string) {
  const s = sprites.get(el);
  if (!s) return void (el.style.transform = t);
  s.t = t;
  s.m = matrix(t, s.own, s.pivot);
  s.sheet.dirty = true;
}

/** Shows a part as far as `v` says (0…1). */
export function shine(el: HTMLElement, v: number) {
  const s = sprites.get(el);
  if (!s) return void (el.style.opacity = String(v));
  s.alpha = v;
  s.sheet.dirty = true;
}

/**
 * A CSS transform (`rotate`, `scale…`, `skewX`, `translate…` in percent) as a canvas has it, about the pivot.
 * `own`: the size percentages are of.
 */
export function matrix(t: string, own: readonly [number, number], [px, py]: readonly [number, number]): Mat {
  // (a needle's, which is nearly every one)
  if (t.startsWith('rotate(') && t.indexOf(')') === t.length - 1) {
    const r = (parseFloat(t.slice(7)) * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
    return [cos, sin, -sin, cos, px - cos * px + sin * py, py - sin * px - cos * py];
  }
  let [a, b, c, d, e, f] = [1, 0, 0, 1, 0, 0];
  for (const [, name, args] of t.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = args.split(',').map(parseFloat);
    let n: Mat;
    if (name === 'rotate') {
      const r = (v[0] * Math.PI) / 180;
      n = [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
    } else if (name === 'skewX') n = [1, 0, Math.tan((v[0] * Math.PI) / 180), 1, 0, 0];
    else if (name === 'scale') n = [v[0], 0, 0, v[1] ?? v[0], 0, 0];
    else if (name === 'scaleX') n = [v[0], 0, 0, 1, 0, 0];
    else if (name === 'scaleY') n = [1, 0, 0, v[0], 0, 0];
    else if (name === 'translate') n = [1, 0, 0, 1, (v[0] / 100) * own[0], ((v[1] ?? 0) / 100) * own[1]];
    else if (name === 'translateX') n = [1, 0, 0, 1, (v[0] / 100) * own[0], 0];
    else if (name === 'translateY') n = [1, 0, 0, 1, 0, (v[0] / 100) * own[1]];
    else throw new Error(`no such transform on a canvas: ${name}`);
    [a, b, c, d, e, f] = [a * n[0] + c * n[1], b * n[0] + d * n[1], a * n[2] + c * n[3], b * n[2] + d * n[3], a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f];
  }
  return [a, b, c, d, px - a * px - c * py + e, py - b * px - d * py + f];
}

// ------------------------------------------------------------------------------------------------ what goes where

const SHAPES = 'path,circle,ellipse,rect,line,polygon,polyline';
const rect = (e: Element): Rect => {
  const r = e.getBoundingClientRect();
  return [r.left, r.top, r.right, r.bottom];
};
/** the boxes of what a part draws, its lines' width with them (`round`: a disc's) */
const shapes = (e: Element) =>
  [...e.querySelectorAll<SVGGraphicsElement>(SHAPES)].flatMap((s) => {
    if (s.closest('defs')) return [];
    const { stroke, strokeWidth, strokeLinejoin } = getComputedStyle(s), m = s.getScreenCTM(), r = rect(s);
    // (a mitred corner reaches further out than half the line's width)
    const o = stroke === 'none' || !m ? 0 : parseFloat(strokeWidth) * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * (strokeLinejoin === 'miter' && s.tagName !== 'circle' ? 0.8 : 0.5);
    return [{ box: [r[0] - o, r[1] - o, r[2] + o, r[3] + o] as Rect, round: /circle|ellipse/.test(s.tagName) }];
  });
const has = (e: Element, ...names: string[]) => names.some((n) => e.classList.contains(n));
const lettered = (e: Element) => !!e.querySelector('text');
/** a part that is only drawn: nothing in it changes but how much of it shows */
const still = (e: Element) => (has(e, 'mt-face') || has(e, 'mt-layer')) && !has(e, 'mt-moving', 'mt-window', 'mt-figure', 'mt-live') && !lettered(e);

const meets = (r: Rect, a?: Area) =>
  !a ? true : 'disc' in a
    ? Math.hypot(Math.max(r[0] - a.disc[0], 0, a.disc[0] - r[2]), Math.max(r[1] - a.disc[1], 0, a.disc[1] - r[3])) < a.disc[2]
    : a.rects.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);

/** The disc a part's paint sweeps when it is turned about its pivot. */
function sweep(el: Element, [px, py]: readonly [number, number]) {
  let r = 0;
  for (const { box: q, round } of shapes(el))
    r = Math.max(
      r,
      round
        ? Math.hypot((q[0] + q[2]) / 2 - px, (q[1] + q[3]) / 2 - py) + Math.max(q[2] - q[0], q[3] - q[1]) / 2
        : Math.hypot(Math.max(px - q[0], q[2] - px), Math.max(py - q[1], q[3] - py)),
    );
  return r;
}

/** `how`: it turns about its pivot, it goes where it likes, or it stays where it is */
function planned(el: Part, how: 'turns' | 'goes' | 'stays'): Planned | null {
  const svg = el instanceof SVGSVGElement ? el : el.querySelector('svg');
  const u = svg?.getScreenCTM(), own = rect(el), rects = shapes(el).map((s) => s.box).filter((r) => r[2] > r[0] || r[3] > r[1]);
  if (!u || !rects.length) return null;
  const ink = rects.reduce((a, r) => [Math.min(a[0], r[0]), Math.min(a[1], r[1]), Math.max(a[2], r[2]), Math.max(a[3], r[3])] as const);
  const [ox, oy] = how === 'stays' ? [0, 0] : getComputedStyle(el).transformOrigin.split(' ').map(parseFloat);
  const pivot = [own[0] + ox, own[1] + oy] as const;
  return {
    el, own, pivot, u: { a: u.a, d: u.d, e: u.e, f: u.f },
    // (a plain layer shows nothing outside its box)
    ink: has(el, 'mt-face', 'mt-moving', 'mt-glow') ? ink : [Math.max(ink[0], own[0]), Math.max(ink[1], own[1]), Math.min(ink[2], own[2]), Math.min(ink[3], own[3])],
    area: how === 'turns' ? { disc: [...pivot, sweep(el, pivot)] } : how === 'stays' ? { rects } : undefined,
  };
}

/** The canvases for what stands in `scope` (a board, or a region that cuts off what reaches out of it). */
function groups(scope: Element, transformOf: (el: Element) => string): Group[] {
  const out: Group[] = [], inner: Element[] = [];
  // the parts in the order they are painted; a plain region is only a place
  const list = (e: Element): Element[] =>
    [...e.children].flatMap((k) => {
      if (k instanceof HTMLCanvasElement) return [];
      if (!has(k, 'mt-region') || has(k, 'mt-moving')) return [k];
      if (!has(k, 'mt-cut', 'mt-clip', 'mt-window')) return list(k);
      inner.push(k);
      return [k];
    });
  let now: Group | null = null;
  for (const el of list(scope) as Part[]) {
    if (has(el, 'mt-layer') && has(el, 'mt-moving') && !lettered(el)) {
      const p = planned(el, /^(rotate|skewX)\([^)]*\)( scaleY\([^)]*\))?$/.test(transformOf(el)) ? 'turns' : 'goes');
      if (p) (now ??= { parts: [], parent: scope, before: null }).parts.push(p);
      continue;
    }
    if (!now) continue;
    const rects = has(el, 'mt-face', 'mt-layer') && !has(el, 'mt-window') ? [...shapes(el).map((s) => s.box), ...[...el.querySelectorAll('text')].map(rect)] : [rect(el)];
    // (a lamp is on or off for a long while; what glows with a pedal changes with it)
    const live = has(el, 'mt-glow') && !has(el, 'mt-lamp');
    if (!(live && still(el)) && !rects.some((r) => now!.parts.some((p) => meets(r, p.area)))) continue;
    const p = still(el) ? planned(el, 'stays') : null;
    if (p) now.parts.push(p);
    else {
      out.push({ ...now, parent: el.parentElement!, before: el });
      now = null;
    }
  }
  if (now) out.push(now);
  return [...out, ...inner.flatMap((r) => groups(r, transformOf))];
}

// ------------------------------------------------------------------------------------------------ pictures

/**
 * A picture of a part's drawing: `box` in the screen's own pixels (whole ones), `k` picture pixels to each. The drawing
 * leaves the page for it, so it takes along what it had from there: its colours, and the gradients of its neighbours.
 */
async function picture({ el, u }: Planned, box: Rect, dpr: number, k: number) {
  const svg = (el instanceof SVGSVGElement ? el : el.querySelector('svg')!).cloneNode(true) as SVGSVGElement;
  const w = (box[2] - box[0]) * k, h = (box[3] - box[1]) * k;
  svg.setAttribute('viewBox', [(box[0] / dpr - u.e) / u.a, (box[1] / dpr - u.f) / u.d, (box[2] - box[0]) / dpr / u.a, (box[3] - box[1]) / dpr / u.d].join(' '));
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('preserveAspectRatio', 'none');
  for (const [, id] of new XMLSerializer().serializeToString(svg).matchAll(/url\((?:&quot;|["'])?#([^)"'&]+)/g))
    if (!svg.querySelector(`#${CSS.escape(id)}`)) svg.append(document.getElementById(id)?.cloneNode(true) ?? '');
  const look = getComputedStyle(el);
  for (const name of new Set(svg.outerHTML.match(/--[\w-]+(?=\))/g))) svg.style.setProperty(name, look.getPropertyValue(name));
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
  return createImageBitmap(canvas).catch(() => canvas);
}

// ------------------------------------------------------------------------------------------------ the stage

/** how long a new board stays plain SVG (ms): its instruments power on meanwhile */
const FIRST = 1500;

export class Stage {
  private sheets: Sheet[] = [];
  private turnNo = 0;
  private timer = 0;
  private dpr = 0;
  /** (until the first pictures are asked for nothing asks for others) */
  private begun = false;
  private readonly onResize = () => this.begun && this.again(200);
  private readonly fit = new ResizeObserver(this.onResize);

  constructor(private readonly board: HTMLElement) {
    this.fit.observe(board);
    window.addEventListener('resize', this.onResize);
    this.again(FIRST);
  }

  /** The pictures anew, in a moment: the board has another size, or its lighting has changed. */
  again(delay = 0) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.make().catch(() => {}), delay);
  }

  /** (nothing is made ahead of time: the lighting usually comes on as the board does) */
  relight() {
    if (this.begun) this.again();
  }

  private async make() {
    this.begun = true;
    const no = ++this.turnNo, dpr = window.devicePixelRatio;
    // (more than the screen's pixels where they are few: a turned picture stays sharp)
    const k = dpr < 2 ? 2 : 1;
    const plan = this.plan();
    if (!plan.length) return;
    const made = await Promise.all(
      plan.map(async (group) => {
        const boxes = group.parts.map(({ ink }) => [Math.floor(ink[0] * dpr) - 2, Math.floor(ink[1] * dpr) - 2, Math.ceil(ink[2] * dpr) + 2, Math.ceil(ink[3] * dpr) + 2] as const);
        const pics = await Promise.all(group.parts.map((p, i) => picture(p, boxes[i], dpr, k)));
        return { group, boxes, pics };
      }),
    );
    if (no !== this.turnNo) return;
    this.clear();
    this.dpr = dpr;
    const board = this.board.getBoundingClientRect();
    for (const { group, boxes, pics } of made) {
      // the canvas covers whatever its parts can reach, on the screen's own pixels
      const at = group.parent.getBoundingClientRect(), all = [board.left * dpr, board.top * dpr, board.right * dpr, board.bottom * dpr] as const;
      const reach = group.parts.map(({ area: a }, i): Rect => (!a ? all : 'disc' in a ? [(a.disc[0] - a.disc[2]) * dpr - 2, (a.disc[1] - a.disc[2]) * dpr - 2, (a.disc[0] + a.disc[2]) * dpr + 2, (a.disc[1] + a.disc[2]) * dpr + 2] : boxes[i]));
      const x0 = Math.floor(Math.min(...reach.map((r) => r[0]))), y0 = Math.floor(Math.min(...reach.map((r) => r[1])));
      const canvas = document.createElement('canvas');
      canvas.className = 'mt-stage';
      canvas.width = Math.ceil(Math.max(...reach.map((r) => r[2]))) - x0;
      canvas.height = Math.ceil(Math.max(...reach.map((r) => r[3]))) - y0;
      Object.assign(canvas.style, { left: `${x0 / dpr - at.left}px`, top: `${y0 / dpr - at.top}px`, width: `${canvas.width / dpr}px`, height: `${canvas.height / dpr}px` });
      const sheet: Sheet = { canvas, g: canvas.getContext('2d')!, sprites: [], dirty: true };
      // (a canvas whose graphics memory was lost comes back empty)
      canvas.addEventListener('contextrestored', () => (sheet.dirty = true));
      group.parts.forEach(({ el, own, pivot }, i) => {
        const b = boxes[i], t = el.style.transform;
        const s: Sprite = {
          el, sheet, pic: pics[i], x: b[0] - x0, y: b[1] - y0, w: b[2] - b[0], h: b[3] - b[1],
          own: [(own[2] - own[0]) * dpr, (own[3] - own[1]) * dpr], pivot: [pivot[0] * dpr - x0, pivot[1] * dpr - y0],
          t, m: null, alpha: has(el, 'mt-glow') ? Number(el.style.opacity || 1) : 1,
        };
        if (t) s.m = matrix(t, s.own, s.pivot);
        sheet.sprites.push(s);
        sprites.set(el, s);
        el.style.visibility = 'hidden';
      });
      group.parent.insertBefore(canvas, group.before);
      this.sheets.push(sheet);
    }
    this.draw();
  }

  /** (measured with nothing turned) */
  private plan() {
    const moving = [...this.board.querySelectorAll<HTMLElement>('.mt-moving')], were = moving.map((e) => e.style.transform);
    moving.forEach((e) => (e.style.transform = 'none'));
    try {
      const t = new Map(moving.map((e, i) => [e as Element, sprites.get(e)?.t ?? were[i]]));
      return this.board.getBoundingClientRect().width ? groups(this.board, (e) => t.get(e) ?? '') : [];
    } finally {
      moving.forEach((e, i) => (e.style.transform = were[i]));
    }
  }

  /** Puts the canvases in order again where a part has moved; called at the end of the instruments' frame. */
  draw() {
    if (this.dpr && this.dpr !== window.devicePixelRatio) {
      this.dpr = window.devicePixelRatio;
      this.again(200);
    }
    for (const sheet of this.sheets) {
      if (!sheet.dirty) continue;
      sheet.dirty = false;
      const { g, canvas } = sheet;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      for (const { pic, x, y, w, h, m, alpha } of sheet.sprites) {
        if (!alpha) continue;
        g.globalAlpha = alpha;
        if (m) g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
        else g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(pic, x, y, w, h);
      }
    }
  }

  /** The parts themselves again. */
  private clear() {
    for (const { canvas, sprites: all } of this.sheets) {
      for (const { el, pic, t, alpha } of all) {
        sprites.delete(el);
        el.style.visibility = '';
        if (t) el.style.transform = t;
        if (has(el, 'mt-glow')) el.style.opacity = String(alpha);
        if ('close' in pic) pic.close();
      }
      canvas.remove();
    }
    this.sheets = [];
  }

  dispose() {
    this.turnNo++;
    clearTimeout(this.timer);
    this.fit.disconnect();
    window.removeEventListener('resize', this.onResize);
    this.clear();
  }
}
