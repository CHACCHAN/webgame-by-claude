import { useEffect, useRef, useState } from 'react';
import type { CityFiles } from '../../game/city/City';
import { padInHand } from '../../game/input/pads';
import { bearing, fitBox, toScreen, toWorld, within, zoomAt, type MapView } from '../../game/roam/mapView';
import type { RoamDrive } from '../../game/roam/RoamDrive';
import { RoamTown, type Find } from '../../game/roam/RoamTown';
import { useSettings } from '../../store/settings';
import { gameHolder } from '../GameCanvas';
import { noteInput } from '../inputDevice';
import { sfx } from '../sfx';
import { closePanel } from './link';
import { CLOUD_CREDIT, MAP_CREDIT, MAP_NOTE, TownMap, WayLine } from './mapPaint';
import { drawSeat, growth, seatColours, token } from './marks';
import { people } from './people';
import { metres } from './units';
import { tell } from './view';

/**
 * The whole ward on one sheet, north up. It is moved and zoomed by mouse, fingers, keys and pad; a place, or any point,
 * is made the goal by a click (or by the cross in the middle), and the way there is drawn at once. The streets are
 * `TownMap`'s pictures; names are laid out anew for every view, the important ones first, none over another.
 */

/** css px per metre on a screen of 1080 lines: the whole ward … a street corner */
const OUT = 0.1, IN = 2.2;
/** (on a larger screen the names and marks are larger: the same corner takes as much more of it) */
const limited = (scale: number, u = growth()) => Math.min(IN * u, Math.max(OUT * u, scale));
/** a click takes what is marked within so many css px */
const REACH = 20;
/** fine pointers click a place, or drag the sheet from so many px on */
const DRAG = 5;

interface Pick {
  name: string;
  kind: string;
  x: number;
  z: number;
  find: Find | null;
}
const KIND = { station: '駅', park: '公園', sight: '名所' } as const;

class BigSheet {
  view: MapView;
  /** where the cross of keys and pad is shown */
  cross = false;
  private readonly map: TownMap;
  private readonly way = new WayLine();
  private readonly c = { cyan: token('--c-cyan'), text: token('--c-text'), void: token('--c-void'), amber: token('--c-amber'), magenta: token('--c-magenta'), steel: token('--c-steel'), green: token('--c-green') };
  private readonly seats = seatColours();
  private readonly font: Record<'jp' | 'name' | 'display', string>;
  private readonly rects: number[] = [];
  /** what of the page lies on the sheet (css px: x0, y0, x1, y1 each): no name goes under it */
  covered: number[] = [];
  private readonly quarters: CityFiles['index']['towns'];
  private readonly streets: CityFiles['index']['places'];

  constructor(readonly canvas: HTMLCanvasElement, files: CityFiles, private readonly town: RoamTown, private readonly drive: RoamDrive) {
    this.map = TownMap.of(files, town);
    const style = getComputedStyle(document.documentElement), f = (n: string) => style.getPropertyValue(n);
    this.font = { jp: f('--font-jp'), name: f('--font-name'), display: f('--font-display') };
    // (nameless and outside: left out)
    this.quarters = files.index.towns.filter((t) => t.name && town.ward.inside(t.x, t.z)).sort((a, b) => b.r - a.r);
    this.streets = files.index.places.filter((p) => p.kind === 'street');
    this.view = { x: drive.hud.x, z: drive.hud.z, scale: 0.42 * growth(), turn: 0, cx: canvas.clientWidth / 2, cy: canvas.clientHeight / 2 };
  }

  get box() {
    return this.town.ward.box;
  }
  /** the whole ward */
  whole() {
    this.view = fitBox(this.box, this.canvas.clientWidth, this.canvas.clientHeight, 40);
  }
  pan(dx: number, dy: number) {
    const v = this.view;
    this.view = within({ ...v, x: v.x - dx / v.scale, z: v.z - dy / v.scale }, this.box);
  }
  zoom(px: number, py: number, factor: number) {
    const u = growth();
    this.view = within(zoomAt(this.view, px, py, factor, OUT * u, IN * u), this.box);
  }

  /** what is marked at a point of the sheet (css px), or the point itself */
  at(px: number, py: number): Pick {
    const at = { x: 0, y: 0 };
    let best: Find | null = null, least = REACH * growth();
    for (const f of this.town.finds) {
      toScreen(this.view, f.x, f.z, at);
      const d = Math.hypot(at.x - px, at.y - py) - (f.kind === 'station' ? 4 : 0);
      if (d < least) (least = d), (best = f);
    }
    if (best) return { name: best.name, kind: KIND[best.kind], x: best.x, z: best.z, find: best };
    const p = toWorld(this.view, px, py), on = this.town.net.nearest(p.x, p.z, { max: 60, only: (s) => s.cls !== 0 }), street = on ? this.town.net.name(on.street) : '';
    return { name: street || this.town.ward.town(p.x, p.z) || '地図で選んだ地点', kind: street ? '道' : '地点', ...p, find: null };
  }

  draw(now: number) {
    // (all below is in px of a screen of 1080 lines, `u` css px each; `this.view` is in css px, as the pointer is)
    const { canvas, c, drive } = this, u = growth(), w = canvas.clientWidth / u, h = canvas.clientHeight / u, dpr = Math.min(2, window.devicePixelRatio || 1) * u;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) (canvas.width = Math.round(w * dpr)), (canvas.height = Math.round(h * dpr));
    this.view = { ...this.view, cx: canvas.clientWidth / 2, cy: canvas.clientHeight / 2 };
    const g = canvas.getContext('2d')!, v: MapView = { ...this.view, scale: this.view.scale / u, cx: w / 2, cy: h / 2 }, hud = drive.hud, at = { x: 0, y: 0 };
    this.map.draw(g, { ...v, scale: v.scale * dpr, cx: v.cx * dpr, cy: v.cy * dpr }, canvas.width, canvas.height);
    // (two a frame: one stands still here)
    this.map.work() && this.map.work();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const battle = !!hud.race;
    if (hud.guide) this.way.draw(g, v, hud.guide.line, hud.guide.seq, hud.guide.s, 4.5, battle ? c.magenta : c.cyan, c.void);

    this.rects.length = 0;
    this.rects.push(...this.covered.map((x) => x / u));
    const seen = (x: number, z: number, pad = 60) => (toScreen(v, x, z, at), at.x > -pad && at.x < w + pad && at.y > -pad && at.y < h + pad);
    /** a name, if its place is free */
    const label = (s: string, x: number, y: number, size: number, font: string, ink: string, { weight = 500, align = 'center' as CanvasTextAlign, space = 0, force = false } = {}) => {
      g.font = `${weight} ${size}px ${font}`;
      g.letterSpacing = `${space}px`;
      const tw = g.measureText(s).width, x0 = align === 'center' ? x - tw / 2 : x, r = this.rects;
      if (!force) for (let k = 0; k < r.length; k += 4) if (x0 - 5 < r[k + 2] && x0 + tw + 5 > r[k] && y - size * 0.62 < r[k + 3] && y + size * 0.62 > r[k + 1]) return false;
      r.push(x0 - 3, y - size * 0.6, x0 + tw + 3, y + size * 0.6);
      g.textAlign = align;
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 3.4;
      g.strokeStyle = `rgb(${c.void} / 0.88)`;
      g.strokeText(s, x, y);
      g.fillStyle = ink;
      g.fillText(s, x, y);
      return true;
    };
    const keep = (x: number, y: number, r: number) => this.rects.push(x - r, y - r, x + r, y + r);

    // ourselves and the others first: nothing may lie on them
    const others = people(), found = drive.memory.found;
    for (const p of others) if (seen(p.x, p.z)) keep(at.x, at.y, 8);
    if (seen(hud.x, hud.z)) keep(at.x, at.y, 13);
    if (hud.waypoint && seen(hud.waypoint.x, hud.waypoint.z)) keep(at.x, at.y - 12, 11);
    for (const p of others) if (seen(p.x, p.z)) label(p.name, at.x + 13, at.y, 13, this.font.jp, `rgb(${this.seats[p.slot % this.seats.length]})`, { weight: 700, align: 'left', force: true });

    const big = Math.min(1.25, Math.max(0.86, 0.9 + v.scale * 0.35));
    for (const f of this.town.finds) if (f.kind === 'station' && seen(f.x, f.z)) {
      g.fillStyle = `rgb(${c.void} / 0.9)`;
      g.fillRect(at.x - 8, at.y - 5, 16, 10);
      g.fillStyle = `rgb(${found.has(f.id) ? c.amber : c.text})`;
      g.fillRect(at.x - 6.5, at.y - 3.5, 13, 7);
      this.rects.push(at.x - 8, at.y - 5, at.x + 8, at.y + 5);
    }
    for (const f of this.town.finds) if (f.kind !== 'station' && seen(f.x, f.z)) {
      if (v.scale < 0.17 && f.kind === 'sight') continue;
      g.beginPath();
      g.arc(at.x, at.y, 4, 0, 7);
      g.lineWidth = 4;
      g.strokeStyle = `rgb(${c.void} / 0.75)`;
      g.stroke();
      g.lineWidth = 1.8;
      g.strokeStyle = `rgb(${c.amber} / ${found.has(f.id) ? 1 : 0.75})`;
      if (found.has(f.id)) (g.fillStyle = `rgb(${c.amber})`), g.fill();
      g.stroke();
      keep(at.x, at.y, 5);
    }
    for (const f of this.town.finds) if (f.kind === 'station' && seen(f.x, f.z)) {
      // (under the mark, or over it, or beside it: a station's name is what one looks for)
      const { x, y } = at, size = 13 * big, ink = `rgb(${c.text})`, d = 6 + 9 * big, side = { weight: 700, align: 'left' as const };
      label(f.name, x, y + d, size, this.font.jp, ink, { weight: 700 }) || label(f.name, x, y - d, size, this.font.jp, ink, { weight: 700 }) || label(f.name, x + 13, y, size, this.font.jp, ink, side);
    }
    if (v.scale > 0.24) {
      // (the larger quarters first; their names in the face of place names)
      const size = 15 * big, ink = `rgb(${c.text} / 0.72)`;
      for (const t of this.quarters) if (seen(t.x, t.z, 0) && t.r * v.scale > 26) label(t.name, at.x, at.y, size, this.font.name, ink, { weight: 700, space: 2 });
    }
    if (v.scale > 0.2) for (const p of this.streets) if (seen(p.x, p.z, 0)) label(p.name, at.x, at.y, 12, this.font.jp, `rgb(${c.cyan} / 0.9)`, { weight: 500 });
    if (v.scale > 0.36) for (const f of this.town.finds) if (f.kind !== 'station' && seen(f.x, f.z)) label(f.name, at.x, at.y + 14, 12, this.font.jp, `rgb(${c.amber} / ${found.has(f.id) ? 1 : 0.8})`);
    g.letterSpacing = '0px';

    for (const p of others) if (seen(p.x, p.z)) drawSeat(g, at.x, at.y, 6.5, p.slot, this.seats, c.void, p.live ? 1 : 0.55);
    if (hud.waypoint && !battle && seen(hud.waypoint.x, hud.waypoint.z)) pin(g, at.x, at.y, `rgb(${c.cyan})`, `rgb(${c.void} / 0.9)`);
    if (battle && hud.guide) {
      const end = hud.guide.line[hud.guide.line.length - 1];
      if (end && seen(end[0], end[1])) pin(g, at.x, at.y, `rgb(${c.magenta})`, `rgb(${c.void} / 0.9)`);
    }
    if (seen(hud.x, hud.z)) {
      const beat = (now % 1800) / 1800;
      g.beginPath();
      g.arc(at.x, at.y, 11 + 16 * beat, 0, 7);
      g.lineWidth = 2;
      g.strokeStyle = `rgb(${c.cyan} / ${0.65 * (1 - beat)})`;
      g.stroke();
      g.save();
      g.translate(at.x, at.y);
      g.rotate(bearing(v, hud.heading));
      g.beginPath();
      g.moveTo(0, -12), g.lineTo(9, 9), g.lineTo(0, 4.5), g.lineTo(-9, 9), g.closePath();
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = `rgb(${c.void} / 0.95)`;
      g.stroke();
      g.fillStyle = `rgb(${c.cyan})`;
      g.fill();
      g.restore();
    }
    if (this.cross) {
      const x = w / 2, y = h / 2;
      g.lineWidth = 2;
      for (const [ink, d] of [[`rgb(${c.void} / 0.8)`, 4], [`rgb(${c.cyan})`, 2]] as const) {
        g.strokeStyle = ink;
        g.lineWidth = d;
        g.beginPath();
        for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.moveTo(x + sx * 7, y + sy * 7), g.lineTo(x + sx * 20, y + sy * 20);
        g.stroke();
      }
    }
    // the scale of the sheet
    const long = [50, 100, 200, 500, 1000, 2000].find((m) => m * v.scale > 70) ?? 2000;
    return { bar: long * this.view.scale, long };
  }

}

function pin(g: CanvasRenderingContext2D, x: number, y: number, ink: string, rim: string) {
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(x - 3, y - 8, x - 9, y - 10, x - 9, y - 17);
  g.arc(x, y - 17, 9, Math.PI, 0);
  g.bezierCurveTo(x + 9, y - 10, x + 3, y - 8, x, y);
  g.closePath();
  g.lineWidth = 4;
  g.strokeStyle = rim;
  g.stroke();
  g.fillStyle = ink;
  g.fill();
  g.beginPath();
  g.arc(x, y - 17, 3.4, 0, 7);
  g.fillStyle = rim;
  g.fill();
}

/** what a tap on a zoom key does, before holding it goes on */
const TAP = 1.3, HOLD = 220;

export function BigMap({ touch }: { touch: boolean }) {
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), sheet = useRef<BigSheet | null>(null), bar = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<Pick | null>(null);
  const [toGo, setToGo] = useState<number | null>(null);
  const drive = gameHolder.game?.roam ?? null;
  const battle = !!drive?.battle, motion = useSettings((s) => s.uiMotion !== false);
  const pick = useRef<(px: number, py: number) => void>(() => undefined);
  pick.current = (px, py) => {
    const s = sheet.current;
    if (!s || !drive) return;
    if (drive.battle) return sfx.deny();
    const p = s.at(px, py);
    sfx.confirm();
    setPicked(p);
    drive.setWaypoint({ x: p.x, z: p.z, name: p.name });
  };
  const clear = () => {
    if (!drive?.hud.waypoint) return;
    sfx.back();
    drive.setWaypoint(null);
    setPicked(null);
  };
  const clearRef = useRef(clear);
  clearRef.current = clear;

  useEffect(() => {
    const el = canvas.current, game = gameHolder.game, city = game?.city;
    if (!el || !game || !city || !drive) return;
    const town = RoamTown.of(city.files), s = (sheet.current = new BigSheet(el, city.files, town, drive));
    // (key → since when; one let go of before a frame has seen it still counts for that frame)
    const held = new Map<string, number>(), tapped = new Set<string>();
    let raf = 0, look = 0, last = performance.now(), lastBar = 0, aim = s.view.scale, was: boolean[] | null = null, told = -1;
    const go = drive.hud.waypoint, known = go && town.finds.find((f) => Math.hypot(f.x - go.x, f.z - go.z) < 1);
    if (go) setPicked({ ...go, kind: known ? KIND[known.kind] : '地点', find: known ?? null });
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000), w = el.clientWidth, h = el.clientHeight;
      last = now;
      if (now > look) {
        look = now + 250;
        const o = el.getBoundingClientRect();
        s.covered = [...(root.current?.querySelectorAll('[data-over]') ?? [])].flatMap((x) => {
          const r = x.getBoundingClientRect();
          return [r.left - o.left - 4, r.top - o.top - 4, r.right - o.left + 4, r.bottom - o.top + 4];
        });
      }
      // keys and pad move the sheet under the cross
      let dx = 0, dy = 0, dz = 0;
      const down1 = (...keys: string[]) => (keys.some((k) => held.has(k) || tapped.has(k)) ? 1 : 0), long = (...keys: string[]) => (keys.some((k) => now - (held.get(k) ?? now) > HOLD) ? 1 : 0);
      dx += down1('ArrowLeft', 'KeyA') - down1('ArrowRight', 'KeyD');
      dy += down1('ArrowUp', 'KeyW') - down1('ArrowDown', 'KeyS');
      dz += long('KeyE', 'Equal', 'NumpadAdd') - long('KeyQ', 'Minus', 'NumpadSubtract');
      tapped.clear();
      const pad = padInHand();
      if (pad) {
        const dead = (a = 0) => (Math.abs(a) < 0.16 ? 0 : a);
        const b = (n: number) => !!pad.buttons[n]?.pressed, v = (n: number) => pad.buttons[n]?.value ?? 0;
        dx -= dead(pad.axes[0]) + dead(pad.axes[2]) - (b(14) ? 1 : 0) + (b(15) ? 1 : 0);
        dy -= dead(pad.axes[1]) + dead(pad.axes[3]) - (b(12) ? 1 : 0) + (b(13) ? 1 : 0);
        dz += v(7) - v(6) + (b(5) ? 1 : 0) - (b(4) ? 1 : 0);
        const on = [b(0), b(1), b(2), b(9), b(3)];
        if (was) {
          if ((on[0] && !was[0]) || dx || dy || dz) noteInput('pad'), (s.cross = true);
          if (on[0] && !was[0]) pick.current(w / 2, h / 2);
          if ((on[1] && !was[1]) || (on[3] && !was[3])) sfx.back(), closePanel();
          if (on[2] && !was[2]) clearRef.current();
          if (on[4] && !was[4]) centre();
        }
        was = on;
      }
      if (dx || dy) s.pan(dx * 760 * dt, dy * 760 * dt);
      if (dz) (aim = limited(s.view.scale)), s.zoom(w / 2, h / 2, Math.exp(dz * 1.7 * dt)), (aim = s.view.scale);
      else if (Math.abs(aim / s.view.scale - 1) > 0.004) s.zoom(mouse.x, mouse.y, motion ? Math.exp(Math.log(aim / s.view.scale) * Math.min(1, dt * 13)) : aim / s.view.scale);
      const size = s.draw(now);
      if (size && bar.current && size.bar !== lastBar) {
        lastBar = size.bar;
        bar.current.style.width = `${size.bar.toFixed(1)}px`;
        bar.current.textContent = size.long >= 1000 ? `${size.long / 1000} km` : `${size.long} m`;
      }
      const g = drive.hud.guide, m = g && drive.hud.waypoint ? Math.round(g.toGo / 50) : -1;
      if (m !== told) (told = m), setToGo(m < 0 ? null : g!.toGo);
    };
    const mouse = { x: 0, y: 0 };
    const centre = () => (s.view = { ...s.view, x: drive.hud.x, z: drive.hud.z });
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      noteInput('key');
      if (e.type === 'keyup') return void held.delete(e.code);
      if (e.repeat) return void (/^(Arrow|Space)/.test(e.code) && e.preventDefault());
      if (e.code === 'Escape' || e.code === 'KeyM' || e.code === 'Backspace') return sfx.back(), closePanel();
      if (e.code === 'Enter' || e.code === 'Space') return e.preventDefault(), (s.cross = true), pick.current(el.clientWidth / 2, el.clientHeight / 2);
      if (e.code === 'KeyX' || e.code === 'Delete') return clearRef.current();
      if (e.code === 'KeyC') return centre();
      if (/^(Arrow|Key[WASDQE]|Equal|Minus|Numpad(Add|Subtract))/.test(e.code)) {
        if (e.code.startsWith('Arrow')) e.preventDefault();
        s.cross = true;
        held.set(e.code, performance.now());
        tapped.add(e.code);
        const way = /^(KeyE|Equal|NumpadAdd)$/.test(e.code) ? TAP : /^(KeyQ|Minus|NumpadSubtract)$/.test(e.code) ? 1 / TAP : 0;
        if (way) (mouse.x = el.clientWidth / 2), (mouse.y = el.clientHeight / 2), (aim = limited(aim * way));
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      mouse.x = e.offsetX;
      mouse.y = e.offsetY;
      s.cross = false;
      aim = limited(aim * Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0022));
    };
    // one finger or the mouse moves it, two zoom
    const down = new Map<number, { x: number; y: number }>();
    let moved = 0;
    const onDown = (e: PointerEvent) => {
      if (e.button) return;
      el.setPointerCapture(e.pointerId);
      if (!down.size) moved = 0;
      down.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      s.cross = false;
    };
    const onMove = (e: PointerEvent) => {
      const p = down.get(e.pointerId);
      if (!p) return;
      const [a, b] = [...down.values()], d0 = b && Math.hypot(a.x - b.x, a.y - b.y);
      const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
      moved += Math.hypot(dx, dy);
      p.x = e.offsetX;
      p.y = e.offsetY;
      if (moved < DRAG && !b) return;
      s.pan(dx / down.size, dy / down.size);
      if (b && d0) s.zoom((a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(a.x - b.x, a.y - b.y) / d0), (aim = s.view.scale), (moved = 99);
    };
    const onUp = (e: PointerEvent) => {
      if (!down.delete(e.pointerId) || down.size || moved >= DRAG || e.type === 'pointercancel') return;
      pick.current(e.offsetX, e.offsetY);
    };
    const buttons = (e: Event) => {
      const what = (e as CustomEvent<string>).detail;
      mouse.x = el.clientWidth / 2;
      mouse.y = el.clientHeight / 2;
      if (what === 'in' || what === 'out') aim = limited(aim * (what === 'in' ? 1.6 : 1 / 1.6));
      if (what === 'me') centre();
      if (what === 'all') s.whole(), (aim = s.view.scale);
    };
    raf = requestAnimationFrame(loop);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('sheet', buttons);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('sheet', buttons);
      sheet.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!drive) return null;
  const say = (what: string) => (sfx.tab(), canvas.current?.dispatchEvent(new CustomEvent('sheet', { detail: what })));
  const finds = drive.town.finds, has = drive.memory.found, count = (k: Find['kind']) => `${finds.filter((f) => f.kind === k && has.has(f.id)).length}/${finds.filter((f) => f.kind === k).length}`;
  const warp = () => {
    if (!picked) return;
    sfx.confirm();
    drive.setWaypoint(null);
    closePanel();
    void drive.warp(picked.x, picked.z).then((there) => there || tell('alert', '街のデータが届かないため、移動できませんでした'));
  };
  return (
    <div ref={root} className="screen roam-map" data-wipe="none">
      <canvas ref={canvas} />
      <div className="bm-head" data-over>
        <b>新宿区</b>
        <span>発見 <em>{finds.filter((f) => has.has(f.id)).length}</em> / {finds.length}</span>
        <small>駅 {count('station')}　公園 {count('park')}　名所 {count('sight')}</small>
      </div>
      <div className="bm-tools" data-over>
        <button type="button" className="mini" onClick={() => say('in')} aria-label="拡大">＋</button>
        <button type="button" className="mini" onClick={() => say('out')} aria-label="縮小">−</button>
        <button type="button" className="mini" onClick={() => say('me')}>現在地</button>
        <button type="button" className="mini" onClick={() => say('all')}>全体</button>
        <button type="button" className="mini" onClick={() => (sfx.back(), closePanel())}>閉じる</button>
      </div>
      {/* (over the foot, however many lines its sources take) */}
      <div className="bm-low">
        {picked && !battle ? (
          <div className="bm-card cut" data-over>
            <small>{picked.kind}{picked.find ? (has.has(picked.find.id) ? '・発見済み' : '・未発見') : ''}</small>
            <b>{picked.name}</b>
            <span>{toGo === null ? '道を探しています' : `目的地まで ${metres(toGo)}`}</span>
            <div>
              {picked.find?.kind === 'station' && <button type="button" className="mini" onClick={warp}>ここへ移動</button>}
              <button type="button" className="mini ghost" onClick={clear}>目的地を消す</button>
            </div>
          </div>
        ) : (
          <p className="bm-tip" data-over>{battle ? '対戦中は目的地を変えられません' : <>{touch ? '地図をタップすると' : <><span className="k-key">場所をクリックすると</span><span className="k-pad">場所に合わせて A を押すと</span></>}、そこまでの道を案内します</>}</p>
        )}
        <div className="bm-foot" data-over>
          <div className="bm-scale" ref={bar} />
          <p className="map-credit">{MAP_NOTE}<br />{MAP_CREDIT}<br />{CLOUD_CREDIT}</p>
          <div className="bm-keys">
            <span><kbd className="k-key">↑↓←→</kbd><kbd className="k-pad pad wide">左スティック</kbd>動かす</span>
            <span><kbd className="k-key">Q E</kbd><kbd className="k-pad pad wide">LT RT</kbd>縮尺</span>
            <span><kbd className="k-key">Enter</kbd><kbd className="k-pad pad">A</kbd>目的地にする</span>
            <span><kbd className="k-key">X</kbd><kbd className="k-pad pad">X</kbd>消す</span>
            <span><kbd className="k-key">Esc</kbd><kbd className="k-pad pad">B</kbd>戻る</span>
          </div>
        </div>
      </div>
    </div>
  );
}
