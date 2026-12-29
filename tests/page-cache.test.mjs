import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageCache, clearBrowserData } from '../src/lib/pageCache.js';

function fakeStorage(limit = Infinity) {
  const store = {};
  const api = { getItem: key => store[key] ?? null, setItem: (key, value) => { if (value.length > limit) throw new Error('QuotaExceededError'); store[key] = value; }, removeItem: key => { delete store[key]; } };
  for (const name of Object.keys(api)) Object.defineProperty(store, name, { value: api[name], enumerable: false });
  return store;
}
const admin = { id: 'recA', role: 'Admin' }, leads = [{ id: 'l1' }];

test('what was shown comes back, for the same person and role only', () => {
  const storage = fakeStorage(), now = Date.now();
  pageCache('crm', admin, storage).write('leads', leads, now);
  assert.deepEqual(pageCache('crm', admin, storage).read('leads', now), { at: now, data: leads });
  assert.equal(pageCache('crm', { id: 'recB', role: 'Admin' }, storage).read('leads', now), null);
  assert.equal(pageCache('crm', { id: 'recA', role: 'Commercial' }, storage).read('leads', now), null);
  assert.equal(pageCache('crm', null, storage).read('leads', now), null);
});

test('old or damaged data is ignored', () => {
  const storage = fakeStorage(), cache = pageCache('crm', admin, storage), now = Date.now();
  cache.write('leads', leads, now - 13 * 3600e3);
  assert.equal(cache.read('leads', now), null);
  cache.write('leads', leads, now);
  storage.setItem(Object.keys(storage)[0], '{oops');
  assert.equal(cache.read('leads', now), null);
});

test('no room or no storage: nothing breaks, and an older copy does not stay', () => {
  const storage = fakeStorage(80), cache = pageCache('crm', admin, storage), now = Date.now();
  cache.write('leads', leads, now);
  assert.ok(cache.read('leads', now));
  cache.write('leads', Array.from({ length: 50 }, () => leads[0]), now);
  assert.equal(cache.read('leads', now), null);
  pageCache('crm', admin, null).write('leads', leads, now);
  assert.equal(pageCache('crm', admin, null).read('leads', now), null);
});

test('logging out erases the cache, and it never goes to the lasting storage', () => {
  const storage = fakeStorage();
  pageCache('crm', admin, storage).write('leads', leads, Date.now());
  storage.setItem('other', 'kept');
  clearBrowserData([() => { throw new Error('disabled'); }, () => storage]);
  assert.deepEqual(Object.keys(storage), ['other']);
  assert.match(readFileSync(new URL('../src/contexts/AuthContext.jsx', import.meta.url), 'utf8'), /clearBrowserData\(\[\(\) => localStorage, \(\) => sessionStorage\]\)/);
  assert.doesNotMatch(readFileSync(new URL('../src/lib/pageCache.js', import.meta.url), 'utf8'), /localStorage/);
});
