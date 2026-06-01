// seed.js — 首次启动写入种子数据（仅一次，用 br_meta.seeded 判断）。
import * as store from './store.js';
import { uid } from './util.js';

const SEED_FOODS = [
  // name, kcal/p/c/f（每100g）, serving(1份=X克)
  { name: '鸡胸肉(生)', kcal: 118, p: 24, c: 0, f: 1.9, serving: 100, favorite: true },
  { name: '熟米饭', kcal: 116, p: 2.6, c: 25.9, f: 0.3, serving: 150, favorite: false },
  { name: '鸡蛋', kcal: 144, p: 13.3, c: 2.8, f: 8.8, serving: 50, favorite: true },
];

const SEED_WORKOUT_TYPES = ['胸', '背', '肩', '腿', '手臂', '核心', '有氧', '全身'];

export function seedIfNeeded() {
  const meta = store.getMeta();
  if (meta.seeded) return false;

  if (store.getFoods().length === 0) {
    store.setFoods(SEED_FOODS.map((f) => ({
      id: uid(), name: f.name, kcal: f.kcal, p: f.p, c: f.c, f: f.f,
      photoId: null, favorite: !!f.favorite, serving: f.serving,
    })));
  }

  if (store.getWorkoutTypes().length === 0) {
    store.setWorkoutTypes(SEED_WORKOUT_TYPES.map((name) => ({ id: uid(), name })));
  }

  // 目标：基础留空（用户自行设置），训练日加成默认 +300 kcal
  if (store.readRaw(store.KEYS.goals, null) == null) {
    store.setGoals(store.defaultGoals());
  }

  store.setMeta({ seeded: true, version: store.DATA_VERSION });
  return true;
}
