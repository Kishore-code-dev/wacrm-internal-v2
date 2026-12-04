const DB_NAME = 'wacrm_frontend_db';
const DB_VERSION = 1;
const STORE_COLLECTIONS = 'collections';

const memoryFallback = new Map<string, unknown>();

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

const IDB_TIMEOUT_MS = 500;
let cachedDbPromise: Promise<IDBDatabase> | null = null;
let idbUnavailable = false;

function withTimeout<T>(promise: Promise<T>, fallbackLabel: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`IndexedDB timeout: ${fallbackLabel}`)), IDB_TIMEOUT_MS);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function openDb(): Promise<IDBDatabase> {
  if (idbUnavailable) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (cachedDbPromise) {
    return cachedDbPromise;
  }
  cachedDbPromise = withTimeout(
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) {
          db.createObjectStore(STORE_COLLECTIONS);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          cachedDbPromise = null;
          db.close();
        };
        db.onclose = () => {
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onblocked = () => reject(new Error('IndexedDB open blocked'));
      req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    }),
    'openDb',
  ).catch((err) => {
    cachedDbPromise = null;
    idbUnavailable = true;
    throw err;
  });
  return cachedDbPromise;
}

export async function idbGet<T>(key: string): Promise<T | null> {
  if (!hasIndexedDb() || idbUnavailable) {
    return (memoryFallback.get(key) as T | undefined) ?? null;
  }
  try {
    const db = await openDb();
    return await withTimeout(
      new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction(STORE_COLLECTIONS, 'readonly');
        const store = tx.objectStore(STORE_COLLECTIONS);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB get error'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB get aborted'));
      }),
      'idbGet',
    );
  } catch {
    return (memoryFallback.get(key) as T | undefined) ?? null;
  }
}

export async function idbSet<T>(key: string, value: T): Promise<void> {
  memoryFallback.set(key, value);
  if (!hasIndexedDb() || idbUnavailable) return;
  try {
    const db = await openDb();
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_COLLECTIONS, 'readwrite');
        const store = tx.objectStore(STORE_COLLECTIONS);
        const req = store.put(value, key);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB set error'));
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB set aborted'));
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB set tx error'));
      }),
      'idbSet',
    );
  } catch {
    // Fallback already updated in memory
  }
}

export async function idbDelete(key: string): Promise<void> {
  memoryFallback.delete(key);
  if (!hasIndexedDb() || idbUnavailable) return;
  try {
    const db = await openDb();
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_COLLECTIONS, 'readwrite');
        const store = tx.objectStore(STORE_COLLECTIONS);
        const req = store.delete(key);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB delete error'));
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete aborted'));
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete tx error'));
      }),
      'idbDelete',
    );
  } catch {
    // Ignore IDB errors
  }
}

export function getPreference(key: string, fallback = ''): string {
  if (typeof window === 'undefined') return fallback;
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function setPreference(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export async function idbClearAll(): Promise<void> {
  memoryFallback.clear();
  if (!hasIndexedDb() || idbUnavailable) return;
  try {
    const db = await openDb();
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_COLLECTIONS, 'readwrite');
        const store = tx.objectStore(STORE_COLLECTIONS);
        const req = store.clear();
        req.onerror = () => reject(req.error ?? new Error('IndexedDB clear error'));
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB clear aborted'));
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear tx error'));
      }),
      'idbClearAll',
    );
  } catch {
    // Ignore IDB clear errors
  }
}

export function clearWacrmLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('wacrm') || k.startsWith('sidebar'))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

