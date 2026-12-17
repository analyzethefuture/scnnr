import type {
  ActivityLogEntry,
  PrivacyPreferences,
  ProviderRegistryEntry,
  ReceiptRecord,
  RewardRecord,
  SurveyInvitation,
} from '../types/receipt';
import type { EncryptedPayload } from '../services/encryptionService';

const DB_NAME = 'smartreceipt_local_vault';
const DB_VERSION = 1;

export interface StoredImageRecord {
  id: string;
  encrypted: boolean;
  payload: EncryptedPayload | string;
  mimeType: string;
  createdAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('receipts')) {
        db.createObjectStore('receipts', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('images')) {
        db.createObjectStore('images', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('surveys')) {
        db.createObjectStore('surveys', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('rewards')) {
        db.createObjectStore('rewards', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('providers')) {
        db.createObjectStore('providers', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('preferences')) {
        db.createObjectStore('preferences', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('activity_logs')) {
        db.createObjectStore('activity_logs', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error(`IndexedDB error on ${storeName}`));
    tx.oncomplete = () => db.close();
  });
}

export async function idbGetAll<T>(storeName: string): Promise<T[]> {
  try {
    return await withStore<T[]>(storeName, 'readonly', (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function idbPut<T>(storeName: string, value: T): Promise<void> {
  await withStore(storeName, 'readwrite', (s) => s.put(value));
}

export async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  try {
    return await withStore<T | undefined>(storeName, 'readonly', (s) => s.get(key));
  } catch {
    return undefined;
  }
}

export async function idbDelete(storeName: string, key: string): Promise<void> {
  await withStore(storeName, 'readwrite', (s) => s.delete(key));
}

export async function idbClearAll(): Promise<void> {
  const stores = [
    'receipts',
    'images',
    'surveys',
    'rewards',
    'providers',
    'preferences',
    'activity_logs',
  ];
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    for (const s of stores) {
      tx.objectStore(s).clear();
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function cacheVaultSnapshot(data: {
  receipts?: ReceiptRecord[];
  surveys?: SurveyInvitation[];
  rewards?: RewardRecord[];
  providers?: ProviderRegistryEntry[];
  preferences?: PrivacyPreferences;
  logs?: ActivityLogEntry[];
}): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  if (data.receipts) {
    for (const r of data.receipts) await idbPut('receipts', r);
  }
  if (data.surveys) {
    for (const s of data.surveys) await idbPut('surveys', s);
  }
  if (data.rewards) {
    for (const rw of data.rewards) await idbPut('rewards', rw);
  }
  if (data.providers) {
    for (const p of data.providers) await idbPut('providers', p);
  }
  if (data.preferences) {
    await idbPut('preferences', { key: 'privacy', value: data.preferences });
  }
  if (data.logs) {
    for (const l of data.logs.slice(0, 100)) await idbPut('activity_logs', l);
  }
}
