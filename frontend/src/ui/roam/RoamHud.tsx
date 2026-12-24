import { useEffect, useRef } from 'react';
import { type CarId } from '../../game/vehicle/carSpecs';
import type { RoamHud as Numbers, RoamRace, RoamTag } from '../../game/roam/roamHud';
import { RoamTown } from '../../game/roam/RoamTown';
import { useRoam } from '../../store/roam';
import { useSettings } from '../../store/settings';
import { formatTime } from '../format';
import { gameHolder } from '../GameCanvas';
import { VehicleCluster } from '../hud/meters/VehicleCluster';
import { AskedCard, AskingPlate, ResultCard, useInBattle } from './Battle';
import { openPanel } from './link';
import { seatClass } from './marks';
import { MiniMap } from './miniMap';
import { people } from './people';
import { metres } from './units';
import { said, useRoamUi, wholePanel } from './view';

/**
 * The free mode's instruments over the road: map and place at the bottom left, who else drives here and what goes on
 * at the top left, the way at the top centre, the vehicle's own cluster at the bottom right. React draws what changes
 * now and then; what changes per frame is written to the page by one loop from `game.roam.hud`, only where it differs.
 */

/** the keys are shown for the first seconds, once in a sitting */
let guided = false;
const GUIDE_MS = 14_000;
const GUIDE: [key: string, pad: string, what: string][] = [
  ['W A S D', 'RT LT', '走る'],
  ['M', '→', '地図を開く・目的地を選ぶ'],
  ['B', '↓', '近くの人に対戦を申し込む'],
  ['T', '←', '定型文で話す'],
  ['R', 'Back', '道に復帰'],
  ['Esc', 'Start', 'メニュー（乗り換え・時間と天気・街を出る）'],
];

export function RoamHud({ touch, vehicle }: { touch: boolean; vehicle: CarId }) {
  const game = gameHolder.game!;
  const root = useRef<HTMLDivElement>(null);
  const feed = useRoamUi((s) => s.feed);
  const panel = useRoamUi((s) => s.panel);
  const guide = useRef(!guided && useSettings.getState().controlsGuide !== false);
  useEffect(() => {
    guided = true;
  }, []);

  useEffect(() => {
    const el = root.current, city = game.city;
    if (!el || !city) return;
    const town = RoamTown.of(city.files), q = <T extends Element = HTMLElement>(s: string) => el.querySelector<T & HTMLElement>(s)!;
    const map = new MiniMap(q<HTMLCanvasElement>('.rm-map canvas'), city.files, town);
    const node = {
      fade: q('.rm-fade'), wait: q('.rm-fade span'), tags: q('.rm-tags'), street: q('.rm-street'), town: q('.rm-town'), crossing: q('.rm-crossing'), place: q('.rm-place'), way: q('.rm-way'), wayName: q('.rm-way b'), wayTo: q('.rm-way em'), wayWhat: q('.rm-way small'),
      turn: q('.rm-turn'), turnIn: q('.rt-dist'), turnTo: q('.rt-street'), off: q('.rm-off'), offArrow: q('.rm-off svg'), wrong: q('.wrong-way'), out: q('.rm-outside'), outIn: q('.rm-outside b'),
      near: q('.rm-near'), nearWho: q('.rm-near b'), nearSeat: q('.rm-near i.seat'), battle: q('.rm-battle'), clock: q('.rm-battle .hud-time'), gates: q('.rm-gates'), rows: q('.rm-battle ol'), prog: q('.rm-battle .hud-prog i'),
      count: q('.countdown'), bar: q('.countdown i > i'), home: q('.rm-home'), homeTime: q('.rm-home b'), homePlace: q('.rm-home span'), guide: q('.rm-guide'),
    };
    const had = new Map<Element, string>();
    /** a text is written only when it is another one */
    const text = (n: HTMLElement, s: string) => had.get(n) !== s && (had.set(n, s), (n.textContent = s));
    const show = (n: HTMLElement, on: boolean) => n.classList.contains('show') !== on && n.classList.toggle('show', on);
    let raf = 0, placeSeq = -1, turnKey = '', wasRacing = false, goUntil = 0, homeUntil = 0, homeOf = -1, lastCount = '', lastBar = -1, lastFade = -1, lastProg = -1, rowsKey = '', nearId = -1, wantTurn = false, lit = performance.now();
    const born = performance.now(), tags = new Map<number, HTMLDivElement>();

    const names = (h: Numbers) => {
      if (h.placeSeq !== placeSeq) {
        placeSeq = h.placeSeq;
        text(node.street, h.street || h.town);
        text(node.town, h.street ? h.town : '');
        node.place.classList.remove('in');
        void node.place.offsetWidth;
        node.place.classList.add('in');
      }
      text(node.crossing, h.crossing ? `${h.crossing} 付近` : '');
    };

    const way = (h: Numbers, kmh: number) => {
      const g = h.guide, race = h.race, on = race?.phase === 'racing' || (!race && !!g);
      const goal = race ? (game.roam?.battle?.goal || 'ゴール') : h.waypoint?.name;
      show(node.way, !!goal && (!!g || !!race) && race?.phase !== 'home' && race?.phase !== 'out' && race?.phase !== 'over');
      if (goal) text(node.wayName, goal), text(node.wayWhat, race ? 'GOAL' : '目的地'), text(node.wayTo, g || race ? metres(race ? race.toGo : g!.toGo) : '');
      const turn = on ? g?.turn ?? null : null, off = on && g && g.off !== null ? g.off : null;
      // (told early enough at any speed, and for as long as the corner lies ahead)
      const from = Math.min(340, Math.max(140, (kmh / 3.6) * 8));
      wantTurn = !!turn && off === null && turn.distance < (wantTurn ? from + 60 : from);
      show(node.turn, wantTurn);
      if (turn && wantTurn) {
        const key = `${turn.kind}/${turn.left}/${turn.street}`;
        if (key !== turnKey) {
          turnKey = key;
          node.turn.dataset.kind = turn.kind;
          node.turn.dataset.dir = turn.left ? 'left' : 'right';
          text(node.turnTo, turn.street && turn.kind !== 'back' ? `${turn.street}へ` : TURN_WORD[turn.kind][turn.left ? 0 : 1]);
        }
        text(node.turnIn, turn.distance < 15 ? 'いま' : `${Math.round(turn.distance / 10) * 10} m`);
      }
      show(node.off, off !== null);
      if (off !== null) node.offArrow.style.transform = `rotate(${(-off * 180) / Math.PI}deg)`;
      show(node.wrong, !!race?.wrongWay);
      show(node.out, h.outside !== null);
      if (h.outside !== null) text(node.outIn, `${Math.ceil(h.outside)}`);
    };

    const race = (r: RoamRace | null, now: number) => {
      const running = !!r && (r.phase === 'racing' || r.phase === 'home' || r.phase === 'out');
      show(node.battle, running || r?.phase === 'grid' || r?.phase === 'count');
      if (r) {
        text(node.clock, formatTime(r.phase === 'grid' || r.phase === 'count' ? 0 : r.ms));
        text(node.gates, r.gates.of ? `CP ${r.gates.passed} / ${r.gates.of}` : '');
        const length = r.toGo + (r.rows.find((x) => x.me)?.s ?? 0), prog = Math.round(Math.min(1, Math.max(0, 1 - r.toGo / Math.max(1, length))) * 400) / 400;
        if (prog !== lastProg) node.prog.style.transform = `scaleX(${(lastProg = prog)})`;
        const lead = r.rows.find((x) => x.finMs === null && !x.out)?.s ?? 0;
        const cells = r.rows.map((x, k) => [x.out ? '−' : String(k + 1), x.slot, x.name, x.out ? 'リタイア' : x.finMs !== null ? formatTime(x.finMs) : lead - x.s < 1 ? '' : `-${Math.round(lead - x.s)} m`, x.me] as const);
        const key = JSON.stringify(cells);
        if (key !== rowsKey) {
          rowsKey = key;
          node.rows.replaceChildren(...cells.map(([pos, slot, name, info, me]) => {
            const li = document.createElement('li'), p = document.createElement('span'), i = document.createElement('i'), b = document.createElement('b'), em = document.createElement('em');
            li.className = `${me ? 'me' : ''}${pos === '−' ? ' lost' : ''}`;
            p.className = 'pos';
            p.textContent = pos;
            i.className = me ? 'seat own' : seatClass(slot);
            b.textContent = name;
            em.textContent = info;
            li.append(p, i, b, em);
            return li;
          }));
        }
      }
      // the lights as in every race
      const counting = r?.phase === 'count', waiting = r?.phase === 'grid' && (game.roam?.hud.fade ?? 0) < 0.4;
      if (r?.phase === 'racing' && !wasRacing && lastCount !== '' && lastCount !== 'GO') goUntil = now + 900;
      wasRacing = r?.phase === 'racing';
      const word = counting ? String(r.count) : waiting ? 'READY' : now < goUntil ? 'GO' : '';
      if (word !== lastCount) {
        lastCount = word;
        const c = node.count;
        c.dataset.n = word;
        c.firstElementChild!.textContent = word;
        c.classList.toggle('show', word !== '');
        c.classList.remove('pop');
        void c.offsetWidth;
        if (word) c.classList.add('pop');
      }
      const bar = counting ? Math.round((r.left - Math.floor(r.left)) * 60) / 60 : 0;
      if (bar !== lastBar) node.bar.style.transform = `scaleX(${(lastBar = bar)})`;
      // home: the time for a moment, then only that the others are waited for
      if (r?.phase === 'home' && homeOf !== r.id) {
        homeOf = r.id;
        homeUntil = now + 4500;
        text(node.homeTime, formatTime(r.ms));
        text(node.homePlace, `${r.place}位でゴール`);
      }
      show(node.home, r?.phase === 'home' && now < homeUntil);
    };

    // (px) what stands at the top left: a name over a vehicle close by goes under it; and the size of the names' lettering
    const corner = { right: 0, bottom: 0, em: 14, at: -Infinity }, blocks = [q('.rm-side'), q('.rm-tl')];
    const measure = (now: number) => {
      if (now < corner.at + 500) return;
      corner.at = now;
      corner.right = corner.bottom = 0;
      corner.em = Math.max(12, 0.86 * parseFloat(getComputedStyle(document.documentElement).fontSize));
      const o = el.getBoundingClientRect();
      for (const b of blocks) {
        const r = b.getBoundingClientRect();
        if (r.top - o.top > o.height / 2 || getComputedStyle(b).visibility === 'hidden') continue;
        corner.right = Math.max(corner.right, r.right - o.left);
        corner.bottom = Math.max(corner.bottom, r.bottom - o.top);
      }
    };

    // (asked of the page every frame it had the whole page laid out again, up to 4 ms)
    const size = { w: el.clientWidth, h: el.clientHeight }, sized = new ResizeObserver(() => ((size.w = el.clientWidth), (size.h = el.clientHeight)));
    sized.observe(el);

    /** names that would lie on each other stand one above the other, the nearer one lowest; `lift` is eased */
    const lift = new Map<number, number>(), placed: { x: number; y: number; w: number; h: number }[] = [];
    const over = (list: readonly RoamTag[], now: number) => {
      const { w, h } = size, live = new Set<number>();
      placed.length = 0;
      if (list.length) measure(now);
      for (const t of list) {
        live.add(t.id);
        let n = tags.get(t.id);
        if (!n) {
          n = document.createElement('div');
          n.className = 'rm-tag';
          const s = document.createElement('span'), i = document.createElement('i'), b = document.createElement('b'), e = document.createElement('em');
          s.className = 'rt-said';
          n.append(s, i, b, e);
          node.tags.append(n);
          tags.set(t.id, n);
        }
        const [s, i, b, e] = n.children as unknown as HTMLElement[], word = said.get(t.id), says = word && word.until > now ? word.text : '';
        const cls = seatClass(t.slot);
        if (i.className !== cls) i.className = cls;
        text(b, t.name);
        text(e, t.busy ? `対戦中 ${metres(t.distance)}` : metres(t.distance));
        text(s, says);
        // near ones in full, further ones smaller and fainter: a crowd must not hide the road
        const k = Math.max(0.72, Math.min(1, 1.06 - t.distance / 520)), a = says ? 1 : (t.hidden ? 0.4 : 1) * (t.rival ? 1 : Math.max(0.55, 1 - t.distance / 600));
        const x = t.x * w, y = x - 60 < corner.right && t.distance < 40 ? Math.max(t.y * h, corner.bottom + 30) : t.y * h;
        const box = { x, y, w: k * corner.em * (t.name.length + (t.busy ? 8 : 5)), h: k * corner.em * (says ? 3.6 : 1.9) };
        for (const p of placed) if (Math.abs(p.x - box.x) < (p.w + box.w) / 2 && box.y > p.y - p.h && box.y - box.h < p.y) box.y = p.y - p.h;
        placed.push(box);
        const was = lift.get(t.id) ?? y - box.y, up = was + (y - box.y - was) * 0.2;
        lift.set(t.id, up);
        n.style.transform = `translate(${x.toFixed(1)}px, ${(y - up).toFixed(1)}px) scale(${k.toFixed(3)})`;
        n.style.opacity = a.toFixed(2);
        n.classList.toggle('rival', t.rival);
      }
      for (const [id, n] of tags) if (!live.has(id)) n.remove(), had.delete(n.children[0]), had.delete(n.children[2]), had.delete(n.children[3]), tags.delete(id), lift.delete(id);
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const drive = game.roam;
      if (!drive) return;
      const h = drive.hud, now = performance.now(), ui = useRoamUi.getState(), view = useRoam.getState(), kmh = game.hud.speedKmh;
      const fade = Math.round(h.fade * 50) / 50;
      if (fade !== lastFade) node.fade.style.opacity = String((lastFade = fade));
      if (fade < 1) lit = now;
      show(node.wait, now - lit > 2500);
      names(h);
      way(h, kmh);
      race(h.race, now);
      over(wholePanel(ui.panel) ? NONE : h.tags, now);
      if (ui.panel !== 'map') map.draw(h, people(), drive.memory.found, kmh, now);
      const near = h.near && ui.panel === 'none' && view.status !== 'solo' && !view.asking && !view.asked && (!view.battle || view.battle.id === ui.putAway) ? h.near : null;
      show(node.near, !!near);
      if (near && near.id !== nearId) (nearId = near.id), text(node.nearWho, near.name), (node.nearSeat.className = seatClass(near.slot));
      if (!near) nearId = -1;
      show(node.guide, guide.current && now - born < GUIDE_MS && ui.panel === 'none' && !h.race);
    };
    raf = requestAnimationFrame(loop);
    return () => (cancelAnimationFrame(raf), sized.disconnect());
  }, [game]);

  return (
    <div className={`hud rm${panel === 'none' ? '' : ' paneled'}`} ref={root}>
      {/* (the ground of a place far off can be long in coming: `RoamDrive.darkness`) */}
      <div className="rm-fade"><span>街を読み込んでいます</span></div>
      <div className="rm-tags" aria-hidden />
      <div className="rm-tl">
        <div className="rm-battle">
          <div className="hud-clock">
            <div className="hud-label">TIME<span className="rm-gates" /></div>
            <div className="hud-time">0:00.000</div>
            <div className="hud-prog"><i /></div>
          </div>
          <ol className="online-standings" />
        </div>
        <Standing />
        <ol className="rm-feed" aria-live="polite">
          {feed.map((l) => (
            <li key={l.n} className={l.kind}>
              {l.who && <><i className={seatClass(l.who.slot)} /><b>{l.who.name}</b></>}
              <span>{l.kind === 'talk' ? `「${l.text}」` : l.text}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="rm-tc">
        {/* (over a panel that covers the road it lies on top of that: `RoamScreen`) */}
        {!wholePanel(panel) && <AskedCard touch={touch} />}
        <AskingPlate />
        <ResultCard />
        <div className="rm-turn">
          <TurnArrow />
          <div>
            <b className="rt-dist" />
            <span className="rt-street" />
          </div>
        </div>
        <div className="rm-off">
          <svg viewBox="0 0 40 40" aria-hidden><path d="M20 5 32 33 20 26 8 33Z" /></svg>
          <span>ルートから外れています</span>
        </div>
        <div className="wrong-way"><b>逆走中</b><small>WRONG WAY</small></div>
        <div className="rm-outside"><span>新宿区の外です</span><em><b>8</b> 秒後に区内へ戻ります</em></div>
        <div className="rm-home"><small>FINISH</small><b /><span /></div>
      </div>
      <div className="rm-bl">
        <button type="button" className="rm-map" aria-label="地図を開く" onClick={() => openPanel('map')} tabIndex={-1}>
          <canvas />
        </button>
        <div className="rm-side">
          <div className="rm-way"><small /><b /><em /></div>
          <div className="rm-place">
            <div className="rm-street" />
            <div className="rm-town" />
          </div>
          <div className="rm-crossing" />
        </div>
      </div>
      <button type="button" className="rm-near cut" onClick={() => openPanel('ask')} tabIndex={-1}>
        <kbd className="k-key">B</kbd>
        <kbd className="k-pad pad">↓</kbd>
        <i className="seat" />
        <b />
        <span>に対戦を申し込む</span>
      </button>
      <div className="countdown"><b /><i><i /></i></div>
      <div className="start-guide rm-guide">
        {GUIDE.map(([key, pad, what]) => (
          <div key={key}><kbd className="k-key">{key}</kbd><kbd className="k-pad">{pad}</kbd><span>{what}</span></div>
        ))}
      </div>
      <VehicleCluster key={vehicle} game={game} vehicleId={vehicle} touch={touch} />
    </div>
  );
}

const NONE: readonly RoamTag[] = [];
const TURN_WORD = { slight: ['斜め左へ', '斜め右へ'], turn: ['左折', '右折'], sharp: ['左へ急カーブ', '右へ急カーブ'], back: ['折り返し', '折り返し'] } as const;

/** drawn for a turn to the left; the styles mirror it and show the one that is meant */
function TurnArrow() {
  return (
    <svg viewBox="0 0 64 64" className="rt-arrow" aria-hidden>
      <g>
        <g className="slight"><path d="M38 58V36L20 18" /><path className="tip" d="M16 32V12H36" /></g>
        <g className="turn"><path d="M42 58V28H14" /><path className="tip" d="M26 14 12 28 26 42" /></g>
        <g className="sharp"><path d="M44 58V16L16 40" /><path className="tip" d="M14 22V42H34" /></g>
        <g className="back"><path d="M46 58V26a14 14 0 0 0-28 0V44" /><path className="tip" d="M6 34 18 48 30 34" /></g>
      </g>
    </svg>
  );
}

/** Who else is here, or honestly that nobody can be. */
export function Standing() {
  const status = useRoam((s) => s.status), n = useRoam((s) => s.members.length), code = useRoam((s) => s.code), racing = useInBattle();
  if (racing) return null;
  return (
    <div className={`rm-status is-${status}`}>
      <i className="live-dot" />
      {status === 'online' && <><b>{n > 1 ? `${n}人が走行中` : 'いまはひとり'}</b><small>街のコード {code}</small></>}
      {status === 'joining' && <span>ほかの走り屋を探しています</span>}
      {status === 'reconnecting' && <span>通信が途切れました。つなぎ直しています</span>}
      {status === 'solo' && <span>オフライン走行中。つながりしだい、ほかの人が見えるようになります</span>}
      {/* (the seat was taken over from another page, or the pass has ended: nothing tries again by itself) */}
      {status === 'off' && <span>オフライン走行中。フリーモードに入り直すと、ほかの人が見えるようになります</span>}
    </div>
  );
}
