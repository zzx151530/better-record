// foods.js — 「食物」页：食物库列表（收藏置顶）+ 搜索 + 新建。
import * as store from './store.js';
import { h, toast } from './ui.js';
import { fmtKcal, fmtMacro, round, debounce } from './util.js';
import { emit, EVT } from './bus.js';
import { openFoodEditor, openRecordSheet, thumbEl, sortFoods } from './flows.js';

let root = null;
let query = '';

export function mount(parent) {
  root = h('section', { class: 'page', id: 'page-foods' });
  parent.appendChild(root);
  return root;
}
export function setVisible(v) { if (root) { root.hidden = !v; if (v) render(); } }

export function render() {
  if (!root || root.hidden) return;
  root.innerHTML = '';

  const search = h('input', { class: 'input search', type: 'search', placeholder: '搜索食物…', value: query, enterkeyhint: 'search' });
  search.addEventListener('input', debounce(() => { query = search.value; renderList(listWrap); }, 120));

  const newBtn = h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => openFoodEditor(null) }, '+ 新建');

  const listWrap = h('div', { class: 'food-list' });

  root.append(
    h('div', { class: 'page-head' }, h('h1', { class: 'page-title' }, '食物库'), newBtn),
    h('div', { class: 'food-search' }, search),
    listWrap,
  );
  renderList(listWrap);
}

function renderList(listWrap) {
  const q = query.trim().toLowerCase();
  const foods = sortFoods(store.getFoods()).filter((f) => !q || (f.name || '').toLowerCase().includes(q));
  listWrap.innerHTML = '';
  if (!foods.length) {
    listWrap.appendChild(h('div', { class: 'empty' },
      q ? h('div', {}, '没有匹配的食物') : h('div', {}, '食物库还是空的'),
      q ? null : h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openFoodEditor(null) }, '+ 新建第一个食物')));
    return;
  }

  let lastFav = null;
  for (const food of foods) {
    // 收藏 / 全部 分组小标题
    const isFav = !!food.favorite;
    if (lastFav === null || isFav !== lastFav) {
      listWrap.appendChild(h('div', { class: 'list-group' }, isFav ? '收藏' : '全部'));
      lastFav = isFav;
    }

    const star = h('button', { class: 'star-btn' + (isFav ? ' on' : ''), type: 'button', 'aria-label': '收藏' }, '★');
    star.addEventListener('click', (e) => {
      e.stopPropagation();
      store.toggleFavorite(food.id);
      emit(EVT.DATA_CHANGED);
    });

    const recordBtn = h('button', { class: 'btn btn-primary sm', type: 'button' }, '记录');
    recordBtn.addEventListener('click', (e) => { e.stopPropagation(); openRecordSheet({ foodId: food.id }); });

    const main = h('button', { class: 'food-card-main', type: 'button' },
      thumbEl(food),
      h('div', { class: 'food-card-info' },
        h('div', { class: 'food-card-name' }, food.name),
        h('div', { class: 'food-card-sub' },
          `${fmtKcal(food.kcal)} kcal · 蛋${fmtMacro(food.p)} 碳${fmtMacro(food.c)} 脂${fmtMacro(food.f)}`,
          food.serving ? h('span', { class: 'pill' }, `1份${round(food.serving)}g`) : null)));
    main.addEventListener('click', () => openFoodEditor(food.id));

    listWrap.appendChild(h('div', { class: 'food-card' }, main, h('div', { class: 'food-card-actions' }, star, recordBtn)));
  }
}
