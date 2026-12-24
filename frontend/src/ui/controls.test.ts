import { describe, expect, it } from 'vitest';
import { CAR_SPECS } from '../game/vehicle/carSpecs';
import { KIND_ORDER } from '../game/vehicle/kinds';
import { COMMON_CONTROLS, controlsOf, controlsOfKind, TOUCH_NOTE, TOUCH_WORDS } from './controls';

const actions = (rows: readonly (readonly string[])[]) => rows.map(([a]) => a).join(' ');

describe('the controls a player is shown', () => {
  it('are the vehicle’s own', () => {
    expect(actions(controlsOf(CAR_SPECS.hayate, true))).toMatch(/ハンドル.*サイドブレーキ.*シフトアップ/);
    expect(actions(controlsOf(CAR_SPECS.hayate, false))).not.toMatch(/シフト/);
    // one ratio: nothing to shift, whatever the setting says
    expect(actions(controlsOf(CAR_SPECS.cybertruck, true))).not.toMatch(/シフト/);
    expect(actions(controlsOf(CAR_SPECS.ninjah2, true))).toMatch(/スロットル.*車体を倒す.*ギアペダル/);
    expect(actions(controlsOf(CAR_SPECS.e233, true))).toMatch(/力行.*非常ブレーキ.*警笛/);
    expect(actions(controlsOf(CAR_SPECS.type10, true))).toMatch(/照準.*射撃.*操縦ハンドル/);
    expect(actions(controlsOf(CAR_SPECS.type10, true))).not.toMatch(/シフト/);
    // (in the free mode its gun has nothing to do, and the pad's triggers drive)
    expect(actions(controlsOf(CAR_SPECS.type10, true, false))).not.toMatch(/照準|射撃|砲塔/);
    expect(controlsOf(CAR_SPECS.type10, true, false)[0]).toEqual(controlsOf(CAR_SPECS.hayate, true)[0]);
    // a fighter has neither a horn nor a handbrake to pull
    expect(actions(controlsOf(CAR_SPECS.f15j, true))).not.toMatch(/クラクション|警|サイド|駐車/);
  });

  it('every kind has its rows, its words for a phone and a note; no action twice, no empty key', () => {
    for (const kind of KIND_ORDER) {
      const rows = [...controlsOfKind(kind), ...COMMON_CONTROLS];
      expect(new Set(rows.map(([a]) => a)).size, kind).toBe(rows.length);
      expect(rows.every((r) => r.length === 4 && r.every(Boolean)), kind).toBe(true);
      expect(Object.values(TOUCH_WORDS[kind]).every(Boolean), kind).toBe(true);
      expect(TOUCH_NOTE[kind].length, kind).toBeGreaterThan(10);
    }
  });
});
