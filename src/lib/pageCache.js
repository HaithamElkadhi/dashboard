// What a page showed last, to show it again at once after a refresh (F5) while the current data loads.
// It holds personal data, so it stays in this browser tab only (sessionStorage), is erased at logout
// (see AuthContext), and belongs to one user with one role.
export const CACHE_PREFIX = 'jeexpert:';
const MAX_AGE_MS = 12 * 3600e3;
const VERSION = 1; // change it when the shape of the cached data changes

const session = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };

export function pageCache(page, user, storage = session()) {
  const key = name => `${CACHE_PREFIX}${page}:${user?.id}:${user?.role || ''}:${name}`;
  return {
    /** { at, data }, or null when there is nothing recent. */
    read(name, now = Date.now()) {
      if (!storage || !user?.id) return null;
      try {
        const saved = JSON.parse(storage.getItem(key(name)));
        return saved?.v === VERSION && Array.isArray(saved.data) && now - saved.at < MAX_AGE_MS && saved.at <= now ? { at: saved.at, data: saved.data } : null;
      } catch { return null; }
    },
    /** `at`: when the data came from the server. Never throws: without room, the page just loads as before. */
    write(name, data, at) {
      if (!storage || !user?.id) return;
      try { storage.setItem(key(name), JSON.stringify({ v: VERSION, at, data })); }
      catch { try { storage.removeItem(key(name)); } catch { /* Storage is disabled. */ } }
    },
  };
}

/** Erases every cached page and preference of the previous user. */
export function clearBrowserData(stores) {
  for (const store of stores) {
    try { for (const key of Object.keys(store())) if (key.startsWith(CACHE_PREFIX)) store().removeItem(key); } catch { /* Browser storage may be disabled. */ }
  }
}
