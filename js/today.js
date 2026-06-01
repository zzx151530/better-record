// today.js — 「今天」页：日期导航 + 当日总览 + 训练卡 + 餐次分组（核心页）。
import * as store from './store.js';
import { h, openSheet, toast, confirmDialog, promptDialog } from './ui.js';
import {
  MEALS, MEAL_NAME, MACROS, addDays, todayKey, relativeDayLabel, weekdayCN,
  fmtKcal, fmtMacro, round, num, clamp,
} from './util.js';
import { getViewDate, setViewDate, dayTotals, effectiveGoals, mealEntries } from './state.js';
import { emit, EVT } from './bus.js';
import {
  openRecordSheet, openFoodEditor, openQuickMacroSheet, thumbEl, saveAsTemplate, applyTemplate, copyDayToToday,
} from './flows.js';

let root = null;

export function mount(parent) {
  root = h('section', { class: 'page', id: 'page-today' });
  parent.appendChild(root);
  return root;
}
export function setVisible(v) { if (root) { root.hidden = !v; if (v) render(); } }

export function render() {
  if (!root || root.hidden) return;
  const dateKey = getViewDate();
  root.innerHTML = '';
  root.append(
    dateNav(dateKey),
    overviewCard(dateKey),
    workoutCard(dateKey),
    dayActions(dateKey),
    mealsSection(dateKey),
  );
}

// 日期导航 -------------------------------------------------------------------
function dateNav(dateKey) {
  const prev = h('button', { class: 'nav-arrow', type: 'button', 'aria-label': '前一天' }, '‹');
  const next = h('button', { class: 'nav-arrow', type: 'button', 'aria-label': '后一天' }, '›');
  prev.onclick = () => { setViewDate(addDays(dateKey, -1)); render(); };
  next.onclick = () => { setViewDate(addDays(dateKey, 1)); render(); };

  const dateInput = h('input', { type: 'date', class: 'date-hidden', value: dateKey });
  dateInput.onchange = () => { if (dateInput.value) { setViewDate(dateInput.value); render(); } };
  const label = h('button', { class: 'date-label', type: 'button' },
    h('span', { class: 'date-main' }, relativeDayLabel(dateKey)),
    h('span', { class: 'date-weekday' }, weekdayCN(dateKey)));
  label.onclick = () => { try { dateInput.showPicker(); } catch { dateInput.click(); } };

  const center = h('div', { class: 'date-center' }, label, dateInput);
  if (dateKey !== todayKey()) {
    const jump = h('button', { class: 'text-btn today-jump', type: 'button', onclick: () => { setViewDate(todayKey()); render(); } }, '回今天');
    center.appendChild(jump);
  }
  return h('div', { class: 'date-nav' }, prev, center, next);
}

// 当日总览卡 -----------------------------------------------------------------
function overviewCard(dateKey) {
  const totals = dayTotals(dateKey);
  const eg = effectiveGoals(dateKey);

  const gear = h('button', { class: 'icon-btn', type: 'button', 'aria-label': '设置目标', onclick: openGoalsQuickEdit }, '⚙');

  // 大号热量
  const kcalTarget = eg.kcal.value;
  const big = h('div', { class: 'ov-kcal' },
    h('span', { class: 'ov-kcal-num' }, fmtKcal(totals.kcal)),
    kcalTarget != null
      ? h('span', { class: 'ov-kcal-target' }, ` / ${fmtKcal(kcalTarget)}`, eg.kcal.bonusApplied ? h('span', { class: 'bonus-badge' }, `+${round(eg.kcal.bonus)} 训练`) : null)
      : h('span', { class: 'ov-kcal-unit' }, ' kcal'));

  let remainEl;
  if (kcalTarget != null) {
    const remain = kcalTarget - totals.kcal;
    remainEl = remain >= 0
      ? h('div', { class: 'ov-remain' }, `还剩 ${fmtKcal(remain)} kcal 可吃`)
      : h('div', { class: 'ov-remain over' }, `已超 ${fmtKcal(-remain)} kcal`);
  } else {
    remainEl = h('button', { class: 'text-btn set-goal-cta', type: 'button', onclick: openGoalsQuickEdit }, '点此设置每日目标 →');
  }

  const bars = h('div', { class: 'ov-bars' });
  if (kcalTarget != null) bars.appendChild(progressRow('热量', totals.kcal, kcalTarget, 'var(--accent)', 'kcal', eg.kcal));
  for (const m of MACROS) {
    const g = eg[m.key];
    bars.appendChild(progressRow(m.label, totals[m.key], g.value, m.color, 'g', g));
  }

  return h('div', { class: 'card overview' },
    h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '今日总览'), gear),
    big, remainEl, bars);
}

function progressRow(label, value, target, color, unit, goalInfo) {
  const hasTarget = target != null;
  const pct = hasTarget ? clamp((value / target) * 100, 0, 100) : 0;
  const over = hasTarget && value > target;
  const valStr = unit === 'kcal' ? fmtKcal(value) : fmtMacro(value);
  const tgtStr = hasTarget ? (unit === 'kcal' ? fmtKcal(target) : fmtMacro(target)) : '—';
  return h('div', { class: 'prog' },
    h('div', { class: 'prog-top' },
      h('span', { class: 'prog-label' }, label, goalInfo && goalInfo.bonusApplied ? h('span', { class: 'bonus-badge sm' }, `+${unit === 'kcal' ? round(goalInfo.bonus) : fmtMacro(goalInfo.bonus)}`) : null),
      h('span', { class: 'prog-val' }, hasTarget ? `${valStr} / ${tgtStr}${unit === 'g' ? ' g' : ''}` : `${valStr}${unit === 'g' ? ' g' : ''}`)),
    h('div', { class: 'track' },
      h('div', { class: 'fill' + (over ? ' over' : ''), style: { width: pct + '%', background: over ? 'var(--macro-protein)' : color } })));
}

// 训练卡 ---------------------------------------------------------------------
function getWorkoutDay(dateKey) {
  const w = store.getWorkout(dateKey);
  return { isWorkout: false, typeIds: [], rating: null, note: '', ...(w || {}) };
}

function workoutCard(dateKey) {
  const w = getWorkoutDay(dateKey);
  const sw = h('input', { type: 'checkbox', class: 'switch-input' });
  sw.checked = !!w.isWorkout;
  // 用 span 而非嵌套 label，避免 label 嵌套导致开关重复触发
  const switchEl = h('span', { class: 'switch' }, sw, h('span', { class: 'switch-track' }, h('span', { class: 'switch-thumb' })));

  sw.addEventListener('change', () => {
    const cur = getWorkoutDay(dateKey);
    cur.isWorkout = sw.checked;
    store.setWorkout(dateKey, cur);
    emit(EVT.DATA_CHANGED); // 目标随训练日联动重算
  });

  const head = h('div', { class: 'workout-head' },
    h('div', { class: 'card-title' }, '训练', w.isWorkout ? h('span', { class: 'workout-flag' }, '健身日') : null),
    h('label', { class: 'switch-wrap' }, h('span', { class: 'switch-label' }, '今天是健身日'), switchEl));

  const card = h('div', { class: 'card workout' }, head);
  if (!w.isWorkout) return card;

  // 训练类型多选
  const types = store.getWorkoutTypes();
  let editMode = false;
  const typeRow = h('div', { class: 'chip-row wrap type-row' });
  const renderTypes = () => {
    typeRow.innerHTML = '';
    const cur = getWorkoutDay(dateKey);
    for (const t of types) {
      const active = cur.typeIds.includes(t.id);
      const chip = h('button', { class: 'chip' + (active ? ' active' : '') + (editMode ? ' editing' : ''), type: 'button' },
        t.name, editMode ? h('span', { class: 'chip-x' }, '✕') : null);
      chip.addEventListener('click', async () => {
        if (editMode) {
          const ok = await confirmDialog({ title: `删除训练类型「${t.name}」？`, okText: '删除', danger: true });
          if (ok) { store.removeWorkoutType(t.id); render(); }
          return;
        }
        const c = getWorkoutDay(dateKey);
        const idx = c.typeIds.indexOf(t.id);
        if (idx >= 0) c.typeIds.splice(idx, 1); else c.typeIds.push(t.id);
        store.setWorkout(dateKey, c);
        chip.classList.toggle('active');
      });
      typeRow.appendChild(chip);
    }
    // 新增自定义类型
    const addChip = h('button', { class: 'chip add', type: 'button', onclick: async () => {
      const name = await promptDialog({ title: '新增训练类型', placeholder: '如：拉伸 / HIIT' });
      if (name) { store.addWorkoutType(name); render(); }
    } }, '+ 类型');
    typeRow.appendChild(addChip);
  };
  renderTypes();

  const editToggle = h('button', { class: 'text-btn', type: 'button' }, '管理');
  editToggle.addEventListener('click', () => { editMode = !editMode; editToggle.textContent = editMode ? '完成' : '管理'; renderTypes(); });

  // 训练状态打分（1–5 星）
  const w2 = getWorkoutDay(dateKey);
  const starsWrap = h('div', { class: 'stars' });
  const paint = (val) => starsWrap.querySelectorAll('.star').forEach((s, i) => s.classList.toggle('on', i < val));
  for (let i = 1; i <= 5; i++) {
    const star = h('button', { class: 'star', type: 'button', 'aria-label': `${i} 星` }, '★');
    star.addEventListener('click', () => {
      const cur = getWorkoutDay(dateKey);
      cur.rating = cur.rating === i ? null : i;
      store.setWorkout(dateKey, cur);
      paint(cur.rating || 0);
    });
    starsWrap.appendChild(star);
  }
  paint(w2.rating || 0);

  // 备注
  const noteInput = h('input', { class: 'input', type: 'text', placeholder: '训练备注（可选）', value: w2.note || '' });
  noteInput.addEventListener('change', () => {
    const cur = getWorkoutDay(dateKey);
    cur.note = noteInput.value.trim();
    store.setWorkout(dateKey, cur);
  });

  card.append(
    h('div', { class: 'field' },
      h('div', { class: 'field-row' }, h('label', { class: 'field-label' }, '训练部位（可多选）'), editToggle),
      typeRow),
    h('div', { class: 'field' }, h('label', { class: 'field-label' }, '训练状态'), starsWrap),
    h('div', { class: 'field' }, noteInput),
  );
  return card;
}

// 当日操作（复制 / 常用餐）---------------------------------------------------
function dayActions(dateKey) {
  const row = h('div', { class: 'day-actions' });
  if (dateKey === todayKey()) {
    row.append(
      h('button', { class: 'btn btn-secondary sm', type: 'button', onclick: () => copyDayToToday(addDays(todayKey(), -1)) }, '复制昨天'),
      h('button', { class: 'btn btn-secondary sm', type: 'button', onclick: () => applyTemplate({ dateKey }) }, '常用餐'),
    );
  } else {
    row.append(
      h('button', { class: 'btn btn-secondary sm', type: 'button', onclick: () => copyDayToToday(dateKey) }, '把这一天复制到今天'),
    );
  }
  return row;
}

// 餐次分组 -------------------------------------------------------------------
function mealsSection(dateKey) {
  const wrap = h('div', { class: 'meals' });
  for (const meal of MEALS) {
    const entries = mealEntries(dateKey, meal.id);
    const sub = entries.reduce((a, e) => a + num(e.kcal), 0);

    const menuBtn = h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': '更多' }, '⋯');
    menuBtn.addEventListener('click', () => openMealMenu(dateKey, meal.id));

    const head = h('div', { class: 'meal-head' },
      h('div', { class: 'meal-title' }, meal.name, h('span', { class: 'meal-sub' }, entries.length ? `${fmtKcal(sub)} kcal` : '')),
      menuBtn);

    const list = h('div', { class: 'meal-list' });
    if (!entries.length) {
      list.appendChild(h('div', { class: 'empty tiny' }, '暂无记录'));
    } else {
      for (const e of entries) list.appendChild(entryRow(dateKey, e));
    }

    const addBtn = h('button', { class: 'meal-add', type: 'button', onclick: () => openRecordSheet({ dateKey, meal: meal.id }) }, '+ 添加到此餐');

    wrap.appendChild(h('div', { class: 'card meal' }, head, list, addBtn));
  }
  return wrap;
}

function entryRow(dateKey, e) {
  const isTemp = e.foodId == null && e.grams == null;
  const row = h('button', { class: 'entry', type: 'button' },
    thumbEl({ name: e.name, photoId: foodPhotoFor(e) }, 'thumb sm'),
    h('div', { class: 'entry-main' },
      h('div', { class: 'entry-name' }, e.name,
        isTemp ? h('span', { class: 'entry-grams temp' }, '临时') : h('span', { class: 'entry-grams' }, `${round(e.grams)}g`)),
      h('div', { class: 'entry-macros' },
        h('span', { class: 'm-p' }, `蛋${fmtMacro(e.p)}`),
        h('span', { class: 'm-c' }, `碳${fmtMacro(e.c)}`),
        h('span', { class: 'm-f' }, `脂${fmtMacro(e.f)}`))),
    h('div', { class: 'entry-kcal' }, fmtKcal(e.kcal), h('span', {}, 'kcal')));
  row.addEventListener('click', () => {
    if (isTemp) openQuickMacroSheet({ dateKey, entryId: e.id });
    else openRecordSheet({ dateKey, entryId: e.id });
  });
  return row;
}

function foodPhotoFor(entry) {
  const f = entry.foodId ? store.getFood(entry.foodId) : null;
  return f ? f.photoId : null;
}

function openMealMenu(dateKey, mealId) {
  const ctrl = openSheet({ title: MEAL_NAME[mealId] });
  const mk = (label, fn) => { const b = h('button', { class: 'menu-item', type: 'button' }, label); b.onclick = () => { ctrl.close(); fn(); }; return b; };
  ctrl.bodyEl.appendChild(h('div', { class: 'menu' },
    mk('＋ 添加食物', () => openRecordSheet({ dateKey, meal: mealId })),
    mk('⚡ 临时记录（直接记宏量）', () => openQuickMacroSheet({ dateKey, meal: mealId })),
    mk('＋ 从常用餐添加', () => applyTemplate({ dateKey, mealId })),
    mk('★ 把这一餐存为常用餐', () => saveAsTemplate({ dateKey, mealId })),
  ));
}

// 目标快速编辑（基础目标）---------------------------------------------------
function openGoalsQuickEdit() {
  const goals = store.getGoals();
  const ctrl = openSheet({ title: '每日目标' });
  const mk = (ph, val) => h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: ph, value: val != null ? val : '' });
  const kcal = mk('2000', goals.kcal), p = mk('120', goals.p), c = mk('200', goals.c), f = mk('60', goals.f);
  const save = h('button', { class: 'btn btn-primary full', type: 'button' }, '保存');
  const parse = (el) => el.value === '' ? null : num(el.value);
  save.onclick = () => {
    store.setGoals({ ...goals, kcal: parse(kcal), p: parse(p), c: parse(c), f: parse(f) });
    emit(EVT.DATA_CHANGED);
    toast('目标已更新');
    ctrl.close();
  };
  ctrl.bodyEl.appendChild(h('div', { class: 'goals-form' },
    h('div', { class: 'hint' }, '留空的项不显示进度。训练日加成在「设置」页配置。'),
    field('热量 (kcal)', kcal),
    h('div', { class: 'grid-3' }, field('蛋白 (g)', p), field('碳水 (g)', c), field('脂肪 (g)', f)),
    save));
}

function field(label, input) {
  return h('div', { class: 'field' }, h('label', { class: 'field-label' }, label), input);
}
