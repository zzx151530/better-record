// app.js — 启动、Tab 路由、FAB、Service Worker 注册、事件总线接线。
import { seedIfNeeded } from './seed.js';
import * as today from './today.js';
import * as foods from './foods.js';
import * as stats from './stats.js';
import * as settings from './settings.js';
import { on, EVT } from './bus.js';
import { state } from './state.js';
import { openRecordSheet, openFoodEditor } from './flows.js';
import * as sync from './sync.js';

const pages = { today, foods, stats, settings };

function boot() {
  try { seedIfNeeded(); } catch (e) { console.warn('[seed] failed', e); }

  const view = document.getElementById('view');
  for (const p of Object.values(pages)) { p.mount(view); p.setVisible(false); }

  document.querySelectorAll('.tab').forEach((btn) =>
    btn.addEventListener('click', () => show(btn.dataset.tab)));

  const fab = document.getElementById('fab');
  fab.addEventListener('click', () => {
    if (state.activeTab === 'foods') openFoodEditor(null);
    else openRecordSheet();
  });

  on(EVT.DATA_CHANGED, () => {
    const p = pages[state.activeTab];
    if (p && p.render) p.render();
  });
  on(EVT.NAVIGATE, (tab) => show(tab));

  show('today');
  registerSW();

  // 可选的 GitHub 同步：接线自动同步 + 打开时尝试拉取较新数据
  try { sync.initAutoSync(); sync.autoPullOnLoad(); } catch (e) { console.warn('[sync] init failed', e); }
}

function show(tab) {
  if (!pages[tab]) tab = 'today';
  state.activeTab = tab;
  for (const [id, p] of Object.entries(pages)) p.setVisible(id === tab);
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));

  const fab = document.getElementById('fab');
  const showFab = tab === 'today' || tab === 'foods';
  fab.classList.toggle('hidden', !showFab);
  fab.setAttribute('aria-label', tab === 'foods' ? '新建食物' : '快速记录');

  try { window.scrollTo(0, 0); } catch { /* noop */ }
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  // 记录注册前是否已被某个 SW 控制：用于区分「首次安装」与「版本更新」
  const hadController = !!navigator.serviceWorker.controller;
  let refreshing = false;
  // 新版本 SW 激活并接管后，自动刷新一次以加载新资源（仅更新时，不在首次安装时刷新）
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    if (hadController) location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js')
      .then((reg) => {
        try { reg.update(); } catch (e) { /* noop */ }          // 每次启动主动检查更新
        // 若已有等待中的新版本，催它立即接管
        if (reg.waiting && navigator.serviceWorker.controller) {
          try { reg.waiting.postMessage('skipWaiting'); } catch (e) { /* noop */ }
        }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              try { nw.postMessage('skipWaiting'); } catch (e) { /* noop */ }
            }
          });
        });
      })
      .catch((e) => console.warn('[sw] register failed', e));
  });
}

if (document.readyState !== 'loading') boot();
else document.addEventListener('DOMContentLoaded', boot);
