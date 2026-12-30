export interface RecentMediaEntry {
  id: string;
  name: string;
  type: string;
  blob: Blob;
  savedAt: number;
}

const DB_NAME = "folio-recent-media-db";
const STORE_NAME = "media";
const DB_VERSION = 1;
const MAX_ITEMS = 20;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadRecentMedia(): Promise<RecentMediaEntry[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (Array.isArray(req.result) ? req.result : []) as RecentMediaEntry[];
        list.sort((a, b) => b.savedAt - a.savedAt);
        resolve(list.slice(0, MAX_ITEMS));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveRecentMedia(files: File[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const eligible = files.filter(
    (f) => f.type.startsWith("image/") && f.size > 0 && f.size <= MAX_FILE_BYTES
  );
  if (eligible.length === 0) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const now = Date.now();
      eligible.forEach((f, idx) => {
        const id = `${f.name}-${f.size}-${f.lastModified}`;
        const entry: RecentMediaEntry = {
          id,
          name: f.name,
          type: f.type,
          blob: f,
          savedAt: now + idx,
        };
        store.put(entry);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  // Trim oldest entries beyond MAX_ITEMS
  const all = await loadRecentMedia();
  if (all.length > MAX_ITEMS) {
    const toRemove = all.slice(MAX_ITEMS);
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        toRemove.forEach((item) => store.delete(item.id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export function recentEntryToFile(entry: RecentMediaEntry): File {
  return new File([entry.blob], entry.name || `photo-${entry.savedAt}.jpg`, {
    type: entry.type || "image/jpeg",
    lastModified: entry.savedAt,
  });
}
