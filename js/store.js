// store.js — localStorage 结构化数据层（JSON）。所有读写 try/catch，永不抛到 UI。
import { uid } from './util.js';

export const KEYS = {
  foods: 'br_foods',
  logs: 'br_logs',
  workout: 'br_workout',
  weight: 'br_weight',
  goals: 'br_goals',
  workoutTypes: 'br_workoutTypes',
  meals: 'br_meals',
  meta: 'br_meta',
};

export const DATA_VERSION = 1;

// 低层读写 --------------------------------------------------------------------
export function readRaw(key, fallback) {
  try {
    const s = localStorage.getItem(key);
    if (s == null) return fallback;
    return JSON.parse(s);
  } catch (e) {
    console.warn('[store] read failed', key, e);
    return fallback;
  }
}

export function writeRaw(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.warn('[store] write failed', key, e);
    return false;
  }
}

// 默认目标结构
export function defaultGoals() {
  return {
    kcal: null, p: null, c: null, f: null,
    workoutBonus: { kcal: 300, p: 0, c: 0, f: 0 },
    applyBonusOnWorkout: true,
  };
}

// foods ----------------------------------------------------------------------
export function getFoods() {
  const arr = readRaw(KEYS.foods, []);
  return Array.isArray(arr) ? arr : [];
}
export function getFood(id) { return getFoods().find((f) => f.id === id) || null; }
export function setFoods(arr) { return writeRaw(KEYS.foods, arr); }

export function upsertFood(food) {
  const foods = getFoods();
  if (!food.id) food.id = uid();
  const i = foods.findIndex((f) => f.id === food.id);
  if (i >= 0) foods[i] = { ...foods[i], ...food };
  else foods.push(food);
  setFoods(foods);
  return food.id;
}

export function removeFood(id) {
  setFoods(getFoods().filter((f) => f.id !== id));
}

export function toggleFavorite(id) {
  const foods = getFoods();
  const f = foods.find((x) => x.id === id);
  if (f) { f.favorite = !f.favorite; setFoods(foods); }
  return f ? f.favorite : false;
}

// logs (entries by day) ------------------------------------------------------
export function getLogs() {
  const o = readRaw(KEYS.logs, {});
  return o && typeof o === 'object' ? o : {};
}
export function getDayEntries(dateKey) {
  const list = getLogs()[dateKey];
  return Array.isArray(list) ? list : [];
}
export function setDayEntries(dateKey, entries) {
  const logs = getLogs();
  if (entries && entries.length) logs[dateKey] = entries;
  else delete logs[dateKey];
  return writeRaw(KEYS.logs, logs);
}
export function addEntry(dateKey, entry) {
  if (!entry.id) entry.id = uid();
  const list = getDayEntries(dateKey);
  list.push(entry);
  setDayEntries(dateKey, list);
  return entry.id;
}
export function updateEntry(dateKey, entry) {
  const list = getDayEntries(dateKey);
  const i = list.findIndex((e) => e.id === entry.id);
  if (i >= 0) { list[i] = { ...list[i], ...entry }; setDayEntries(dateKey, list); }
}
export function removeEntry(dateKey, entryId) {
  setDayEntries(dateKey, getDayEntries(dateKey).filter((e) => e.id !== entryId));
}

// workout --------------------------------------------------------------------
export function getWorkoutMap() {
  const o = readRaw(KEYS.workout, {});
  return o && typeof o === 'object' ? o : {};
}
export function getWorkout(dateKey) {
  return getWorkoutMap()[dateKey] || null;
}
export function setWorkout(dateKey, day) {
  const map = getWorkoutMap();
  if (day && (day.isWorkout || (day.typeIds && day.typeIds.length) || day.rating || day.note)) {
    map[dateKey] = day;
  } else {
    delete map[dateKey];
  }
  return writeRaw(KEYS.workout, map);
}

// weight ---------------------------------------------------------------------
export function getWeightMap() {
  const o = readRaw(KEYS.weight, {});
  return o && typeof o === 'object' ? o : {};
}
export function setWeight(dateKey, kg) {
  const map = getWeightMap();
  if (kg == null || kg === '' || !Number.isFinite(Number(kg))) delete map[dateKey];
  else map[dateKey] = Number(kg);
  return writeRaw(KEYS.weight, map);
}

// goals ----------------------------------------------------------------------
export function getGoals() {
  const g = readRaw(KEYS.goals, null);
  const base = defaultGoals();
  if (!g || typeof g !== 'object') return base;
  return {
    ...base, ...g,
    workoutBonus: { ...base.workoutBonus, ...(g.workoutBonus || {}) },
    applyBonusOnWorkout: g.applyBonusOnWorkout !== false,
  };
}
export function setGoals(goals) { return writeRaw(KEYS.goals, goals); }

// workout types --------------------------------------------------------------
export function getWorkoutTypes() {
  const arr = readRaw(KEYS.workoutTypes, []);
  return Array.isArray(arr) ? arr : [];
}
export function setWorkoutTypes(arr) { return writeRaw(KEYS.workoutTypes, arr); }
export function addWorkoutType(name) {
  const arr = getWorkoutTypes();
  const t = { id: uid(), name: String(name).trim() };
  if (!t.name) return null;
  arr.push(t); setWorkoutTypes(arr); return t;
}
export function renameWorkoutType(id, name) {
  const arr = getWorkoutTypes();
  const t = arr.find((x) => x.id === id);
  if (t) { t.name = String(name).trim(); setWorkoutTypes(arr); }
}
export function removeWorkoutType(id) {
  setWorkoutTypes(getWorkoutTypes().filter((t) => t.id !== id));
  // 同时从历史训练日里剔除该类型 id，避免悬空引用（也保证导出干净）
  const map = getWorkoutMap();
  let changed = false;
  for (const dateKey of Object.keys(map)) {
    const day = map[dateKey];
    if (day && Array.isArray(day.typeIds) && day.typeIds.includes(id)) {
      day.typeIds = day.typeIds.filter((tid) => tid !== id);
      changed = true;
    }
  }
  if (changed) writeRaw(KEYS.workout, map);
}

// meal templates -------------------------------------------------------------
export function getMeals() {
  const arr = readRaw(KEYS.meals, []);
  return Array.isArray(arr) ? arr : [];
}
export function setMeals(arr) { return writeRaw(KEYS.meals, arr); }
export function addMeal(name, items) {
  const arr = getMeals();
  const m = { id: uid(), name: String(name).trim() || '常用餐', items: items || [] };
  arr.push(m); setMeals(arr); return m;
}
export function removeMeal(id) { setMeals(getMeals().filter((m) => m.id !== id)); }

// meta -----------------------------------------------------------------------
export function getMeta() {
  const m = readRaw(KEYS.meta, null);
  return m && typeof m === 'object' ? m : { seeded: false, version: 0 };
}
export function setMeta(meta) { return writeRaw(KEYS.meta, meta); }

// 导出全部结构化数据（不含图片，图片由 idb 单独读出）
export function exportData() {
  return {
    [KEYS.foods]: getFoods(),
    [KEYS.logs]: getLogs(),
    [KEYS.workout]: getWorkoutMap(),
    [KEYS.weight]: getWeightMap(),
    [KEYS.goals]: getGoals(),
    [KEYS.workoutTypes]: getWorkoutTypes(),
    [KEYS.meals]: getMeals(),
  };
}

// 覆盖导入结构化数据
export function importData(data) {
  if (!data || typeof data !== 'object') throw new Error('数据格式错误');
  const keys = [KEYS.foods, KEYS.logs, KEYS.workout, KEYS.weight, KEYS.goals, KEYS.workoutTypes, KEYS.meals];
  // 至少要有一个已知键，否则视为非法文件
  const hasAny = keys.some((k) => k in data);
  if (!hasAny) throw new Error('不是有效的 BR 备份文件');
  for (const k of keys) {
    if (k in data) writeRaw(k, data[k]);
  }
  // 导入的安装视为已初始化：避免重载后 seedIfNeeded 在空 foods/types 上再次写入种子
  writeRaw(KEYS.meta, { seeded: true, version: DATA_VERSION });
}
