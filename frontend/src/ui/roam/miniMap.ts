import type { CityFiles } from '../../game/city/City';
import { headingUp, toScreen, type MapView } from '../../game/roam/mapView';
import type { RoamHud } from '../../game/roam/roamHud';
import type { RoamTown } from '../../game/roam/RoamTown';
import { TownMap, WayLine } from './mapPaint';
import { drawSeat, seatColours, token } from './marks';
import type { Person } from './people';

/**
 * The small round map by the instruments: the streets round the vehicle, the way it looks up, more of what lies ahead
 * the faster it goes. The streets come from `TownMap`'s pictures (painted once, moved here); on them the way, the
 * stations, the others, and on the rim what is further off (the goal, north).
 */

/** css pixels a metre takes standing still, and at speed */
const NEAR = 0.62, FAR = 0.3;
/** km/h at which the map has gone all the way out */
const FAST = 130;

export class MiniMap {
  private readonly map: TownMap;
  private readonly way = new WayLine();
  private readonly g: CanvasRenderingContext2D;
  private readonly c = { cyan: token('--c-cyan'), text: token('--c-text'), void: token('--c-void'), ink: token('--c-ink'), amber: token('--c-amber'), green: token('--c-green'), magenta: token('--c-magenta'), steel: token('--c-steel') };
  private readonly seats = seatColours();
  private readonly font = getComputedStyle(document.documentElement).getPropertyValue('--font-display');
  private scale = NEAR;
  private last = 0;

  constructor(private readonly canvas: HTMLCanvasElement, files: CityFiles, private readonly town: RoamTown) {
    this.map = TownMap.of(files, town);
    this.g = canvas.getContext('2d')!;
  }

  draw(h: RoamHud, others: readonly Person[], found: ReadonlySet<string>, kmh: number, now: number) {
    const { canvas, g, c } = this, wide = canvas.clientWidth / 240, sharp = Math.min(2, window.devicePixelRatio || 1), size = Math.round(canvas.clientWidth * sharp);
    if (!size) return;
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const dt = Math.min(0.2, (now - this.last) / 1000), battle = !!h.race, want = (NEAR + (FAR - NEAR) * Math.min(1, (kmh / FAST) ** 1.2)) * (battle ? 0.86 : 1) * wide ** 0.5;
    this.last = now;
    this.scale += (want - this.scale) * Math.min(1, dt * 1.6);
    const R = size / 2, own = R * 1.24, v: MapView = { x: h.x, z: h.z, scale: this.scale * sharp, turn: headingUp(h.heading), cx: R, cy: own };
    this.map.draw(g, v, size, size);
    this.map.work();
    // (marks and letters: larger with the map on a very large screen)
    const dpr = sharp * Math.max(1, wide), rim = R - 9 * dpr, at = { x: 0, y: 0 };
    // a place, or where the line from the vehicle to it leaves the map
    const place = (x: number, z: number, r = rim) => {
      toScreen(v, x, z, at);
      const dx = at.x - R, dy = at.y - own, ey = own - R, a = dx * dx + dy * dy;
      if ((at.x - R) ** 2 + (at.y - R) ** 2 <= r * r) return false;
      const b = ey * dy, t = (-b + Math.sqrt(Math.max(0, b * b - a * (ey * ey - r * r)))) / (a || 1);
      at.x = R + dx * t;
      at.y = own + dy * t;
      return true;
    };

    if (h.guide) this.way.draw(g, v, h.guide.line, h.guide.seq, h.guide.s, 4.2 * dpr, battle ? c.magenta : c.cyan, c.void);

    // stations by their mark on Japanese maps, what is to be found as an empty ring
    const seen = R / v.scale + 40;
    for (const f of this.town.finds) {
      if (Math.abs(f.x - h.x) > seen * 2.3 || Math.abs(f.z - h.z) > seen * 2.3 || place(f.x, f.z, rim - 2 * dpr)) continue;
      if (f.kind === 'station') {
        g.fillStyle = `rgb(${c.void} / 0.9)`;
        g.fillRect(at.x - 6.5 * dpr, at.y - 4 * dpr, 13 * dpr, 8 * dpr);
        g.fillStyle = `rgb(${c.text})`;
        g.fillRect(at.x - 5 * dpr, at.y - 2.5 * dpr, 10 * dpr, 5 * dpr);
      } else {
        g.beginPath();
        g.arc(at.x, at.y, 3.4 * dpr, 0, 7);
        g.lineWidth = 3.2 * dpr;
        g.strokeStyle = `rgb(${c.void} / 0.7)`;
        g.stroke();
        g.lineWidth = 1.6 * dpr;
        g.strokeStyle = `rgb(${c.amber} / ${found.has(f.id) ? 0.95 : 0.6})`;
        if (found.has(f.id)) (g.fillStyle = `rgb(${c.amber})`), g.fill();
        g.stroke();
      }
    }

    for (const p of others) {
      const off = place(p.x, p.z);
      // (at the rim only who matters: a rival, or somebody within a short drive)
      if (off && !p.rival && Math.hypot(p.x - h.x, p.z - h.z) > 1200) continue;
      drawSeat(g, at.x, at.y, (off ? 3.6 : 5.4) * dpr, p.slot, this.seats, c.void, off && !p.rival ? 0.75 : p.live ? 1 : 0.5);
    }

    const goal = h.waypoint && !battle ? h.waypoint : battle && h.guide ? { x: h.guide.line[h.guide.line.length - 1][0], z: h.guide.line[h.guide.line.length - 1][1] } : null;
    if (goal) {
      place(goal.x, goal.z);
      this.flag(at.x, at.y, dpr, battle ? c.magenta : c.cyan);
    }

    // north, on the rim
    toScreen(v, h.x, h.z - 1e5, at);
    const nx = at.x - R, ny = at.y - own, nl = Math.hypot(nx, ny), px = R + (nx / nl) * rim, py = R + (ny / nl) * rim;
    g.beginPath();
    g.arc(px, py, 7.5 * dpr, 0, 7);
    g.fillStyle = `rgb(${c.void} / 0.82)`;
    g.fill();
    g.fillStyle = `rgb(${c.text})`;
    g.font = `700 ${10 * dpr}px ${this.font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', px, py + 0.5 * dpr);

    // ourselves
    g.save();
    g.translate(R, own);
    g.beginPath();
    g.moveTo(0, -9.5 * dpr);
    g.lineTo(7 * dpr, 7.5 * dpr);
    g.lineTo(0, 3.6 * dpr);
    g.lineTo(-7 * dpr, 7.5 * dpr);
    g.closePath();
    g.lineJoin = 'round';
    g.lineWidth = 3.4 * dpr;
    g.strokeStyle = `rgb(${c.void} / 0.92)`;
    g.stroke();
    g.fillStyle = `rgb(${c.cyan})`;
    g.fill();
    g.restore();
  }

  private flag(x: number, y: number, k: number, ink: string) {
    const { g, c } = this;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x - 2 * k, y - 5 * k, x - 6.5 * k, y - 7 * k, x - 6.5 * k, y - 11.5 * k);
    g.arc(x, y - 11.5 * k, 6.5 * k, Math.PI, 0);
    g.bezierCurveTo(x + 6.5 * k, y - 7 * k, x + 2 * k, y - 5 * k, x, y);
    g.closePath();
    g.lineWidth = 3 * k;
    g.strokeStyle = `rgb(${c.void} / 0.9)`;
    g.stroke();
    g.fillStyle = `rgb(${ink})`;
    g.fill();
    g.beginPath();
    g.arc(x, y - 11.5 * k, 2.4 * k, 0, 7);
    g.fillStyle = `rgb(${c.void})`;
    g.fill();
  }
}
