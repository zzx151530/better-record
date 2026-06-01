// state.js — 应用级状态 + 派生计算（生效目标、当日总量）。被页面与流程共享。
import * as store from './store.js';
import { todayKey, num } from './util.js';

export const state = {
  viewDate: todayKey(), // 「今天」页当前查看的日期
  activeTab: 'today',
};

export function setViewDate(key) { state.viewDate = key; }
export function getViewDate() { return state.viewDate; }

// 当日饮食总量（浮点全精度，展示时再四舍五入）
export function dayTotals(dateKey) {
  const entries = store.getDayEntries(dateKey);
  return entries.reduce((acc, e) => ({
    kcal: acc.kcal + num(e.kcal),
    p: acc.p + num(e.p),
    c: acc.c + num(e.c),
    f: acc.f + num(e.f),
  }), { kcal: 0, p: 0, c: 0, f: 0 });
}

// 当日某餐次的条目
export function mealEntries(dateKey, mealId) {
  return store.getDayEntries(dateKey).filter((e) => e.meal === mealId);
}

// 是否健身日（且加成开关开启）
export function isWorkoutDay(dateKey) {
  const w = store.getWorkout(dateKey);
  return !!(w && w.isWorkout);
}

/**
 * 当日「生效目标」：基础目标 + （健身日且总开关开启时）训练日加成。
 * 返回每个字段：{ value:number|null, base:number|null, bonus:number, bonusApplied:bool }
 * value 为 null 表示该项未设目标，不显示进度。
 */
export function effectiveGoals(dateKey) {
  const goals = store.getGoals();
  const bonusOn = goals.applyBonusOnWorkout && isWorkoutDay(dateKey);
  const bonus = goals.workoutBonus || { kcal: 0, p: 0, c: 0, f: 0 };
  const result = { bonusActive: bonusOn };
  for (const key of ['kcal', 'p', 'c', 'f']) {
    const base = goals[key];
    if (base == null) {
      result[key] = { value: null, base: null, bonus: num(bonus[key]), bonusApplied: false };
    } else {
      const add = bonusOn ? num(bonus[key]) : 0;
      result[key] = {
        value: num(base) + add,
        base: num(base),
        bonus: num(bonus[key]),
        bonusApplied: bonusOn && num(bonus[key]) !== 0,
      };
    }
  }
  return result;
}
