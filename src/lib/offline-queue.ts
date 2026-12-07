import type { QuickCaptureInput } from "@/app/actions/workspace";

export interface OfflineCaptureItem {
  id: string;
  createdAt: number;
  payload: QuickCaptureInput;
}

const DB_NAME = "kanso_offline_db";
const DB_VERSION = 1;
const STORE_NAME = "capture_queue";

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

export async function enqueueOfflineCapture(
  payload: QuickCaptureInput
): Promise<OfflineCaptureItem | null> {
  const db = await openOfflineDb();
  if (!db) return null;

  const item: OfflineCaptureItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    payload,
  };

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve(item);
    tx.onerror = () => resolve(null);
  });
}

export async function listOfflineCaptures(): Promise<OfflineCaptureItem[]> {
  const db = await openOfflineDb();
  if (!db) return [];

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      const items = (request.result as OfflineCaptureItem[]) ?? [];
      items.sort((a, b) => a.createdAt - b.createdAt);
      resolve(items);
    };
    request.onerror = () => resolve([]);
  });
}

export async function removeOfflineCapture(id: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
