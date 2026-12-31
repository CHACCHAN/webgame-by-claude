import { useEffect, useReducer, useRef, useState, type PointerEvent as Press } from 'react';
import { EV, ROLL, STOPS, type PhotoCamera } from '../../game/camera/PhotoCamera';
import { padInHand } from '../../game/input/pads';
import { LOOKS } from '../../game/render/grade';
import { CAR_SPECS } from '../../game/vehicle/carSpecs';
import { useSettings } from '../../store/settings';
import { gameHolder, lensBlur, photograph } from '../GameCanvas';
import { noteInput } from '../inputDevice';
import { FocusFrame, PadKey } from '../kit';
import { CONDITIONS } from '../screens/RaceSetup';
import { PHOTO_CREDIT } from '../roam/mapPaint';
import { sfx } from '../sfx';
import { hoverSelect } from '../useMenuInput';
import { FRAMES, cutOf, develop, fileName, letter, stops, type Print } from './frame';

/**
 * The photo mode's screen (`Game.openPhoto`: everything stands still, `camera/PhotoCamera.ts` is the camera): the
 * picture is the screen, a list at its right side holds what a camera has to set, everything else is the hand's.
 * Mouse: drag = round the vehicle, right button or Shift = shift the view, wheel = nearer / farther. Keys: arrows for the
 * list, W S / A D / Q E for the camera. Pad: right stick, left stick, triggers, LB RB for the lens. Fingers: one goes
 * round, two shift and pinch. What is taken is saved as a file at once.
 */

const LOOK_WORDS: Record<string, string> = { plain: '標準', vivid: '鮮やか', faded: '淡い', warm: '暖色', cool: '寒色', mono: 'モノクロ' };
/** what stays as it was the next time (until the page is left) */
const kept = { frame: 0, thirds: false, lettered: false };

/** a held arrow repeats: first after, then every (ms) */
const FIRST = 380, NEXT = 80;
/** the pad's sticks count from here */
const DEAD = 0.16;

const along = <T,>(list: readonly T[], at: T, step: number): T => list[Math.min(list.length - 1, Math.max(0, list.indexOf(at) + step))];

interface Row {
  id: string;
  jp: string;
  now: string;
  step: (by: 1 | -1) => void;
}

function rowsOf(photo: PhotoCamera, blurs: boolean): Row[] {
  return [
    { id: 'lens', jp: 'レンズ', now: `${photo.mm} mm`, step: (by) => photo.lens(by) },
    ...(blurs ? [{ id: 'stop', jp: '絞り（ぼけ）', now: photo.stop ? `f/${photo.stop}` : 'ぼけなし', step: (by: 1 | -1) => {
      photo.stop = along(STOPS as readonly number[], photo.stop, by);
      if (photo.stop) lensBlur();
    } }] : []),
    { id: 'ev', jp: '明るさ', now: stops(photo.ev), step: (by) => (photo.ev = Math.min(EV.most, Math.max(-EV.most, (Math.round(photo.ev / EV.step) + by) * EV.step))) },
    { id: 'roll', jp: '傾き', now: `${photo.roll}°`, step: (by) => (photo.roll = Math.min(ROLL.most, Math.max(-ROLL.most, photo.roll + by * ROLL.step))) },
    { id: 'look', jp: '色', now: LOOK_WORDS[LOOKS[photo.look].id], step: (by) => (photo.look = (photo.look + by + LOOKS.length) % LOOKS.length) },
    { id: 'frame', jp: '枠', now: FRAMES[kept.frame].jp, step: (by) => {
      kept.frame = (kept.frame + by + FRAMES.length) % FRAMES.length;
      photo.cut(FRAMES[kept.frame].ratio);
    } },
    { id: 'thirds', jp: '三分割の線', now: kept.thirds ? 'あり' : 'なし', step: () => (kept.thirds = !kept.thirds) },
    { id: 'lettered', jp: '場所と車名', now: kept.lettered ? 'あり' : 'なし', step: () => (kept.lettered = !kept.lettered) },
  ];
}

/** what is printed on the picture: where, what, with which lens */
function printOf(photo: PhotoCamera): Print {
  const game = gameHolder.game!, spec = CAR_SPECS[game.pictured!], sky = CONDITIONS.find((c) => c.id === game.timeOfDay)?.jp ?? '', hud = game.roam?.hud;
  const lens = `${photo.mm}mm${photo.stop ? ` f/${photo.stop}` : ''}`;
  return hud
    ? { title: hud.street || hud.town || '新宿区', facts: `新宿区　${sky}　${spec.name}　${lens}`, credit: PHOTO_CREDIT }
    : { title: game.course.name, facts: `${sky}　${spec.name}　${lens}`, credit: null };
}

/** Whether it lies in a file now: the sheet can be closed again without. */
async function save(blob: Blob, name: string): Promise<boolean> {
  const file = new File([blob], name, { type: blob.type });
  // (a phone puts a picture among its photographs through its own sheet)
  if (document.querySelector('.app.touch') && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export function PhotoMode({ touch, onClose }: { touch: boolean; onClose: () => void }) {
  const game = gameHolder.game, quality = useSettings((s) => s.quality);
  const [ready, setReady] = useState(false), [sel, setSel] = useState(0), [bare, setBare] = useState(false), [, redraw] = useReducer((n: number) => n + 1, 0);
  const [shot, setShot] = useState<{ n: number; url: string; name: string; saved: boolean } | null>(null), [failed, setFailed] = useState(false);
  const busy = useRef(false), root = useRef<HTMLDivElement>(null);
  /** the shutter is open; somebody has left meanwhile */
  const open = useRef(false), left = useRef(false);
  const photo = ready ? (game?.photo ?? null) : null;
  const rows = photo ? rowsOf(photo, quality !== 'low') : [], at = Math.min(sel, rows.length - 1);

  useEffect(() => {
    if (game?.openPhoto()) {
      if (kept.frame) game.photo!.cut(FRAMES[kept.frame].ratio);
      setReady(true);
    } else onClose();
    return () => game?.closePhoto();
  }, []);
  // (the last picture's own copy, for its small print)
  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot?.url]);

  const step = (k: number, by: 1 | -1) => {
    rows[k].step(by);
    sfx.tab();
    redraw();
  };
  const shoot = async () => {
    if (busy.current || !photo) return;
    busy.current = open.current = true;
    sfx.shutter();
    setFailed(false);
    try {
      const picture = await photograph().finally(() => {
        open.current = false;
        if (left.current) onClose();
      });
      const out = document.createElement('canvas');
      await develop(out, picture, cutOf(picture.width, picture.height, FRAMES[kept.frame].ratio), printOf(photo), kept.lettered);
      const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/jpeg', 0.94));
      if (!blob) throw new Error('no picture');
      const name = fileName(new Date());
      setShot((s) => ({ n: (s?.n ?? 0) + 1, url: URL.createObjectURL(blob), name, saved: false }));
      if (await save(blob, name)) setShot((s) => s && { ...s, saved: true });
    } catch (e) {
      console.warn('the photograph was not saved', e);
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };
  const act = {
    shoot: () => void shoot(),
    reset: () => (photo?.reset(), sfx.back(), redraw()),
    hide: () => (setBare((b) => !b), sfx.tab()),
    // (the first one takes seconds at quality low: left at once, what was saved was the race as its own camera sees it)
    close: () => (sfx.back(), open.current ? void (left.current = true) : onClose()),
    move: (by: 1 | -1) => (setSel((at + by + rows.length) % rows.length), sfx.move()),
    turn: (by: 1 | -1) => rows.length && step(at, by),
    lens: (by: 1 | -1) => (photo?.lens(by), sfx.tab(), redraw()),
  };
  const now = useRef(act);
  now.current = act;

  // ---- keys and pad
  useEffect(() => {
    const held = new Set<string>();
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // (a button reached with the Tab key is pressed by Enter and Space, as on every page)
      if ((e.code === 'Enter' || e.code === 'Space') && (e.target as Element | null)?.matches?.('button:focus-visible')) return;
      const a = now.current;
      const once: Record<string, () => void> = { Enter: a.shoot, NumpadEnter: a.shoot, Space: a.shoot, Escape: a.close, Backspace: a.close, KeyP: a.close, KeyK: a.close, KeyR: a.reset, KeyH: a.hide };
      const again: Record<string, () => void> = { ArrowUp: () => a.move(-1), ArrowDown: () => a.move(1), ArrowLeft: () => a.turn(-1), ArrowRight: () => a.turn(1) };
      const camera = /^Key[WASDQE]$/.test(e.code);
      if (!once[e.code] && !again[e.code] && !camera) return;
      e.preventDefault();
      noteInput('key');
      if (camera) held.add(e.code);
      else if (again[e.code]) again[e.code]();
      else if (!e.repeat) once[e.code]();
    };
    const onUp = (e: KeyboardEvent) => void held.delete(e.code), letGo = () => held.clear();
    let raf = 0, last = performance.now(), was: boolean[] | null = null, since = 0;
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)), p = gameHolder.game?.photo, on = (code: string) => (held.has(code) ? 1 : 0);
      last = t;
      if (!p) return;
      let round = on('KeyD') - on('KeyA'), up = on('KeyE') - on('KeyQ'), far = on('KeyS') - on('KeyW'), x = 0, y = 0;
      const pad = padInHand();
      if (pad) {
        const stick = (k: number) => {
          const v = pad.axes[k] ?? 0, m = Math.max(0, Math.abs(v) - DEAD) / (1 - DEAD);
          return Math.sign(v) * m * m;
        };
        round += stick(2), up -= stick(3), x = stick(0), y = -stick(1);
        far += (pad.buttons[6]?.value ?? 0) - (pad.buttons[7]?.value ?? 0);
        const down = pad.buttons.map((b) => b.pressed), a = now.current;
        const hit = (b: number, repeats = false) => !!down[b] && !!was && (!was[b] ? ((since = t + FIRST), true) : repeats && t > since && ((since = t + NEXT), true));
        if (hit(0)) noteInput('pad'), a.shoot();
        else if (hit(1) || hit(9)) noteInput('pad'), a.close();
        else if (hit(2)) a.reset();
        else if (hit(3)) a.hide();
        else if (hit(4)) a.lens(-1);
        else if (hit(5)) a.lens(1);
        else if (hit(12, true)) noteInput('pad'), a.move(-1);
        else if (hit(13, true)) noteInput('pad'), a.move(1);
        else if (hit(14, true)) noteInput('pad'), a.turn(-1);
        else if (hit(15, true)) noteInput('pad'), a.turn(1);
        was = down;
      }
      if (round || up) p.orbit(-round * dt * 0.55, up * dt * 0.45);
      if (x || y) p.pan(-x * dt * 0.7, y * dt * 0.7);
      if (far) p.dolly(Math.exp(far * dt * 1.1));
    };
    raf = requestAnimationFrame(frame);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', letGo);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', letGo);
    };
  }, []);

  // ---- mouse and fingers on the picture
  const fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0);
  const press = (e: Press<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button === 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 1) moved.current = 0;
  };
  const drag = (e: Press<HTMLDivElement>) => {
    const all = fingers.current, f = all.get(e.pointerId), p = game?.photo;
    if (!f || !p) return;
    const high = e.currentTarget.clientHeight, dx = (e.clientX - f.x) / high, dy = (e.clientY - f.y) / high;
    moved.current += Math.abs(dx) + Math.abs(dy);
    if (all.size > 1) {
      // (two fingers: what lies between them goes with both, and nearer or farther as they part)
      const other = [...all].find(([id]) => id !== e.pointerId)![1], before = Math.hypot(f.x - other.x, f.y - other.y), after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      p.pan(dx / 2, dy / 2);
      if (before > 8 && after > 8) p.dolly(before / after);
    } else if (e.shiftKey || e.buttons & 2) p.pan(dx, dy);
    else p.orbit(dx, dy);
    (f.x = e.clientX), (f.y = e.clientY);
  };
  const lift = (e: Press<HTMLDivElement>) => {
    // (a tap brings the hidden list back)
    if (fingers.current.delete(e.pointerId) && !fingers.current.size && moved.current < 0.02 && bare) act.hide();
  };
  useEffect(() => {
    const el = root.current;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      game?.photo?.dolly(Math.exp(Math.sign(e.deltaY) * Math.min(120, Math.abs(e.deltaMode ? e.deltaY * 33 : e.deltaY)) * 0.0011));
    };
    el?.addEventListener('wheel', wheel, { passive: false });
    return () => el?.removeEventListener('wheel', wheel);
  }, []);

  const print = photo && printOf(photo), { ratio } = FRAMES[kept.frame];
  return (
    <div ref={root} className={`photo${bare ? ' bare' : ''}`} data-wipe="none" onContextMenu={(e) => e.preventDefault()}>
      <div className="ph-stage" onPointerDown={press} onPointerMove={drag} onPointerUp={lift} onPointerCancel={lift} />
      <div className="ph-frame" style={ratio ? { width: `min(100cqw, 100cqh * ${ratio})`, height: `min(100cqh, 100cqw / ${ratio})` } : undefined}>
        {kept.thirds && !bare && <i className="ph-thirds" />}
        {print && <Letters print={print} lettered={kept.lettered} />}
      </div>
      {!!shot && <i key={shot.n} className="ph-blink" />}
      {photo && !bare && (
        <div className="ph-panel">
          <h2>フォトモード</h2>
          <div className="focus-box">
            <ul className="ph-rows">
              {rows.map((r, k) => (
                <li key={r.id} className={k === at ? 'active' : ''} {...hoverSelect(() => setSel(k))}>
                  <span>{r.jp}</span>
                  <Turn by={-1} act={(by) => (setSel(k), step(k, by))} name={`${r.jp} 前へ`} />
                  <output>{r.now}</output>
                  <Turn by={1} act={(by) => (setSel(k), step(k, by))} name={`${r.jp} 次へ`} />
                </li>
              ))}
            </ul>
            <FocusFrame on="li.active" deps={[at, rows.length]} kind="row" />
          </div>
          <div className="ph-acts">
            <button type="button" className="cta small" onClick={act.shoot}>撮影して保存</button>
            <button type="button" className="mini" onClick={act.reset}>最初の構図</button>
            <button type="button" className="mini" onClick={act.hide}>操作を隠す</button>
            <button type="button" className="mini" onClick={act.close}>終わる</button>
          </div>
          {!touch && (
            <ul className="ph-hints">
              <li className="hint-mouse"><kbd className="k-key">ドラッグ</kbd>回る</li>
              <li className="hint-mouse"><kbd className="k-key">右ドラッグ</kbd>ずらす</li>
              <li className="hint-mouse"><kbd className="k-key">ホイール</kbd>距離</li>
              <li className="ph-pad"><PadKey name="右スティック" />回る</li>
              <li className="ph-pad"><PadKey name="左スティック" />ずらす</li>
              <li className="ph-pad"><span><PadKey name="LT" /><PadKey name="RT" /></span>距離</li>
              <li><kbd className="k-key">Enter</kbd><PadKey name="A" />撮影</li>
              <li><kbd className="k-key">H</kbd><PadKey name="Y" />隠す</li>
              <li><kbd className="k-key">Esc</kbd><PadKey name="B" />終わる</li>
            </ul>
          )}
        </div>
      )}
      {photo && bare && <Fading text={touch ? '画面をタップすると操作に戻ります' : 'H キーで操作に戻ります'} />}
      {shot?.saved && !bare && !failed && (
        <figure key={shot.url} className="ph-shot">
          <img src={shot.url} alt="" />
          <figcaption>保存しました<small>{shot.name}</small></figcaption>
        </figure>
      )}
      {failed && <p className="ph-shot ph-failed" role="alert">保存できませんでした。もう一度お試しください。</p>}
      {photo && !bare && touch && <Fading text="1 本の指で回り込む　2 本の指でずらす・近づく" long />}
    </div>
  );
}

/** an arrow beside a value: held, it goes on */
function Turn({ by, act, name }: { by: 1 | -1; act: (by: 1 | -1) => void; name: string }) {
  const timer = useRef(0), now = useRef(act);
  now.current = act;
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  const go = () => {
    const again = () => {
      now.current(by);
      timer.current = window.setTimeout(again, NEXT);
    };
    now.current(by);
    stop();
    timer.current = window.setTimeout(again, FIRST);
  };
  return <button type="button" className="ph-turn" aria-label={name} tabIndex={-1} onPointerDown={go} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}>{by < 0 ? '‹' : '›'}</button>;
}

/** a line at the foot of the picture, for as long as it takes to read */
function Fading({ text, long }: { text: string; long?: boolean }) {
  return <p className={`ph-back${long ? ' long' : ''}`}>{text}</p>;
}

/** what will be printed on the picture, as it will be */
function Letters({ print, lettered }: { print: Print; lettered: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), said = [...(lettered ? [print.title, print.facts] : []), print.credit?.replace('\n', '　') ?? ''].join('　').trim();
  useEffect(() => {
    const el = canvas.current!, dpr = window.devicePixelRatio || 1;
    let turn = 0;
    const draw = () => {
      const mine = ++turn, w = Math.round(el.clientWidth * dpr), h = Math.round(el.clientHeight * dpr);
      if (w && h) void letter(el, { w, h }, print, lettered, undefined, () => mine === turn);
    };
    const size = new ResizeObserver(draw);
    size.observe(el);
    return () => (turn++, size.disconnect());
  }, [said]);
  return <canvas ref={canvas} className="ph-letters" role="img" aria-label={said} />;
}
