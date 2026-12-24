import { useEffect } from 'react';
import { useApp } from '../../store/app';
import { useRoam } from '../../store/roam';
import { CAR_SPECS } from '../../game/vehicle/carSpecs';
import { gameHolder } from '../GameCanvas';
import { TouchControls } from '../hud/TouchControls';
import { noteInput } from '../inputDevice';
import { PhotoMode } from '../photo/PhotoMode';
import { sfx } from '../sfx';
import { AskedCard, AskPanel, SayPanel, sayNo, sayYes } from './Battle';
import { BigMap } from './BigMap';
import { closePanel, openPanel, turnDial } from './link';
import { RoamHud } from './RoamHud';
import { RoamCodePanel, RoamKeysPanel, RoamMenu, RoamSkyPanel } from './RoamMenu';
import { tell, useRoamUi, wholePanel } from './view';

/**
 * The town with somebody driving in it: the instruments, the panels over it and the keys that open them. The driving
 * itself is the game's (`Input.ts`); here are only the keys it leaves free, the same three things on keys, pad and
 * touch: B / ↓ asks for a battle, M / → the map, T / ← a phrase; while a request waits, Y / → and N / ← answer it.
 * J / the left stick pressed is the car stereo's next piece (↑ is the camera; on a phone: in the menu); K the photo mode
 * (with the pad and on a phone: in the menu).
 */

function act(what: 'ask' | 'map' | 'say' | 'yes' | 'no' | 'menu' | 'tune' | 'photo') {
  const { panel } = useRoamUi.getState(), hud = gameHolder.game?.roam?.hud;
  if (what === 'yes') return void sayYes();
  if (what === 'no') return void sayNo();
  // (the big panels handle their own keys)
  if (wholePanel(panel)) return;
  if (what === 'menu') return panel === 'none' ? (sfx.confirm(), openPanel('menu')) : undefined;
  if (what === 'tune') return sfx.tab(), tell('news', `カーラジオ：${turnDial().jp}`, null, 'stereo');
  if (what === 'photo') {
    // (not with somebody waiting for an answer, or beside one in a battle)
    const { asking, asked, battle } = useRoam.getState();
    if (asking || asked || battle || hud?.race || hud?.fade) return sfx.deny();
    sfx.confirm();
    return openPanel('photo');
  }
  if (panel !== 'none') return void (panel === what && (sfx.back(), closePanel()));
  if (what === 'ask') {
    const s = useRoam.getState();
    // (nobody near: the panel says so itself; while one waits for an answer or races there is nothing to ask)
    if (s.asking || s.asked || hud?.race) return sfx.deny();
  }
  sfx.confirm();
  openPanel(what);
}

export function RoamScreen({ touch }: { touch: boolean }) {
  const panel = useRoamUi((s) => s.panel), driven = useRoamUi((s) => s.driven), phase = useApp((s) => s.phase);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      noteInput('key');
      const what = ({ KeyB: 'ask', KeyM: 'map', KeyT: 'say', KeyY: 'yes', KeyN: 'no', KeyJ: 'tune', KeyK: 'photo', KeyP: 'menu', Escape: 'menu' } as const)[e.code];
      if (what) act(what);
    };
    // the pad: Start, and the cross where no panel has it
    let raf = 0, was: boolean[] | null = null;
    const poll = () => {
      raf = requestAnimationFrame(poll);
      const pad = Array.from(navigator.getGamepads?.() ?? []).find((p) => p?.connected);
      if (!pad) return void (was = null);
      const on = [9, 13, 14, 15, 10].map((b) => !!pad.buttons[b]?.pressed), before = was;
      was = on;
      if (on.some(Boolean) || pad.axes.some((a) => Math.abs(a) > 0.5) || (pad.buttons[7]?.value ?? 0) > 0.3) noteInput('pad');
      if (!before) return;
      const now = on.map((v, k) => v && !before[k]), { panel: open } = useRoamUi.getState(), s = useRoam.getState();
      if (now[0]) act('menu');
      if (wholePanel(open)) return;
      if (now[3] && s.asked) return act('yes');
      if (now[2] && (s.asked || s.asking || (s.battle && s.battle.status !== 'racing'))) return act('no');
      if (open !== 'none') return;
      if (now[1]) act('ask');
      if (now[2]) act('say');
      if (now[3]) act('map');
      // (in a tank whose gun is on, that press turns the turret to the front)
      if (now[4] && !gameHolder.game?.input.gunMode) act('tune');
    };
    raf = requestAnimationFrame(poll);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      cancelAnimationFrame(raf);
    };
  }, []);

  if (phase !== 'roam' || !driven) return null;
  return (
    <>
      <RoamHud touch={touch} vehicle={driven.carId} />
      {panel === 'ask' && <AskPanel />}
      {panel === 'say' && <SayPanel />}
      {panel === 'map' && <BigMap touch={touch} />}
      {panel === 'menu' && <RoamMenu touch={touch} />}
      {panel === 'sky' && <RoamSkyPanel touch={touch} />}
      {panel === 'keys' && <RoamKeysPanel touch={touch} />}
      {panel === 'code' && <RoamCodePanel />}
      {panel === 'photo' && <PhotoMode touch={touch} onClose={closePanel} />}
      {wholePanel(panel) && panel !== 'photo' && <div className="rm-tc rm-over"><AskedCard touch={touch} /></div>}
      {touch && panel === 'none' && <TouchControls vehicleId={driven.carId} onPause={() => act('menu')} />}
      {touch && panel === 'none' && <RoamTouch horn={!CAR_SPECS[driven.carId].train} />}
    </>
  );
}

/** the buttons a phone needs besides the driving's (the map opens by a tap on the small one; a train has its horn in the cab) */
function RoamTouch({ horn }: { horn: boolean }) {
  const racing = useRoam((s) => !!s.battle);
  return (
    <div className="touch-controls roam-touch">
      <div className="rt-top">
        {!racing && <button type="button" className="tc-btn ask" onClick={() => act('ask')}>対戦</button>}
        <button type="button" className="tc-btn" onClick={() => act('say')}>定型文</button>
        {horn && <button type="button" className="tc-btn" onClick={() => gameHolder.game?.input.press('KeyH')}>ホーン</button>}
      </div>
    </div>
  );
}
