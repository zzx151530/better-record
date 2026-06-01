// flows.js — 交互流程：记录一餐、食物编辑（含照片）、常用餐模板、复制某天。
import * as store from './store.js';
import * as idb from './idb.js';
import { h, openSheet, toast, confirmDialog, promptDialog } from './ui.js';
import {
  MEALS, MEAL_NAME, uid, smartMeal, macrosFor, fmtKcal, fmtMacro,
  num, round, kcalFromMacros, todayKey, relativeDayLabel, weekdayCN, escapeHTML,
} from './util.js';
import { getViewDate, setViewDate } from './state.js';
import { emit, EVT } from './bus.js';

const notifyChange = () => emit(EVT.DATA_CHANGED);

// 收藏置顶排序
export function sortFoods(foods) {
  return [...foods].sort((a, b) => {
    if (!!b.favorite !== !!a.favorite) return b.favorite ? 1 : -1;
    return (a.name || '').localeCompare(b.name || '', 'zh');
  });
}

// 缩略图元素（异步从 IndexedDB 加载照片）
export function thumbEl(food, cls = 'thumb') {
  const node = h('div', { class: cls }, (food.name || '?').slice(0, 1));
  if (food.photoId) {
    idb.getImage(food.photoId).then((url) => {
      if (url) { node.textContent = ''; node.style.backgroundImage = `url(${url})`; node.classList.add('has-img'); }
    });
  }
  return node;
}

// 图片压缩到最长边 ~400px 的 jpeg dataURL
export function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片解码失败'));
      img.onload = () => {
        const MAX = 400;
        const scale = Math.min(1, MAX / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const hh = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = hh;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, hh);
        try { resolve(canvas.toDataURL('image/jpeg', 0.82)); }
        catch (e) { reject(e); }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ============================ 记录一餐 ======================================

/**
 * 打开「记录」流程。
 * @param {object} opts {dateKey?, meal?, foodId?, entryId? (编辑)}
 */
export function openRecordSheet(opts = {}) {
  const dateKey = opts.dateKey || getViewDate();

  // 编辑已有条目
  if (opts.entryId) {
    const entry = store.getDayEntries(dateKey).find((e) => e.id === opts.entryId);
    if (!entry) { toast('记录不存在'); return; }
    const food = synthFoodFromEntry(entry);
    const ctrl = openSheet({ title: '编辑记录', fullHeight: true });
    ctrl.bodyEl.appendChild(buildQuantityView({
      food, dateKey, ctrl, mode: 'edit', entryId: entry.id, meal: entry.meal, grams: entry.grams,
    }));
    return;
  }

  // 指定了食物，直接到数量页
  if (opts.foodId) {
    const food = store.getFood(opts.foodId);
    if (!food) { toast('食物不存在'); return; }
    const ctrl = openSheet({ title: '记录', fullHeight: true });
    ctrl.bodyEl.appendChild(buildQuantityView({
      food, dateKey, ctrl, mode: 'add', meal: opts.meal || smartMeal(),
    }));
    return;
  }

  // 否则先选食物
  const ctrl = openSheet({ title: '选择食物', fullHeight: true });
  const search = h('input', { class: 'input search', type: 'search', placeholder: '搜索食物…', enterkeyhint: 'search' });
  const listWrap = h('div', { class: 'picker-list' });
  const quick = h('button', { class: 'btn btn-secondary full', type: 'button' }, '⚡ 临时记录（直接记宏量）');
  quick.addEventListener('click', () => { ctrl.close(); openQuickMacroSheet({ dateKey, meal: opts.meal }); });
  const addNew = h('button', { class: 'btn btn-secondary full', type: 'button' }, '+ 新建食物');
  addNew.addEventListener('click', () => { ctrl.close(); openFoodEditor(null, { thenRecord: { dateKey, meal: opts.meal } }); });

  const renderList = () => {
    const q = search.value.trim().toLowerCase();
    const foods = sortFoods(store.getFoods()).filter((f) => !q || (f.name || '').toLowerCase().includes(q));
    listWrap.innerHTML = '';
    if (!foods.length) {
      listWrap.appendChild(h('div', { class: 'empty small' }, q ? '没有匹配的食物' : '还没有食物，先新建一个吧'));
      return;
    }
    for (const food of foods) {
      const row = h('button', { class: 'food-row', type: 'button' },
        thumbEl(food),
        h('div', { class: 'food-row-main' },
          h('div', { class: 'food-row-name' }, food.name, food.favorite ? h('span', { class: 'fav-dot' }, '★') : null),
          h('div', { class: 'food-row-sub' }, `每100g · ${fmtKcal(food.kcal)} kcal`)),
        food.serving ? h('span', { class: 'pill' }, `1份${round(food.serving)}g`) : null);
      row.addEventListener('click', () => {
        ctrl.bodyEl.innerHTML = '';
        ctrl.bodyEl.appendChild(buildQuantityView({
          food, dateKey, ctrl, mode: 'add', meal: opts.meal || smartMeal(),
          onBack: () => { ctrl.bodyEl.innerHTML = ''; mountPicker(); },
        }));
      });
      listWrap.appendChild(row);
    }
  };
  search.addEventListener('input', renderList);

  const mountPicker = () => {
    ctrl.bodyEl.appendChild(h('div', { class: 'picker' }, search, listWrap, quick, addNew));
    renderList();
    setTimeout(() => search.focus(), 80);
  };
  mountPicker();
}

// 临时记录：直接输入这一份的 P/C/F（不新建食物）-------------------------------
export function openQuickMacroSheet({ dateKey, meal, entryId } = {}) {
  dateKey = dateKey || getViewDate();
  const editing = !!entryId;
  let entry = null;
  if (editing) {
    entry = store.getDayEntries(dateKey).find((e) => e.id === entryId);
    if (!entry) { toast('记录不存在'); return; }
  }
  let selectedMeal = (entry && entry.meal) || meal || smartMeal();

  const nameInput = h('input', { class: 'input', type: 'text', placeholder: '名称（可选），如 外卖牛肉饭', value: entry ? (entry.name || '') : '' });
  const mk = (v) => h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: '0', value: v != null ? v : '' });
  const pIn = mk(entry && entry.p), cIn = mk(entry && entry.c), fIn = mk(entry && entry.f);
  // kcal 视为可选「覆盖值」：编辑时仅当它与自动估算不同(即手动改过)才回填，否则留空以便随宏量重算
  const autoK = entry ? round(kcalFromMacros(num(entry.p), num(entry.c), num(entry.f))) : null;
  const kcalPrefill = (entry && entry.kcal != null && num(entry.kcal) !== autoK) ? entry.kcal : '';
  const kcalIn = h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: '留空按 4P+4C+9F 估算', value: kcalPrefill });

  const kcalOut = h('div', { class: 'qty-kcal-num' }, '0');
  const pOut = h('span', {}, '0'), cOut = h('span', {}, '0'), fOut = h('span', {}, '0');
  function recompute() {
    const p = num(pIn.value), c = num(cIn.value), f = num(fIn.value);
    const kcal = kcalIn.value.trim() === '' ? kcalFromMacros(p, c, f) : num(kcalIn.value);
    kcalOut.textContent = fmtKcal(kcal);
    pOut.textContent = fmtMacro(p); cOut.textContent = fmtMacro(c); fOut.textContent = fmtMacro(f);
  }
  [pIn, cIn, fIn, kcalIn].forEach((el) => el.addEventListener('input', recompute));

  const ctrl = openSheet({ title: editing ? '编辑临时记录' : '临时记录', fullHeight: true });

  const confirmBtn = h('button', { class: 'btn btn-primary full', type: 'button' }, editing ? '保存修改' : `加入${MEAL_NAME[selectedMeal]}`);
  const mealRow = h('div', { class: 'chip-row' }, MEALS.map((m) => {
    const chip = h('button', { class: 'chip' + (m.id === selectedMeal ? ' active' : ''), type: 'button', dataset: { meal: m.id } }, m.name);
    chip.addEventListener('click', () => {
      selectedMeal = m.id;
      mealRow.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.dataset.meal === selectedMeal));
      confirmBtn.textContent = editing ? '保存修改' : '加入' + (MEAL_NAME[selectedMeal] || '');
    });
    return chip;
  }));

  confirmBtn.addEventListener('click', () => {
    const p = num(pIn.value), c = num(cIn.value), f = num(fIn.value);
    const kcal = kcalIn.value.trim() === '' ? round(kcalFromMacros(p, c, f)) : num(kcalIn.value);
    if (p === 0 && c === 0 && f === 0 && kcal === 0) { toast('请至少填写一项'); return; }
    const snap = { name: nameInput.value.trim() || '临时记录', meal: selectedMeal, grams: null, kcal, p, c, f };
    if (editing) { store.updateEntry(dateKey, { id: entryId, foodId: null, ...snap }); toast('已更新'); }
    else { store.addEntry(dateKey, { id: uid(), foodId: null, ts: Date.now(), ...snap }); toast(`已加入${MEAL_NAME[selectedMeal]}`); }
    notifyChange();
    ctrl.close();
  });

  const delBtn = editing ? h('button', { class: 'btn btn-secondary', type: 'button' }, '删除') : null;
  if (delBtn) delBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '删除这条记录？', okText: '删除', danger: true });
    if (ok) { store.removeEntry(dateKey, entryId); notifyChange(); toast('已删除'); ctrl.close(); }
  });

  ctrl.bodyEl.appendChild(h('div', { class: 'qty-view' },
    h('div', { class: 'hint' }, '直接记录这一份的营养，不会新建到食物库。热量留空将自动估算。'),
    field('名称', nameInput),
    h('div', { class: 'field' }, h('label', { class: 'field-label' }, '餐次'), mealRow),
    h('div', { class: 'grid-3' }, field('蛋白 (g)', pIn), field('碳水 (g)', cIn), field('脂肪 (g)', fIn)),
    field('热量 (kcal，可选)', kcalIn),
    h('div', { class: 'qty-result' },
      h('div', { class: 'qty-kcal' }, kcalOut, h('div', { class: 'qty-kcal-unit' }, 'kcal')),
      h('div', { class: 'qty-macros' },
        macroPill('蛋白', pOut, 'var(--macro-protein)'),
        macroPill('碳水', cOut, 'var(--macro-carb)'),
        macroPill('脂肪', fOut, 'var(--macro-fat)'))),
    h('div', { class: 'qty-actions' }, delBtn, confirmBtn)));
  recompute();
  setTimeout(() => nameInput.focus(), 80);
}

function synthFoodFromEntry(entry) {
  // 从快照反推每 100g 值，便于编辑时随克数实时换算（食物可能已删除）
  const f = store.getFood(entry.foodId);
  if (f) return f;
  const g = num(entry.grams) / 100 || 1;
  return {
    id: entry.foodId || null, name: entry.name,
    kcal: num(entry.kcal) / g, p: num(entry.p) / g, c: num(entry.c) / g, f: num(entry.f) / g,
    serving: null, favorite: false, photoId: null,
  };
}

function buildQuantityView({ food, dateKey, ctrl, mode, entryId, meal, grams, onBack }) {
  const base = food.serving ? num(food.serving) : 100;
  let selectedMeal = meal || smartMeal();
  const gramsInput = h('input', {
    class: 'input grams-input', type: 'number', inputmode: 'decimal', min: '0', step: '1',
    value: String(grams != null ? round(grams) : base),
  });

  // 实时结果显示
  const kcalOut = h('div', { class: 'qty-kcal-num' }, '0');
  const pOut = h('span', {}, '0');
  const cOut = h('span', {}, '0');
  const fOut = h('span', {}, '0');
  function recompute() {
    const g = num(gramsInput.value);
    const m = macrosFor(food, g);
    kcalOut.textContent = fmtKcal(m.kcal);
    pOut.textContent = fmtMacro(m.p);
    cOut.textContent = fmtMacro(m.c);
    fOut.textContent = fmtMacro(m.f);
  }
  gramsInput.addEventListener('input', recompute);

  // 餐次选择
  const mealRow = h('div', { class: 'chip-row' },
    MEALS.map((mObj) => {
      const chip = h('button', { class: 'chip' + (mObj.id === selectedMeal ? ' active' : ''), type: 'button', dataset: { meal: mObj.id } }, mObj.name);
      chip.addEventListener('click', () => {
        selectedMeal = mObj.id;
        mealRow.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.dataset.meal === selectedMeal));
        confirmBtn.textContent = mode === 'edit' ? '保存修改' : '加入' + (MEAL_NAME[selectedMeal] || '');
      });
      return chip;
    }));

  // 快捷份量
  const setGrams = (v) => { gramsInput.value = String(round(v)); recompute(); };
  const quick = h('div', { class: 'chip-row wrap' },
    food.serving ? h('button', { class: 'chip ghost', type: 'button', onclick: () => setGrams(num(gramsInput.value) + base) }, `+1份(${round(base)}g)`) : null,
    h('button', { class: 'chip ghost', type: 'button', onclick: () => setGrams(base * 0.5) }, '×0.5'),
    h('button', { class: 'chip ghost', type: 'button', onclick: () => setGrams(base * 1) }, '×1'),
    h('button', { class: 'chip ghost', type: 'button', onclick: () => setGrams(base * 2) }, '×2'));

  const confirmBtn = h('button', { class: 'btn btn-primary full', type: 'button' }, mode === 'edit' ? '保存修改' : `加入${MEAL_NAME[selectedMeal] || ''}`);
  confirmBtn.addEventListener('click', () => {
    const g = num(gramsInput.value);
    if (g <= 0) { toast('请输入克数'); return; }
    const m = macrosFor(food, g);
    const snap = { name: food.name, meal: selectedMeal, grams: g, kcal: m.kcal, p: m.p, c: m.c, f: m.f };
    if (mode === 'edit') {
      store.updateEntry(dateKey, { id: entryId, foodId: food.id || null, ...snap });
      toast('已更新');
    } else {
      store.addEntry(dateKey, { id: uid(), foodId: food.id || null, ts: Date.now(), ...snap });
      toast(`已加入${MEAL_NAME[selectedMeal]}`);
    }
    notifyChange();
    ctrl.close();
  });

  const header = h('div', { class: 'qty-head' },
    onBack ? h('button', { class: 'text-btn back', type: 'button', onclick: onBack }, '‹ 重选') : null,
    thumbEl(food, 'thumb lg'),
    h('div', { class: 'qty-head-info' },
      h('div', { class: 'qty-head-name' }, food.name),
      h('div', { class: 'qty-head-sub' }, `每100g · ${fmtKcal(food.kcal)} kcal · 蛋${fmtMacro(food.p)} 碳${fmtMacro(food.c)} 脂${fmtMacro(food.f)}`)));

  const result = h('div', { class: 'qty-result' },
    h('div', { class: 'qty-kcal' }, kcalOut, h('div', { class: 'qty-kcal-unit' }, 'kcal')),
    h('div', { class: 'qty-macros' },
      macroPill('蛋白', pOut, 'var(--macro-protein)'),
      macroPill('碳水', cOut, 'var(--macro-carb)'),
      macroPill('脂肪', fOut, 'var(--macro-fat)')));

  const delBtn = mode === 'edit' ? h('button', { class: 'btn btn-secondary', type: 'button' }, '删除') : null;
  if (delBtn) delBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '删除这条记录？', okText: '删除', danger: true });
    if (ok) { store.removeEntry(dateKey, entryId); notifyChange(); toast('已删除'); ctrl.close(); }
  });

  const view = h('div', { class: 'qty-view' },
    header,
    h('div', { class: 'field' }, h('label', { class: 'field-label' }, '餐次'), mealRow),
    h('div', { class: 'field' },
      h('label', { class: 'field-label' }, '克数'),
      h('div', { class: 'grams-wrap' }, gramsInput, h('span', { class: 'grams-unit' }, 'g')),
      quick),
    result,
    h('div', { class: 'qty-actions' }, delBtn, confirmBtn));

  recompute();
  return view;
}

function macroPill(label, valEl, color) {
  return h('div', { class: 'macro-pill', style: { '--c': color } },
    h('div', { class: 'macro-pill-dot' }),
    h('div', { class: 'macro-pill-body' },
      h('div', { class: 'macro-pill-val' }, valEl, h('span', { class: 'g' }, 'g')),
      h('div', { class: 'macro-pill-label' }, label)));
}

// ============================ 食物编辑 ======================================

export function openFoodEditor(foodId, opts = {}) {
  const editing = !!foodId;
  const food = editing ? (store.getFood(foodId) || {}) : {};
  let pendingPhoto = null;       // 新选的照片 dataURL（未保存）
  let photoId = food.photoId || null;
  let removePhoto = false;

  const nameInput = h('input', { class: 'input', type: 'text', placeholder: '如：鸡胸肉(生)', value: food.name || '' });
  const kcalInput = h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: '留空自动估算', value: food.kcal != null ? food.kcal : '' });
  const pInput = h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: '0', value: food.p != null ? food.p : '' });
  const cInput = h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: '0', value: food.c != null ? food.c : '' });
  const fInput = h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: '0', value: food.f != null ? food.f : '' });
  const servingInput = h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: '可选，如 100', value: food.serving != null ? food.serving : '' });
  const favInput = h('input', { type: 'checkbox' });
  favInput.checked = !!food.favorite;

  // 照片
  const photoPreview = h('div', { class: 'photo-preview' }, '＋');
  const refreshPreview = (url) => {
    if (url) { photoPreview.textContent = ''; photoPreview.style.backgroundImage = `url(${url})`; photoPreview.classList.add('has-img'); }
    else { photoPreview.textContent = '＋'; photoPreview.style.backgroundImage = ''; photoPreview.classList.remove('has-img'); }
  };
  if (photoId) idb.getImage(photoId).then((u) => { if (u && !pendingPhoto && !removePhoto) refreshPreview(u); });

  // 不写死 capture，让系统选择器同时提供「拍照」与「相册」（spec §5.1）
  const fileInput = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    try {
      pendingPhoto = await compressImageFile(f);
      removePhoto = false;
      refreshPreview(pendingPhoto);
    } catch (e) { toast('图片处理失败'); console.warn(e); }
    fileInput.value = '';
  });
  photoPreview.addEventListener('click', () => fileInput.click());
  const clearPhotoBtn = h('button', { class: 'text-btn', type: 'button', onclick: () => { pendingPhoto = null; removePhoto = true; refreshPreview(null); } }, '移除照片');

  const estimateHint = h('div', { class: 'hint' }, '热量留空将按 4×蛋白 + 4×碳水 + 9×脂肪 自动估算');

  const ctrl = openSheet({ title: editing ? '编辑食物' : '新建食物', fullHeight: true });

  const saveBtn = h('button', { class: 'btn btn-primary full', type: 'button' }, '保存');
  saveBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) { toast('请输入名称'); nameInput.focus(); return; }
    const p = num(pInput.value), c = num(cInput.value), f = num(fInput.value);
    // 仅「留空」时自动估算；显式输入的 0（如零卡食物）应被保留
    let kcal = kcalInput.value.trim() === '' ? null : num(kcalInput.value);
    if (kcal == null) kcal = round(kcalFromMacros(p, c, f));
    const serving = servingInput.value === '' ? null : num(servingInput.value);

    // 处理照片
    if (pendingPhoto) {
      if (!photoId) photoId = uid();
      await idb.putImage(photoId, pendingPhoto);
    } else if (removePhoto && photoId) {
      await idb.deleteImage(photoId);
      photoId = null;
    }

    const id = store.upsertFood({
      id: foodId || undefined, name, kcal, p, c, f,
      serving, favorite: favInput.checked, photoId: photoId || null,
    });
    notifyChange();
    toast(editing ? '已保存' : '已添加');
    ctrl.close();
    if (opts.thenRecord) openRecordSheet({ foodId: id, dateKey: opts.thenRecord.dateKey, meal: opts.thenRecord.meal });
  });

  const delBtn = editing ? h('button', { class: 'btn btn-secondary', type: 'button' }, '删除食物') : null;
  if (delBtn) delBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '删除该食物？', message: '历史记录不受影响（已保存快照）。', okText: '删除', danger: true });
    if (!ok) return;
    if (photoId) await idb.deleteImage(photoId);
    store.removeFood(foodId);
    notifyChange();
    toast('已删除');
    ctrl.close();
  });

  const form = h('div', { class: 'food-form' },
    h('div', { class: 'photo-field' },
      photoPreview, fileInput,
      h('div', { class: 'photo-field-side' },
        h('div', { class: 'field-label' }, '照片（可选）'),
        h('div', { class: 'hint' }, '拍照或从相册选，自动压缩'),
        (photoId || pendingPhoto) ? clearPhotoBtn : null)),
    field('名称', nameInput),
    h('div', { class: 'grid-2' },
      field('热量 (kcal/100g)', kcalInput),
      field('蛋白 (g/100g)', pInput)),
    h('div', { class: 'grid-2' },
      field('碳水 (g/100g)', cInput),
      field('脂肪 (g/100g)', fInput)),
    estimateHint,
    field('1 份 = ? 克（可选）', servingInput),
    h('label', { class: 'switch-row' }, h('span', {}, '收藏置顶'), favInput),
    h('div', { class: 'qty-actions' }, delBtn, saveBtn));

  ctrl.bodyEl.appendChild(form);
  setTimeout(() => { if (!editing) nameInput.focus(); }, 80);
}

function field(label, input) {
  return h('div', { class: 'field' }, h('label', { class: 'field-label' }, label), input);
}

// ============================ 常用餐模板 ====================================

// 把某餐/某天保存为常用餐模板
export async function saveAsTemplate({ dateKey, mealId = null }) {
  let entries = store.getDayEntries(dateKey);
  if (mealId) entries = entries.filter((e) => e.meal === mealId);
  if (!entries.length) { toast('没有可保存的条目'); return; }
  const defaultName = mealId ? `我的${MEAL_NAME[mealId]}` : `${relativeDayLabel(dateKey)}的一天`;
  const name = await promptDialog({ title: '保存为常用餐', placeholder: '给这套餐起个名字', value: defaultName });
  if (!name) return;
  const items = entries.map((e) => ({
    foodId: e.foodId, name: e.name, grams: e.grams, meal: e.meal,
    kcal: e.kcal, p: e.p, c: e.c, f: e.f,
  }));
  store.addMeal(name, items);
  notifyChange();
  toast('已保存为常用餐');
}

// 选择并应用常用餐模板到某天
export function applyTemplate({ dateKey, mealId = null }) {
  const meals = store.getMeals();
  const ctrl = openSheet({ title: '常用餐', fullHeight: true });
  if (!meals.length) {
    ctrl.bodyEl.appendChild(h('div', { class: 'empty' },
      h('div', {}, '还没有常用餐模板'),
      h('div', { class: 'hint' }, '可在「今天」页某一餐右上角「⋯ → 存为常用餐」创建')));
    return;
  }
  const list = h('div', { class: 'tpl-list' });
  for (const m of meals) {
    const sum = m.items.reduce((a, it) => a + num(it.kcal), 0);
    const apply = h('button', { class: 'btn btn-primary sm', type: 'button' }, '添加');
    apply.addEventListener('click', () => {
      for (const it of m.items) {
        store.addEntry(dateKey, {
          id: uid(), foodId: it.foodId, name: it.name, ts: Date.now(),
          meal: mealId || it.meal, grams: it.grams, kcal: it.kcal, p: it.p, c: it.c, f: it.f,
        });
      }
      notifyChange();
      toast(`已添加「${m.name}」`);
      ctrl.close();
    });
    const del = h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': '删除模板' }, '🗑');
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ok = await confirmDialog({ title: `删除常用餐「${m.name}」？`, okText: '删除', danger: true });
      if (ok) { store.removeMeal(m.id); notifyChange(); toast('已删除'); ctrl.close(); applyTemplate({ dateKey, mealId }); }
    });
    list.appendChild(h('div', { class: 'tpl-row' },
      h('div', { class: 'tpl-main' },
        h('div', { class: 'tpl-name' }, m.name),
        h('div', { class: 'tpl-sub' }, `${m.items.length} 项 · 共 ${fmtKcal(sum)} kcal`)),
      h('div', { class: 'tpl-actions' }, del, apply)));
  }
  ctrl.bodyEl.appendChild(list);
}

// ============================ 复制某天 ======================================

export async function copyDayToToday(sourceKey) {
  const today = todayKey();
  const entries = store.getDayEntries(sourceKey);
  if (!entries.length) { toast('这一天没有记录'); return; }
  if (sourceKey === today) { toast('这就是今天'); return; }
  const ok = await confirmDialog({
    title: '复制到今天',
    message: `把「${relativeDayLabel(sourceKey)} ${weekdayCN(sourceKey)}」的 ${entries.length} 条记录复制到今天？`,
    okText: '复制',
  });
  if (!ok) return;
  for (const e of entries) {
    store.addEntry(today, { ...e, id: uid(), ts: Date.now() });
  }
  setViewDate(today);
  notifyChange();
  emit(EVT.NAVIGATE, 'today');
  toast(`已复制 ${entries.length} 条到今天`);
}
