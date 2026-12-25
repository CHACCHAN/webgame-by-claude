import { gameHolder } from '../GameCanvas';
import type { Game } from '../../game/Game';
import type { RoamDrive } from '../../game/roam/RoamDrive';
import { underWay, type RoamEvent } from '../../game/roam/RoamSession';
import { FLASH, flashTime } from '../../game/roam/flash';
import { ROAM_PHRASES } from '../../game/roam/phrases';
import { pieceAfter, pieceOf, type Piece } from '../../game/roam/stereo';
import { OTHER_FORMAT } from '../../game/city/format';
import { RoamTown } from '../../game/roam/RoamTown';
import { COLORS } from '../../game/vehicle/paints';
import { CAR_SPECS, type CarId } from '../../game/vehicle/carSpecs';
import type { RoamBattle, RoamChallenge } from '../../api/roam';
import { loadFound, loadPlayer, saveFound } from '../../api/client';
import { useAccount } from '../../store/account';
import { useApp } from '../../store/app';
import { leaveRoom, useOnline } from '../../store/online';
import { backToCity, cameFromCity, enterRoam, goToCourseBattle, leaveRoam, onRoam, roam, roamNet, roamServerNow, seatToReturnTo, useRoam } from '../../store/roam';
import { currentCourseId, useSettings } from '../../store/settings';
import { formatTime } from '../format';
import { loadAnew } from '../loadAnew';
import { preloadCluster } from '../hud/meters/VehicleCluster';
import { sfx } from '../sfx';
import { said, tell, useRoamUi, wholePanel, type RoamPanel } from './view';

/**
 * The free mode's screens, the engine (`game.roam`) and the server's side of it (`store/roam.ts`) joined together, and
 * the ways in and out: `openTown` → vehicle, sky, gears → `driveOff` → the town → `closeTown`; a battle on one of the
 * courses and back (`returnToTown`). No React here.
 */

const CITY = 'shinjuku' as const;

let wired = false;

export function wireRoam(game: Game) {
  game.roamNet = roamNet;
  game.tune(pieceOf(useSettings.getState().stereo).track);
  game.roamClock = { serverNow: roamServerNow, toLocal: (ms) => roam.clock.toLocal(ms) };
  game.roamMemory.onFound = (find) => {
    saveFound(CITY, [...game.roamMemory.found]);
    const f = game.roam?.hud.found;
    tell('found', `発見　${find.name}${f ? `　${f.count} / ${f.of}` : ''}`);
  };
  game.on((e) => {
    if (e.type === 'phase' && e.phase === 'roam' && game.roam) joinDrive(game.roam);
  });
  if (wired) return;
  wired = true;
  let before = useRoam.getState();
  useRoam.subscribe((now) => {
    const was = before;
    before = now;
    if (now.battle !== was.battle || now.selfId !== was.selfId) gameHolder.game?.roam?.setBattle(now.battle, now.selfId ?? -1);
    if (now.asking && now.asking !== was.asking) flashed(now.asking);
    if (now.battles !== was.battles && was.code === now.code) for (const b of now.battles) if (b.id !== now.battle?.id && !was.battles.some((o) => o.id === b.id)) othersRace(b);
    if (now.error && now.error !== was.error && useApp.getState().screen === 'roam') tell('alert', now.error);
  });
  onRoam(hear);
}

/** a new drive through the town (it began, or the vehicle was changed) */
function joinDrive(drive: RoamDrive) {
  const seats = () => useRoam.getState().members;
  drive.accepting = (id) => seats().find((m) => m.id === id)?.accepts ?? false;
  drive.onHome = (ms) => void roam.finish(ms);
  drive.onArrive = (name) => (tell('found', `目的地に到着：${name}`), sfx.confirm());
  drive.handsOff = handsOff(useRoamUi.getState().panel);
  const s = useRoam.getState(), stream = gameHolder.game?.city?.stream;
  drive.setBattle(s.battle, s.selfId ?? -1);
  // (asked for again every few seconds, wherever something is missing round the player)
  let before = -Infinity;
  if (stream) stream.onOutdated = () => {
    if (performance.now() - before < 20_000) return;
    before = performance.now();
    tell('alert', 'ゲームが更新されました。この先の街はまだ読み込めません。メニューから街を出ると、新しい版を読み込みます', null, 'update');
  };
}

/** The game was updated while this page was open: what the town still needs is not for it. The page is loaded anew; false: that did not help. */
function updated(): boolean {
  if (!loadAnew(1800)) return false;
  useApp.getState().set({ loading: { progress: 0, label: 'ゲームが更新されました。新しい版を読み込んでいます' } });
  return true;
}

// ---------------------------------------------------------------- what is heard of the town

const nameOf = (id: number) => useRoam.getState().members.find((m) => m.id === id);
const whoIs = (id: number) => {
  const m = nameOf(id);
  return m ? { name: m.name, slot: m.slot } : null;
};

function othersRace(b: RoamBattle) {
  const names = b.racers.map((r) => r.name);
  tell('battle', `${names.slice(0, 2).join(' と ')}${names.length > 2 ? ` ほか${names.length - 2}人` : ''} が市街スプリントを開始`);
}

/** whose lamps have flashed for what (`<request>/<id>`): the news of a request come again with every answer */
const seen = new Set<string>();

/** A request and every yes are seen on the vehicles too, by the two it is between: three flashes, and two (`flash.ts`). */
function flashed(c: RoamChallenge) {
  const self = useRoam.getState().selfId, once = (id: number, times: number) => {
    const key = `${c.id}/${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    gameHolder.game?.roam?.flash(id === self ? null : id, times);
  };
  if (c.status === 'open') once(c.from, FLASH.ask);
  for (const t of c.to) if (t.accept && (t.id === self || c.from === self)) once(t.id, FLASH.yes);
}

/** 受ける. Our lamps answer once the server has it (when others were asked too, they may still be thinking about it). */
export async function takeOn() {
  const { asked, selfId } = useRoam.getState();
  if (asked && (await roam.answer(true))) flashed({ ...asked, to: asked.to.map((t) => (t.id === selfId ? { ...t, accept: true } : t)) });
}

/** 対戦をリタイアする: said once the server has it. Until then, and when it cannot be reached, the battle goes on. */
export async function giveUp() {
  closePanel();
  if (await roam.retire()) tell('news', '対戦をリタイアしました');
}

/** one is home, or out: a card shows the times there are, until it is closed */
export function cardShown(): boolean {
  const { battle, selfId } = useRoam.getState();
  return !!battle && !underWay(battle, selfId) && battle.id !== useRoamUi.getState().putAway;
}
/** 閉じる: a result, or the wait for the others' times (they come as a line then). */
export function closeCard() {
  const { battle } = useRoam.getState();
  if (battle?.status === 'racing') useRoamUi.setState({ putAway: battle.id });
  else roam.dismiss();
}

/** how a battle ended, in a line */
function resultOf(b: RoamBattle, self: number | null) {
  const place = b.racers.find((r) => r.id === self)?.place, first = b.racers.find((r) => r.place === 1), time = first?.finish_ms;
  if (!first || time == null) return '対戦結果：成立しませんでした';
  return place === 1 ? `対戦結果：勝利　${formatTime(time)}` : `対戦結果：${place ? `${place}位` : 'リタイア'}　1位は ${first.name}　${formatTime(time)}`;
}

/** フォトモード: not with somebody waiting for an answer, beside one in a battle, or in the dark of a jump. */
export function takePhoto() {
  const { asking, asked, battle } = useRoam.getState(), hud = gameHolder.game?.roam?.hud;
  if (asking || asked || (battle && battle.id !== useRoamUi.getState().putAway) || hud?.race || hud?.fade) return sfx.deny();
  sfx.confirm();
  openPanel('photo');
}

function settled(c: RoamChallenge, self: number | null) {
  const audio = gameHolder.game?.audio, mine = c.from === self, asker = nameOf(c.from)?.name ?? '相手';
  flashed(c);
  if (c.status === 'accepted') return;
  if (mine) {
    if (c.status === 'refused') tell('alert', '対戦の申し込みは断られました');
    if (c.status === 'expired') tell('alert', '返事がなかったため、申し込みは取り消されました');
    if (c.status === 'withdrawn') tell('news', '対戦の申し込みを取り消しました');
    if (c.status !== 'withdrawn') audio?.sweep(520, 300, 0.2, 'triangle', 0.08);
  } else {
    if (c.status === 'withdrawn') tell('news', `${asker} が申し込みを取り消しました`);
    if (c.status === 'expired') tell('news', `${asker} からの申し込みは時間切れになりました`);
  }
}

function hear(e: RoamEvent) {
  const audio = gameHolder.game?.audio, self = useRoam.getState().selfId;
  switch (e.type) {
    case 'joined':
      return tell('news', 'が街に来ました', { name: e.member.name, slot: e.member.slot });
    case 'left':
      said.delete(e.member.id);
      return tell('news', 'が街を出ました', { name: e.member.name, slot: e.member.slot });
    case 'asked':
      // (in the garage and over a photograph nobody answers: the seat takes no requests then, and one that was on its way is declined)
      if (useApp.getState().screen !== 'roam' || useRoamUi.getState().panel === 'photo') return void roam.answer(false);
      flashed(e.challenge);
      return void audio?.chime([784, 1047, 1319]);
    case 'answered':
      if (e.challenge.from === self) (e.accept ? audio?.beep(1320, 0.09, 'triangle', 0.1) : audio?.sweep(520, 300, 0.2, 'triangle', 0.08)), e.accept || tell('battle', 'は今回は見送り', whoIs(e.id));
      return;
    case 'settled':
      return settled(e.challenge, self);
    case 'result': {
      const { battle } = useRoam.getState(), shown = battle?.id === e.battle.id;
      // (its card says it, unless that was closed, or another battle has begun meanwhile)
      if (shown && useRoamUi.getState().putAway !== battle!.id) return;
      if (shown) roam.dismiss();
      return tell('battle', resultOf(e.battle, self));
    }
    case 'battle':
      useRoamUi.setState({ putAway: null });
      closePanel();
      // (one's own request was still open when one went to change: the others see the vehicle one had then)
      if (useRoamUi.getState().inside) keepVehicle();
      return void audio?.chime([1047, 1319, 1568]);
    case 'progress': {
      for (const r of e.battle.racers) if (r.id !== self && !told.has(`${e.battle.id}/${r.id}`)) {
        if (r.finish_ms === null && !r.retired) continue;
        told.add(`${e.battle.id}/${r.id}`);
        tell('battle', r.finish_ms !== null ? `がゴール　${formatTime(r.finish_ms)}` : 'がリタイア', { name: r.name, slot: r.slot });
      }
      return;
    }
    case 'room':
      return void toCourseBattle(e.code);
    case 'said': {
      const text = ROAM_PHRASES[e.phrase];
      said.set(e.id, { text, until: performance.now() + 4500 });
      tell('talk', text, whoIs(e.id));
      if (e.id !== self) audio?.beep(1180, 0.05, 'triangle', 0.07);
      return;
    }
    case 'moved':
      return tell('alert', `前の街には戻れなかったため、別の街（コード ${e.to}）に入りました`);
  }
}
/** who has been told to be home (the news of a battle come again with every racer) */
const told = new Set<string>();

// ---------------------------------------------------------------- panels over the world

/** the wheel is let go of only for what covers the road */
const handsOff = (p: RoamPanel) => wholePanel(p) || (p !== 'none' && document.querySelector('.app.touch') !== null);

export function openPanel(panel: RoamPanel) {
  const game = gameHolder.game, was = useRoamUi.getState();
  useRoamUi.setState({ panel });
  // (nobody asks somebody for a battle whose world stands still for a photograph)
  if (was.accepts && (was.panel === 'photo') !== (panel === 'photo')) void roam.update({ accepts: panel !== 'photo' });
  if (!game) return;
  // (out of the list of skies, also when a battle closes it: what was only looked at is not kept)
  if (was.panel === 'sky' && panel !== 'sky') game.roam?.setTime(useSettings.getState().timeOfDay);
  // (the small panels are worked with the arrows while the other hand drives on)
  game.input.panel = panel === 'ask' || panel === 'say';
  game.input.clearPressed();
  if (game.roam) game.roam.handsOff = handsOff(panel);
}
export const closePanel = () => openPanel('none');

/** The car stereo: the next piece, or the one before it. It is heard at once, or after the battle that is on. */
export function turnDial(step: 1 | -1 = 1): Piece {
  const next = pieceAfter(useSettings.getState().stereo, step);
  useSettings.getState().set({ stereo: next.id });
  gameHolder.game?.tune(next.track);
  return next;
}

// ---------------------------------------------------------------- into the town and out of it

/**
 * Where the vehicle was left, if it is the same one that comes back. Another would not always fit there (a train where
 * a motorcycle stood at a wall could not move): it starts where the garage has shown it, in a lane wide enough.
 */
const whereLeft = (game: Game, carId: CarId) => (useRoamUi.getState().driven?.carId === carId ? (game.roamMemory.at ?? undefined) : undefined);
const paintOf = (carId: CarId, color: string | null) => (color && COLORS[carId].includes(color) ? color : undefined);

/** a guest has to say how they want to be called, once in a sitting (members are known, a pass has a name already) */
export const nameAsked = () => {
  const a = useAccount.getState();
  return a.known && !a.member && !loadPlayer() && useRoamUi.getState().name === null;
};

/** why the town did not come, in the game's own words (what it has none for is on the console) */
function whyNot(e: unknown) {
  const why = e instanceof Error ? e.message : String(e), status = /: (\d{3})$/.exec(why)?.[1];
  if (why === OTHER_FORMAT) return 'ゲームと街のデータの版が合いません。しばらく待ってから、ページを読み込み直してください';
  if (e instanceof TypeError) return 'サーバーに接続できません';
  return /[ぁ-ん]/.test(why) ? why : `データを受け取れませんでした${status ? `（${status}）` : ''}`;
}

let loading: Promise<boolean> | null = null;
/** calls the town that is on its way off */
let callOff: AbortController | null = null;

/** The town built behind its loading screen; false: its files could not be had (`failed` says why), or it was called off. */
function loadTown(): Promise<boolean> {
  return (loading ??= (async () => {
    const game = gameHolder.game!, { signal } = (callOff = new AbortController());
    try {
      await game.switchCourse(CITY, signal);
      if (signal.aborted) return false;
      const city = game.city;
      if (!city) throw new Error('街のデータがありません');
      const town = RoamTown.of(city.files);
      // (the goals of the sprints are looked for in the network once, a fifth of a second: here, not on the road)
      void town.planner.goals;
      // (those of whoever plays now: after a logout it is a guest's page, with nothing found)
      game.roamMemory.found.clear();
      for (const id of loadFound(CITY)) game.roamMemory.found.add(id);
      return true;
    } catch (e) {
      if (signal.aborted) return false;
      console.error('the town could not be loaded', e);
      const other = e instanceof Error && e.message === OTHER_FORMAT;
      if ((other || game.city?.stream.failed) && updated()) return false;
      useRoamUi.setState({ failed: whyNot(e) });
      return false;
    } finally {
      loading = null;
    }
  })());
}

/** what the loading screen leads on to once the town stands */
let onward: () => unknown = entered;

/** フリーモード in the mode list. */
export async function openTown() {
  const app = useApp.getState();
  onward = entered;
  // (a new visit begins where the town does, not where the last one ended)
  if (gameHolder.game) gameHolder.game.roamMemory.at = null;
  useRoamUi.setState({ panel: 'none', feed: [], inside: false, driven: null, failed: null });
  app.set({ loading: { progress: 0, label: '' } });
  app.go('roamLoad');
  if (await loadTown()) onward();
}

/** The town's files did not come: once more, from the loading screen. */
export async function tryTownAgain() {
  useRoamUi.setState({ failed: null });
  useApp.getState().set({ loading: { progress: 0, label: '' } });
  if (await loadTown()) onward();
}

/** The town stands and the guest has a name: on to the vehicle. */
export function entered() {
  const app = useApp.getState();
  if (app.screen === 'roamLoad' && onward === entered && !loading && !nameAsked() && gameHolder.game?.city) app.go('roamCar');
}

/** where a newcomer begins: near the street the garage stood in */
function firstPlace(game: Game, carId: CarId) {
  const { city, track } = game, p = track.pointAt(track.startS, 0);
  return (city && RoamTown.of(city.files).arrival(p.x, p.z, CAR_SPECS[carId].size.width)) ?? undefined;
}

/** the vehicle's shaders and its instruments, before the road is shown */
const ready = (game: Game, carId: CarId, color?: string) => Promise.all([game.prepareRace({ mode: 'time_attack', carId, color }), preloadCluster(carId).catch(() => undefined)]);

/** the vehicle that is being got ready to drive off with; null as soon as nobody wants to any more */
let leaving: { carId: CarId; color?: string } | null = null;

/** Out onto the street with what was chosen (the first time, or with another vehicle). */
export async function driveOff() {
  const app = useApp.getState(), game = gameHolder.game, { carId, screen } = app, color = paintOf(carId, app.carColor);
  // (asked for twice; another vehicle takes the place of the one before)
  if (!game || (leaving?.carId === carId && leaving.color === color)) return;
  const mine = (leaving = { carId, color });
  const over = () => {
    if (leaving === mine) (leaving = null), app.set({ busy: null });
  };
  // whatever leads to another screen before it is ready calls it off: a step back, the way out of the town, a room
  const unwatch = useApp.subscribe((now) => void (now.screen === screen || over()));
  app.set({ busy: useRoamUi.getState().inside ? '乗り換えています' : '街へ出ています' });
  try {
    game.initAudio();
    await ready(game, carId, color);
    if (leaving !== mine) return;
    const ui = useRoamUi.getState(), { timeOfDay, autoShift } = useSettings.getState();
    game.autoShift = autoShift;
    if (ui.inside) void roam.update({ car_id: carId, color: color ?? null, accepts: ui.accepts });
    else void enterRoam({ city: CITY, car_id: carId, color: color ?? null, time_of_day: timeOfDay, accepts: ui.accepts }, ui.name ?? undefined);
    game.startRoam({ carId, color, at: ui.inside ? whereLeft(game, carId) : firstPlace(game, carId) });
    useRoamUi.setState({ inside: false, driven: { carId, color: color ?? null } });
    closePanel();
    // (the garage may show the next one already)
    app.set({ carId, carColor: color ?? null });
    app.go('roam');
  } finally {
    unwatch();
    over();
  }
}

/** 乗り換え: the garage where one stands; nobody asks for a battle meanwhile. */
export function changeVehicle() {
  useRoamUi.setState({ inside: true });
  closePanel();
  void roam.update({ accepts: false });
  useApp.getState().go('roamCar');
}

/** … and back with the one there was. */
export function keepVehicle() {
  const { driven } = useRoamUi.getState();
  if (driven) useApp.getState().set({ carId: driven.carId, carColor: driven.color });
  void driveOff();
}

/** Out of the town, back to the mode list; also from its loading screen, however far it has come. */
export async function closeTown() {
  const app = useApp.getState(), game = gameHolder.game;
  leaveRoam();
  said.clear();
  told.clear();
  seen.clear();
  useRoamUi.setState({ panel: 'none', feed: [], inside: false, driven: null, putAway: null });
  if (!game) return;
  game.input.panel = false;
  app.set({ loading: { progress: 0, label: '街を出ています' } });
  app.go('loading');
  // (a town still on its way: the next world may begin only when that load has come to its end)
  callOff?.abort();
  await loading;
  if (game.city?.stream.outdated && updated()) return;
  try {
    await game.switchCourse(currentCourseId());
    game.startAttract();
    app.go('modes');
  } catch (e) {
    app.set({ loading: { progress: 0, label: `読み込みに失敗しました: ${String(e)}` } });
  }
}

/** A battle on a course was agreed on: it is fought in a room of the online battles. */
async function toCourseBattle(code: string) {
  const app = useApp.getState();
  closePanel();
  // (the lamps that said yes are seen first)
  await new Promise((r) => setTimeout(r, 1000 * flashTime(FLASH.yes)));
  app.set({ mode: 'online', ghostChoice: null });
  if (await goToCourseBattle(code)) return;
  const why = useOnline.getState().error;
  await returnToTown();
  tell('alert', why ? `対戦ルームに入れませんでした：${why}` : '対戦ルームに入れませんでした');
}

/** Back to the streets from a battle's room, with the vehicle one came with. */
export async function returnToTown() {
  const app = useApp.getState(), game = gameHolder.game, seat = seatToReturnTo();
  if (!game) return;
  if (seat) app.set({ carId: seat.car_id, carColor: seat.color });
  useRoamUi.setState({ panel: 'none', feed: [], inside: false, failed: null });
  app.set({ loading: { progress: 0, label: '' }, mode: 'time_attack' });
  app.go('roamLoad');
  // (only now, and not waited for: the room's screen would say that the room was closed, for as long as it takes)
  if (useOnline.getState().room) void leaveRoom();
  onward = async () => {
    const { carId } = useApp.getState(), color = paintOf(carId, useApp.getState().carColor);
    await ready(game, carId, color);
    // (the way out was taken meanwhile)
    if (useApp.getState().screen !== 'roamLoad') return;
    game.startRoam({ carId, color, at: whereLeft(game, carId) });
    useRoamUi.setState({ driven: { carId, color: color ?? null } });
    void backToCity(useRoamUi.getState().accepts);
    app.go('roam');
  };
  if (await loadTown()) await onward();
}

/** Out of a room's race before its end: back to the streets it was agreed on in, from any other room to the lobby. */
export function quitRoom() {
  if (cameFromCity()) return void returnToTown();
  void leaveRoom();
  gameHolder.game?.startAttract();
  useApp.getState().go('online');
}

// for probes and the browser tests, as `__app`, `__game` and `__roam` are
(window as unknown as { __roamUi?: unknown }).__roamUi = { ui: useRoamUi, openTown, driveOff, closeTown, changeVehicle, returnToTown, openPanel, closePanel };
