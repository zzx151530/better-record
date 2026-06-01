// idb.js — IndexedDB 封装，专存食物照片（key=photoId -> dataURL(jpeg)）。
// 所有操作返回 Promise 并自带降级：IndexedDB 不可用时静默返回空，避免崩溃。

const DB_NAME = 'br_images';
const STORE = 'images';
const VERSION = 1;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    console.warn('[idb] open failed, photos disabled:', e);
    return null;
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDB().then((db) => {
    if (!db) return null;
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      let result;
      try { result = fn(store); } catch (e) { reject(e); return; }
      t.oncomplete = () => resolve(result && result.__req ? result.__req.result : result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  });
}

export function putImage(id, dataURL) {
  return tx('readwrite', (store) => { store.put(dataURL, id); }).then(() => id).catch((e) => {
    console.warn('[idb] putImage failed', e); return null;
  });
}

export function getImage(id) {
  if (!id) return Promise.resolve(null);
  return tx('readonly', (store) => ({ __req: store.get(id) })).catch((e) => {
    console.warn('[idb] getImage failed', e); return null;
  });
}

export function deleteImage(id) {
  if (!id) return Promise.resolve();
  return tx('readwrite', (store) => { store.delete(id); }).catch((e) => {
    console.warn('[idb] deleteImage failed', e);
  });
}

// 读出全部图片 -> { photoId: dataURL }（用于导出备份）
export function allImages() {
  return openDB().then((db) => {
    if (!db) return {};
    return new Promise((resolve) => {
      const out = {};
      const t = db.transaction(STORE, 'readonly');
      const store = t.objectStore(STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (cur) { out[cur.key] = cur.value; cur.continue(); }
        else resolve(out);
      };
      req.onerror = () => resolve(out);
    });
  }).catch((e) => { console.warn('[idb] allImages failed', e); return {}; });
}

export function clearImages() {
  return tx('readwrite', (store) => { store.clear(); }).catch((e) => {
    console.warn('[idb] clearImages failed', e);
  });
}

// 批量写入（导入备份时用）。返回失败数量，便于导入流程如实提示。
export async function bulkPutImages(map) {
  if (!map || typeof map !== 'object') return 0;
  let failed = 0;
  for (const id of Object.keys(map)) {
    const r = await putImage(id, map[id]); // putImage 失败返回 null
    if (r === null) failed++;
  }
  return failed;
}
