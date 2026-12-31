import test from 'node:test';
import assert from 'node:assert/strict';
import proxy from '../api/proxy.js';
import { BASE_ID, PF, TABLES } from '../src/lib/config.js';

const env = { AIRTABLE_API_KEY: 'test', NODE_ENV: 'production', APP_ORIGIN: 'https://dashboard.example' };
const original = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = original; });

async function assign(counsellorId, { role = 'Editor', active = true } = {}) {
  const writes = [];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes(`/${TABLES.prospects}/`)) { writes.push(JSON.parse(init.body).fields); return new Response('{"fields":{}}', { status: 200 }); }
    if (String(url).includes('/recCounsellor')) return Response.json({ id: 'recCounsellor', fields: { username: 'nada', display_name: 'Nada', is_active: active } });
    if (String(url).includes('/recUser')) return Response.json({ id: 'recUser', fields: { username: 'me', is_active: true, role } });
    return Response.json({ records: [{ id: 'recSession', fields: { user: ['recUser'], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
  };
  const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; }, send(body) { this.body = body; } };
  await proxy({ method: 'PATCH', url: `/api/proxy?__p=${BASE_ID}/${TABLES.prospects}/recStudent`, body: { fields: { [PF.counsellorId]: counsellorId, [PF.counsellor]: 'Forged' } },
    headers: { host: 'dashboard.example', origin: 'https://dashboard.example', cookie: 'jeexpert_session=' + 'ab'.repeat(32) } }, res, env);
  return { code: res.code, writes };
}

test('the server writes the name of the counsellor, and clears it when nobody is chosen', async () => {
  assert.deepEqual(await assign('recCounsellor'), { code: 200, writes: [{ [PF.counsellorId]: 'recCounsellor', [PF.counsellor]: 'Nada' }] });
  assert.deepEqual(await assign(''), { code: 200, writes: [{ [PF.counsellorId]: '', [PF.counsellor]: '' }] });
});
test('an inactive counsellor and a View account are refused', async () => {
  assert.deepEqual(await assign('recCounsellor', { active: false }), { code: 400, writes: [] });
  assert.deepEqual(await assign('recCounsellor', { role: 'View' }), { code: 403, writes: [] });
});
