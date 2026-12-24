import { memo, useEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent } from 'react';
import { gameHolder } from '../GameCanvas';
import { TOUCH_WORDS } from '../controls';
import { useApp } from '../../store/app';
import { useSettings } from '../../store/settings';
import { noTouch } from '../../game/input/Input';
import { CAR_SPECS, gearChoice, type CarId } from '../../game/vehicle/carSpecs';
import { kindOf } from '../../game/vehicle/kinds';
import { Loop, type Frame } from './meters/kit';
import { eased, grab } from './meters/levers';
import { useLoop, useParts, type Lever } from './meters/parts';

type Held = { left: boolean; right: boolean; gas: boolean; brake: boolean; side: boolean };
const IDLE: Held = { left: false, right: false, gas: false, brake: false, side: false };

/**
 * Where the levers stand and which way a train is set to go. They stay as they were left when a finger lets go, and
 * while the pause menu has the controls taken down; a vehicle put on the road starts with them at rest.
 */
const kept = { id: '' as CarId | '', start: 0, at: [] as number[], way: 1 as 1 | -1 };
/** a train's direction is changed over at a standstill (km/h) */
const STANDING = 1.5;

/** a notch felt in the hand, where the device can */
const click = () => void ('vibrate' in navigator && navigator.vibrate(4));

/** A control's drawing in its button, as large as it fits. */
const Art = memo(function Art({ of: Drawing, at }: { of?: ComponentType<{ at: () => number }> | ComponentType; at?: () => number }) {
  const D = Drawing as ComponentType<{ at?: () => number }> | undefined;
  return D ? <i className="tc-art"><D at={at} /></i> : null;
});

/**
 * On-screen controls for phones and tablets while a vehicle is driven, in the form that vehicle has them
 * (`meters/<kind>/hands.tsx`, the same drawings as the instruments'): a steering pad on the left (the half under the
 * finger steers; slide across to switch) with the wheel, the bar, the rider or the pedals that steer over it, on the
 * right the pedals or a grip and its lever (a press is full; the finger slid upwards eases it off), or a lever that
 * stays where it is left: a train's master controller in its notches, a fighter's throttle; shift buttons for MT; back
 * on the road, camera and pause at the top. Several fingers at once; everything feeds `InputManager.touch`.
 * `vehicleId`: the vehicle driven (without it, the game's); `onPause`: what II opens where it is not a race's pause.
 */
export function TouchControls({ vehicleId, onPause }: { vehicleId?: CarId; onPause?: () => void }) {
  const game = gameHolder.game;
  const autoShift = useSettings((s) => s.autoShift);
  const id = vehicleId ?? game?.driven ?? 'hayate';
  const spec = CAR_SPECS[id], kind = kindOf(spec), words = TOUCH_WORDS[kind];
  const shift = !autoShift && gearChoice(spec);
  // a tank whose gun can be used: the right half of the screen aims it (a finger's drag), two buttons over the steering
  // pad fire it and take the gunner's sight up or down (a switch: a held button would cost the thumb that steers)
  const armed = !!spec.tank && !!game?.hud.gun;
  const [scope, setScope] = useState(false);
  const [firing, setFiring] = useState(false);
  const aimFingers = useRef(new Map<number, { x: number; y: number }>());
  const held = useRef<Held>({ ...IDLE });
  const [lit, setLit] = useState<Held>(IDLE);
  const steerFingers = useRef(new Map<number, number>());
  /** how far down the finger holds each pedal (0…1), and which one each finger is on, where it came down */
  const down = useRef({ gas: 0, brake: 0 });
  const from = useRef(new Map<number, { key: 'gas' | 'brake' | 'side'; y: number }>());

  const hands = useParts(id)?.hands[id], levers = hands?.levers;
  const root = useRef<HTMLDivElement>(null);
  const updates = useLoop(game ?? NO_GAME, !!game && !!hands, root, false);
  const [way, setWay] = useState<1 | -1>(1);

  const apply = () => {
    const input = gameHolder.game?.input;
    if (!input) return;
    const h = held.current, d = down.current, asked = hands?.ask?.(kept.at);
    input.touch = {
      steer: (h.right ? 1 : 0) - (h.left ? 1 : 0),
      throttle: h.gas ? d.gas : (asked?.throttle ?? 0),
      brake: h.brake ? d.brake : (asked?.brake ?? 0),
      handbrake: h.side,
      way: levers && kind === 'train' ? kept.way : 0,
      active: true,
    };
    setLit((was) => ((Object.keys(h) as (keyof Held)[]).every((k) => was[k] === h[k]) ? was : { ...h }));
  };
  useEffect(() => {
    // (the drawings change what stands under a finger: whatever was held is let go)
    Object.assign(held.current, IDLE);
    from.current.clear();
    const set = (start: number) => {
      if (levers && (kept.id !== id || kept.start !== start)) {
        Object.assign(kept, { id, start, at: [...(hands.rest ?? levers.map(() => 0))], way: 1 });
      }
      setWay(kept.way);
      apply();
    };
    set(gameHolder.game?.hud.drive.start ?? 0);
    // (a race begun again from the pause menu starts under controls that are up already)
    const look = (f: Frame) => f.d.start !== kept.start && set(f.d.start);
    if (levers) updates.read.add(look);
    return () => void updates.read.delete(look);
  }, [id, levers]);
  useEffect(
    () => () => {
      const input = gameHolder.game?.input;
      if (input) input.touch = noTouch();
      if (input) input.touchGun = { dx: 0, dy: 0, scope: false, fire: false, shot: false };
    },
    [],
  );

  const aim = (e: PointerEvent<HTMLDivElement>, up = false) => {
    e.preventDefault();
    const fingers = aimFingers.current;
    if (up) {
      fingers.delete(e.pointerId);
      return;
    }
    const at = fingers.get(e.pointerId);
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (at) {
      const gun = gameHolder.game?.input.touchGun;
      if (gun) {
        gun.dx += e.clientX - at.x;
        gun.dy += e.clientY - at.y;
      }
    }
    if (at || e.type === 'pointerdown') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const fire = (on: boolean) => {
    const gun = gameHolder.game?.input.touchGun;
    if (gun) gun.fire = on;
    // (a tap shorter than a frame is a shot too)
    if (gun && on) gun.shot = true;
    setFiring(on);
  };
  const sight = () => {
    const gun = gameHolder.game?.input.touchGun;
    if (!gun) return;
    gun.scope = !gun.scope;
    setScope(gun.scope);
  };

  // the steering pad: each finger on it steers to the side of the centre it is on
  const steer = (e: PointerEvent<HTMLDivElement>, up = false) => {
    e.preventDefault();
    if (up) steerFingers.current.delete(e.pointerId);
    else {
      if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
      const r = e.currentTarget.getBoundingClientRect();
      steerFingers.current.set(e.pointerId, e.clientX - (r.left + r.width / 2));
    }
    const xs = [...steerFingers.current.values()];
    held.current.left = xs.some((x) => x < 0);
    held.current.right = xs.some((x) => x >= 0);
    apply();
  };
  const release = (key: 'gas' | 'brake' | 'side') => (e: PointerEvent<HTMLDivElement>) => {
    from.current.delete(e.pointerId);
    // (it stays down under a second finger)
    held.current[key] = [...from.current.values()].some((f) => f.key === key);
    apply();
  };
  const hold = (key: 'gas' | 'brake' | 'side') => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      from.current.set(e.pointerId, { key, y: e.clientY });
      held.current[key] = true;
      if (key !== 'side') down.current[key] = 1;
      // (the wheel brakes of a fighter take its throttle back to idle)
      if (key === 'brake' && levers && kept.at.some(Boolean)) kept.at = levers.map(() => 0);
      apply();
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const y0 = from.current.get(e.pointerId)?.y;
      if (y0 === undefined || key === 'side') return;
      down.current[key] = eased(y0 - e.clientY, e.currentTarget.clientHeight);
      apply();
    },
    onPointerUp: release(key),
    onPointerCancel: release(key),
    onLostPointerCapture: release(key),
  });
  const tap = (fn: () => void) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement | HTMLDivElement>) => {
      e.preventDefault();
      fn();
    },
  });
  const pause = () => {
    const app = useApp.getState();
    if (app.paused) return;
    // an online race keeps running for everyone: only the menu opens
    if (app.mode !== 'online') gameHolder.game?.setPaused(true);
    app.set({ paused: true });
  };
  const press = (code: string) => gameHolder.game?.input.press(code);

  const move = (i: number, v: number) => {
    if (v === kept.at[i]) return;
    kept.at[i] = v;
    hands?.link?.(kept.at, i);
    click();
    apply();
  };
  const turn = () => {
    if (!gameHolder.game || gameHolder.game.hud.speedKmh > STANDING) return;
    kept.way = kept.way === 1 ? -1 : 1;
    // (the reverser is locked while the controller drives: it goes back to 切 first)
    if (kept.at.some((v) => v > 0)) kept.at = levers?.map(() => 0) ?? [];
    setWay(kept.way);
    click();
    apply();
  };

  const pedal = (key: 'gas' | 'brake' | 'side') => (
    <div className={`tc-pedal ${key}${lit[key] ? ' on' : ''}`} {...hold(key)}>
      <Art of={hands?.[key]} />
      <span className="tc-word">{words[key]}</span>
    </div>
  );
  return (
    <Loop.Provider value={updates}>
      <div className={`touch-controls vc-${kind} m-${id}`} data-vehicle={id} ref={root} onContextMenu={(e) => e.preventDefault()}>
        {armed && (
          <div
            className="tc-aim"
            onPointerDown={(e) => aim(e)}
            onPointerMove={(e) => aimFingers.current.has(e.pointerId) && aim(e)}
            onPointerUp={(e) => aim(e, true)}
            onPointerCancel={(e) => aim(e, true)}
          />
        )}
        {armed && (
          <div className="tc-gun">
            <div className={scope ? 'tc-pedal sight on' : 'tc-pedal sight'} onPointerDown={(e) => (e.preventDefault(), sight())}><Art of={hands?.sight} /><span className="tc-word">照準</span></div>
            <div
              className={firing ? 'tc-pedal fire on' : 'tc-pedal fire'}
              onPointerDown={(e) => (e.preventDefault(), e.currentTarget.setPointerCapture(e.pointerId), fire(true))}
              onPointerUp={() => fire(false)}
              onPointerCancel={() => fire(false)}
              onLostPointerCapture={() => fire(false)}
            >
              <Art of={hands?.fire} />
              <span className="tc-word">射撃</span>
            </div>
          </div>
        )}
        {hands?.way && (
          <div className="tc-cab">
            <div className={way < 0 ? 'tc-pedal way on' : 'tc-pedal way'} role="button" aria-label="前進と後進の切り替え" {...tap(turn)}><Art of={hands.way} at={WAY} /></div>
            <div className="tc-pedal horn" role="button" aria-label="警笛" {...tap(() => press('KeyH'))}><Art of={hands.horn} /><span className="tc-word">警笛</span></div>
          </div>
        )}
        <div className="tc-top">
          <button className="tc-btn" {...tap(() => press('KeyR'))} aria-label="back on the road">復帰</button>
          <button className="tc-btn" {...tap(() => press('KeyC'))} aria-label="camera">CAM</button>
          <button className="tc-btn" {...tap(onPause ?? pause)} aria-label="pause">II</button>
        </div>
        <div
          className="tc-steer"
          onPointerDown={(e) => steer(e)}
          onPointerMove={(e) => steerFingers.current.has(e.pointerId) && steer(e)}
          onPointerUp={(e) => steer(e, true)}
          onPointerCancel={(e) => steer(e, true)}
        >
          <div className={lit.left ? 'tc-half on' : 'tc-half'}>◀</div>
          <div className={lit.right ? 'tc-half on' : 'tc-half'}>▶</div>
          <Art of={hands?.steer} />
        </div>
        <div className="tc-pedals">
          {shift && (
            <div className="tc-shift">
              <button className="tc-btn up" aria-label="shift up" {...tap(() => press('KeyE'))}><Art of={hands?.up} />{!hands?.up && '＋'}</button>
              <button className="tc-btn down" aria-label="shift down" {...tap(() => press('KeyQ'))}><Art of={hands?.down} />{!hands?.down && '−'}</button>
            </div>
          )}
          {/* (a fighter's brake stands beside its throttle; a train's brake is on its levers) */}
          {(!levers || hands?.brake) && (
            <div className="tc-col">
              {(!levers || hands?.side) && pedal('side')}
              {pedal('brake')}
            </div>
          )}
          {levers ? levers.map((lever, i) => <LeverZone key={i} lever={lever} index={i} alone={levers.length === 1 && !hands?.brake} move={move} />) : pedal('gas')}
        </div>
      </div>
    </Loop.Provider>
  );
}
const WAY = () => kept.way;
const NO_GAME = { hud: { drive: { hold: false } } } as unknown as NonNullable<typeof gameHolder.game>;

/** A lever under a finger: taken by its grip it goes along, touched beside it it comes to the finger; it stays there. */
function LeverZone({ lever, index, alone, move }: { lever: Lever; index: number; alone: boolean; move: (i: number, v: number) => void }) {
  const finger = useRef<{ id: number; off: number } | null>(null);
  const [on, setOn] = useState(false);
  const at = useMemo(() => () => kept.at[index] ?? 0, [index]);
  const place = (e: PointerEvent<HTMLDivElement>) => {
    // (the drawing is as large as it fits into its zone: the way is measured on it)
    const r = (e.currentTarget.querySelector('.mt-board') ?? e.currentTarget).getBoundingClientRect();
    return lever.along === 'y' ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
  };
  const drop = (e: PointerEvent<HTMLDivElement>) => {
    if (finger.current?.id !== e.pointerId) return;
    finger.current = null;
    setOn(false);
  };
  return (
    <div
      className={`tc-lever along-${lever.along}${alone && lever.along === 'y' ? ' tee' : ''}${on ? ' on' : ''}`}
      onPointerDown={(e) => {
        e.preventDefault();
        if (finger.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const u = place(e);
        finger.current = { id: e.pointerId, off: grab(lever.way, at(), u, lever.grip) };
        move(index, lever.way.read(u - finger.current.off));
        setOn(true);
      }}
      onPointerMove={(e) => finger.current?.id === e.pointerId && move(index, lever.way.read(place(e) - finger.current.off))}
      onPointerUp={drop}
      onPointerCancel={drop}
      onLostPointerCapture={drop}
    >
      <Art of={lever.draw} at={at} />
    </div>
  );
}
