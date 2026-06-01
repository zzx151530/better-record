// settings.js — 「设置」页：目标、训练日加成、训练类型管理、备份导入导出、关于。
import * as store from './store.js';
import * as idb from './idb.js';
import * as sync from './sync.js';
import { h, toast, confirmDialog, promptDialog } from './ui.js';
import { num, round1, todayKey, dateKeyOf } from './util.js';
import { emit, EVT } from './bus.js';

let root = null;

export function mount(parent) {
  root = h('section', { class: 'page', id: 'page-settings' });
  parent.appendChild(root);
  return root;
}
export function setVisible(v) { if (root) { root.hidden = !v; if (v) render(); } }

export function render() {
  if (!root || root.hidden) return;
  root.innerHTML = '';
  root.append(
    h('div', { class: 'page-head' }, h('h1', { class: 'page-title' }, '设置')),
    goalsSection(),
    bonusSection(),
    typesSection(),
    syncSection(),
    backupSection(),
    aboutSection(),
  );
}

function field(label, input) {
  return h('div', { class: 'field' }, h('label', { class: 'field-label' }, label), input);
}
function numInput(val, ph) {
  return h('input', { class: 'input', type: 'number', inputmode: 'decimal', placeholder: ph || '', value: val != null ? val : '' });
}
const parse = (el) => el.value === '' ? null : num(el.value);

// 每日营养目标 ---------------------------------------------------------------
function goalsSection() {
  const g = store.getGoals();
  const kcal = numInput(g.kcal, '2000'), p = numInput(g.p, '120'), c = numInput(g.c, '200'), f = numInput(g.f, '60');
  const save = h('button', { class: 'btn btn-primary full', type: 'button' }, '保存目标');
  save.onclick = () => {
    store.setGoals({ ...store.getGoals(), kcal: parse(kcal), p: parse(p), c: parse(c), f: parse(f) });
    emit(EVT.DATA_CHANGED);
    toast('目标已保存');
  };
  return card('每日营养目标',
    h('div', { class: 'hint' }, '留空的项不显示进度。'),
    field('热量 (kcal)', kcal),
    h('div', { class: 'grid-3' }, field('蛋白 (g)', p), field('碳水 (g)', c), field('脂肪 (g)', f)),
    save);
}

// 训练日目标加成 -------------------------------------------------------------
function bonusSection() {
  const g = store.getGoals();
  const b = g.workoutBonus || { kcal: 300, p: 0, c: 0, f: 0 };

  const sw = h('input', { type: 'checkbox', class: 'switch-input' });
  sw.checked = g.applyBonusOnWorkout !== false;
  const switchEl = h('span', { class: 'switch' }, sw, h('span', { class: 'switch-track' }, h('span', { class: 'switch-thumb' })));

  const kcal = numInput(b.kcal, '300'), p = numInput(b.p, '0'), c = numInput(b.c, '0'), f = numInput(b.f, '0');
  const inputs = h('div', { class: 'bonus-inputs' },
    field('热量加成 (kcal)', kcal),
    h('div', { class: 'grid-3' }, field('蛋白 (g)', p), field('碳水 (g)', c), field('脂肪 (g)', f)));

  const applyState = () => inputs.classList.toggle('disabled', !sw.checked);

  const save = () => {
    store.setGoals({
      ...store.getGoals(),
      applyBonusOnWorkout: sw.checked,
      workoutBonus: { kcal: num(kcal.value), p: num(p.value), c: num(c.value), f: num(f.value) },
    });
    emit(EVT.DATA_CHANGED);
  };
  sw.addEventListener('change', () => { applyState(); save(); toast(sw.checked ? '已开启训练日加成' : '已关闭训练日加成'); });
  [kcal, p, c, f].forEach((el) => el.addEventListener('change', () => { save(); toast('加成已更新'); }));
  applyState();

  return card('训练日目标加成',
    h('label', { class: 'switch-row big' }, h('div', {}, h('div', {}, '健身日自动提高目标'), h('div', { class: 'hint' }, '当天标记为健身日时，目标 = 基础 + 加成')), switchEl),
    inputs);
}

// 训练类型管理 ---------------------------------------------------------------
function typesSection() {
  const list = h('div', { class: 'type-manage' });
  const renderTypes = () => {
    list.innerHTML = '';
    const types = store.getWorkoutTypes();
    if (!types.length) list.appendChild(h('div', { class: 'hint' }, '还没有训练类型'));
    for (const t of types) {
      const rename = h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': '重命名' }, '✎');
      rename.onclick = async () => {
        const name = await promptDialog({ title: '重命名训练类型', value: t.name });
        if (name) { store.renameWorkoutType(t.id, name); renderTypes(); }
      };
      const del = h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': '删除' }, '🗑');
      del.onclick = async () => {
        const ok = await confirmDialog({ title: `删除「${t.name}」？`, okText: '删除', danger: true });
        if (ok) { store.removeWorkoutType(t.id); renderTypes(); }
      };
      list.appendChild(h('div', { class: 'type-manage-row' }, h('span', {}, t.name), h('div', { class: 'type-manage-actions' }, rename, del)));
    }
  };
  renderTypes();
  const add = h('button', { class: 'btn btn-secondary full', type: 'button' }, '+ 新增训练类型');
  add.onclick = async () => {
    const name = await promptDialog({ title: '新增训练类型', placeholder: '如：拉伸 / HIIT' });
    if (name) { store.addWorkoutType(name); renderTypes(); }
  };
  return card('训练类型管理', list, add);
}

// 备份 -----------------------------------------------------------------------
function backupSection() {
  const exportBtn = h('button', { class: 'btn btn-primary full', type: 'button' }, '导出备份 (JSON)');
  exportBtn.onclick = doExport;

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' } });
  fileInput.addEventListener('change', () => doImport(fileInput));
  const importBtn = h('button', { class: 'btn btn-secondary full', type: 'button' }, '导入备份 (JSON)');
  importBtn.onclick = () => fileInput.click();

  return card('备份与恢复',
    h('div', { class: 'hint' }, '导出包含全部记录与食物照片，换机或清理浏览器前请先导出。'),
    exportBtn, importBtn, fileInput);
}

async function doExport() {
  try {
    const images = await idb.allImages();
    const payload = {
      app: 'Better Record', version: store.DATA_VERSION, exportedAt: new Date().toISOString(),
      data: store.exportData(), images,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `br-backup-${dateKeyOf(new Date())}.json` });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
    toast('已导出备份');
  } catch (e) {
    console.warn('[export] failed', e);
    toast('导出失败');
  }
}

async function doImport(fileInput) {
  const file = fileInput.files && fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch (e) {
    toast('文件格式错误，不是有效的 JSON');
    return;
  }
  const data = payload && payload.data ? payload.data : payload;
  // 仅接受「纯对象」形式的图片表（{photoId: dataURL}），数组/字符串等视为无图片
  const rawImages = payload && payload.images;
  const images = (rawImages && typeof rawImages === 'object' && !Array.isArray(rawImages)) ? rawImages : {};
  const ok = await confirmDialog({
    title: '导入将覆盖全部数据',
    message: '当前所有记录、食物与照片会被备份文件内容替换，确定继续？',
    okText: '导入并覆盖', danger: true,
  });
  if (!ok) return;
  try {
    store.importData(data);
    await idb.clearImages();
    const failed = await idb.bulkPutImages(images);
    toast(failed ? `导入完成，但有 ${failed} 张照片恢复失败，正在刷新…` : '导入成功，正在刷新…');
    setTimeout(() => location.reload(), failed ? 1400 : 700);
  } catch (e) {
    console.warn('[import] failed', e);
    toast(e.message || '导入失败');
  }
}

// GitHub 同步 ----------------------------------------------------------------
function syncStatusText(cfg) {
  if (!cfg.lastSyncedAt) return '尚未同步';
  try { return '上次同步：' + new Date(cfg.lastSyncedAt).toLocaleString('zh-CN'); }
  catch { return '上次同步：' + cfg.lastSyncedAt; }
}

function syncSection() {
  const cfg = sync.getConfig();
  const tokenInput = h('input', { class: 'input', type: 'password', placeholder: '粘贴访问令牌 (github_pat_… 或 ghp_…)', value: cfg.token || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const ownerInput = h('input', { class: 'input', type: 'text', placeholder: 'GitHub 用户名', value: cfg.owner || '' });
  const repoInput = h('input', { class: 'input', type: 'text', placeholder: '私有数据仓库名', value: cfg.repo || '' });
  const status = h('div', { class: 'hint sync-status' }, syncStatusText(cfg));

  const sw = h('input', { type: 'checkbox', class: 'switch-input' });
  sw.checked = !!cfg.auto;
  const switchEl = h('span', { class: 'switch' }, sw, h('span', { class: 'switch-track' }, h('span', { class: 'switch-thumb' })));
  sw.addEventListener('change', () => { sync.setConfig({ auto: sw.checked }); toast(sw.checked ? '已开启自动同步' : '已关闭自动同步'); });

  const saveCfg = () => sync.setConfig({ token: tokenInput.value.trim(), owner: ownerInput.value.trim(), repo: repoInput.value.trim() });

  const busy = (btn, label, fn) => async () => {
    saveCfg();
    if (!sync.isConfigured()) { toast('请先填写访问令牌与仓库'); return; }
    const old = btn.textContent; btn.disabled = true; btn.textContent = label;
    try { await fn(); } catch (e) { toast((e && e.message) || '操作失败'); }
    btn.disabled = false; btn.textContent = old;
    status.textContent = syncStatusText(sync.getConfig());
  };

  const testBtn = h('button', { class: 'btn btn-secondary full', type: 'button' }, '保存并测试连接');
  testBtn.onclick = async () => {
    saveCfg();
    testBtn.disabled = true; const old = testBtn.textContent; testBtn.textContent = '测试中…';
    const r = await sync.testConnection();
    testBtn.disabled = false; testBtn.textContent = old;
    toast(r.ok ? '连接成功 ✓' : ('连接失败：' + r.msg));
  };

  const pushBtn = h('button', { class: 'btn btn-primary full', type: 'button' }, '⬆ 立即上传到 GitHub');
  pushBtn.onclick = busy(pushBtn, '上传中…', async () => { await sync.pushNow(); toast('已上传到云端 ✓'); });

  const pullBtn = h('button', { class: 'btn btn-secondary full', type: 'button' }, '⬇ 从云端拉取（覆盖本地）');
  pullBtn.onclick = async () => {
    saveCfg();
    if (!sync.isConfigured()) { toast('请先填写访问令牌与仓库'); return; }
    const ok = await confirmDialog({ title: '从云端拉取？', message: '将用云端数据覆盖本机当前数据（含照片），确定继续？', okText: '拉取并覆盖', danger: true });
    if (!ok) return;
    const old = pullBtn.textContent; pullBtn.disabled = true; pullBtn.textContent = '拉取中…';
    try { await sync.pullNow(); toast('已从云端恢复 ✓'); } // 应用后会自动重渲染本页
    catch (e) { toast((e && e.message) || '拉取失败'); pullBtn.disabled = false; pullBtn.textContent = old; }
  };

  return card('GitHub 同步',
    h('div', { class: 'hint' }, '把记录同步到你的私有仓库，多设备/换机不丢数据。令牌只存在本机，仅发往 GitHub，绝不写入仓库。'),
    field('访问令牌 (PAT)', tokenInput),
    h('div', { class: 'grid-2' }, field('用户名', ownerInput), field('数据仓库', repoInput)),
    h('label', { class: 'switch-row' }, h('span', {}, '自动同步'), switchEl),
    h('div', { class: 'hint' }, '开启后：变更约 15 秒后自动上传；每次打开 App 自动拉取较新版本（本地有未同步改动时不会覆盖）。'),
    testBtn, pushBtn, pullBtn, status,
    h('details', { class: 'sync-help' },
      h('summary', {}, '如何获取访问令牌 (PAT)？'),
      h('div', { class: 'sync-help-body' },
        h('p', { class: 'about-p' }, '1) github.com → 头像 → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token'),
        h('p', { class: 'about-p' }, '2) Repository access 选「Only select repositories」，勾选 better-record-data'),
        h('p', { class: 'about-p' }, '3) Permissions → Repository permissions → Contents 设为「Read and write」'),
        h('p', { class: 'about-p' }, '4) 生成并复制令牌，粘贴到上面，点「保存并测试连接」'))));
}

// 关于 -----------------------------------------------------------------------
function aboutSection() {
  return card('关于',
    h('p', { class: 'about-p' }, 'Better Record（BR）· 个人饮食与训练记录'),
    h('p', { class: 'about-p hint' }, '纯本地、离线可用、不收集任何数据。所有记录只保存在本机浏览器。'),
    h('p', { class: 'about-p hint' }, '提醒：请勿使用无痕模式，勿清理本站点数据；建议定期导出备份。'),
    h('p', { class: 'about-p hint' }, `数据版本 v${store.DATA_VERSION}`));
}

function card(title, ...children) {
  return h('div', { class: 'card settings-card' },
    h('div', { class: 'card-title' }, title),
    ...children);
}
