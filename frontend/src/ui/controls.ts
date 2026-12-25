import type { CarSpec } from '../game/vehicle/carSpecs';
import { gearChoice } from '../game/vehicle/carSpecs';
import { kindOf, type VehicleKind } from '../game/vehicle/kinds';

/**
 * What the player works with, per kind of vehicle: the guide at the start of a race (hud/Hud.tsx), the controls
 * screen (screens/Menus.tsx) and the words on a touch screen's buttons (hud/TouchControls.tsx) all read it here.
 */

/** One row of the guide: the action, the key, the pad's button, the touch screen's. */
export type ControlRow = readonly [action: string, key: string, pad: string, touch: string];

/** the rows that say how a kind is driven */
const DRIVE: Record<VehicleKind, readonly ControlRow[]> = {
  car: [
    ['アクセル', 'W / ↑', 'RT / A', 'アクセル'],
    ['ブレーキ・バック', 'S / ↓', 'LT / X', 'ブレーキ'],
    ['ハンドル', 'A D / ← →', '左スティック', '左下 ◀ ▶'],
    ['サイドブレーキ', 'Space', 'B / RB', 'サイド'],
  ],
  bike: [
    ['スロットル', 'W / ↑', 'RT / A', 'スロットル'],
    ['ブレーキ・バック', 'S / ↓', 'LT / X', 'ブレーキ'],
    ['車体を倒す', 'A D / ← →', '左スティック', '左下 ◀ ▶'],
    ['後ろブレーキだけ', 'Space', 'B / RB', '後ブレーキ'],
  ],
  train: [
    ['力行', 'W / ↑', 'RT / A', 'マスコンを手前へ'],
    ['ブレーキ・後進', 'S / ↓', 'LT / X', 'マスコンを奥へ'],
    ['左右へ向ける', 'A D / ← →', '左スティック', '左下 ◀ ▶'],
    ['非常ブレーキ（車輪が滑る）', 'Space', 'B / RB', '—'],
  ],
  tank: [
    ['砲の照準', 'マウス', '右スティック', '右半分をドラッグ'],
    ['射撃', '左クリック', 'RT', '射撃'],
    ['照準器', '右クリック（押す間）', 'LT（押す間）', '照準（切替）'],
    ['照準器の倍率', 'ホイール', '十字キー← →', '—'],
    ['砲塔を正面へ', '中クリック', '左スティック押し込み', '—'],
    ['アクセル', 'W / ↑', '左スティック↑ / A', 'アクセル'],
    ['ブレーキ・後進', 'S / ↓', '左スティック↓ / X', 'ブレーキ'],
    ['操縦ハンドル', 'A D / ← →', '左スティック', '左下 ◀ ▶'],
    ['駐車ブレーキ', 'Space', 'B / RB', '駐車'],
  ],
  jet: [
    ['スロットル', 'W / ↑', 'RT / A', 'レバーを奥へ'],
    ['車輪ブレーキ', 'S / ↓', 'LT / X', 'ブレーキ'],
    ['前輪の向き（ペダル）', 'A D / ← →', '左スティック', '左下 ◀ ▶'],
  ],
  creature: [
    ['走る（コンロの火）', 'W / ↑', 'RT / A', '火加減'],
    ['止まる・下がる（スリッパ）', 'S / ↓', 'LT / X', 'スリッパ'],
    ['曲がる', 'A D / ← →', '左スティック', '左下 ◀ ▶'],
    ['油ですべる', 'Space', 'B / RB', '油'],
  ],
};
/** a tank where its gun has nothing to do (the free mode): the pad's triggers drive it as they do a car */
const UNARMED: readonly ControlRow[] = [
  ['アクセル', 'W / ↑', 'RT / A', 'アクセル'],
  ['ブレーキ・後進', 'S / ↓', 'LT / X', 'ブレーキ'],
  ['操縦ハンドル', 'A D / ← →', '左スティック', '左下 ◀ ▶'],
  ['駐車ブレーキ', 'Space', 'B / RB', '駐車'],
];
/** the gears, where the player shifts */
const SHIFT: Partial<Record<VehicleKind, ControlRow>> = {
  car: ['シフトアップ / ダウン（MT）', 'E / Q', 'Y / LB', '＋ / −'],
  bike: ['ギアペダル 上 / 下（MT）', 'E / Q', 'Y / LB', '▲ / ▼'],
};
/** a train's own two on the touch screen, which the keys do with the brake and the horn */
const TOUCH_ONLY: Partial<Record<VehicleKind, readonly ControlRow[]>> = {
  train: [['前進 / 後進の切り替え', '停車中に S を長押し', '停車中に LT を長押し', '前 / 後（停車中）']],
};
const COMMON: readonly ControlRow[] = [
  ['視点を変える', 'C', '十字キー↑', '右上 CAM'],
  ['コースに復帰', 'R', 'Back', '右上 復帰'],
  ['ポーズ', 'Esc / P', 'Start', '右上 II'],
];
const HORN: Record<VehicleKind, string> = { car: 'クラクション', bike: 'ホーン', train: '警笛', tank: '警音器', jet: '', creature: '鳴く' };
const horn = (kind: VehicleKind): readonly ControlRow[] =>
  HORN[kind] ? [[HORN[kind], 'H', '右スティック押し込み', kind === 'train' ? '警笛' : '—']] : [];

/**
 * What one vehicle is driven with, for the guide at the start: `manual` = the player shifts; `armed` = a tank's gun
 * can be used (`game.hud.gun` is there: in a race, not in the free mode).
 */
export function controlsOf(spec: CarSpec, manual: boolean, armed = true): readonly ControlRow[] {
  const kind = kindOf(spec), shift = manual && gearChoice(spec) ? SHIFT[kind] : undefined;
  return [...(kind === 'tank' && !armed ? UNARMED : DRIVE[kind]), ...(shift ? [shift] : []), ...horn(kind), ...COMMON];
}

/** what a player shifts with, in a sentence: a phone's two buttons, or the keys and the pad's */
export function shiftBy(kind: VehicleKind, touch: boolean): string {
  const [, key, pad, buttons] = SHIFT[kind] ?? SHIFT.car!;
  return touch ? `${buttons} のボタン` : `${key}（パッドは ${pad}）`;
}
/** A kind's whole list, for the controls screen. */
export const controlsOfKind = (kind: VehicleKind): readonly ControlRow[] => [...DRIVE[kind], ...(SHIFT[kind] ? [SHIFT[kind]!] : []), ...(TOUCH_ONLY[kind] ?? []), ...horn(kind)];
export const COMMON_CONTROLS: readonly ControlRow[] = [...COMMON, ['全画面表示の切り替え', 'F', '—', '左下 全画面']];

/** how the touch screen's controls are worked, where their pictures do not say it */
export const TOUCH_NOTE: Record<VehicleKind, string> = {
  car: 'ペダルは押すと全開。押したまま指を上へずらすと、踏み込みをゆるめられます。',
  bike: 'スロットルとブレーキは押すと全開。押したまま指を上へずらすと、開け具合をゆるめられます。',
  train: 'マスコンは指を離してもその段に残ります。手前へ引くと力行、奥へ押すとブレーキ、いちばん奥が非常。台の目盛りを直接押すと、その段まで動きます。',
  tank: 'ペダルは押すと全開。押したまま指を上へずらすとゆるみます。照準は押すたびに切り替わります。',
  jet: 'スロットルレバーは指を離してもその位置に残ります。いちばん奥がアフターバーナー。ブレーキを踏むとレバーは手前へ戻ります。',
  creature: 'コンロもスリッパも、押すと全開。押したまま指を上へずらすとゆるみます。',
};

/** the words on a touch screen's buttons */
export const TOUCH_WORDS: Record<VehicleKind, { gas: string; brake: string; side: string }> = {
  car: { gas: 'アクセル', brake: 'ブレーキ', side: 'サイド' },
  bike: { gas: 'スロットル', brake: 'ブレーキ', side: '後ブレーキ' },
  train: { gas: '力行', brake: 'ブレーキ', side: '非常' },
  tank: { gas: 'アクセル', brake: 'ブレーキ', side: '駐車' },
  jet: { gas: 'スロットル', brake: 'ブレーキ', side: '駐車' },
  creature: { gas: '火加減', brake: 'スリッパ', side: '油' },
};
