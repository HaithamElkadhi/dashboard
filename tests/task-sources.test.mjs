import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/_lib/smart-prospection.js';
import { campaignSources, taskStatus, statusChange, taskName, deal, campaignError, agentTask, isRunning, CAMPAIGNS_TABLE, CAMPAIGN_FIELDS as K } from '../src/lib/smartProspection.js';
import { NO_STATUS, filterLeads } from '../src/lib/crmFilters.js';
import { FACEBOOK_ADS_TABLE, FACEBOOK_ADS_FIELDS as F } from '../src/lib/facebookAds.js';

const AMEL = { id: 'recAmelAAAAAAAAAA', name: 'Amel' }, today = '2026-12-28';
const task = extra => ({ id: 'recTaskAAAAAAAAAA', name: 'Janvier', source: 'FB01, FB02', agents: [AMEL], goalCalls: 5, goalInterested: 0, start: '', end: '', status: 'Active', mode: 'auto', includeRecalls: true, ...extra });
const lead = (id, source, extra) => ({ id, source, status: '', convertedStudentId: '', createdAt: '2026-12-01', history: [], assignedToId: AMEL.id, campaignId: 'recTaskAAAAAAAAAA', ...extra });

test('a task holds the leads put in it, whatever their source', () => {
  const leads = [lead('a', 'FB01'), lead('b', 'FB09'), lead('c', 'FB01', { campaignId: '' })];
  assert.deepEqual(campaignSources(task()), ['FB01', 'FB02']);
  assert.deepEqual(agentTask(task(), AMEL, leads, { booked: new Map(), now: `${today}T10:00`, nowMs: Date.now() }).leads.map(item => item.id).sort(), ['a', 'b']);
});

test('students left in a finished task do not come back in the next one', () => {
  const leads = [lead('mine', 'FB01'), lead('old', 'FB01', { campaignId: 'recFinished' })];
  const view = agentTask(task(), AMEL, leads, { booked: new Map(), now: `${today}T10:00`, nowMs: Date.now() });
  assert.deepEqual([view.leads.map(item => item.id), view.due.length, view.targets.called], [['mine'], 1, 1]);
});

test('two tasks on the same source each keep their own leads', () => {
  const other = task({ id: 'recOther', name: 'Relance', source: 'FB01' });
  const leads = [lead('a', 'FB01'), lead('b', 'FB01', { campaignId: 'recOther' }), lead('free', 'FB01', { campaignId: '', assignedToId: '' })];
  const ids = item => agentTask(item, AMEL, leads, { booked: new Map(), now: today + 'T10:00', nowMs: Date.now() }).leads.map(found => found.id);
  assert.deepEqual([ids(task()), ids(other)], [['a'], ['b']]);
  assert.equal(campaignError(other), '');
});

test('the name of a task is written from its leads, agents and date', () => {
  const leads = [lead('a', 'FB01', { status: 'Intéressé' }), lead('b', 'FB01', { status: 'Intéressé' })], start = '2026-12-30';
  const name = extra => taskName({ leads, agents: [{ name: 'Amel Ben Ali' }], start, ...extra });
  assert.equal(name(), 'FB01 · Intéressés · Amel · 30/12');
  assert.equal(name({ taken: ['FB01 · Intéressés · Amel · 30/12'] }), 'FB01 · Intéressés · Amel · 30/12 (2)');
  assert.equal(name({ leads: [lead('a', 'FACEBOOK'), lead('b', 'FB02')], agents: [AMEL, { name: 'Nada' }, { name: 'Bilel' }] }), 'Facebook + FB02 · Jamais appelés · 3 agents · 30/12');
});

test('leads are dealt in turn, up to each number', () => {
  assert.deepEqual([...deal(['a', 'b', 'c', 'd'], [['u1', 1], ['u2', 3]])], [['a', 'u1'], ['b', 'u2'], ['c', 'u2'], ['d', 'u2']]);
  assert.deepEqual([...deal(['a', 'b'], [['u1', 1]])], [['a', 'u1']]);
});

test('the picker filters like the CRM', () => {
  const leads = [lead('a', 'FB01', { phone: '+216 22 333 444' }), lead('b', 'FB02', { phone: '+21655000111', history: [{ id: 'c1', at: new Date().toISOString() }] })];
  const flags = new Map([['a', { status: '', booked: true }], ['b', { status: 'Intéressé' }]]);
  const ids = filters => filterLeads(leads, filters, flags).map(item => item.id);
  assert.deepEqual([ids({}), ids({ source: 'FB02' }), ids({ status: NO_STATUS }), ids({ status: 'Intéressé' }), ids({ booked: 'no' }), ids({ query: '22333444' }), ids({ activity: 'none' }), ids({ activity: 'today' })],
    [['a', 'b'], ['b'], ['a'], ['b'], ['b'], ['a'], ['a'], ['b']]);
});

test('the CRM numbers follow "Assigné à", with the other filters', () => {
  const leads = [lead('a', 'FB01', { assignedToId: 'u1' }), lead('b', 'FB02', { assignedToId: 'u1' }), lead('c', 'FB01', { assignedToId: 'u2' }), lead('d', 'FB01', { assignedToId: '' })];
  const ids = filters => filterLeads(leads, filters, new Map()).map(item => item.id);
  assert.deepEqual([ids({}).length, ids({ assigned: 'u1' }), ids({ assigned: 'u1', source: 'FB01' }), ids({ assigned: 'none' })], [4, ['a', 'b'], ['a'], ['d']]);
});

test('status shown follows the saved status and the dates', () => {
  assert.equal(taskStatus(task(), today), 'running');
  assert.equal(taskStatus(task({ start: '2026-12-30' }), today), 'planned');
  assert.equal(taskStatus(task({ status: 'En pause' }), today), 'planned');
  assert.equal(taskStatus(task({ end: '2026-12-27' }), today), 'done');
  assert.equal(taskStatus(task({ status: 'Terminée' }), today), 'done');
});

test('a chosen status is the one shown afterwards, whatever the dates', () => {
  for (const before of [task(), task({ start: '2026-12-30', end: '2027-01-10' }), task({ start: '2026-12-01', end: '2026-12-20' }), task({ status: 'Terminée' }), task({ status: 'En pause' })])
    for (const status of ['planned', 'running', 'done']) {
      const after = { ...before, ...statusChange(before, status, today) };
      assert.equal(taskStatus(after, today), status);
      assert.equal(isRunning(after, today), status === 'running');
    }
  assert.deepEqual(statusChange(task({ start: '2026-12-01', end: '2027-01-10' }), 'running', today), { status: 'Active', start: '2026-12-01', end: '2027-01-10' });
});

test('the API needs no source and accepts leads of any source', async () => {
  const originalFetch = globalThis.fetch, writes = [];
  const leads = ['FB01', 'FB02', 'FB09'].map((source, index) => ({ id: `recL${index}AAAAAAAAAAAA`, fields: { [F.phone]: `+2162233344${index}`, [F.source]: source } }));
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url), ok = data => ({ ok: true, json: async () => data });
    if (path.includes('tblJ85bJE0loqwNvU')) return ok({ records: [{ id: 'recSession', fields: { user: ['recActor'], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
    if (path.endsWith('/recActor')) return ok({ id: 'recActor', fields: { username: 'boss', display_name: 'Boss', is_active: true, role: 'Admin' } });
    if (init.method && init.method !== 'GET') { const body = JSON.parse(init.body); writes.push(body); return ok({ records: body.records.map(record => ({ id: 'recTaskAAAAAAAAAA', ...record })) }); }
    if (path.includes(CAMPAIGNS_TABLE)) return ok({ records: [{ id: 'recTaskAAAAAAAAAA', fields: { [K.name]: 'Janvier', [K.source]: 'FB01, FB02', [K.agents]: JSON.stringify([AMEL]), [K.status]: 'En pause' } }] });
    return ok({ records: path.includes(FACEBOOK_ADS_TABLE) ? leads : [] });
  };
  const call = async body => { const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.body = data; } };
    await handler({ method: 'POST', url: '/api/smart-prospection', headers: { host: 'dashboard.example', origin: 'https://dashboard.example', cookie: 'jeexpert_session=' + 'ab'.repeat(32) }, body }, res, { AIRTABLE_API_KEY: 'test', APP_ORIGIN: 'https://dashboard.example', NODE_ENV: 'production' }); return res; };
  try {
    const created = await call({ action: 'create', campaign: { ...task(), source: 'fb01, FB03 ,FB01' } });
    assert.equal(created.code, 200, created.body?.error);
    assert.equal(writes[0].records[0].fields[K.source], 'FB01, FB03');
    assert.equal((await call({ action: 'create', campaign: { ...task(), source: '' } })).code, 200);
    const attach = ids => call({ action: 'attach', id: 'recTaskAAAAAAAAAA', groups: [{ agentId: AMEL.id, leadIds: ids }] });
    assert.equal((await attach([leads[0].id, leads[1].id])).body.assigned, 2);
    assert.equal((await attach([leads[2].id])).body.assigned, 1);
  } finally { globalThis.fetch = originalFetch; }
});
