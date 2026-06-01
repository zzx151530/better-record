// bus.js — 极简事件总线，解耦页面与流程，避免循环依赖。
const handlers = new Map();

export function on(evt, fn) {
  if (!handlers.has(evt)) handlers.set(evt, new Set());
  handlers.get(evt).add(fn);
  return () => handlers.get(evt) && handlers.get(evt).delete(fn);
}

export function emit(evt, data) {
  const set = handlers.get(evt);
  if (!set) return;
  for (const fn of [...set]) {
    try { fn(data); } catch (e) { console.warn('[bus] handler error', evt, e); }
  }
}

// 约定事件名
export const EVT = {
  DATA_CHANGED: 'data-changed', // 任何数据写入后触发，参数可选 {scope}
  NAVIGATE: 'navigate',         // 切 Tab，参数为 tab id
};
