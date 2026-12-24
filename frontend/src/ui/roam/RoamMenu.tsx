import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CAR_SPECS, gearChoice } from '../../game/vehicle/carSpecs';
import { COURSES } from '../../game/track/courses';
import { pieceOf } from '../../game/roam/stereo';
import { useApp } from '../../store/app';
import { roam, useRoam } from '../../store/roam';
import { useSettings } from '../../store/settings';
import { controlsOf, type ControlRow } from '../controls';
import { fullscreenSupported, toggleFullscreen, useFullscreen } from '../fullscreen';
import { gameHolder } from '../GameCanvas';
import { FocusFrame, Hint, ScreenHead } from '../kit';
import { CONDITIONS, ConditionsSelect } from '../screens/RaceSetup';
import { sfx } from '../sfx';
import { hoverSelect, useMenuInput } from '../useMenuInput';
import { changeVehicle, closePanel, closeTown, openPanel, turnDial } from './link';
import { TOWN_WORDS } from './RoamFlow';
import { tell, useRoamUi } from './view';

/** The free mode's pause menu. The town goes on behind it (others drive in it): the vehicle is brought to a halt, that is all. */

let last = 0;

export function RoamMenu({ touch }: { touch: boolean }) {
  const [i, setI] = useState(last), [leaving, setLeaving] = useState(false);
  const { carId } = useApp(), full = useFullscreen(), autoShift = useSettings((s) => s.autoShift), time = useSettings((s) => s.timeOfDay), piece = pieceOf(useSettings((s) => s.stereo));
  const status = useRoam((s) => s.status), code = useRoam((s) => s.code), n = useRoam((s) => s.members.length), battle = useRoam((s) => s.battle), asked = useRoam((s) => !!s.asking || !!s.asked || !!s.battle), self = useRoam((s) => s.selfId), accepts = useRoamUi((s) => s.accepts);
  const racing = !!battle && battle.status === 'racing' && !!battle.racers.find((r) => r.id === self && r.finish_ms === null && !r.retired);
  const gears = () => {
    const auto = !autoShift, game = gameHolder.game;
    useSettings.getState().set({ autoShift: auto });
    if (game) game.autoShift = auto;
    if (game?.playerSim) game.playerSim.autoShift = auto;
  };
  const open = () => {
    useRoamUi.setState({ accepts: !accepts });
    void roam.update({ accepts: !accepts });
  };
  const quit = () => {
    // (in a battle a second word is asked for: it is given up with this)
    if (racing && !leaving) return setLeaving(true);
    void closeTown();
  };
  const rows: { id: string; jp: string; now?: string; act: (step: 1 | -1) => void; turns?: boolean }[] = [
    { id: 'go', jp: '走行に戻る', act: closePanel },
    { id: 'map', jp: '地図を開く', act: () => openPanel('map') },
    ...(racing
      ? [{ id: 'retire', jp: '対戦をリタイアする', act: () => { void roam.retire(); tell('news', '対戦をリタイアしました'); closePanel(); } }]
      : [
          { id: 'car', jp: '乗り物を替える', now: CAR_SPECS[carId]?.name, act: changeVehicle },
          { id: 'sky', jp: '時間帯・天候', now: CONDITIONS.find((c) => c.id === time)?.jp, act: () => openPanel('sky') },
          ...(asked ? [] : [{ id: 'photo', jp: 'フォトモード', act: () => openPanel('photo') }]),
        ]),
    ...(gearChoice(CAR_SPECS[carId]) ? [{ id: 'gears', jp: '変速', now: autoShift ? 'AT（自動）' : 'MT（手動）', act: gears, turns: true }] : []),
    ...(status === 'online' && !racing ? [{ id: 'code', jp: '別の街へ移る', now: `いまの街 ${code}`, act: () => openPanel('code') }] : []),
    { id: 'stereo', jp: 'カーラジオ', now: piece.jp, act: turnDial, turns: true },
    { id: 'accepts', jp: '対戦の申し込み', now: accepts ? '受け付ける' : '受け付けない', act: open, turns: true },
    { id: 'keys', jp: '操作方法', act: () => openPanel('keys') },
    ...(fullscreenSupported() ? [{ id: 'full', jp: '全画面表示', now: full ? 'オン' : 'オフ', act: toggleFullscreen, turns: true }] : []),
    { id: 'quit', jp: leaving ? '対戦を棄権して街を出る' : '街を出る', act: quit },
  ];
  const at = Math.min(i, rows.length - 1);
  const run = (k: number, step: 1 | -1 = 1) => {
    last = rows[k].id === 'go' || rows[k].id === 'quit' || rows[k].id === 'retire' ? 0 : k;
    (rows[k].turns ? sfx.tab : sfx.confirm)();
    rows[k].act(step);
  };
  useMenuInput((a) => {
    if (a === 'up') { setI((at + rows.length - 1) % rows.length); setLeaving(false); sfx.move(); }
    if (a === 'down') { setI((at + 1) % rows.length); setLeaving(false); sfx.move(); }
    if ((a === 'left' || a === 'right') && rows[at].turns) run(at, a === 'left' ? -1 : 1);
    if (a === 'confirm') run(at);
    if (a === 'back') { sfx.back(); closePanel(); }
  });
  return (
    <div className="screen pause roam-menu" data-wipe="none">
      <div className="pause-box">
        <div className="pause-title">MENU</div>
        <div className="pause-sub">{status === 'online' ? `新宿区・${n}人が走行中（街は動き続けています）` : '新宿区・オフライン走行中'}</div>
        <div className="focus-box">
          <ul className="menu-list compact">
            {rows.map((r, k) => (
              <li key={r.id} className={k === at ? 'active' : ''} {...hoverSelect(() => setI(k))} onClick={() => { setI(k); run(k); }}>
                <span className="mi-jp big">{r.jp}</span>
                {r.now && <em>{r.turns ? `‹ ${r.now} ›` : r.now}</em>}
              </li>
            ))}
          </ul>
          <FocusFrame on="li.active" deps={[at, rows.length]} kind="row" />
        </div>
      </div>
      {!touch && <Hint items={[['ud', '選択'], ['ok', '決定']]} />}
    </div>
  );
}

/** 時間帯・天候 over the running town: the street behind the list changes as the cursor rests; every player has their own. */
export function RoamSkyPanel({ touch }: { touch: boolean }) {
  const drive = gameHolder.game?.roam;
  const back = () => {
    drive?.setTime(useSettings.getState().timeOfDay);
    openPanel('menu');
  };
  return (<>
    <ConditionsSelect
      head={<ScreenHead jp="時間帯・天候" en="TIME & WEATHER" note="あなたの画面だけが変わります" />}
      course={COURSES.shinjuku}
      initial={useSettings.getState().timeOfDay}
      current={useSettings.getState().timeOfDay}
      words={TOWN_WORDS}
      onLook={(tod) => drive?.setTime(tod)}
      onChoose={(tod) => {
        useSettings.getState().set({ timeOfDay: tod });
        drive?.setTime(tod);
        void roam.update({ time_of_day: tod });
        closePanel();
      }}
      onBack={back}
    />
    {touch && <button type="button" className="touch-back rm-back" onClick={() => (sfx.back(), back())}>◀ 戻る</button>}
  </>);
}

/** 別の街へ移る: a town has 24 seats and a code; friends who say theirs drive in the same one. */
export function RoamCodePanel() {
  const code = useRoam((s) => s.code), busy = useRoam((s) => s.busy), error = useRoam((s) => s.error);
  const [typed, setTyped] = useState(''), field = useRef<HTMLInputElement>(null);
  const back = () => (sfx.back(), openPanel('menu'));
  useEffect(() => {
    roam.clearError();
    field.current?.focus({ preventScroll: true });
  }, []);
  useMenuInput((a) => {
    if (a === 'back') back();
  });
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !typed) return;
    if (typed === code) return sfx.deny();
    sfx.confirm();
    if (!(await roam.move(typed))) return sfx.deny();
    tell('news', `街 ${typed} に移りました`);
    closePanel();
  };
  return (
    <div className="screen pause roam-code" data-wipe="none">
      <div className="pause-box">
        <div className="pause-sub">別の街へ移る</div>
        <p>いまいる街のコードは <b>{code}</b> です。伝えると、同じ街に来てもらえます。友だちのコードを入れると、いまの場所のまま友だちの街へ移ります。</p>
        <form className="ol-row" onSubmit={(e) => void go(e)}>
          <input ref={field} className="ol-code" maxLength={8} value={typed} placeholder="ABCDE" autoComplete="off" autoCapitalize="characters" aria-label="街のコード"
            onChange={(e) => setTyped(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            onKeyDown={(e) => (e.stopPropagation(), e.key === 'Escape' && back())} onKeyUp={(e) => e.stopPropagation()} />
          <button className="cta small" type="submit" disabled={busy || !typed}>{busy ? '移動中' : 'この街へ移る'}</button>
        </form>
        {error && <p className="rp-why">{error}</p>}
        <button type="button" className="cta small ghost" onClick={back}>戻る</button>
      </div>
    </div>
  );
}

/** action, keyboard, gamepad, touch screen */
/** what the free mode has besides the driving (that is the vehicle's own: `controlsOf`) */
const OWN: readonly ControlRow[] = [
  ['道に復帰', 'R', 'Back', '右上 復帰'],
  ['対戦を申し込む（近くの人に）', 'B', '十字キー↓', '対戦'],
  ['申し込みを受ける / 断る', 'Y / N', '十字キー→ / ←', 'カードのボタン'],
  ['地図・目的地', 'M', '十字キー→', '左上の地図'],
  ['定型文で話す', 'T', '十字キー←', '定型文'],
  ['カーラジオの次の曲', 'J', '左スティック押し込み', 'メニュー'],
  ['フォトモード', 'K', 'メニュー', 'メニュー'],
  ['メニュー', 'Esc / P', 'Start', '右上 II'],
];

export function RoamKeysPanel({ touch }: { touch: boolean }) {
  const spec = CAR_SPECS[useApp((s) => s.carId)], manual = !useSettings((s) => s.autoShift);
  const rows = [...controlsOf(spec, manual, false).filter(([, key]) => !OWN.some((o) => o[1] === key)).map((r): ControlRow => (r[1] === 'H' && r[3] === '—' ? [r[0], r[1], r[2], 'ホーン'] : r)), ...OWN].filter((r) => !touch || r[3] !== '—');
  useMenuInput((a) => {
    if (a === 'back' || a === 'confirm') { sfx.back(); openPanel('menu'); }
  });
  return (
    <div className="screen pause roam-keys" data-wipe="none">
      <div className="pause-box">
        <div className="pause-sub">フリーモードの操作</div>
        <table className="controls-table">
          <thead><tr><th>操作</th>{touch ? <th>タッチ</th> : <><th>キーボード</th><th>ゲームパッド</th></>}</tr></thead>
          <tbody>
            {rows.map(([what, key, pad, tap]) => (
              <tr key={what}><td>{what}</td>{touch ? <td>{tap}</td> : <><td><kbd>{key}</kbd></td><td><kbd>{pad}</kbd></td></>}</tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="cta small" onClick={() => { sfx.back(); openPanel('menu'); }}>戻る</button>
      </div>
    </div>
  );
}
