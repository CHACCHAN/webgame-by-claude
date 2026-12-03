import { useEffect, useState } from 'react';
import { isTouchDevice } from './touch';

type FsDocument = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => void };

/** The browser can show the page fullscreen (iPhone Safari cannot). */
export function fullscreenSupported() {
  const d = document as FsDocument;
  return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

export function isFullscreen() {
  const d = document as FsDocument;
  return !!(d.fullscreenElement || d.webkitFullscreenElement);
}

/** Fullscreen; on phones also landscape where the browser allows it (Android). Must run in a user gesture. */
export function enterFullscreen() {
  const el = document.documentElement as FsElement;
  const lock = () => {
    if (isTouchDevice()) (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => {});
  };
  try {
    const p = el.requestFullscreen?.({ navigationUI: 'hide' }) ?? el.webkitRequestFullscreen?.();
    if (p && 'then' in p) void p.then(lock).catch(() => {});
    else lock();
  } catch {
    /* not allowed here */
  }
}

export function toggleFullscreen() {
  if (!isFullscreen()) return enterFullscreen();
  const d = document as FsDocument;
  void (d.exitFullscreen?.() ?? d.webkitExitFullscreen?.());
}

type KeyboardLock = { lock?: (codes?: string[]) => Promise<void>; unlock?: () => void };

/**
 * While the page is fullscreen it keeps Esc for itself (Keyboard Lock, Chromium browsers on a computer): a press is
 * the game's pause or back, holding it leaves fullscreen (the browser says so when fullscreen begins). Without it
 * every pause and every way back left fullscreen too (owner 12-03). Elsewhere (Firefox, Safari) Esc stays the
 * browser's: P pauses and Backspace goes back there.
 */
function keepEsc() {
  const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
  if (!keyboard?.lock) return;
  if (isFullscreen()) void keyboard.lock(['Escape']).catch(() => {});
  else keyboard.unlock?.();
}
if (typeof document !== 'undefined') {
  document.addEventListener('fullscreenchange', keepEsc);
  document.addEventListener('webkitfullscreenchange', keepEsc);
}

/** Whether the page is fullscreen now (also after leaving it with Esc or the system back gesture). */
export function useFullscreen() {
  const [on, setOn] = useState(isFullscreen);
  useEffect(() => {
    const update = () => setOn(isFullscreen());
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('webkitfullscreenchange', update);
    };
  }, []);
  return on;
}
