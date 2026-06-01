// stats.js — 「统计」页：近 7/30 天营养趋势 + 体重曲线与录入。
import * as store from './store.js';
import { h, toast } from './ui.js';
import {
  MACROS, addDays, todayKey, keyToDate, fmtKcal, fmtMacro, round1, round, num,
} from './util.js';
import { dayTotals } from './state.js';
import { emit, EVT } from './bus.js';
import { nutritionTrendSVG, weightCurveSVG } from './charts.js';

let root = null;
let metric = 'kcal';   // kcal | p | c | f
let range = 7;         // 7 | 30

const METRICS = [
  { key: 'kcal', label: '热量', color: 'var(--accent)' },
  { key: 'p', label: '蛋白', color: 'var(--macro-protein)' },
  { key: 'c', label: '碳水', color: 'var(--macro-carb)' },
  { key: 'f', label: '脂肪', color: 'var(--macro-fat)' },
];

// 固定身体信息（如有变化在此修改）
const BODY = { heightCm: 183, age: 24, sex: 'male' };

export function mount(parent) {
  root = h('section', { class: 'page', id: 'page-stats' });
  parent.appendChild(root);
  return root;
}
export function setVisible(v) { if (root) { root.hidden = !v; if (v) render(); } }

export function render() {
  if (!root || root.hidden) return;
  root.innerHTML = '';
  root.append(
    h('div', { class: 'page-head' }, h('h1', { class: 'page-title' }, '统计')),
    nutritionCard(),
    weightCard(),
    bmrCard(),
  );
}

// 基础代谢 BMR ---------------------------------------------------------------
function avgWeightLast5() {
  const wmap = store.getWeightMap();
  const vals = lastDays(5).map((d) => wmap[d]).filter((v) => v != null && Number.isFinite(Number(v))).map(Number);
  if (vals.length) return { avg: vals.reduce((a, b) => a + b, 0) / vals.length, n: vals.length, fallback: false };
  const keys = Object.keys(wmap).sort();
  if (keys.length) return { avg: Number(wmap[keys[keys.length - 1]]), n: 1, fallback: true };
  return null;
}

// Mifflin-St Jeor 公式
function bmrOf(kg) {
  const base = 10 * kg + 6.25 * BODY.heightCm - 5 * BODY.age;
  return BODY.sex === 'male' ? base + 5 : base - 161;
}

function bmrCard() {
  const card = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '基础代谢 BMR')));
  const w = avgWeightLast5();
  if (!w) {
    card.appendChild(h('div', { class: 'empty small' }, '先记录体重后自动计算'));
    return card;
  }
  const bmr = round(bmrOf(w.avg));
  card.appendChild(h('div', { class: 'bmr-row' },
    h('span', { class: 'bmr-num' }, String(bmr)), h('span', { class: 'bmr-unit' }, ' kcal/天')));
  const basis = w.fallback
    ? `基于最近一次体重 ${round1(w.avg)} kg`
    : `基于近 5 天 ${w.n} 次称重均值 ${round1(w.avg)} kg`;
  card.appendChild(h('div', { class: 'hint' }, `${basis} · Mifflin-St Jeor · 男 ${BODY.heightCm}cm ${BODY.age}岁`));
  return card;
}

// 营养趋势 -------------------------------------------------------------------
function lastDays(n) {
  const today = todayKey();
  const arr = [];
  for (let i = n - 1; i >= 0; i--) arr.push(addDays(today, -i));
  return arr;
}

function nutritionCard() {
  const chartBox = h('div', { class: 'chart-box' });

  const metricChips = h('div', { class: 'chip-row seg' }, METRICS.map((m) =>
    h('button', { class: 'chip' + (m.key === metric ? ' active' : ''), type: 'button', onclick: () => { metric = m.key; drawNutrition(chartBox); refreshMetricChips(); } }, m.label)));
  const refreshMetricChips = () => metricChips.querySelectorAll('.chip').forEach((c, i) => c.classList.toggle('active', METRICS[i].key === metric));

  const rangeChips = h('div', { class: 'chip-row seg' },
    [7, 30].map((n) => h('button', { class: 'chip' + (n === range ? ' active' : ''), type: 'button', onclick: () => { range = n; drawNutrition(chartBox); rangeChips.querySelectorAll('.chip').forEach((c, i) => c.classList.toggle('active', [7, 30][i] === range)); } }, `${n}天`)));

  drawNutrition(chartBox);

  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '营养趋势')),
    h('div', { class: 'seg-row' }, metricChips, rangeChips),
    chartBox);
}

function drawNutrition(box) {
  const days = lastDays(range);
  const values = days.map((d) => num(dayTotals(d)[metric]));
  const m = METRICS.find((x) => x.key === metric);
  const goals = store.getGoals();
  const target = goals[metric] != null ? num(goals[metric]) : null;
  const hasAny = values.some((v) => v > 0);
  const fmt = metric === 'kcal' ? fmtKcal : fmtMacro;
  box.innerHTML = '';
  box.insertAdjacentHTML('beforeend', nutritionTrendSVG({ days, values, target, color: m.color, fmt }));
  const avg = values.reduce((a, b) => a + b, 0) / (values.length || 1);
  box.appendChild(h('div', { class: 'chart-foot' },
    hasAny ? `近${range}天日均 ${fmt(avg)}${metric === 'kcal' ? ' kcal' : ' g'}` : '这段时间还没有记录'));
}

// 体重 -----------------------------------------------------------------------
function weightCard() {
  const today = todayKey();
  const wmap = store.getWeightMap();
  const todayW = wmap[today];

  const input = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.1', placeholder: '如 70.5', value: todayW != null ? todayW : '' });
  const saveBtn = h('button', { class: 'btn btn-primary', type: 'button' }, '记录');
  saveBtn.addEventListener('click', () => {
    const v = input.value.trim();
    if (v === '') { store.setWeight(today, null); toast('已清除今天体重'); }
    else if (!Number.isFinite(Number(v))) { toast('请输入数字'); return; }
    else { store.setWeight(today, round1(Number(v))); toast('已记录今天体重'); }
    emit(EVT.DATA_CHANGED); // app.js 会重渲染当前页，无需再手动 render()
  });

  const points = Object.keys(wmap).sort().map((k) => ({ key: k, value: num(wmap[k]) }));

  // 最近一次 & 较上次增减
  let latestInfo;
  if (points.length) {
    const last = points[points.length - 1];
    let deltaEl = null;
    if (points.length >= 2) {
      const prev = points[points.length - 2];
      const d = round1(last.value - prev.value);
      const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
      deltaEl = h('span', { class: 'weight-delta ' + cls }, d > 0 ? `↑ ${d}` : d < 0 ? `↓ ${Math.abs(d)}` : '持平');
    }
    latestInfo = h('div', { class: 'weight-latest' },
      h('span', { class: 'weight-num' }, round1(last.value)), h('span', { class: 'weight-unit' }, ' kg'),
      deltaEl,
      h('span', { class: 'weight-date' }, `${keyToDate(last.key).getMonth() + 1}/${keyToDate(last.key).getDate()}`));
  } else {
    latestInfo = h('div', { class: 'hint' }, '还没有体重记录');
  }

  const chartBox = h('div', { class: 'chart-box' });
  const readout = h('div', { class: 'chart-foot' }, points.length ? '点选数据点查看具体数值' : '');
  if (points.length) {
    chartBox.insertAdjacentHTML('beforeend', weightCurveSVG({ points }));
    chartBox.addEventListener('click', (e) => {
      const c = e.target.closest('circle[data-idx]');
      if (!c) return;
      const key = c.getAttribute('data-key');
      const val = round1(num(c.getAttribute('data-val')));
      const d = keyToDate(key);
      readout.textContent = `${d.getMonth() + 1}月${d.getDate()}日 · ${val} kg`;
      chartBox.querySelectorAll('circle').forEach((x) => x.classList.remove('sel'));
      c.classList.add('sel');
    });
  } else {
    chartBox.appendChild(h('div', { class: 'empty small' }, '记录体重后这里会显示曲线'));
  }

  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '体重')),
    h('div', { class: 'weight-entry' },
      h('label', { class: 'field-label' }, '今天体重 (kg)'),
      h('div', { class: 'weight-input-row' }, input, saveBtn)),
    latestInfo,
    chartBox,
    readout);
}
