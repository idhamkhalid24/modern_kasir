const DB_NAME = "tokopos_offline_db";
const DB_VERSION = 1;
const STORE_KV = "kv";
const LS_PREFIX = "tokopos_v1_";

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGet<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await openIdb();
    if (db) {
      const val = await new Promise<T | undefined>((resolve) => {
        const tx = db.transaction(STORE_KV, "readonly");
        const store = tx.objectStore(STORE_KV);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => resolve(undefined);
      });
      if (val !== undefined) return val;
    }
  } catch {
    // fallback to localStorage
  }

  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(LS_PREFIX + key);
      if (raw) return JSON.parse(raw) as T;
    }
  } catch {
    // ignore parse error
  }
  return fallback;
}

export async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
    }
  } catch {
    // quota might be full for huge datasets; IDB handles larger payloads
  }

  try {
    const db = await openIdb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_KV, "readwrite");
        const store = tx.objectStore(STORE_KV);
        store.put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // ignore
  }
}

export async function idbDelete(key: string): Promise<void> {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(LS_PREFIX + key);
    }
  } catch {
    // ignore
  }

  try {
    const db = await openIdb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_KV, "readwrite");
        const store = tx.objectStore(STORE_KV);
        store.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // ignore
  }
}
