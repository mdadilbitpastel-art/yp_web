// src/lib/contactDraft.ts
//
// Persistence for the Contact Us form (src/components/contactUs/ContactUs.tsx).
//
// Unlike the onboarding/AI drafts (text-only, sessionStorage/localStorage), the
// contact form also carries MEDIA files. Files can't live in localStorage, so
// this draft uses IndexedDB — a native browser API (no package, no setup) that
// can store File/Blob objects directly.
//
// Rule (web): the draft survives in-app navigation, reload and tab close/reopen,
// and is cleared on submit, on logout, and after a 24h SLIDING TTL (the window
// refreshes on every save, so it only expires after 24h of no edits).
//
// Everything here is browser-only and defensively wrapped: private mode, quota
// errors or a missing IndexedDB must never block the form.

const DB_NAME = "yp:contact:draft";
const STORE = "draft";
const FIELDS_KEY = "fields";
const FILES_KEY = "files";

/** 24h sliding freshness window. */
export const CONTACT_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

export interface ContactDraftFields {
  firstName: string;
  lastName: string;
  email: string;
  contactNumber: string;
  message: string;
}

export interface LoadedContactDraft {
  fields: ContactDraftFields | null;
  files: File[];
}

type StoredRecord<T> = { data: T; savedAt: number };

function isAvailable(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (!isAvailable()) return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function put<T>(key: string, record: StoredRecord<T>): Promise<void> {
  return new Promise((resolve) => {
    openDB().then((db) => {
      if (!db) return resolve();
      try {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(record, key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => {
          db.close();
          resolve();
        };
      } catch {
        resolve();
      }
    });
  });
}

function get<T>(key: string): Promise<StoredRecord<T> | null> {
  return new Promise((resolve) => {
    openDB().then((db) => {
      if (!db) return resolve(null);
      try {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as StoredRecord<T>) || null);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        resolve(null);
      }
    });
  });
}

/** Persist the text fields (cheap — written on edit, debounced by the caller). */
export async function saveContactDraftFields(
  fields: ContactDraftFields,
): Promise<void> {
  await put(FIELDS_KEY, { data: fields, savedAt: Date.now() });
}

/** Persist the media files (only written when the attachment set changes). */
export async function saveContactDraftFiles(files: File[]): Promise<void> {
  await put(FILES_KEY, { data: files, savedAt: Date.now() });
}

/**
 * Read the draft, applying the 24h sliding TTL against the most recent save of
 * either part. Expired or empty → cleared and null-ish. Never throws.
 */
export async function loadContactDraft(): Promise<LoadedContactDraft | null> {
  if (!isAvailable()) return null;
  const [fieldsRec, filesRec] = await Promise.all([
    get<ContactDraftFields>(FIELDS_KEY),
    get<File[]>(FILES_KEY),
  ]);
  if (!fieldsRec && !filesRec) return null;

  const newestSavedAt = Math.max(
    fieldsRec?.savedAt ?? 0,
    filesRec?.savedAt ?? 0,
  );
  if (Date.now() - newestSavedAt > CONTACT_DRAFT_TTL_MS) {
    await clearContactDraft();
    return null;
  }

  const files = Array.isArray(filesRec?.data)
    ? filesRec!.data.filter((f): f is File => f instanceof File)
    : [];

  return { fields: fieldsRec?.data ?? null, files };
}

/** Drop the whole draft. Called on submit success and on logout. */
export async function clearContactDraft(): Promise<void> {
  const db = await openDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      store.delete(FIELDS_KEY);
      store.delete(FILES_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } finally {
    db.close();
  }
}
