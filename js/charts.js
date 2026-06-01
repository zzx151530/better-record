// charts.js — 原生 SVG 手绘图表，零依赖。返回 SVG 字符串，由调用方插入容器。
// 颜色用主题 CSS 变量（内联 SVG 会继承文档的自定义属性）。
import { keyToDate, round, round1 } from './util.js';

const W = 600, H = 300, PADL = 44, PADR = 16, PADT = 26, PADB = 40;
const PLOT_W = W - PADL - PADR;
const PLOT_H = H - PADT - PADB;

function svgWrap(inner) {
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img">${inner}</svg>`;
}

function gridAndAxis(top, fmt = round) {
  // 4 条水平网格 + Y 轴标签
  let out = '';
  const lines = 4;
  for (let i = 0; i <= lines; i++) {
    const v = (top / lines) * i;
    const y = PADT + PLOT_H * (1 - i / lines);
    out += `<line x1="${PADL}" y1="${y.toFixed(1)}" x2="${W - PADR}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1"/>`;
    out += `<text x="${PADL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis">${fmt(v)}</text>`;
  }
  return out;
}

/**
 * 营养趋势柱状图。
 * @param {string[]} days  日期 key 数组（升序）
 * @param {number[]} values 对应数值
 * @param {number|null} target 目标线（可空）
 * @param {string} color 柱填充色（CSS）
 */
export function nutritionTrendSVG({ days, values, target, color = 'var(--accent)', fmt = round }) {
  const n = values.length;
  if (!n) return svgWrap('');
  const maxV = Math.max(target || 0, ...values, 1);
  const top = maxV * 1.18;
  const yOf = (v) => PADT + PLOT_H * (1 - v / top);
  const step = PLOT_W / n;
  const bw = Math.min(step * 0.62, 46);
  const showEvery = n <= 10 ? 1 : Math.ceil(n / 6);
  const showValues = n <= 10;

  let out = gridAndAxis(top, fmt);

  // 柱
  for (let i = 0; i < n; i++) {
    const v = values[i];
    const x = PADL + step * i + (step - bw) / 2;
    const yTop = yOf(v);
    const hgt = Math.max(0, PADT + PLOT_H - yTop);
    const rx = Math.min(6, bw / 2);
    if (hgt > 0.5) {
      out += `<rect x="${x.toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${hgt.toFixed(1)}" rx="${rx}" fill="${color}" data-idx="${i}"><title>${labelOf(days[i])}: ${fmt(v)}</title></rect>`;
    }
    if (showValues && v > 0) {
      out += `<text x="${(x + bw / 2).toFixed(1)}" y="${(yTop - 6).toFixed(1)}" text-anchor="middle" class="chart-val">${fmt(v)}</text>`;
    }
    // 等间隔标签 + 始终标注最近一天（最右侧）
    if (i % showEvery === 0 || i === n - 1) {
      const d = keyToDate(days[i]);
      out += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - PADB + 18}" text-anchor="middle" class="chart-axis">${d.getMonth() + 1}/${d.getDate()}</text>`;
    }
  }

  // 目标虚线
  if (target != null && target > 0) {
    const y = yOf(target);
    out += `<line x1="${PADL}" y1="${y.toFixed(1)}" x2="${W - PADR}" y2="${y.toFixed(1)}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 4" opacity="0.55"/>`;
    out += `<text x="${W - PADR}" y="${(y - 6).toFixed(1)}" text-anchor="end" class="chart-target">目标 ${fmt(target)}</text>`;
  }
  return svgWrap(out);
}

function labelOf(key) {
  const d = keyToDate(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/**
 * 体重折线图。
 * @param {{key:string,value:number}[]} points 升序
 */
export function weightCurveSVG({ points }) {
  const n = points.length;
  if (!n) return svgWrap('');
  const vals = points.map((p) => p.value);
  let minV = Math.min(...vals), maxV = Math.max(...vals);
  let pad = (maxV - minV) * 0.25;
  if (pad < 0.5) pad = Math.max(1, maxV * 0.02);
  const top = maxV + pad, bot = Math.max(0, minV - pad);
  const yOf = (v) => PADT + PLOT_H * (1 - (v - bot) / (top - bot || 1));
  const xOf = (i) => n === 1 ? PADL + PLOT_W / 2 : PADL + (PLOT_W / (n - 1)) * i;

  // Y 轴用 bot..top 区间标签（与营养图不同，故不复用 gridAndAxis）
  let out = '';
  const lines = 4;
  for (let i = 0; i <= lines; i++) {
    const v = bot + (top - bot) * (i / lines);
    const y = PADT + PLOT_H * (1 - i / lines);
    out += `<line x1="${PADL}" y1="${y.toFixed(1)}" x2="${W - PADR}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1"/>`;
    out += `<text x="${PADL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis">${round1(v)}</text>`;
  }

  // 折线
  if (n > 1) {
    const pts = points.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
    out += `<polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  // 点
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(points[i].value);
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="var(--surface)" stroke="var(--accent)" stroke-width="2.5" data-idx="${i}" data-key="${points[i].key}" data-val="${points[i].value}"><title>${labelOf(points[i].key)}: ${round1(points[i].value)} kg</title></circle>`;
  }
  // X 轴标签：首/中/尾
  const idxs = n === 1 ? [0] : [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
  for (const i of idxs) {
    const d = keyToDate(points[i].key);
    out += `<text x="${xOf(i).toFixed(1)}" y="${H - PADB + 18}" text-anchor="middle" class="chart-axis">${d.getMonth() + 1}/${d.getDate()}</text>`;
  }
  return svgWrap(out);
}
