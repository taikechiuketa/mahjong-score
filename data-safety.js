/* Recovery copies stay on this device, outside the legacy application keys. */
window.TakechartSafety = (() => {
  const keys = ['mahjong-sheet-v2', 'mahjong-sheet-archive-v1', 'mahjong-player-master-v1'];
  const raw = () => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]));
  const initial = raw();
  // Copies made on every ordinary load or save. All other kinds protect input around an unusual event.
  const routine = new Set(['before-redesign', 'before-cloud-load', 'device-before-login', 'cloud', 'cloud-before-write', 'public-before-write', 'device-before-write']);
  const indexId = 'copy-index';
  const used = new Map();
  let running = Promise.resolve(), waiting;
  let database;
  function open() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open('takechart-recovery-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('copies', {keyPath: 'id'});
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(Error('復旧用保存領域を開けません。別タブを閉じてください。'));
    });
    return database;
  }
  async function put(record) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('copies', 'readwrite');
      transaction.objectStore('copies').put(record);
      transaction.oncomplete = () => resolve(record);
      transaction.onerror = transaction.onabort = () => reject(transaction.error || Error('復旧コピーの保存に失敗しました。'));
    });
  }
  async function get(id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const request = db.transaction('copies').objectStore('copies').get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function checkpoint(kind, data, revision) {
    // Repeated checkpoints never replace an earlier recovery copy.
    const encoded = new TextEncoder().encode(JSON.stringify(data));
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoded)), x => x.toString(16).padStart(2, '0')).join('');
    const id = kind + ':' + digest;
    const prior = await get(id);
    used.set(id, new Date().toISOString());
    if (prior) { tidy(); return prior; }
    const record = {id, kind, revision, savedAt: used.get(id), data};
    try { await put(record); }
    catch (error) {
      // Storage is full: remove superfluous copies once, then try again.
      if (error?.name !== 'QuotaExceededError') throw error;
      await tidy();
      await put(record);
    }
    tidy();
    return record;
  }
  // Decide which copies to keep. entries: {id, kind, at, sets}.
  function chooseCopies(entries) {
    const keep = new Set();
    const newest = [...entries].sort((a, b) => b.at.localeCompare(a.at));
    const take = (list, count) => list.slice(0, count).forEach(entry => keep.add(entry.id));
    take(newest, 30);
    take(newest.filter(entry => !routine.has(entry.kind)), 20);
    for (const entry of newest) if (entry.kind === 'before-redesign') keep.add(entry.id);
    // The rest must be restorable on their own.
    const restorable = newest.filter(entry => entry.sets != null);
    const days = new Set(), months = new Set();
    for (const entry of restorable) {
      const day = new Date(Date.parse(entry.at) + 9 * 3600000).toISOString().slice(0, 10);
      if (!days.has(day) && days.size < 30) { days.add(day); keep.add(entry.id); }
      if (!months.has(day.slice(0, 7))) { months.add(day.slice(0, 7)); keep.add(entry.id); }
    }
    // Guards against noticing a deletion late.
    const largest = restorable.reduce((best, entry) => !best || entry.sets > best.sets ? entry : best, undefined);
    if (largest) keep.add(largest.id);
    return keep;
  }
  function setCount(record) {
    try {
      const body = record.data?.data || record.data;
      if (Array.isArray(body?.history)) return body.history.length;
      const history = JSON.parse(record.data?.raw?.[keys[1]] || 'null');
      return Array.isArray(history) ? history.length : null;
    } catch { return null; }
  }
  // Copies are listed in one small record so that tidying does not load them all every time.
  // It has no "kind", so listing, exporting and older versions of the app ignore it.
  async function tidyOnce() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('copies', 'readwrite');
      const store = transaction.objectStore('copies');
      transaction.oncomplete = () => resolve();
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
      const listed = store.get(indexId), stored = store.getAllKeys();
      stored.onsuccess = () => {
        const known = new Map((listed.result?.data?.entries || []).map(entry => [entry.id, entry]));
        const ids = stored.result.filter(id => id !== indexId);
        const entries = [];
        const next = position => {
          while (position < ids.length && known.has(ids[position])) entries.push(known.get(ids[position++]));
          if (position === ids.length) return finish();
          const id = ids[position];
          const request = store.get(id);
          request.onsuccess = () => {
            const record = request.result;
            // Sync baselines and unknown records are never touched.
            if (record?.kind) entries.push({id, kind: record.kind, at: typeof record.savedAt === 'string' && !Number.isNaN(Date.parse(record.savedAt)) ? record.savedAt : new Date().toISOString(), sets: setCount(record)});
            next(position + 1);
          };
        };
        const finish = () => {
          for (const entry of entries) if (used.get(entry.id) > entry.at) entry.at = used.get(entry.id);
          const keep = chooseCopies(entries);
          for (const entry of entries) if (!keep.has(entry.id)) store.delete(entry.id);
          store.put({id: indexId, data: {entries: entries.filter(entry => keep.has(entry.id))}});
        };
        next(0);
      };
    });
  }
  // Tidying is a convenience: a failure keeps every copy and never stops saving.
  function tidy() {
    if (!waiting) waiting = running = running.then(() => { waiting = undefined; return tidyOnce(); }).catch(() => {});
    return waiting;
  }
  async function all() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const request = db.transaction('copies').objectStore('copies').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  const ready = checkpoint('before-redesign', initial);
  ready.catch(() => {});
  return {keys, raw, initial, ready, checkpoint, get, put, all, tidy, chooseCopies};
})();
