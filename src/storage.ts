import type { Dataset } from './library';

const DATABASE = 'store-play';
const STORE = 'library';
const LIBRARY_KEY = 'current';

export interface LibrarySnapshot {
  revision: number;
  dataset: Dataset | null;
  followsSeed?: boolean;
}

export class LibraryConflictError extends Error {
  constructor() {
    super('资料已在另一个页面更新，请重新预览。');
    this.name = 'LibraryConflictError';
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transactLibrary<T>(
  mode: 'readonly' | 'readwrite',
  apply: (store: IDBObjectStore, current: LibrarySnapshot | undefined) => T,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const store = transaction.objectStore(STORE);
      const request = store.get(LIBRARY_KEY);
      let result: T;
      let failure: unknown;

      request.onsuccess = () => {
        try {
          result = apply(store, request.result as LibrarySnapshot | undefined);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('浏览器无法保存资料。'));
    });
  } finally {
    database.close();
  }
}

export function readLibrary(): Promise<LibrarySnapshot | undefined> {
  return transactLibrary('readonly', (_store, current) => current);
}

export function initializeLibrary(seed: Dataset): Promise<LibrarySnapshot> {
  return transactLibrary('readwrite', (store, current) => {
    if (current) {
      const followsSeed = current.followsSeed ?? (current.revision === 0 && current.dataset !== null);
      if (!followsSeed || JSON.stringify(current.dataset) === JSON.stringify(seed)) return current;
    }
    const snapshot: LibrarySnapshot = { revision: current ? current.revision + 1 : 0, dataset: seed, followsSeed: true };
    store.put(snapshot, LIBRARY_KEY);
    return snapshot;
  });
}

export function saveLibrary(expectedRevision: number, dataset: Dataset | null): Promise<LibrarySnapshot> {
  return transactLibrary('readwrite', (store, current) => {
    if (current?.revision !== expectedRevision) throw new LibraryConflictError();
    const snapshot: LibrarySnapshot = { revision: expectedRevision + 1, dataset, followsSeed: false };
    store.put(snapshot, LIBRARY_KEY);
    return snapshot;
  });
}
