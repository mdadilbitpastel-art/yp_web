// The few IndexedDB calls contactDraft.ts makes, in memory (jsdom has none).
export function createFakeIndexedDB() {
  const data = new Map<string, unknown>();
  const later = (run: () => void) => void setTimeout(run, 0);
  const request = (result?: unknown) => {
    const req = { result, onsuccess: () => {}, onerror: () => {} };
    later(() => req.onsuccess());
    return req;
  };
  const db = {
    objectStoreNames: { contains: () => true },
    close: () => {},
    transaction: () => {
      const tx = {
        oncomplete: () => {},
        objectStore: () => ({
          put: (value: unknown, key: string) => void data.set(key, value),
          get: (key: string) => request(data.get(key)),
          delete: (key: string) => void data.delete(key),
        }),
      };
      later(() => tx.oncomplete());
      return tx;
    },
  };
  return { data, open: () => request(db) };
}
