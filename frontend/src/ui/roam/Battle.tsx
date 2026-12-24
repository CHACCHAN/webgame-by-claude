import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { RoamBattle, RoamChallenge } from '../../api/roam';
import type { TimeOfDay } from '../../game/render/Environment';
import { roughly, type Offer } from '../../game/roam/sprint';
import { ROAM_PHRASES } from '../../game/roam/phrases';
import { COURSE_ORDER, COURSES, type CourseId } from '../../game/track/courses';
import { CAR_SPECS } from '../../game/vehicle/carSpecs';
import { roam, roamNet, roamServerNow, useRoam } from '../../store/roam';
import { currentCourseId, useSettings } from '../../store/settings';
import { formatTime } from '../format';
import { gameHolder } from '../GameCanvas';
import { FocusFrame } from '../kit';
import { CONDITIONS } from '../screens/RaceSetup';
import { sfx } from '../sfx';
import { hoverSelect } from '../useMenuInput';
import { cardShown, closeCard, closePanel, takeOn } from './link';
import { seatClass } from './marks';
import { about, metres } from './units';
import { useRoamUi } from './view';
import { usePanelInput } from './usePanelInput';

/** Battles in the free mode: asking for one, being asked, waiting for the answer, the result; and the phrases. */

const sky = (t: TimeOfDay) => CONDITIONS.find((c) => c.id === t)!.jp;
const carName = (id: keyof typeof CAR_SPECS) => CAR_SPECS[id]?.name ?? '';

/** A bar that runs out until a moment of the server's clock; the seconds beside it. */
function RunsOut({ until, whole }: { until: number; whole: number }) {
  const bar = useRef<HTMLElement>(null), left = useRef<HTMLElement>(null);
  useEffect(() => {
    let raf = 0, was = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const ms = Math.max(0, until - roamServerNow()), s = String(Math.ceil(ms / 1000));
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, ms / whole).toFixed(3)})`;
      if (left.current && s !== was) left.current.textContent = was = s;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [until, whole]);
  return <div className="rm-runs"><b ref={left} /><span><i ref={bar} /></span></div>;
}

/** what is asked for, in a line: a sprint's goal, how far, how long; or the course */
function useWhat(c: RoamChallenge | null) {
  return useMemo(() => {
    if (!c) return null;
    if (c.kind === 'course') return { kind: 'コースで対戦', goal: COURSES[c.track_id as CourseId]?.name ?? '', far: '専用のルームに移ります' };
    const goal = (c.route && gameHolder.game?.roam?.goalOf(c.route)) || '新宿区内', m = c.route?.length_m ?? 0;
    return { kind: '市街スプリント', goal, far: `${metres(m)}・${about(roughly(m, 0))}` };
  }, [c]);
}

/** Somebody asks for a battle: who, with what, where to. The road stays free under it and the driving goes on. */
export function AskedCard({ touch }: { touch: boolean }) {
  const asked = useRoam((s) => s.asked), members = useRoam((s) => s.members), limits = useRoam((s) => s.limits), busy = useRoam((s) => s.busy), what = useWhat(asked);
  if (!asked || !what) return null;
  const from = members.find((m) => m.id === asked.from), more = asked.to.length - 1;
  return (
    <div className="rm-card cut asked" role="dialog" aria-label="対戦の申し込み">
      <div className="rc-who">
        <i className={seatClass(from?.slot ?? 0)} />
        <b>{from?.name ?? '？'}</b>
        <span>から対戦の申し込み</span>
        <em>{from ? carName(from.car_id) : ''}</em>
      </div>
      <div className="rc-what">
        <small>{what.kind}{more > 0 ? `・ほか${more}人も招待中` : ''}</small>
        <b>{what.goal}</b>
        <span>{what.far}　{sky(asked.time_of_day)}</span>
      </div>
      <div className="rc-act">
        <button type="button" className="cta small yes" disabled={busy} onClick={() => sayYes()}>{!touch && <><kbd className="k-key">Y</kbd><kbd className="k-pad pad">→</kbd></>}受ける</button>
        <button type="button" className="cta small ghost" disabled={busy} onClick={() => sayNo()}>{!touch && <><kbd className="k-key">N</kbd><kbd className="k-pad pad">←</kbd></>}断る</button>
        <RunsOut until={asked.expires_at_ms} whole={limits?.ask_ms ?? 25_000} />
      </div>
    </div>
  );
}

/** Our own request: who has said what so far. */
export function AskingPlate() {
  const asking = useRoam((s) => s.asking), members = useRoam((s) => s.members), limits = useRoam((s) => s.limits), what = useWhat(asking);
  if (!asking || !what) return null;
  return (
    <div className="rm-card cut asking">
      <div className="rc-what">
        <small>返事を待っています</small>
        <b>{what.goal}</b>
        <span>{what.far}</span>
      </div>
      <ul className="rc-asked">
        {asking.to.map((t) => {
          const m = members.find((x) => x.id === t.id);
          return <li key={t.id} className={t.accept === null ? '' : t.accept ? 'yes' : 'no'}><i className={seatClass(m?.slot ?? 0)} /><b>{m?.name ?? '？'}</b><em>{t.accept === null ? '…' : t.accept ? '受けた' : '見送り'}</em></li>;
        })}
      </ul>
      <div className="rc-act">
        <button type="button" className="cta small ghost" onClick={() => sayNo()}><kbd className="k-key">N</kbd><kbd className="k-pad pad">←</kbd>取り消し</button>
        <RunsOut until={asking.expires_at_ms} whole={limits?.ask_ms ?? 25_000} />
      </div>
    </div>
  );
}

/** in a battle, or before its card; not any more once that was closed */
export function useInBattle() {
  const id = useRoam((s) => s.battle?.id), away = useRoamUi((s) => s.putAway);
  return id !== undefined && id !== away;
}

/** a result goes by itself after this (ms) */
const RESULT_MS = 22_000;

/** One's own race is over: who is still on the way, and in the end everybody's time. Driving goes on under it, and it can be closed. */
export function ResultCard() {
  const battle = useRoam((s) => s.battle), self = useRoam((s) => s.selfId), away = useRoamUi((s) => s.putAway);
  const mine = battle?.racers.find((r) => r.id === self), done = !!battle && battle.status !== 'racing', out = !!mine && (mine.finish_ms !== null || mine.retired);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => roam.dismiss(), RESULT_MS);
    return () => clearTimeout(t);
  }, [done, battle?.id]);
  if (!battle || (!done && !out) || battle.id === away) return null;
  if (battle.status === 'void') {
    return (
      <div className="rm-card cut result void">
        <div className="rc-what"><small>対戦結果</small><b>成立しませんでした</b><span>ゴールした人がいませんでした</span></div>
        <Close />
      </div>
    );
  }
  const rows = ranked(battle), place = mine?.place ?? null;
  return (
    <div className={`rm-card cut result${done ? ' done' : ''}`}>
      <div className="rc-what">
        <small>{done ? '対戦結果' : 'ほかの人を待っています'}</small>
        {done && <b>{place === 1 ? (battle.racers.length > 1 ? '勝利' : '完走') : place ? `${place}位` : 'リタイア'}</b>}
        <span>{gameHolder.game?.roam?.goalOf(battle.route) || 'ゴール'}まで {metres(battle.route.length_m)}</span>
      </div>
      <ol className="rc-times">
        {rows.map((r) => (
          <li key={r.id} className={r.id === self ? 'me' : ''}>
            <span className="pos">{r.place ?? (r.retired ? '−' : '…')}</span>
            <i className={r.id === self ? 'seat own' : seatClass(r.slot)} />
            <b>{r.name}</b>
            <small>{carName(r.car_id)}</small>
            <em>{r.finish_ms !== null ? formatTime(r.finish_ms) : r.retired ? 'リタイア' : done ? '勝ち残り' : '走行中'}</em>
          </li>
        ))}
      </ol>
      <Close>{!done && <RunsOut until={battle.ends_at_ms} whole={Math.max(1, battle.ends_at_ms - battle.start_at_ms)} />}</Close>
    </div>
  );
}
const ranked = (b: RoamBattle) => [...b.racers].sort((x, y) => (x.finish_ms ?? (x.retired ? 2e9 : 1e9)) - (y.finish_ms ?? (y.retired ? 2e9 : 1e9)));
const Close = ({ children }: { children?: ReactNode }) => <div className="rc-act"><button type="button" className="cta small ghost" onClick={() => sayNo()}><kbd className="k-key">N</kbd><kbd className="k-pad pad">←</kbd>閉じる</button>{children}</div>;

/** Y, the cross to the right, the button: what waits for a yes gets one. False: nothing does. */
export function sayYes(): boolean {
  const s = useRoam.getState();
  if (!s.asked) return false;
  sfx.confirm();
  void takeOn();
  return true;
}
/** N, the cross to the left, the button: a request declined, one's own taken back, a result or the wait for it put away. */
export function sayNo(): boolean {
  const s = useRoam.getState();
  if (s.asked) return sfx.back(), void roam.answer(false), true;
  if (s.asking) return sfx.back(), void roam.withdraw(), true;
  if (cardShown()) return sfx.back(), closeCard(), true;
  return false;
}

// ---------------------------------------------------------------- asking

const NO_PLACE = 'ここからはスタートできる場所が見つかりません。広い通りに出てから、もう一度どうぞ。';
const NO_ROUTE = 'そのゴールまで走れる道が見つかりません。別のゴールを選んでください。';

/** 対戦を申し込む: worked with the arrows while driving; the cursor stands on the button, so two keys are enough. */
export function AskPanel() {
  const limits = useRoam((s) => s.limits), error = useRoam((s) => s.error), members = useRoam((s) => s.members);
  const drive = gameHolder.game?.roam ?? null;
  // whoever is in reach as it opens and takes requests, the nearest first
  const [near] = useState(() => roamNet.peers().filter((p) => roamNet.inRange(p.id) && !p.inBattle && drive?.accepting(p.id)).slice(0, 6).map((p) => ({ id: p.id, name: p.name, slot: p.slot, car: p.car })));
  const most = Math.min(limits?.max_asked ?? 3, near.length);
  const [to, setTo] = useState<number[]>(() => near.slice(0, 1).map((p) => p.id));
  const [kind, setKind] = useState<'sprint' | 'course'>('sprint');
  const [pick, setPick] = useState(0);
  // (worked out right after the panel has come up, not in the same moment: some 20–50 ms)
  const [found, setFound] = useState<{ pick: number; list: Offer[] } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setFound({ pick, list: drive?.offers(pick) ?? [] }), 30);
    return () => clearTimeout(t);
  }, [drive, pick]);
  const offers = found?.pick === pick ? found.list : null;
  const [goal, setGoal] = useState(0);
  const [course, setCourse] = useState(() => Math.max(0, COURSE_ORDER.indexOf(currentCourseId() as never)));
  const [tod, setTod] = useState<TimeOfDay>(useSettings.getState().timeOfDay);
  const [row, setRow] = useState(4);
  const [planning, setPlanning] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    roam.clearError();
    return () => void (here.current = false);
  }, []);
  const there = to.filter((id) => members.some((m) => m.id === id)), offer = offers?.[goal] ?? null;

  const send = async () => {
    if (planning || !there.length || !drive) return sfx.deny();
    sfx.confirm();
    setWhy(null);
    roam.clearError();
    setPlanning(true);
    let ok = false;
    if (kind === 'course') ok = await roam.ask({ kind: 'course', to: there, time_of_day: tod, track_id: COURSE_ORDER[course] });
    else {
      const chosen = offer ?? drive.offers(pick)[goal], plan = chosen ? await drive.plan(chosen.goal, there) : null;
      if (!here.current) return;
      if (plan) ok = await roam.ask({ kind: 'sprint', to: there, time_of_day: tod, route: plan.route });
      else setWhy(chosen ? NO_PLACE : NO_ROUTE);
    }
    if (!here.current) return;
    setPlanning(false);
    if (ok) closePanel();
    else sfx.deny();
  };
  /** another choice in a row (a finger's tap is on a row the cursor is not on yet) */
  const step = (d: 1 | -1, k = row) => {
    sfx.tab();
    if (k === 0) setTo(near.slice(0, ((there.length - 1 + d + most) % most) + 1).map((p) => p.id));
    if (k === 1) setKind((was) => (was === 'sprint' ? 'course' : 'sprint'));
    if (k === 2 && kind === 'course') setCourse((c) => (c + d + COURSE_ORDER.length) % COURSE_ORDER.length);
    if (k === 2 && kind === 'sprint') {
      // (past the last one: other goals)
      if (!offers) return;
      if (goal + d >= offers.length || goal + d < 0) setPick((p) => p + 1), setGoal(0);
      else setGoal(goal + d);
    }
    if (k === 3) setTod((t) => CONDITIONS[(CONDITIONS.findIndex((c) => c.id === t) + d + CONDITIONS.length) % CONDITIONS.length].id);
  };
  const toggle = (id: number) => {
    sfx.tab();
    setTo((t) => (t.includes(id) ? (t.length > 1 ? t.filter((x) => x !== id) : t) : t.length < most ? [...t, id] : [...t.slice(1), id]));
  };
  usePanelInput((a) => {
    if (a === 'up' || a === 'down') { setRow((r) => (r + (a === 'up' ? 4 : 1)) % 5); sfx.move(); }
    if (a === 'left') step(-1);
    if (a === 'right') step(1);
    if (a === 'confirm') { if (row === 4) void send(); else setRow(4), sfx.move(); }
    if (a === 'back') { sfx.back(); closePanel(); }
  });
  const c = COURSES[COURSE_ORDER[course]];
  // (called, not components: one made anew at every render would lose the click it is in the middle of)
  const line = (k: number, label: string, children: ReactNode) => (
    <div className={`rp-row${row === k ? ' active' : ''}`} {...hoverSelect(() => setRow(k))}><span className="rp-label">{label}</span>{children}</div>
  );
  const turn = (k: number, children: ReactNode) => (
    <div className="rp-turn">
      <button type="button" aria-label="前へ" onClick={() => { setRow(k); step(-1, k); }}>‹</button>
      <div>{children}</div>
      <button type="button" aria-label="次へ" onClick={() => { setRow(k); step(1, k); }}>›</button>
    </div>
  );
  return (
    <div className="rm-panel cut ask" role="dialog" aria-label="対戦を申し込む">
      <header><b>対戦を申し込む</b><button type="button" className="rp-x" aria-label="閉じる" onClick={() => { sfx.back(); closePanel(); }}>×</button></header>
      {!near.length ? (
        <p className="rp-none">対戦を申し込める人が近くにいません。60 m 以内に近づいてください。</p>
      ) : (
        <div className="focus-box">
          {line(0, '相手', (
            <div className="rp-who">
              {near.map((p) => (
                <button key={p.id} type="button" className={there.includes(p.id) ? 'on' : ''} onClick={() => { setRow(0); toggle(p.id); }}><i className={seatClass(p.slot)} />{p.name}</button>
              ))}
            </div>
          ))}
          {line(1, '種目', turn(1, <><b>{kind === 'sprint' ? '市街スプリント' : 'コースで対戦'}</b><small>{kind === 'sprint' ? '街なかをゴールまで競います' : 'コースで競い、街へ戻れます'}</small></>))}
          {line(2, kind === 'sprint' ? 'ゴール' : 'コース', turn(2, kind === 'sprint'
            ? <><b className="name">{offer?.goal.name ?? (offers ? '見つかりません' : '…')}</b><small>{offer ? `${metres(offer.length)}・${about(offer.seconds)}` : ''}</small></>
            : <><b className="name">{c.name}</b><small>{c.tagline}</small></>))}
          {line(3, '時間帯・天候', turn(3, <b>{sky(tod)}</b>))}
          <div className={`rp-row go${row === 4 ? ' active' : ''}`} {...hoverSelect(() => setRow(4))}>
            <button type="button" className={`cta small${row === 4 ? ' focus' : ''}`} disabled={planning} onClick={() => { setRow(4); void send(); }}>
              {planning ? <><i className="busy-glyph" />{kind === 'sprint' ? 'ルートを準備中' : '送信中'}</> : there.length > 1 ? `${there.length}人に申し込む` : '申し込む'}
            </button>
          </div>
          <FocusFrame on=".rp-row.active" deps={[row, kind, near.length]} kind="row" />
        </div>
      )}
      {(why ?? error) && <p className="rp-why">{why ?? error}</p>}
      <footer><span><kbd className="k-key">↑↓</kbd><kbd className="k-key">←→</kbd><kbd className="k-pad pad wide">十字</kbd>選ぶ</span><span><kbd className="k-key">Enter</kbd><kbd className="k-pad pad">A</kbd>決定</span><span><kbd className="k-key">Esc</kbd><kbd className="k-pad pad">B</kbd>閉じる</span></footer>
    </div>
  );
}

// ---------------------------------------------------------------- phrases

const COLUMNS = 2;

/** 定型文: a digit, or the arrows and Enter. */
export function SayPanel() {
  const [i, setI] = useState(0), live = useRoam((s) => s.status === 'online'), count = ROAM_PHRASES.length;
  const say = (k: number) => {
    if (!ROAM_PHRASES[k]) return;
    if (!live || !roam.say(k)) return sfx.deny();
    closePanel();
  };
  usePanelInput((a) => {
    if (a === 'up' || a === 'down') { setI((k) => (k + (a === 'up' ? count - COLUMNS + (count % COLUMNS) : COLUMNS)) % count); sfx.move(); }
    if (a === 'left' || a === 'right') { setI((k) => (k + (a === 'left' ? count - 1 : 1)) % count); sfx.move(); }
    if (a === 'confirm') say(i);
    if (a === 'back') { sfx.back(); closePanel(); }
    if (a.startsWith('digit')) say((Number(a.slice(5)) + 9) % 10);
  });
  return (
    <div className="rm-panel cut say" role="dialog" aria-label="定型文">
      <header><b>定型文</b><button type="button" className="rp-x" aria-label="閉じる" onClick={() => { sfx.back(); closePanel(); }}>×</button></header>
      <div className="focus-box rp-say">
        {ROAM_PHRASES.map((t, k) => (
          <button key={t} type="button" className={k === i ? 'active' : ''} disabled={!live} {...hoverSelect(() => setI(k))} onClick={() => say(k)}>
            <kbd className="k-key">{k < 10 ? (k + 1) % 10 : ''}</kbd>{t}
          </button>
        ))}
        <FocusFrame on="button.active" deps={[i]} kind="row" />
      </div>
      {!live && <p className="rp-why">いまは街の回線につながっていないため、話せません。</p>}
      <footer><span><kbd className="k-key">1–0</kbd><kbd className="k-pad pad wide">十字</kbd>選ぶ</span><span><kbd className="k-key">Enter</kbd><kbd className="k-pad pad">A</kbd>話す</span><span><kbd className="k-key">Esc</kbd><kbd className="k-pad pad">B</kbd>閉じる</span></footer>
    </div>
  );
}
