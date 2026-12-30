import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, loadPlayer } from '../../api/client';
import { ROAD, SHEET, TILE, PER } from '../../game/city/format';
import type { City } from '../../game/city/City';
import { fitBox, toScreen } from '../../game/roam/mapView';
import { RoamTown } from '../../game/roam/RoamTown';
import { COURSES } from '../../game/track/courses';
import { CAR_SPECS, gearChoice, roamVehicles } from '../../game/vehicle/carSpecs';
import { kindOf } from '../../game/vehicle/kinds';
import { useAccount } from '../../store/account';
import { useApp } from '../../store/app';
import { useSettings } from '../../store/settings';
import { gameHolder } from '../GameCanvas';
import { VehiclePicker } from '../garage/VehiclePicker';
import { FocusFrame, Hint, Notice, ScreenHead } from '../kit';
import { BootLog } from '../screens/Menus';
import { ConditionsSelect, GEARBOXES } from '../screens/RaceSetup';
import { sfx } from '../sfx';
import { ownKeys } from '../heldKeys';
import { useTouch } from '../touch';
import { hoverSelect, useMenuInput } from '../useMenuInput';
import { closeTown, driveOff, entered, keepVehicle, nameAsked, tryTownAgain } from './link';
import { CLOUD_CREDIT, MAP_CREDIT, TownMap } from './mapPaint';
import { token } from './marks';
import { useRoamUi } from './view';

/** The way into the free mode: the town is loaded, then the vehicle, its sky and its gears (`link.ts` leads through). */

/** what the files of the town say about it */
interface Facts {
  km: number;
  quarters: number;
  stations: number;
  crossings: number;
}
function factsOf(city: City): Facts {
  const town = RoamTown.of(city.files), { net } = town;
  let m = 0;
  net.streets.forEach((s, k) => {
    if (s.cls === ROAD.walk || s.cls === ROAD.motorway) return;
    const at = s.line.length >> 2 << 1;
    if (town.ward.inside(s.line[at] / 10, s.line[at + 1] / 10)) m += net.length[k];
  });
  return {
    km: Math.round(m / 1000),
    quarters: city.files.index.towns.filter((t) => t.name && town.ward.inside(t.x, t.z)).length,
    stations: town.finds.filter((f) => f.kind === 'station').length,
    crossings: new Set(town.crossings.filter((c) => town.ward.inside(c.x, c.z)).map((c) => c.name)).size,
  };
}

/** The ward as it is being built: its streets, and the blocks that stand already. */
function LoadMap({ onCity }: { onCity: (c: City) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tell = useRef(onCity);
  tell.current = onCity;
  useEffect(() => {
    let raf = 0, last = 0, told = false;
    const cyan = token('--c-cyan'), at = { x: 0, y: 0 };
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const c = ref.current, city = gameHolder.game?.city;
      if (!c || !city || t - last < 90) return;
      last = t;
      if (!told) (told = true), tell.current(city), c.classList.add('on');
      const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr), g = c.getContext('2d')!;
      if (!w || !h) return;
      if (c.width !== w || c.height !== h) (c.width = w), (c.height = h);
      const town = RoamTown.of(city.files), map = TownMap.of(city.files, town), v = fitBox(town.ward.box, w, h, 6 * dpr);
      map.draw(g, v, w, h);
      map.work();
      const block = (x: number, z: number, size: number, fill: number, edge: number) => {
        toScreen(v, x, z, at);
        const s = size * v.scale;
        g.fillStyle = `rgb(${cyan} / ${fill})`;
        g.fillRect(at.x, at.y, s, s);
        g.strokeStyle = `rgb(${cyan} / ${edge})`;
        g.lineWidth = dpr * 0.75;
        g.strokeRect(at.x, at.y, s, s);
      };
      for (const key of city.stream.far.keys()) {
        const [i, j] = key.split('_').map(Number);
        block(i * SHEET, j * SHEET, SHEET, 0.1, 0.35);
      }
      for (const key of city.stream.near.keys()) {
        const [i, j, k] = key.split('_').map(Number);
        block(i * SHEET + (k % PER) * TILE, j * SHEET + Math.floor(k / PER) * TILE, TILE, 0.42, 0.85);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="rl-map" aria-hidden />;
}

const TIPS = [
  '近くを走っている人には、キーひとつで対戦を申し込めます。',
  '地図を開いて場所を選ぶと、そこまでの道を案内します。一方通行も考えに入っています。',
  '駅・公園・名所のそばまで行くと「発見」として地図に残ります。',
  '信号は全員に同じ色で見えています。守るかどうかは、あなた次第です。',
];

/** from here on one is told that it takes long (ms; on the owner's machine the town stands in 6 to 10 s) */
const LONG = 30_000;

export function RoamLoadScreen() {
  const account = useAccount();
  const name = useRoamUi((s) => s.name), failed = useRoamUi((s) => s.failed);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [players, setPlayers] = useState(0);
  const [typed, setTyped] = useState('');
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const [long, setLong] = useState(false);
  const [keys] = useState(ownKeys);
  const asked = account.known && !account.member && name === null && !loadPlayer();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // (the last thing the loading waited for may be the name, or the server's word on who this is)
    if (!nameAsked()) entered();
  }, [account.known, account.member, name]);
  useEffect(() => {
    let here = true;
    // how many drive there now; without a server nothing is said
    api.roam.count().then((c) => here && setPlayers(c.players), () => undefined);
    return () => { here = false; };
  }, []);
  useEffect(() => {
    if (asked && failed === null) field.current?.focus({ preventScroll: true });
  }, [asked, failed]);
  useEffect(() => {
    if (failed !== null) return setLong(false);
    const t = setTimeout(() => setLong(true), LONG);
    return () => clearTimeout(t);
  }, [failed]);
  // (Esc, the pad's B, the shell's ◀ 戻る: the town is called off, or left if it stands already)
  const leave = () => {
    sfx.back();
    void closeTown();
  };
  useMenuInput((a) => {
    if (a === 'back') leave();
    if (a === 'confirm' && failed !== null) void tryTownAgain();
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    gameHolder.game?.initAudio();
    sfx.confirm();
    useRoamUi.setState({ name: typed.trim() });
  };
  return (
    <div className="screen boot roam-load">
      <LoadMap onCity={(c) => setFacts(factsOf(c))} />
      <div className="rl-head">
        <div className="cl-en">FREE ROAM ・ SHINJUKU</div>
        <div className="cl-name">東京都新宿区</div>
        <div className="cl-tag">本物の街路と町並みの中を、好きな乗り物で。</div>
      </div>
      {facts && (
        <dl className="rl-facts">
          <div><dt>走れる道</dt><dd>{facts.km}<small>km</small></dd></div>
          <div><dt>町</dt><dd>{facts.quarters}</dd></div>
          <div><dt>駅</dt><dd>{facts.stations}</dd></div>
          <div><dt>名前のある交差点</dt><dd>{facts.crossings}</dd></div>
        </dl>
      )}
      {players > 0 && <p className="rl-now"><i className="live-dot" />いま {players}人が走行中</p>}
      {asked && failed === null && (
        <form className="rl-name cut" onSubmit={submit}>
          <label htmlFor="roam-name">走り屋ネーム<small>16文字まで。街ですれ違う人に見える名前です。</small></label>
          <div className="ol-row">
            <input id="roam-name" ref={field} className="ol-name" maxLength={16} value={typed} placeholder="名無しの走り屋" autoComplete="off" onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => { e.stopPropagation(); keys(e); if (e.key === 'Escape') leave(); }} onKeyUp={(e) => e.stopPropagation()} />
            <button className="cta small" type="submit">この名前で街へ</button>
          </div>
        </form>
      )}
      {long && !asked && failed === null && (
        <p className="rl-long" role="status"><b>読み込みに時間がかかっています。</b>回線が遅いか、端末が混み合っているようです。このまま待つことも、「戻る」でモード選択へ戻ることもできます。</p>
      )}
      {failed === null ? <BootLog /> : (
        <Notice title="街のデータを読み込めませんでした" action={<><button className="mini" onClick={() => tryTownAgain()}>もう一度</button><button className="mini" onClick={() => void closeTown()}>モード選択へ</button></>}>
          <p>通信の状態を確かめて、もう一度お試しください。</p>
          <small>{failed}</small>
        </Notice>
      )}
      {!asked && failed === null && <div className="boot-tip"><b>ヒント</b>{tip}</div>}
      <p className="map-credit">{MAP_CREDIT}<br />{CLOUD_CREDIT}</p>
    </div>
  );
}

/** Which vehicle: everything but the fighters. Also from the pause menu, with the town going on (`inside`). */
export function RoamCarScreen() {
  const { go, set, carId, carColor } = useApp();
  const inside = useRoamUi((s) => s.inside), driven = useRoamUi((s) => s.driven);
  const vehicles = useMemo(() => roamVehicles(), []);
  useEffect(() => {
    void gameHolder.game?.audio?.playMusic('bgm_garage');
  }, []);
  return (
    <VehiclePicker
      title={inside ? '乗り換え' : '車両選択'}
      titleEn={inside ? 'CHANGE YOUR MACHINE' : 'SELECT YOUR MACHINE'}
      vehicles={vehicles}
      initial={vehicles.includes(carId) ? carId : vehicles[0]}
      initialColor={carColor}
      entered={inside ? driven?.carId : undefined}
      confirmLabel={inside ? 'これに乗り換える' : 'この車に決定'}
      onBrowse={(id, color) => set({ carId: id, carColor: color })}
      onConfirm={(id, color) => {
        set({ carId: id, carColor: color });
        if (inside) void driveOff();
        else go('roamSky');
      }}
      onBack={() => (inside ? keepVehicle() : void closeTown())}
    />
  );
}

/** the vehicle stands beside the screen's panel, whole at every turn of the camera (`right` > 0: on the left of the picture) */
function useFraming(right: number, zoom: number) {
  // (a layout effect, as the vehicle select's: the screen that comes sets its own framing only after this one's is given back)
  useLayoutEffect(() => {
    const game = gameHolder.game;
    if (!game) return;
    const before = game.garageFraming;
    game.garageFraming = { right, up: 0, zoom };
    return () => { game.garageFraming = before; };
  }, [right, zoom]);
}

/** The sky one drives under: one's own affair (a battle has the asker's). The street behind shows it. */
export function RoamSkyScreen() {
  const { go, carId } = useApp();
  useFraming(-2.1, 0.84);
  return (
    <ConditionsSelect
      head={<ScreenHead jp="時間帯・天候" en="TIME & WEATHER" note="新宿・いつでも変えられます" />}
      course={COURSES.shinjuku}
      initial={useSettings.getState().timeOfDay}
      onLook={(tod) => gameHolder.game?.applyTimeOfDay(tod)}
      onChoose={(tod) => {
        useSettings.getState().set({ timeOfDay: tod });
        gameHolder.game?.applyTimeOfDay(tod);
        if (gearChoice(CAR_SPECS[carId])) go('roamGear');
        else void driveOff();
      }}
      onBack={() => {
        gameHolder.game?.applyTimeOfDay(useSettings.getState().timeOfDay);
        go('roamCar');
      }}
    />
  );
}

export function RoamGearScreen() {
  const { go, carId } = useApp(), kind = kindOf(CAR_SPECS[carId]);
  useFraming(2.1, 0.88);
  const [i, setI] = useState(useSettings.getState().autoShift ? 0 : 1), touch = useTouch();
  const choose = (k = i) => {
    sfx.confirm();
    useSettings.getState().set({ autoShift: GEARBOXES[k].auto });
    void driveOff();
  };
  useMenuInput((a) => {
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') { setI((x) => 1 - x); sfx.move(); }
    if (a === 'confirm') choose();
    if (a === 'back') { sfx.back(); go('roamSky'); }
  });
  return (
    <div className="screen setup gearbox">
      <ScreenHead jp="トランスミッション" en="TRANSMISSION" />
      <div className="choice-cards two focus-box stagger">
        {GEARBOXES.map((g, k) => (
          <div key={g.en} className={`choice-card ${k === i ? 'active' : ''}`} {...hoverSelect(() => setI(k))} onClick={() => { setI(k); choose(k); }}>
            <div className="ch-big">{g.en}</div>
            <div className="ch-jp">{g.jp}</div>
            <p>{g.desc(kind, touch)}</p>
          </div>
        ))}
        <FocusFrame on=".choice-card.active" deps={[i]} pad={5} />
      </div>
      <Hint items={[['ud', '選択'], ['ok', '街へ']]} />
    </div>
  );
}
