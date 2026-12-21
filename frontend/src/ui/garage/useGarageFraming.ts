import { useLayoutEffect, useRef } from 'react';
import type { Game } from '../../game/Game';
import type { KindTraits } from '../../game/vehicle/kinds';
import { gameHolder } from '../GameCanvas';
import { catalogueBox, garageFramingFor } from './picker';

type Layout = 'picker' | 'catalogue';

export function useGarageFraming(garage: KindTraits['garage'], layout: Layout) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current, game = gameHolder.game;
    if (el && game) return observeGarageFraming(game, el, garage, layout);
  }, [garage, layout]);
  return root;
}

/** Read layout offsets during the entrance animation, so the sliding panels do not move the camera. */
export function observeGarageFraming(game: Pick<Game, 'garageFraming'>, el: HTMLElement, garage: KindTraits['garage'], layout: Layout) {
  const before = game.garageFraming;
  const picker = layout === 'picker';
  const left = el.querySelector<HTMLElement>(picker ? '.vp-browse' : '.arrow.left');
  const right = el.querySelector<HTMLElement>(picker ? '.vp-detail' : '.arrow.right');
  if (!left || !right) return;
  let last = '';
  const frame = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    const x = left.offsetLeft + left.offsetWidth;
    // On narrow windows the right arrow drops below the card. The catalogue remounts the card per car.
    const free = picker
      ? { left: x, right: w, top: left.offsetTop, bottom: right.offsetTop }
      : catalogueBox(h, x, Math.min(right.offsetLeft, el.querySelector<HTMLElement>('.garage-card')?.offsetLeft ?? w));
    // ResizeObserver also fires on attachment. An unchanged layout needs no second visibility search.
    const key = [w, h, free.left, free.right, free.top, free.bottom].join();
    if (last === key) return;
    last = key;
    game.garageFraming = garageFramingFor({ w, h }, free, garage);
  };
  frame();
  const watch = new ResizeObserver(frame);
  watch.observe(el);
  watch.observe(left);
  watch.observe(right);
  return () => {
    watch.disconnect();
    game.garageFraming = before;
  };
}
