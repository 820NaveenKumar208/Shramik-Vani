import type { LedgerEntry } from './types';

const DB_NAME = 'shramik-vani-ledger';
const STORE_NAME = 'entries';
const DB_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('Is device par local storage nahi chal raha.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by-day', 'dayKey', { unique: false });
        store.createIndex('by-created-at', 'createdAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Ledger khul nahi paya.'));
  });
}

export async function listEntries(): Promise<LedgerEntry[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as LedgerEntry[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    request.onerror = () => reject(request.error ?? new Error('Ledger padh nahi paya.'));
    request.transaction?.addEventListener('complete', () => db.close(), { once: true });
  });
}

export async function saveEntry(entry: LedgerEntry): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(entry);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error('Entry save nahi hui.')); };
    transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('Entry save nahi hui.')); };
  });
}

export async function saveEntries(entries: LedgerEntry[]): Promise<void> {
  if (!entries.length) return;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    for (const entry of entries) store.put(entry);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error('Sync status save nahi hua.')); };
    transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('Sync status save nahi hua.')); };
  });
}
