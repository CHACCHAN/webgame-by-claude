import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isTouchDevice } from '../touch';
import { enterFullscreen } from '../fullscreen';
import { gameHolder } from '../GameCanvas';
import { useApp } from '../../store/app';
import { useMenuInput, hoverSelect } from '../useMenuInput';
import { CAR_SPECS, gearChoice, VEHICLE_ORDER } from '../../game/vehicle/carSpecs';
import { KIND_ORDER, KIND_TRAITS, kindOf, type VehicleKind } from '../../game/vehicle/kinds';
import { COMMON_CONTROLS, controlsOfKind, TOUCH_NOTE, type ControlRow } from '../controls';
import type { AILevel } from '../../game/ai/AIDriver';
import { COURSES, COURSE_ORDER, type CourseId } from '../../game/track/courses';
import FILMS from './courseFilms.json';
import { Track } from '../../game/track/Track';
import { currentCourseId, useSettings } from '../../store/settings';
import { decodeGhost } from '../../game/race/Ghost';
import { api, loadCarBests, loadLocalBest, loadRivalRecord } from '../../api/client';
import { medalFor } from '../../game/race/medals';
import { versionLabel } from '../../version';
import { formatTime } from '../format';
import { sfx } from '../sfx';
import { COLORS } from './Cars';
import { FocusFrame, Hint, Notice, ScreenHead } from '../kit';
import { login, logout, useAccount } from '../../store/account';
import { useOnline } from '../../store/online';
import { useSpeech } from '../../store/voice';
import { VoiceOffer, VoiceStatus } from './VoiceOffer';
import { openTown } from '../roam/link';
import { preloadCluster } from '../hud/meters/VehicleCluster';
import { asset } from '../../files';

const TIPS = [
  'ブレーキで荷重を前に移し、ステアを切りながらアクセルを踏むとリアが流れ出します。',
  'Space（サイドブレーキ）はヘアピンの進入で一瞬だけ。引きすぎるとスピードを失います。',
  'C キーでカメラ切替。ドリフト中のカメラは進行方向を向きます。',
  'ゴーストバトルでは、ランキング上位者の走りを半透明の車で再現します。',
];

/**
 * The steps the game reports while it builds the world, as a boot log: each label it has sent stays as a line, the
 * one being worked on at the bottom.
 */
export function BootLog() {
  const loading = useApp((s) => s.loading);
  const lines = useRef<string[]>([]);
  const label = loading?.label ?? '';
  if (label && lines.current[lines.current.length - 1] !== label) lines.current = [...lines.current, label].slice(-7);
  const p = loading?.progress ?? 0;
  const failed = label.startsWith('読み込みに失敗');
  return (
    <div className="boot-console">
      <ol className="boot-log">
        {lines.current.map((l, k) => {
          const last = k === lines.current.length - 1;
          return (
            <li key={l} className={last ? (p >= 1 ? 'done' : 'now') : 'done'}>
              <span>{l}</span>
              <em>{last && p < 1 ? (failed ? 'FAIL' : '…') : 'OK'}</em>
            </li>
          );
        })}
      </ol>
      <div className="boot-bar">
        <div className="boot-fill" style={{ transform: `scaleX(${p.toFixed(3)})` }} />
        {!failed && <i className="boot-sweep" aria-hidden />}
      </div>
      <div className="boot-read">
        <span className="boot-label">
          {!failed && p < 1 && <i className="busy-glyph" aria-hidden />}
          {failed ? '起動できませんでした' : label || 'システム起動中'}
        </span>
        <span className="boot-pct">{String(Math.round(p * 100)).padStart(3, '0')} %</span>
      </div>
      {failed && (
        <Notice title="読み込みに失敗しました" action={<button className="mini" onClick={() => location.reload()}>再読み込み</button>}>
          {label.replace(/^読み込みに失敗しました:\s*/, '')}
        </Notice>
      )}
    </div>
  );
}

/** (invisible when the file is absent) */
const KEY_ART = `url(${asset('/img/keyart.webp')})`;

export function BootScreen() {
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  return (
    <div className="screen boot">
      <video className="boot-video" src="/video/loading_loop.mp4" poster="/video/loading_poster.webp" autoPlay muted loop playsInline />
      <div className="boot-art" style={{ backgroundImage: KEY_ART }} />
      <div className="boot-mark">
        <div className="logo-kanji">峠</div>
        <div className="logo-sub">TOUGE NOCTURNE</div>
      </div>
      <BootLog />
      <div className="boot-tip"><b>ヒント</b>{tip}</div>
    </div>
  );
}

export function TitleScreen() {
  const go = useApp((s) => s.go);
  const start = () => {
    // phones: fullscreen and landscape (where the browser allows it), from this tap
    if (isTouchDevice()) enterFullscreen();
    const a = gameHolder.game?.initAudio();
    void a?.playMusic('bgm_menu');
    sfx.confirm();
    go('modes');
  };
  useMenuInput((a) => {
    if (a === 'confirm') start();
  });
  // the passes of the game, running along the foot of the screen (twice over, so the loop has no seam)
  const passes = COURSE_ORDER.map((id) => COURSES[id]);
  return (
    <div className="screen title" onClick={start}>
      <div className="title-scan" />
      <div className="title-logo">
        <div className="title-small">{COURSES[currentCourseId()].nameEn} ・ {COURSE_ORDER.length} COURSES</div>
        <h1>
          <span className="kanji" data-text="峠" data-cloud="glyph" data-cloud-once="1500">峠</span>
          <span className="en">TOUGE<br />NOCTURNE</span>
        </h1>
        <div className="title-jp">朧 峠 夜 想 曲</div>
      </div>
      <div className="press-start">{isTouchDevice() ? 'TAP TO START' : 'PRESS ENTER / CLICK TO START'}</div>
      <div className="title-ticker" aria-hidden>
        <div>
          {[0, 1].map((k) => (
            <span key={k}>
              {passes.map((c) => (
                <i key={c.id}>
                  <b>{c.nameEn}</b>
                  {c.name}　{c.tagline}
                </i>
              ))}
            </span>
          ))}
        </div>
      </div>
      <div className="title-foot">
        <span>{versionLabel()}</span>
        <span>© 2026 Touge Nocturne Project ― 峠・人物は架空です。車名・車両デザインは各メーカーの商標・意匠です（私的利用の非公開作品）</span>
      </div>
    </div>
  );
}

interface MenuItem {
  id: string;
  label: string;
  jp: string;
  desc: string;
  /** the first item of a group of the menu carries the group's name */
  group?: string;
  action: () => void;
}

/** the row of the main menu the player went in through: back from there, the focus is on it again (not on the top) */
let menuRow = 0;

export function ModesScreen() {
  const { go, set } = useApp();
  const account = useAccount();
  const [row, setIdx] = useState(menuRow);
  // members of the owner's platform log in (Authentik); the row is there only when the server has a login
  const accountRow: MenuItem[] = !account.known || !account.enabled ? [] : account.member
    ? [{ id: 'account', group: 'アカウント', label: 'LOGOUT', jp: 'ログアウト', desc: `${account.member.name} としてログイン中。記録とセーブデータはアカウントに保存されています。ログアウトすると、この端末はゲストに戻ります。`, action: () => { void logout().then(() => useOnline.getState().set({ player: null })); } }]
    : [{ id: 'account', group: 'アカウント', label: 'LOGIN', jp: 'メンバーログイン', desc: 'メンバーはログインすると、記録とセーブデータ（ベストタイム・メダル・ライバル戦績・お気に入り）がアカウントに残り、どの端末でも続きから走れます。ゲストのままでも遊べます（記録を残すたびに名前を入力）。', action: login }];
  const items: MenuItem[] = [
    { id: 'ta', group: '走る', label: 'TIME ATTACK', jp: 'タイムアタック', desc: '峠を全開で駆け下り、自己ベストとメダル、オンラインランキング上位を狙う。', action: () => { set({ mode: 'time_attack', ghostChoice: null, afterLoad: 'garage' }); go('courses'); } },
    { id: 'rival', label: 'RIVAL BATTLE', jp: 'ライバルバトル', desc: '峠に棲む走り屋と1対1のダウンヒルバトル。先にゴールした方が勝ち。', action: () => { set({ mode: 'rival', ghostChoice: null, afterLoad: 'garage' }); go('courses'); } },
    { id: 'ghost', label: 'GHOST BATTLE', jp: 'ゴーストバトル', desc: 'ランキング上位者や自己ベストの走りを半透明のゴーストで再現。その背中を追え。', action: () => { set({ mode: 'ghost', afterLoad: 'leaderboard' }); go('courses'); } },
    { id: 'online', label: 'ONLINE BATTLE', jp: 'オンライン対戦', desc: '最大5人でルームを作って同時にダウンヒル。ルームコードを友達に伝えて一緒に走ろう。', action: () => { set({ mode: 'online', ghostChoice: null }); go('online'); } },
    { id: 'roam', label: 'FREE ROAM', jp: 'フリーモード', desc: '東京都新宿区を、実在の街路のまま自由に走る。街で出会った走り屋に、その場で対戦を申し込める。', action: () => { set({ mode: 'time_attack', ghostChoice: null }); void openTown(); } },
    { id: 'cars', group: '見る', label: 'CAR LIST', jp: '車両一覧', desc: '用意されている車の性能と詳細を見る。ドラッグで車をぐるりと見回せる。', action: () => go('cars') },
    { id: 'rank', label: 'RANKING', jp: 'ランキング', desc: 'コースごとのオンラインランキングを確認する。', action: () => { set({ mode: 'time_attack' }); go('leaderboard'); } },
    { id: 'settings', group: '整える', label: 'SETTINGS', jp: '設定', desc: 'グラフィック品質、サウンド、運転アシスト、表示。', action: () => go('settings') },
    { id: 'controls', label: 'CONTROLS', jp: '操作方法', desc: 'キーボード / ゲームパッド / スマホの操作を確認する。', action: () => go('controls') },
    { id: 'about', group: '知る', label: 'ABOUT', jp: 'このゲームについて', desc: 'このゲームのこと、つくった人、技術、クレジット。AI窓口では遊び方の相談と、不具合の報告・要望を受け付けています。', action: () => go('about') },
    ...accountRow,
  ];
  // (the account row comes once the server has answered, and can go: the focus never points past the list)
  const idx = Math.min(row, items.length - 1);
  useMenuInput((a) => {
    if (a === 'up') { setIdx((i) => (i + items.length - 1) % items.length); sfx.move(); }
    if (a === 'down') { setIdx((i) => (i + 1) % items.length); sfx.move(); }
    if (a === 'confirm') { sfx.confirm(); menuRow = idx; items[idx].action(); }
    if (a === 'back') { sfx.back(); go('title'); }
  });
  useEffect(() => {
    if (gameHolder.game && gameHolder.game.phase !== 'attract') gameHolder.game.startAttract();
    void gameHolder.game?.audio?.playMusic('bgm_menu');
  }, []);
  return (
    <div className="screen menu-screen">
      <div className="side-panel">
        <div className="focus-box">
          <ul className="menu-list stagger">
            {items.map((it, i) => (
              <li
                key={it.id}
                className={`${i === idx ? 'active' : ''}${it.group ? ' group-start' : ''}`}
                data-group={it.group}
                {...hoverSelect(() => setIdx(i))}
                onClick={() => { sfx.confirm(); menuRow = i; it.action(); }}
              >
                <span className="mi-en">{it.label}</span>
                <span className="mi-jp">{it.jp}</span>
              </li>
            ))}
          </ul>
          <FocusFrame on="li.active" deps={[idx]} kind="row" />
        </div>
        <div className="menu-desc" key={idx}>{items[idx].desc}</div>
      </div>
      <Hint items={[['ud', '選択'], ['ok', '決定']]} />
    </div>
  );
}

export function RivalsScreen() {
  const { go, set, rivalLevel } = useApp();
  const levels: AILevel[] = ['rookie', 'ace', 'legend'];
  const [i, setI] = useState(levels.indexOf(rivalLevel));
  const course = COURSES[currentCourseId()];
  // the rivals' voice is offered once (where it can exist at all); "not now" asks again at the next visit
  const speech = useSpeech();
  const asked = useSettings((s) => s.rivalVoice) !== 'ask';
  const [later, setLater] = useState(false);
  const offer = !asked && !later && speech.state === 'idle';
  const start = (level: AILevel = levels[i]) => {
    set({ rivalLevel: level });
    sfx.confirm();
    void startRaceFromState(level);
  };
  useMenuInput((a) => {
    if (a === 'left' || a === 'up') { setI((x) => (x + 2) % 3); sfx.move(); }
    if (a === 'right' || a === 'down') { setI((x) => (x + 1) % 3); sfx.move(); }
    if (a === 'confirm') start();
    if (a === 'back') { sfx.back(); go(gearChoice(CAR_SPECS[useApp.getState().carId]) ? 'transmission' : 'garage'); }
  }, !offer);
  return (
    <div className="screen rivals">
      <ScreenHead jp="ライバル選択" en="CHOOSE YOUR RIVAL" note={`${course.name}の走り屋`} />
      <div className="rival-cards focus-box stagger">
        {levels.map((l, k) => {
          const p = course.rivals[l];
          const record = loadRivalRecord(course.id, l);
          return (
            <div key={l} className={`rival-card ${l} ${k === i ? 'active' : ''}`} {...hoverSelect(() => setI(k))} onClick={() => { setI(k); start(l); }}>
              <Portrait src={p.portrait} />
              <div className="rc-body">
                <div className="rc-level" aria-label={`レベル ${k + 1}`}>
                  {levels.map((x, n) => <i key={x} className={n <= k ? 'on' : ''} />)}
                </div>
                <div className="rc-title">{p.title}</div>
                <div className="rc-name">{p.name}</div>
                <div className="rc-car">{CAR_SPECS[p.car].name}</div>
                <p>{p.description}</p>
                <div className="rc-record">
                  {record.wins + record.losses > 0 ? <>対戦成績 <b>{record.wins}</b> 勝 <b>{record.losses}</b> 敗</> : 'まだ対戦していません'}
                </div>
              </div>
            </div>
          );
        })}
        <FocusFrame on=".rival-card.active" deps={[i]} kind="magenta" pad={5} />
      </div>
      <VoiceStatus />
      {offer && <VoiceOffer onClose={() => setLater(true)} />}
      <Hint items={[['lr', '選択'], ['ok', 'バトル開始']]} />
    </div>
  );
}

/** Rival portrait with a silhouette fallback while the art is not delivered yet. */
export function Portrait({ src, className = '' }: { src: string; className?: string }) {
  const [ok, setOk] = useState(true);
  return (
    <div className={`portrait ${className} ${ok ? '' : 'missing'}`}>
      {ok ? <img src={asset(src)} alt="" onError={() => setOk(false)} draggable={false} /> : <div className="silhouette" />}
    </div>
  );
}

interface CourseFigures {
  km: string;
  drop: number;
  map: { d: string; start: [number, number]; end: [number, number] };
}
const figuresCache = new Map<CourseId, CourseFigures>();
/** Length, drop and the outline of a course from its centre line (built once per course). */
function courseFigures(id: CourseId): CourseFigures {
  const hit = figuresCache.get(id);
  if (hit) return hit;
  const t = new Track(COURSES[id].design);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let k = 0; k < t.count; k += 4) {
    minX = Math.min(minX, t.pos[k * 3]); maxX = Math.max(maxX, t.pos[k * 3]);
    minZ = Math.min(minZ, t.pos[k * 3 + 2]); maxZ = Math.max(maxZ, t.pos[k * 3 + 2]);
  }
  const sc = Math.min(260 / (maxX - minX), 150 / (maxZ - minZ));
  const ox = (300 - (maxX - minX) * sc) / 2, oz = (170 - (maxZ - minZ) * sc) / 2;
  const m = (k: number): [number, number] => [ox + (t.pos[k * 3] - minX) * sc, oz + (t.pos[k * 3 + 2] - minZ) * sc];
  let d = '';
  for (let k = 0; k < t.count; k += 6) d += (k ? 'L' : 'M') + m(k).map((v) => v.toFixed(1)).join(',');
  const y0 = t.pos[Math.round(t.startS) * 3 + 1], y1 = t.pos[Math.round(t.finishS) * 3 + 1];
  const out = { km: ((t.finishS - t.startS) / 1000).toFixed(2), drop: Math.round(y0 - y1), map: { d, start: m(Math.round(t.startS)), end: m(Math.round(t.finishS)) } };
  figuresCache.set(id, out);
  return out;
}

/** Mini map of a course drawn from its centerline (the line draws itself when its card is selected). */
function CourseMap({ id }: { id: CourseId }) {
  const path = courseFigures(id).map;
  return (
    <svg className="course-map" viewBox="0 0 300 170">
      <path d={path.d} className="cm-shadow" />
      <path d={path.d} className="cm-line" pathLength={1} />
      <circle cx={path.start[0]} cy={path.start[1]} r="5" className="cm-start" />
      <circle cx={path.end[0]} cy={path.end[1]} r="5" className="cm-end" />
    </svg>
  );
}

/**
 * A film of a whole run on a course (`public/video/courses/<id>.mp4`: the game's own driver, recorded frame by frame
 * with `tools/course-clip.cjs`) and where its car is at every moment (`<id>.json`: every `step` seconds the share
 * of the course it has covered).
 */
interface RunTrack {
  step: number;
  u: number[];
}
/**
 * The three files of a course's film are fetched with the film's stamp (`courseFilms.json`, written by
 * `tools/course-clip-encode.sh`: the first hex digits of the film's SHA-1): their names are fixed and `/video/` is
 * kept for a day by browsers and by the CDN's edge, so a film recorded again was shown as the old one, with the new
 * film's track (v2.4.1). A vitest compares the stamps with the files.
 */
const filmFile = (id: CourseId, ext: 'mp4' | 'jpg' | 'json') => {
  const rev = (FILMS as Record<string, string | undefined>)[id];
  return `/video/courses/${id}.${ext}${rev ? `?v=${rev}` : ''}`;
};
/** a course has a film when it has a stamp (a new course has none until its run is recorded: nothing is asked for) */
const hasFilm = (id: CourseId) => id in FILMS;
const runTracks = new Map<CourseId, Promise<RunTrack | null>>();
function runTrack(id: CourseId) {
  let t = runTracks.get(id);
  if (!t) runTracks.set(id, (t = !hasFilm(id) ? Promise.resolve(null) : fetch(filmFile(id, 'json')).then((r) => (r.ok ? (r.json() as Promise<RunTrack>) : null)).catch(() => null)));
  return t;
}

/**
 * The film of the run, and the course's relief in step with it (the owner's idea, 11-12): the film's clock says
 * where its car is on the course, and the relief's grains follow that (`data-cloud-at`: the road behind the car lit,
 * the road ahead waiting, a mark where it is), not a clock of their own: paused or looped, they stay with the
 * picture. With UI motion off the film stands still on its first picture; a film that cannot be had leaves the
 * course's own picture, and the relief keeps its running light.
 */
function CourseRun({ id }: { id: CourseId }) {
  const box = useRef<HTMLDivElement>(null);
  const moving = useSettings((s) => s.uiMotion);
  // (the course whose film could not be had: the next course in the list has its own)
  const [failed, setFailed] = useState<CourseId | null>(null);
  const lost = failed === id || !hasFilm(id);
  useEffect(() => {
    let raf = 0, track: RunTrack | null = null, live = true;
    void runTrack(id).then((t) => {
      if (live) track = t;
    });
    const film = box.current?.querySelector('video');
    const relief = box.current?.parentElement?.querySelector<HTMLElement>('.crs-relief');
    let shown = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!track || !film || !relief || film.readyState < 2) return;
      const f = Math.min(track.u.length - 1.001, film.currentTime / track.step), k = Math.floor(f);
      const u = track.u[k] + (track.u[k + 1] - track.u[k]) * (f - k);
      if (Math.abs(u - shown) < 0.00005) return;
      shown = u;
      relief.dataset.cloudAt = u.toFixed(4);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [id, lost]);
  return (
    <div className="crs-run" ref={box} style={{ backgroundImage: `url(${asset(COURSES[id].art)})` }}>
      {!lost && <video src={filmFile(id, 'mp4')} poster={filmFile(id, 'jpg')} muted loop playsInline autoPlay={moving} preload={moving ? 'auto' : 'none'} onError={() => setFailed(id)} />}
      {!lost && <span className="run-cap">CPU ドライバーの走行</span>}
    </div>
  );
}

/**
 * Course select (11-12, after the owner found the cards with grains under them added-on, and chose this): the
 * courses as a list, the selected one's words and figures under it, and on the right a film of a run on it with
 * the course's relief of grains over the film's sky, lit as far as the film's car has come (`CourseRun`).
 */
export function CoursesScreen() {
  const { go, set, mode } = useApp();
  useEffect(() => {
    void gameHolder.game?.audio?.playMusic('bgm_menu');
  }, []);
  const choose = async (id: CourseId) => {
    useSettings.getState().set({ courseId: id });
    const game = gameHolder.game;
    if (game && game.course.id !== id) {
      set({ loading: { progress: 0, label: '' } });
      go('loading');
      await game.switchCourse(id);
      game.startAttract();
    }
    set({ loading: null });
    go('conditions');
  };
  return (
    <CourseSelect
      head={<ScreenHead jp="コース選択" en="SELECT COURSE" note={mode === 'ghost' ? 'ゴーストバトル' : undefined} />}
      initial={currentCourseId()}
      onChoose={(id) => void choose(id)}
      onBack={() => go('modes')}
    />
  );
}

/**
 * The course select itself: the list, the selected course's words and figures, the film of a run with the relief
 * over it. The course select screen is this, and so is an online room's change of course (`plain`: the words
 * without the figures; `current`: the room's course, marked in the list; `over`: it stands over the screen that
 * opened it, which waits hidden under it).
 */
export function CourseSelect({ head, initial, current, plain, over, confirm = '決定', onChoose, onBack }: { head: ReactNode; initial: CourseId; current?: CourseId; plain?: boolean; over?: boolean; confirm?: string; onChoose: (id: CourseId) => void; onBack: () => void }) {
  const [i, setI] = useState(Math.max(0, COURSE_ORDER.findIndex((c) => c === initial)));
  const choose = (id: CourseId) => {
    sfx.confirm();
    onChoose(id);
  };
  useMenuInput((a) => {
    if (a === 'left' || a === 'up') { setI((x) => (x + COURSE_ORDER.length - 1) % COURSE_ORDER.length); sfx.move(); }
    if (a === 'right' || a === 'down') { setI((x) => (x + 1) % COURSE_ORDER.length); sfx.move(); }
    if (a === 'confirm') choose(COURSE_ORDER[i]);
    if (a === 'back') { sfx.back(); onBack(); }
  });
  const id = COURSE_ORDER[i], c = COURSES[id], info = courseFigures(id);
  const best = plain ? Infinity : Math.min(...Object.values(loadCarBests(id)).filter((v): v is number => typeof v === 'number'));
  const grip = Math.round(c.surface.grip * 100);
  return (
    <div className={`screen courses crs${plain ? ' crs-plain' : ''}${over ? ' room-over' : ''}`}>
      {head}
      <div className="cond-list crs-list focus-box stagger">
        {COURSE_ORDER.map((cid, k) => (
          <div key={cid} className={`cond-row crs-row ${k === i ? 'active' : ''}`} {...hoverSelect(() => setI(k))} onClick={() => { setI(k); choose(cid); }}>
            <span className="cw-jp">{COURSES[cid].name}{cid === current && <em className="row-now">現在</em>}</span>
            <span className="cw-en">{COURSES[cid].nameEn}</span>
            <span className="crs-km">{courseFigures(cid).km}<small>km</small></span>
          </div>
        ))}
        <FocusFrame on=".crs-row.active" deps={[i]} kind="row" />
      </div>
      <div className="cond-panel crs-panel" key={id}>
        <strong>{c.tagline}</strong>
        <p>{c.description}</p>
        {!plain && (
          <dl className="cond-read">
            <div>
              <dt>標高差<small>DROP</small></dt>
              <dd><b>{info.drop}</b><i>m</i></dd>
            </div>
            <div className={grip < 100 ? 'warn' : ''}>
              <dt>路面グリップ<small>GRIP</small></dt>
              <dd><b>{grip}</b><i>%</i><span className="cr-bar"><span style={{ width: `${Math.min(100, grip / 1.1)}%` }} /></span></dd>
            </div>
            <div className={isFinite(best) ? 'has-best' : 'off'}>
              <dt>自己ベスト<small>BEST</small></dt>
              <dd>{isFinite(best) ? <b>{formatTime(best)}</b> : <em>記録なし</em>}</dd>
            </div>
          </dl>
        )}
        <div className="crs-road">{c.surface.label}</div>
      </div>
      <div className="crs-stage" key={`stage-${id}`}>
        <div className="crs-film">
          <CourseRun id={id} />
          {/* the course over the film's sky (ui/fx/Cloud.tsx hangs the labels on its start, its finish and the
              car); without grains (motion off, a software renderer) the drawn line stands in */}
          <div className="crs-relief" data-cloud={`course:${id}`}>
            <CourseMap id={id} />
            <span className="crs-tag start" data-cloud-mark="0"><span>スタート</span></span>
            <span className="crs-tag end" data-cloud-mark="1"><span>ゴール</span></span>
            <span className="crs-tag car" data-cloud-mark="at"><em /></span>
          </div>
        </div>
      </div>
      <Hint items={[['ud', 'コース'], ['ok', confirm]]} />
    </div>
  );
}

/** Shown while a different course is being built. */
export function CourseLoadingScreen() {
  const c = COURSES[currentCourseId()];
  const progress = useApp((s) => s.loading?.progress ?? 0);
  // an online room's course (store/online.ts): whose doing this load is, and what comes after it
  const room = useOnline((s) => s.room);
  const why = useOnline((s) => s.loadingFor);
  const host = !!room && room.host_id === useOnline.getState().player?.id;
  return (
    <div className="screen boot course-loading">
      <div className="boot-art" style={{ backgroundImage: `url(${asset(c.art)}), ${KEY_ART}` }} />
      {/* the course gathers out of grains as it is built (ui/fx/Cloud.tsx) */}
      <div className="cl-relief" data-cloud={`course:${c.id}`} data-cloud-fill={(0.15 + 0.85 * progress).toFixed(2)} aria-hidden />
      <div className="boot-mark">
        <div className="cl-en">{c.nameEn}</div>
        <div className="cl-name">{c.name}</div>
        <div className="cl-tag">{c.tagline}</div>
        {room && why && (
          <div className="cl-room">
            <small>ONLINE ROOM {room.code}</small>
            <b>{why === 'join' ? 'ルームのコースを読み込んでいます' : host ? 'コースを変更しました' : 'ホストがコースを変更しました'}</b>
            <span>{host && why === 'change' ? '全員の読み込みが終わるとスタートできます。' : '読み込みが終わるとルームに入ります。ほかのメンバーにも読み込み中と表示されています。'}</span>
          </div>
        )}
      </div>
      <BootLog />
    </div>
  );
}

/** the start asked for last: a race takes up to some seconds to prepare, and one pressed again would begin twice */
let start = 0;

/** Kick off a race using the current app state (unless the screen it was asked for on is left meanwhile). */
export async function startRaceFromState(rival?: AILevel) {
  const app = useApp.getState();
  const game = gameHolder.game;
  if (!game) return;
  const mine = ++start;
  app.set({ busy: 'スタートの準備をしています' });
  let ghost = null;
  try {
    if (app.mode === 'ghost' && app.ghostChoice) {
      if (app.ghostChoice.runId === 'local') {
        const lb = loadLocalBest(game.course.id);
        if (lb) ghost = { data: await decodeGhost(lb.ghost), label: '自己ベスト', carId: lb.carId, timeMs: lb.timeMs, splits: lb.splits };
      } else {
        const g = await api.ghost(app.ghostChoice.runId);
        ghost = { data: await decodeGhost(g), label: g.player_name, carId: g.car_id, timeMs: g.time_ms, splits: g.sector_ms };
      }
    } else if (app.mode === 'time_attack') {
      const lb = loadLocalBest(game.course.id);
      if (lb) ghost = { data: await decodeGhost(lb.ghost), label: '自己ベスト', carId: lb.carId, timeMs: lb.timeMs, splits: lb.splits };
    }
  } catch (e) {
    console.warn('ghost unavailable', e);
  }
  game.initAudio();
  const color = app.carColor && COLORS[app.carId].includes(app.carColor) ? app.carColor : undefined;
  const rivalLevel = app.mode === 'rival' ? (rival ?? app.rivalLevel) : undefined;
  // what the rival knows of the player when it speaks: their battles so far, the medal held with this car
  const best = loadCarBests(game.course.id)[app.carId];
  const rivalRecord = rivalLevel && { ...loadRivalRecord(game.course.id, rivalLevel), medal: (best ? medalFor(game.course.id, app.carId, best) : null) ?? ('none' as const) };
  const cfg = { mode: app.mode, carId: app.carId, color, rivalLevel, rivalRecord, ghost };
  // (the rival's or the ghost's vehicle may still be on its way: the busy mark shows meanwhile. The instruments come
  // with it; the race does not wait for ones that fail, `VehicleCluster` asks for them again)
  try {
    await Promise.all([game.prepareRace(cfg), preloadCluster(app.carId).catch(() => undefined)]);
  } finally {
    if (mine === start) app.set({ busy: null });
  }
  if (mine !== start || useApp.getState().screen !== app.screen) return;
  game.startRace(cfg);
  app.set({ screen: 'race', result: null, rivalLine: null, paused: false });
}

const DRIFT_STEPS = [
  ['減速', 'コーナー手前でしっかり減速し、ステアを切り始める。'],
  ['きっかけ', 'サイドブレーキを一瞬引く／ブレーキを短く踏んで離しながら大きく切る／コーナー中にアクセルを一度戻して踏み直す。（アクセルを踏みっぱなしで曲がるだけなら滑らない）'],
  ['角度を保つ', '車が向きを変えたら、カウンターステア（逆ハンドル）とアクセルで角度を保つ。'],
  ['立ち上がり', '出口が見えたらステアを戻してアクセル全開。'],
];

/** the kinds a player can drive now */
const CONTROL_KINDS = KIND_ORDER.filter((k) => VEHICLE_ORDER.some((id) => kindOf(CAR_SPECS[id]) === k));

/** What everything is driven with, a kind of vehicle at a time (its rows: ../controls.ts), then what all of them share. */
export function ControlsScreen() {
  const go = useApp((s) => s.go);
  // (the vehicle chosen last says which kind is asked about first)
  const [kind, setKind] = useState(() => kindOf(CAR_SPECS[useApp.getState().carId]));
  const show = (k: VehicleKind) => {
    if (k === kind) return;
    sfx.tab();
    setKind(k);
  };
  const step = (d: number) => show(CONTROL_KINDS[(CONTROL_KINDS.indexOf(kind) + d + CONTROL_KINDS.length) % CONTROL_KINDS.length]);
  useMenuInput((a) => {
    if (a === 'back' || a === 'confirm') { sfx.back(); go('modes'); }
    if (a === 'left' || a === 'prevTab') step(-1);
    if (a === 'right' || a === 'nextTab') step(1);
  });
  const table = (head: string, rows: readonly ControlRow[]) => (
    <table className="controls-table">
      <thead>
        <tr><th>{head}</th><th>{kind === 'tank' && head !== '共通' ? 'キーボード・マウス' : 'キーボード'}</th><th>ゲームパッド</th><th>スマホ</th></tr>
      </thead>
      <tbody className="stagger">
        {rows.map(([a, k, p, t]) => (
          <tr key={a}><td>{a}</td><td><kbd>{k}</kbd></td><td><kbd>{p}</kbd></td><td><kbd>{t}</kbd></td></tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <div className="screen panel-screen">
      <ScreenHead jp="操作方法" en="CONTROLS" />
      <div className="panel wide controls">
        <div className="tabs" role="tablist">
          {CONTROL_KINDS.map((k) => (
            <button key={k} role="tab" aria-selected={k === kind} data-kind={k} className={k === kind ? 'on' : ''} onClick={() => show(k)}>{KIND_TRAITS[k].label}</button>
          ))}
        </div>
        <div className="controls-kind" key={kind}>
          {table(KIND_TRAITS[kind].label, controlsOfKind(kind))}
          <p className="controls-note"><b>スマホ</b>{TOUCH_NOTE[kind]}</p>
        </div>
        {table('共通', COMMON_CONTROLS)}
        {kind === 'car' && (
          <div className="drift-guide">
            <h3>ドリフトのコツ</h3>
            <ol>
              {DRIFT_STEPS.map(([name, text]) => (
                <li key={name}><b>{name}</b>{text}</li>
              ))}
            </ol>
            <p>運転アシスト「標準」ではカウンターステアとスピン防止が補助されます（設定で変更可）。</p>
          </div>
        )}
      </div>
      <Hint items={[['lr', '種類'], ['ok', '閉じる']]} />
    </div>
  );
}

