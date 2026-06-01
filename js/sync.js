// sync.js — 可选的 GitHub 私有库同步层（数据 + 照片）。本地优先，联网仅为附加。
// 通过 GitHub Contents API 把全部数据以 JSON 提交到私有仓库的单个文件。
// 令牌只存在本机 localStorage，仅发往 api.github.com (HTTPS)，绝不写入仓库。
import * as store from './store.js';
import * as idb from './idb.js';
import { toast } from './ui.js';
import { on, emit, EVT } from './bus.js';

const CFG_KEY = 'br_sync';
const DEFAULTS = {
  token: '',
  owner: 'zzx151530',
  repo: 'better-record-data',
  path: 'br-data.json',
  branch: 'main',
  auto: false,
  lastSyncedAt: null,
  lastLocalEditAt: null,
  remoteSha: null,
};

const API = 'https://api.github.com';
let pushTimer = null;
let applyingRemote = false; // 远端导入期间抑制「本地编辑」追踪

export function getConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
    return { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
  } catch { return { ...DEFAULTS }; }
}
export function setConfig(patch) {
  const cfg = { ...getConfig(), ...patch };
  try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { console.warn('[sync] save cfg', e); }
  return cfg;
}
export function isConfigured() {
  const c = getConfig();
  return !!(c.token && c.owner && c.repo && c.path);
}

// UTF-8 安全的 base64（处理中文）
function toB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function fromB64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function ghFetch(path, opts = {}) {
  const cfg = getConfig();
  const headers = Object.assign({
    'Authorization': 'Bearer ' + cfg.token,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }, opts.headers || {});
  return fetch(API + path, { ...opts, headers });
}

function contentsPath() {
  const cfg = getConfig();
  return `/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURIComponent(cfg.path)}`;
}

async function buildPayload() {
  const images = await idb.allImages();
  return {
    app: 'Better Record', version: store.DATA_VERSION,
    exportedAt: new Date().toISOString(), data: store.exportData(), images,
  };
}

function applyPayload(payload) {
  const data = payload && payload.data ? payload.data : payload;
  const images = (payload && payload.images && typeof payload.images === 'object' && !Array.isArray(payload.images))
    ? payload.images : {};
  store.importData(data);
  return idb.clearImages().then(() => idb.bulkPutImages(images)).then(() => {
    applyingRemote = true;
    emit(EVT.DATA_CHANGED);
    applyingRemote = false;
  });
}

// 测试连接（验证令牌 + 仓库权限）
export async function testConnection() {
  const cfg = getConfig();
  if (!cfg.token) return { ok: false, msg: '请先填写访问令牌' };
  try {
    const r = await ghFetch(`/repos/${cfg.owner}/${cfg.repo}`);
    if (r.status === 200) return { ok: true };
    if (r.status === 401) return { ok: false, msg: '令牌无效或已过期' };
    if (r.status === 403) return { ok: false, msg: '令牌权限不足或被限流' };
    if (r.status === 404) return { ok: false, msg: '找不到仓库，或令牌无该仓库权限' };
    return { ok: false, msg: '连接失败 (HTTP ' + r.status + ')' };
  } catch (e) {
    return { ok: false, msg: '网络错误：' + (e && e.message || e) };
  }
}

// 取远端文件元信息（含 sha；小文件含 content）；不存在返回 null
async function getRemoteMeta() {
  const cfg = getConfig();
  const r = await ghFetch(`${contentsPath()}?ref=${encodeURIComponent(cfg.branch)}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('读取云端失败 (HTTP ' + r.status + ')');
  return await r.json();
}

async function readRemotePayload(meta) {
  let json;
  if (meta.content) {
    json = fromB64(meta.content);
  } else {
    // 大文件：content 不内联，取原始内容
    const cfg = getConfig();
    const r = await ghFetch(`${contentsPath()}?ref=${encodeURIComponent(cfg.branch)}`, {
      headers: { 'Accept': 'application/vnd.github.raw' },
    });
    if (!r.ok) throw new Error('读取云端内容失败 (HTTP ' + r.status + ')');
    json = await r.text();
  }
  return JSON.parse(json);
}

// 上传（覆盖远端）
export async function pushNow() {
  if (!isConfigured()) throw new Error('未配置同步');
  const cfg = getConfig();
  const payload = await buildPayload();
  const content = toB64(JSON.stringify(payload));

  // 取最新 sha，尽量避免 409
  let sha = cfg.remoteSha;
  try { const meta = await getRemoteMeta(); sha = meta ? meta.sha : null; } catch { /* 用缓存 sha */ }

  const body = { message: `update ${cfg.path} @ ${payload.exportedAt}`, content, branch: cfg.branch };
  if (sha) body.sha = sha;
  const r = await ghFetch(contentsPath(), { method: 'PUT', body: JSON.stringify(body) });
  if (r.status === 409) throw new Error('云端版本较新，请先「从云端拉取」再上传');
  if (!r.ok) throw new Error('上传失败 (HTTP ' + r.status + ')');
  const res = await r.json();
  setConfig({ remoteSha: res.content && res.content.sha, lastSyncedAt: payload.exportedAt });
  return { ok: true, at: payload.exportedAt };
}

// 拉取（覆盖本地）
export async function pullNow() {
  if (!isConfigured()) throw new Error('未配置同步');
  const meta = await getRemoteMeta();
  if (!meta) throw new Error('云端还没有数据（请先上传一次）');
  const payload = await readRemotePayload(meta);
  await applyPayload(payload);
  setConfig({ remoteSha: meta.sha, lastSyncedAt: payload.exportedAt || new Date().toISOString(), lastLocalEditAt: null });
  return { ok: true, at: payload.exportedAt };
}

// 打开 App 时的自动拉取：仅在「本地无未同步改动」且「云端更新」时才覆盖，避免误删本地数据
export async function autoPullOnLoad() {
  const cfg = getConfig();
  if (!cfg.auto || !isConfigured()) return;
  try {
    const meta = await getRemoteMeta();
    if (!meta) return; // 云端还没有文件
    const payload = await readRemotePayload(meta);
    const remoteAt = payload.exportedAt || null;
    const remoteNewer = remoteAt && (!cfg.lastSyncedAt || remoteAt > cfg.lastSyncedAt);
    if (!remoteNewer) { setConfig({ remoteSha: meta.sha }); return; }
    const localDirty = cfg.lastLocalEditAt && (!cfg.lastSyncedAt || cfg.lastLocalEditAt > cfg.lastSyncedAt);
    if (localDirty) {
      toast('云端有更新，本地也有未同步改动，可在设置手动拉取');
      return;
    }
    await applyPayload(payload);
    setConfig({ remoteSha: meta.sha, lastSyncedAt: remoteAt, lastLocalEditAt: null });
    toast('已从云端同步最新数据');
  } catch (e) {
    console.warn('[sync] auto pull failed', e);
  }
}

// 接线：数据变更 -> 记录本地编辑时间；自动开启时防抖上传
export function initAutoSync() {
  on(EVT.DATA_CHANGED, () => {
    if (applyingRemote) return; // 远端导入不算本地编辑
    setConfig({ lastLocalEditAt: new Date().toISOString() });
    const cfg = getConfig();
    if (cfg.auto && isConfigured()) {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => {
        pushNow().catch((e) => console.warn('[sync] auto push failed', e));
      }, 15000);
    }
  });
}
