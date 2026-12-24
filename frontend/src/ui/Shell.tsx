import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp, type Screen } from '../store/app';
import { currentCourseId, useSettings } from '../store/settings';
import { dismissRoomNotice, useOnline } from '../store/online';
import { COURSES } from '../game/track/courses';
import { CAR_SPECS, gearChoice } from '../game/vehicle/carSpecs';
import { fullscreenSupported, toggleFullscreen, useFullscreen } from './fullscreen';
import { Notice, PadKey } from './kit';
import { dismissNotice, useAccount } from '../store/account';
import { cameFromCity } from '../store/roam';

/**
 * The shell around every menu screen: the trail at the top (where you are, and what was chosen on the way), back
 * and fullscreen always bottom left. The screens themselves print the heading and the hint bar.
 */

interface Crumb {
  en: string;
  /** the step's name, or the choice made there once it is behind */
  jp: string;
  state: 'done' | 'now' | 'todo';
}

const MODE_JP = { time_attack: 'タイムアタック', rival: 'ライバルバトル', ghost: 'ゴーストバトル', online: 'オンライン対戦' } as const;
const TOD_JP = { night: '深夜・晴れ', rain: '深夜・雨', dawn: '夜明け' } as const;
const PLACES: Partial<Record<Screen, [string, string]>> = {
  cars: ['CAR LIST', '車両一覧'],
  settings: ['SETTINGS', '設定'],
  controls: ['CONTROLS', '操作方法'],
  about: ['ABOUT', 'このゲームについて'],
  leaderboard: ['RANKING', 'ランキング'],
};
/** the screens of the way to a race, in order (the ghost list only in ghost battles, the rival only in rival battles) */
const FLOW: Screen[] = ['courses', 'conditions', 'leaderboard', 'garage', 'transmission', 'rivals'];

/** the way into the free mode, in order (AT / MT only where the vehicle leaves the choice) */
const ROAM_FLOW: Screen[] = ['roamLoad', 'roamCar', 'roamSky', 'roamGear'];

function useTrail(): Crumb[] {
  const { screen, mode, carId, ghostChoice } = useApp();
  const tod = useSettings((s) => s.timeOfDay);
  const autoShift = useSettings((s) => s.autoShift);
  const room = useOnline((s) => s.room);
  const menu: Crumb = { en: 'MENU', jp: 'メインメニュー', state: screen === 'modes' ? 'now' : 'done' };
  if (screen === 'modes') return [menu];
  if (screen === 'online' || screen === 'onlineRoom' || screen === 'onlineResults') {
    const out: Crumb[] = [menu, { en: 'ONLINE', jp: 'オンライン対戦', state: screen === 'online' ? 'now' : 'done' }];
    if (screen !== 'online') out.push({ en: 'ROOM', jp: room ? `ルーム ${room.code}` : 'ルーム', state: screen === 'onlineRoom' ? 'now' : 'done' });
    if (screen === 'onlineResults') out.push({ en: 'RESULT', jp: 'リザルト', state: 'now' });
    return out;
  }
  if (ROAM_FLOW.includes(screen)) {
    const steps: { screen: Screen; en: string; name: string; chosen: string }[] = [
      { screen: 'roamLoad', en: 'TOWN', name: '新宿区', chosen: '新宿区' },
      { screen: 'roamCar', en: 'MACHINE', name: '車両', chosen: CAR_SPECS[carId].name },
      { screen: 'roamSky', en: 'CONDITIONS', name: '時間帯・天候', chosen: TOD_JP[tod] },
      ...(gearChoice(CAR_SPECS[carId]) ? [{ screen: 'roamGear' as Screen, en: 'GEARBOX', name: '変速', chosen: '' }] : []),
    ];
    const at = steps.findIndex((s) => s.screen === screen);
    return [{ en: 'MODE', jp: 'フリーモード', state: 'done' }, ...steps.map((s, k): Crumb => ({ en: s.en, jp: k < at ? s.chosen : s.name, state: k < at ? 'done' : k === at ? 'now' : 'todo' }))];
  }
  const flowScreen = screen === 'loading' ? 'courses' : screen;
  const inFlow = FLOW.includes(flowScreen) && !(flowScreen === 'leaderboard' && mode !== 'ghost');
  if (!inFlow) {
    const place = PLACES[screen];
    return place ? [menu, { en: place[0], jp: place[1], state: 'now' }] : [menu];
  }
  const steps: { screen: Screen; en: string; name: string; chosen: string }[] = [
    { screen: 'courses', en: 'COURSE', name: 'コース', chosen: COURSES[currentCourseId()].name },
    { screen: 'conditions', en: 'CONDITIONS', name: '時間帯・天候', chosen: TOD_JP[tod] },
    ...(mode === 'ghost' ? [{ screen: 'leaderboard' as Screen, en: 'GHOST', name: 'ゴースト', chosen: ghostChoice?.label ?? '' }] : []),
    { screen: 'garage', en: 'MACHINE', name: '車両', chosen: CAR_SPECS[carId].name },
    ...(gearChoice(CAR_SPECS[carId]) ? [{ screen: 'transmission' as Screen, en: 'GEARBOX', name: '変速', chosen: autoShift ? 'AT' : 'MT' }] : []),
    ...(mode === 'rival' ? [{ screen: 'rivals' as Screen, en: 'RIVAL', name: 'ライバル', chosen: '' }] : []),
  ];
  const at = steps.findIndex((s) => s.screen === flowScreen);
  return [
    { en: 'MODE', jp: MODE_JP[mode], state: 'done' },
    ...steps.map((s, k): Crumb => ({ en: s.en, jp: k < at ? s.chosen : s.name, state: k < at ? 'done' : k === at ? 'now' : 'todo' })),
  ];
}

/** The trail and the course it is all about. */
export function ShellTop() {
  const trail = useTrail();
  const course = COURSES[currentCourseId()];
  useSettings((s) => s.courseId);
  const inTown = useApp((s) => ROAM_FLOW.includes(s.screen));
  const account = useAccount();
  return (
    <header className="shell-top">
      <span className="shell-mark">峠</span>
      <ol className="trail">
        {trail.map((c) => (
          <li key={c.en} className={c.state}>
            <small>{c.en}</small>
            <b>{c.jp}</b>
          </li>
        ))}
      </ol>
      <div className="shell-meta">
        {account.known && account.enabled && (
          <span className={`shell-who${account.member ? ' member' : ''}`}>
            {account.member ? <>PLAYER <b>{account.member.name}</b></> : 'GUEST'}
          </span>
        )}
        {inTown ? <>CITY <b>SHINJUKU</b></> : <>COURSE <b>{course.nameEn}</b></>}
      </div>
    </header>
  );
}

const BACK_LABEL: Partial<Record<Screen, string>> = { modes: 'タイトル', onlineRoom: '退出', onlineResults: 'ルームを出る' };

/**
 * Back and fullscreen, bottom left on every menu screen. Back sends Esc, which every screen maps to its own way
 * back; on a phone it is the only way (no Esc key there).
 */
export function ShellNav({ screen, back }: { screen: Screen; back: boolean }) {
  const fullscreen = useFullscreen();
  // (a picker over the screen: back closes that, whatever the screen's own back is called)
  const over = useApp((s) => s.over);
  return (
    <div className="shell-nav">
      {back && (
        <button
          className="touch-back"
          onPointerDown={(e) => {
            e.preventDefault();
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
          }}
        >
          ◀ {(!over && ((screen === 'onlineRoom' || screen === 'onlineResults') && cameFromCity() ? '街へ戻る' : BACK_LABEL[screen])) || '戻る'}
          <kbd className="k-key">Esc</kbd>
          <PadKey name="B" />
        </button>
      )}
      {fullscreenSupported() && (
        <button className="fs-toggle" onClick={toggleFullscreen} title="全画面表示の切り替え（F キー）">
          {fullscreen ? '全画面終了' : '全画面'}
        </button>
      )}
    </div>
  );
}

/**
 * A picker is up over the screen that mounted it (an online room's car select, its change of course): the shell's
 * back button closes the picker, and must not wear the screen's own word (退出).
 */
export function useOverScreen(on = true) {
  useEffect(() => {
    if (!on) return;
    useApp.getState().set({ over: true });
    return () => useApp.getState().set({ over: false });
  }, [on]);
}

/** how long the game must be busy before the mark shows (short work passes unseen), and its fade out */
const BUSY_DELAY = 150;
const BUSY_FADE = 260;

/**
 * The mark for work in the background the player waits for (`useApp().busy`: a model on its way, a course being
 * built): a turning mark and the label, in a corner, above every screen and the HUD, never in the way of the input.
 *
 * It must keep turning while the game holds the main thread (building a course, compiling shaders), so everything
 * that moves here is a CSS animation of `transform` / `opacity`, which the compositor runs by itself; the delay
 * before it shows is the animation's own delay, not a timer. (Whoever sets `busy` has to let one frame through
 * before the heavy work starts, or the mark is not on the screen yet.)
 */
export function BusyMark() {
  const busy = useApp((s) => s.busy);
  const label = useRef('');
  const since = useRef<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  if (busy !== null) label.current = busy;
  const on = busy !== null;
  useLayoutEffect(() => {
    if (on) {
      since.current = performance.now();
      setLeaving(false);
      return;
    }
    if (since.current === null) return;
    const seen = performance.now() - since.current > BUSY_DELAY;
    since.current = null;
    if (!seen) return;
    setLeaving(true);
    const t = setTimeout(() => setLeaving(false), BUSY_FADE);
    return () => clearTimeout(t);
  }, [on]);
  if (!on && !leaving) return null;
  return (
    <div className={`busy-mark${on ? '' : ' out'}`} role="status" aria-live="polite">
      <i className="busy-glyph" aria-hidden />
      <span>{label.current}</span>
    </div>
  );
}

/** how long the word about a login stays */
const NOTICE_MS = 8000;

/**
 * What the trip to Authentik came back with, said once over whatever screen the game opened on (a tap sends it
 * away; it goes by itself).
 */
export function AccountNotice() {
  const { notice, member, claimed } = useAccount();
  // (the game is still loading when the answer comes: the word waits for the title, and its time counts from there)
  const booting = useApp((s) => s.screen === 'boot');
  useEffect(() => {
    if (!notice || booting) return;
    const t = setTimeout(dismissNotice, NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice, booting]);
  if (!notice || booting || (notice === 'ok' && !member)) return null;
  return (
    <div className="account-notice" onClick={dismissNotice}>
      {notice === 'ok' ? (
        <Notice kind="info" title={`ログインしました：${member!.name}`}>
          記録とセーブデータはアカウントに保存されます。
          {claimed > 0 && ` ゲストのときの記録 ${claimed} 件を引き継ぎました。`}
        </Notice>
      ) : notice === 'denied' ? (
        <Notice kind="info" title="ログインを取りやめました">ゲストのまま遊べます。</Notice>
      ) : notice === 'off' ? (
        <Notice title="ログインは現在利用できません">ゲストのまま遊べます。</Notice>
      ) : (
        <Notice title="ログインできませんでした">時間をおいてもう一度お試しください。ゲストのままでも遊べます。</Notice>
      )}
    </div>
  );
}

/**
 * What the host of an online room changed (store/online.ts `RoomNotice`), said once to the members over whatever
 * the game shows then (the room, the loading screen of the new course): why the game loads, why a 準備完了 is gone.
 */
export function RoomNotice() {
  const notice = useOnline((s) => s.notice);
  // (while the new course is being built the word stays: its time counts from the return to the room, where it
  // says why the 準備完了 is gone)
  const loading = useApp((s) => !!s.loading);
  useEffect(() => {
    if (!notice || loading) return;
    const t = setTimeout(dismissRoomNotice, NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice, loading]);
  if (!notice) return null;
  const course = notice.course && COURSES[notice.course];
  const title = course
    ? `ホストがコースを「${course.name}」に変更しました`
    : notice.conditions
      ? `ホストが時間帯・天候を「${TOD_JP[notice.conditions]}」に変更しました`
      : 'ルームの設定が変更されました';
  return (
    <div className="account-notice room-notice" key={notice.n} onClick={dismissRoomNotice}>
      <Notice kind="info" title={title}>
        {course && notice.conditions && `時間帯・天候は「${TOD_JP[notice.conditions]}」です。`}
        {course && 'コースを読み込みます。'}
        {notice.replaced && `${CAR_SPECS[notice.replaced[0]].name} はこのコースを走れないため、エントリーを ${CAR_SPECS[notice.replaced[1]].name} に変更しました。`}
        {notice.unready && '準備完了は取り消されました。確認してもう一度押してください。'}
      </Notice>
    </div>
  );
}
