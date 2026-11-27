import type { StateStorage } from 'zustand/middleware';

/**
 * Persistenz im Web über IndexedDB. localStorage (5 MB) reicht nicht, weil
 * Bilder im Web als Data-URIs im Zustand liegen.
 */
const DB_NAME = 'kleiderschrank';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    t.oncomplete = () => db.close();
  });
}

export const kvStorage: StateStorage = {
  getItem: async (name) => {
    if (typeof indexedDB === 'undefined') return null;
    return ((await tx('readonly', (s) => s.get(name))) as string | undefined) ?? null;
  },
  setItem: async (name, value) => {
    if (typeof indexedDB === 'undefined') return;
    await tx('readwrite', (s) => s.put(value, name));
  },
  removeItem: async (name) => {
    if (typeof indexedDB === 'undefined') return;
    await tx('readwrite', (s) => s.delete(name));
  },
};
