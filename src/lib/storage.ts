import { createInitialState, sanitizeState } from "./state";
import { STORAGE_KEY, type AppState } from "./types";

const DB_NAME = "shuati-atlas";
const STORE = "kv";
const IDB_KEY = "state:v1";

function canUseLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readLocal(): AppState | null {
  if (!canUseLocalStorage()) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return sanitizeState(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function writeLocal(state: AppState) {
  if (!canUseLocalStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota or private mode. IndexedDB may still hold the copy.
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

async function readIdb(): Promise<AppState | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(IDB_KEY);
    request.onsuccess = () => resolve(sanitizeState(request.result));
    request.onerror = () => resolve(null);
  });
}

async function writeIdb(state: AppState): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(state, IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}

/** Prefer the snapshot that includes the later edit. Equal revisions keep IndexedDB. */
export function chooseSnapshot(fromIdb: AppState | null, fromLocal: AppState | null): AppState | null {
  if (fromIdb && fromLocal) return fromLocal.revision > fromIdb.revision ? fromLocal : fromIdb;
  return fromIdb ?? fromLocal;
}

export async function loadState(): Promise<AppState> {
  const chosen = chooseSnapshot(await readIdb(), readLocal());
  return chosen ?? createInitialState();
}

let chain: Promise<void> = Promise.resolve();

export function saveState(state: AppState) {
  writeLocal(state);
  chain = chain.then(() => writeIdb(state)).catch(() => undefined);
}

export function flushState(): Promise<void> {
  return chain;
}
