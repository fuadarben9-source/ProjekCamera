/* IndexedDB: kamera roll lokal. Fallback ke memori kalau IndexedDB diblokir. */

const DB_NAME = 'drivecam';
const DB_VERSION = 1;
const STORE = 'shots';

let dbPromise = null;
const memory = new Map();
let memoryMode = false;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB diblokir tab lain'));
  }).catch((err) => {
    memoryMode = true;
    console.warn('DriveCam: memakai penyimpanan memori.', err);
    return null;
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDb().then((db) => {
    if (!db || memoryMode) return fn(null);
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const store = transaction.objectStore(STORE);
      const request = fn(store);
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => reject(transaction.error || new Error('Transaksi gagal'));
      transaction.onabort = () => reject(transaction.error || new Error('Transaksi dibatalkan'));
    });
  });
}

export const storage = {
  get persistent() {
    return !memoryMode;
  },

  async add(shot) {
    memory.set(shot.id, shot);
    return tx('readwrite', (store) => (store ? store.put(shot) : null));
  },

  async put(shot) {
    return this.add(shot);
  },

  async update(id, patch) {
    const existing = await this.get(id);
    if (!existing) return null;
    const next = { ...existing, ...patch };
    await this.add(next);
    return next;
  },

  async get(id) {
    const local = memory.get(id);
    if (local) return local;
    return tx('readonly', (store) => (store ? store.get(id) : null));
  },

  async all() {
    let list = [];
    if (!memoryMode) {
      try {
        list = (await tx('readonly', (store) => (store ? store.getAll() : []))) || [];
      } catch {
        list = [];
      }
    }
    for (const shot of memory.values()) {
      if (!list.some((item) => item.id === shot.id)) list.push(shot);
    }
    return list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  },

  async remove(id) {
    memory.delete(id);
    return tx('readwrite', (store) => (store ? store.delete(id) : null));
  },

  async clear() {
    memory.clear();
    return tx('readwrite', (store) => (store ? store.clear() : null));
  },

  async usage() {
    try {
      if (navigator.storage?.estimate) {
        const { usage = 0, quota = 0 } = await navigator.storage.estimate();
        return { usage, quota };
      }
    } catch {}
    return { usage: 0, quota: 0 };
  },
};
