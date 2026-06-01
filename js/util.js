// util.js — 纯函数工具、常量、日期与数字格式化。无副作用、无依赖。

// 三大营养素配色与标签（key 对应数据字段）
export const MACROS = [
  { key: 'p', label: '蛋白质', short: '蛋白', color: 'var(--macro-protein)' },
  { key: 'c', label: '碳水', short: '碳水', color: 'var(--macro-carb)' },
  { key: 'f', label: '脂肪', short: '脂肪', color: 'var(--macro-fat)' },
];

// 餐次定义（顺序即展示顺序）
export const MEALS = [
  { id: 'breakfast', name: '早餐' },
  { id: 'lunch', name: '午餐' },
  { id: 'dinner', name: '晚餐' },
  { id: 'snack', name: '加餐' },
];
export const MEAL_NAME = MEALS.reduce((m, x) => (m[x.id] = x.name, m), {});

// 短随机 id（不依赖 crypto 也能用，优先 crypto）
export function uid(len = 8) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  try {
    const arr = new Uint8Array(len);
    (self.crypto || window.crypto).getRandomValues(arr);
    for (let i = 0; i < len; i++) out += alphabet[arr[i] % alphabet.length];
    return out;
  } catch {
    for (let i = 0; i < len; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return out;
  }
}

const pad2 = (n) => String(n).padStart(2, '0');

// 本地时区 YYYY-MM-DD
export function dateKeyOf(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export function todayKey() { return dateKeyOf(new Date()); }

// key -> 本地 00:00 的 Date
export function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, delta) {
  const dt = keyToDate(key);
  dt.setDate(dt.getDate() + delta);
  return dateKeyOf(dt);
}

export function diffDays(a, b) {
  // a - b，单位天（按本地午夜）
  return Math.round((keyToDate(a) - keyToDate(b)) / 86400000);
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
export function weekdayCN(key) { return WEEKDAYS[keyToDate(key).getDay()]; }

// 日期导航标题：今天 / 昨天 / 明天 / M月D日
export function relativeDayLabel(key) {
  const d = diffDays(key, todayKey());
  if (d === 0) return '今天';
  if (d === -1) return '昨天';
  if (d === 1) return '明天';
  if (d === -2) return '前天';
  const dt = keyToDate(key);
  return `${dt.getMonth() + 1}月${dt.getDate()}日`;
}

// 数字格式化 ----------------------------------------------------------------
export function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
export function round(v) { return Math.round(num(v)); }
export function round1(v) { return Math.round(num(v) * 10) / 10; }
// kcal 展示：整数
export function fmtKcal(v) { return String(round(v)); }
// 宏量展示：1 位小数
export function fmtMacro(v) { return round1(v).toFixed(1); }

export function kcalFromMacros(p, c, f) { return 4 * num(p) + 4 * num(c) + 9 * num(f); }

export function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

export function escapeHTML(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function debounce(fn, ms = 200) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// 按当前时间智能推荐餐次
export function smartMeal(d = new Date()) {
  const mins = d.getHours() * 60 + d.getMinutes();
  if (mins < 10 * 60 + 30) return 'breakfast';      // < 10:30
  if (mins < 15 * 60) return 'lunch';               // < 15:00
  if (mins < 21 * 60) return 'dinner';              // < 21:00
  return 'snack';
}

// 计算某条记录在指定克数下的营养快照
export function macrosFor(food, grams) {
  const g = num(grams) / 100;
  return {
    kcal: num(food.kcal) * g,
    p: num(food.p) * g,
    c: num(food.c) * g,
    f: num(food.f) * g,
  };
}
