import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/_lib/facebook-ads.js';
import { FACEBOOK_ADS_FIELDS as F, conversionMissing, facebookLeadFromRecord, qualification, quickChanges } from '../src/lib/facebookAds.js';

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });
const env = { AIRTABLE_API_KEY: 'test', APP_ORIGIN: 'https://dashboard.example', NODE_ENV: 'production' };

async function quick(changes, role = 'Editor') {
  const writes = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url), json = value => ({ ok: true, json: async () => value });
    if (path.includes('tblJ85bJE0loqwNvU')) return json({ records: [{ id: 'recSession', fields: { user: ['recActor'], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
    if (path.endsWith('/recActor')) return json({ id: 'recActor', fields: { username: 'agent', display_name: 'Agent', is_active: true, role } });
    const body = JSON.parse(init.body);
    writes.push({ method: init.method, records: body.records });
    return json({ records: body.records });
  };
  const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.body = value; } };
  await handler({ method: 'POST', url: '/api/facebook-ads', headers: { host: 'dashboard.example', origin: env.APP_ORIGIN, cookie: 'jeexpert_session=' + 'ab'.repeat(32) }, body: { action: 'quick', id: 'recAAAAAAAAAAAAAA', changes } }, res, env);
  return { res, writes };
}

test('the team’s decision wins over the calculation, everywhere', () => {
  assert.equal(qualification({ age: 40, diplomas: [], forcedQualification: 'qualified' }), 'qualified');
  assert.equal(qualification({ age: 20, diplomas: ['Bac'], forcedQualification: 'unqualified' }), 'unqualified');
  assert.equal(qualification({ age: 20, diplomas: ['Bac'], forcedQualification: '' }), 'qualified');
  assert.deepEqual(conversionMissing({ age: 40, status: 'Intéressé', forcedQualification: 'qualified' }, true), []);
  assert.equal(facebookLeadFromRecord({ id: 'r', fields: { [F.forcedQualification]: 'Non qualifié' } }).forcedQualification, 'unqualified');
});

test('a status change writes the status only', async () => {
  const { res, writes } = await quick({ status: 'Hésite', phone: 'ignored' });
  assert.equal(res.code, 200, res.body?.error);
  assert.deepEqual(writes, [{ method: 'PATCH', records: [{ id: 'recAAAAAAAAAAAAAA', fields: { [F.status]: 'Hésite' } }] }]);
  assert.deepEqual((await quick({ status: '' })).writes[0].records[0].fields, { [F.status]: null });
});

test('the qualification form writes age, diplomas and decision; automatic clears the decision', async () => {
  const forced = await quick({ age: '40', diplomas: ['Bac'], forcedQualification: 'qualified' });
  assert.deepEqual(forced.writes[0].records[0].fields, { [F.age]: 40, [F.diplomas]: ['Bac'], [F.forcedQualification]: 'Qualifié' });
  assert.equal(forced.res.body.lead.forcedQualification, 'qualified');
  assert.deepEqual((await quick({ age: '', diplomas: [], forcedQualification: '' })).writes[0].records[0].fields, { [F.age]: null, [F.diplomas]: [], [F.forcedQualification]: null });
});

test('wrong values and read-only users write nothing', async () => {
  for (const wrong of [{}, null, { status: 'Autre' }, { age: 5 }, { age: 'x' }, { diplomas: ['PhD'] }, { forcedQualification: 'toString' }]) {
    assert.ok(quickChanges(wrong)[1]);
    const { res, writes } = await quick(wrong);
    assert.equal(res.code, 400, JSON.stringify(wrong)); assert.equal(writes.length, 0);
  }
  const { res, writes } = await quick({ status: 'Hésite' }, 'View');
  assert.equal(res.code, 403); assert.equal(writes.length, 0);
});
