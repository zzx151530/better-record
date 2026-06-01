// ui.js — UI 原语：DOM 构建器 h()、底部 sheet、toast、确认/输入对话框。
// 全部自包含：所需容器在首次使用时挂到 <body>。样式见 style.css。

// 轻量 DOM 构建器 -------------------------------------------------------------
export function h(tag, props, ...children) {
  const e = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'dataset') Object.assign(e.dataset, v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  return e;
}

// toast ----------------------------------------------------------------------
let toastEl = null;
let toastTimer = null;
export function toast(msg, ms = 1800) {
  if (!toastEl) {
    toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// 底部 sheet -----------------------------------------------------------------
let activeSheet = null;

export function openSheet({ title, body, footer, onClose, fullHeight = false } = {}) {
  closeSheet(true); // 同时只允许一个

  const handle = h('div', { class: 'sheet-handle' });
  const closeBtn = h('button', { class: 'icon-btn', 'aria-label': '关闭', type: 'button' }, '✕');
  const header = h('div', { class: 'sheet-header' },
    h('div', { class: 'sheet-title' }, title || ''),
    closeBtn);
  const bodyEl = h('div', { class: 'sheet-body' });
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);

  const sheet = h('div', { class: 'sheet' + (fullHeight ? ' sheet-full' : '') }, handle, header, bodyEl);
  if (footer) sheet.appendChild(h('div', { class: 'sheet-footer' }, footer));

  const backdrop = h('div', { class: 'sheet-backdrop' }, sheet);
  document.body.appendChild(backdrop);
  document.body.classList.add('no-scroll');

  // 进场动画
  requestAnimationFrame(() => backdrop.classList.add('open'));

  const ctrl = {
    el: sheet, bodyEl, backdrop,
    close: () => doClose(),
  };

  let closed = false;
  function doClose() {
    if (closed) return;
    closed = true;
    backdrop.classList.remove('open');
    document.body.classList.remove('no-scroll');
    setTimeout(() => { backdrop.remove(); }, 260);
    if (activeSheet === ctrl) activeSheet = null;
    if (onClose) { try { onClose(); } catch (e) { console.warn(e); } }
  }

  closeBtn.addEventListener('click', doClose);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) doClose(); });

  // 触摸下拉关闭
  let startY = 0, curY = 0, dragging = false;
  const onStart = (e) => { dragging = true; startY = e.touches[0].clientY; curY = startY; sheet.style.transition = 'none'; };
  const onMove = (e) => {
    if (!dragging) return;
    curY = e.touches[0].clientY;
    const dy = Math.max(0, curY - startY);
    sheet.style.transform = `translateY(${dy}px)`;
  };
  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    sheet.style.transition = '';
    const dy = curY - startY;
    sheet.style.transform = '';
    if (dy > 90) doClose();
  };
  header.addEventListener('touchstart', onStart, { passive: true });
  header.addEventListener('touchmove', onMove, { passive: true });
  header.addEventListener('touchend', onEnd);

  activeSheet = ctrl;
  return ctrl;
}

export function closeSheet(immediate = false) {
  if (activeSheet) activeSheet.close();
}

// 确认对话框 -> Promise<boolean> ---------------------------------------------
export function confirmDialog({ title = '确认', message = '', okText = '确定', cancelText = '取消', danger = false } = {}) {
  return new Promise((resolve) => {
    const okBtn = h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), type: 'button' }, okText);
    const cancelBtn = h('button', { class: 'btn btn-secondary', type: 'button' }, cancelText);
    const dialog = h('div', { class: 'dialog' },
      title ? h('div', { class: 'dialog-title' }, title) : null,
      message ? h('div', { class: 'dialog-msg' }, message) : null,
      h('div', { class: 'dialog-actions' }, cancelBtn, okBtn));
    const backdrop = h('div', { class: 'dialog-backdrop' }, dialog);
    document.body.appendChild(backdrop);
    requestAnimationFrame(() => backdrop.classList.add('open'));
    const done = (v) => {
      backdrop.classList.remove('open');
      setTimeout(() => backdrop.remove(), 200);
      resolve(v);
    };
    okBtn.addEventListener('click', () => done(true));
    cancelBtn.addEventListener('click', () => done(false));
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) done(false); });
  });
}

// 文本输入对话框 -> Promise<string|null> -------------------------------------
export function promptDialog({ title = '', message = '', placeholder = '', value = '', okText = '保存', inputmode } = {}) {
  return new Promise((resolve) => {
    const input = h('input', { class: 'dialog-input', type: 'text', placeholder, value });
    if (inputmode) input.setAttribute('inputmode', inputmode);
    const okBtn = h('button', { class: 'btn btn-primary', type: 'button' }, okText);
    const cancelBtn = h('button', { class: 'btn btn-secondary', type: 'button' }, '取消');
    const dialog = h('div', { class: 'dialog' },
      title ? h('div', { class: 'dialog-title' }, title) : null,
      message ? h('div', { class: 'dialog-msg' }, message) : null,
      input,
      h('div', { class: 'dialog-actions' }, cancelBtn, okBtn));
    const backdrop = h('div', { class: 'dialog-backdrop' }, dialog);
    document.body.appendChild(backdrop);
    requestAnimationFrame(() => { backdrop.classList.add('open'); input.focus(); });
    const done = (v) => {
      backdrop.classList.remove('open');
      setTimeout(() => backdrop.remove(), 200);
      resolve(v);
    };
    okBtn.addEventListener('click', () => done(input.value.trim() || null));
    cancelBtn.addEventListener('click', () => done(null));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value.trim() || null); });
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) done(null); });
  });
}
