import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/_lib/smart-prospection.js';
import crmHandler from '../api/_lib/facebook-ads.js';
import { CAMPAIGNS_TABLE, CAMPAIGN_FIELDS as K } from '../src/lib/smartProspection.js';
import { FACEBOOK_ADS_TABLE, FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALLS_TABLE, FACEBOOK_CALL_FIELDS as C } from '../src/lib/facebookAds.js';

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });
const env = { AIRTABLE_API_KEY: 'test', APP_ORIGIN: 'https://dashboard.example', NODE_ENV: 'production' };
const response = () => ({ code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } });
const request = (body, method = 'POST') => ({ method, url: '/api/smart-prospection', headers: { host: 'dashboard.example', origin: env.APP_ORIGIN, cookie: 'jeexpert_session=' + 'ab'.repeat(32) }, body });

const AMEL = { id: 'recAmelAAAAAAAAAA', name: 'Amel' };
const BILEL = { id: 'recBilelAAAAAAAAA', name: 'Bilel' };
const CHAIMA = { id: 'recChaimaAAAAAAAA', name: 'Chaima' }; // account closed
const campaignRecord = (id, extra = {}) => ({ id, fields: { [K.name]: 'FB01', [K.source]: 'FB01', [K.agents]: JSON.stringify([AMEL, BILEL]), [K.goalCalls]: 40, [K.status]: 'Active', ...extra } });
const leadRecord = (id, extra = {}) => ({ id, fields: { [F.phone]: '+21622333444', [F.source]: 'FB01', ...extra } });

function mock({ role = 'Admin', campaigns = [], leads = [], calls = [] } = {}) {
  const writes = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url);
    if (path.includes('tblJ85bJE0loqwNvU')) return { ok: true, json: async () => ({ records: [{ id: 'recSession', fields: { user: ['recActor'], expires_at: new Date(Date.now() + 60000).toISOString() } }] }) };
    if (path.endsWith('/recActor')) return { ok: true, json: async () => ({ id: 'recActor', fields: { username: 'boss', display_name: 'Boss', is_active: true, role } }) };
    const person = [AMEL, BILEL, CHAIMA].find(item => path.endsWith(`/${item.id}`));
    if (person) return { ok: true, json: async () => ({ id: person.id, fields: { username: person.name.toLowerCase(), display_name: person.name, is_active: person !== CHAIMA } }) };
    const body = init.body ? JSON.parse(init.body) : undefined;
    if (init.method === 'DELETE') {
      writes.push({ path, method: 'DELETE' });
      return { ok: true, json: async () => ({ deleted: true, id: path.split('/').pop() }) };
    }
    if (init.method && init.method !== 'GET') {
      writes.push({ path, method: init.method, body });
      return { ok: true, json: async () => ({ records: body.records.map((record, index) => ({ id: record.id || `recNew${index}AAAAAAAA`, fields: record.fields })) }) };
    }
    if (path.includes(CAMPAIGNS_TABLE)) return { ok: true, json: async () => ({ records: campaigns }) };
    if (path.includes(FACEBOOK_CALLS_TABLE)) return { ok: true, json: async () => ({ records: calls }) };
    const single = path.match(new RegExp(`${FACEBOOK_ADS_TABLE}/(rec[A-Za-z0-9]+)`));
    if (single) return { ok: true, json: async () => leads.find(record => record.id === single[1]) };
    if (path.includes(FACEBOOK_ADS_TABLE)) return { ok: true, json: async () => ({ records: leads }) };
    return { ok: false, status: 404 };
  };
  return writes;
}
const leadPatches = writes => writes.filter(write => write.path.includes(FACEBOOK_ADS_TABLE)).flatMap(write => write.body.records);
const newCampaign = { name: 'FB01 – Janvier', source: 'FB01', agents: [AMEL, BILEL], goalCalls: 40, goalInterested: 5, status: 'Active' };

test('any signed-in user can read campaigns', async () => {
  mock({ role: 'Editor', campaigns: [campaignRecord('recCampAAAAAAAAAA')] });
  const res = response(); await handler(request(null, 'GET'), res, env);
  assert.equal(res.code, 200);
  assert.equal(res.body.campaigns[0].agents.length, 2);
});

test('non-admin cannot write campaigns', async () => {
  const writes = mock({ role: 'Editor' });
  const res = response(); await handler(request({ action: 'create', campaign: newCampaign }), res, env);
  assert.equal(res.code, 403); assert.equal(writes.length, 0);
});

test('unknown action is rejected', async () => {
  mock();
  const res = response(); await handler(request({ action: 'explode' }), res, env);
  assert.equal(res.code, 400);
});

test('a second active campaign on the same source is refused', async () => {
  const writes = mock({ campaigns: [campaignRecord('recCampAAAAAAAAAA')] });
  const res = response(); await handler(request({ action: 'create', campaign: newCampaign }), res, env);
  assert.equal(res.code, 400); assert.match(res.body.error, /déjà utilisée/); assert.equal(writes.length, 0);
});

test('creating a campaign assigns no lead by itself and keeps agent goals', async () => {
  const writes = mock({ leads: [leadRecord('recL1AAAAAAAAAAAA'), leadRecord('recL2AAAAAAAAAAAA')] });
  const agents = [{ ...AMEL, goalCalls: 60, goalInterested: 8, goalBooked: 2 }, BILEL];
  const res = response(); await handler(request({ action: 'create', campaign: { ...newCampaign, agents } }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.equal(res.body.assigned, 0);
  assert.equal(leadPatches(writes).length, 0);
  const saved = writes.find(write => write.path.includes(CAMPAIGNS_TABLE)).body.records[0].fields;
  assert.deepEqual(JSON.parse(saved[K.agents]), agents);
  assert.equal(saved[K.mode], 'Manuelle');
  assert.equal(saved[K.noRecalls], false);
});

test('removing an agent puts their open leads back in waiting', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const leads = [
    leadRecord('recL1AAAAAAAAAAAA', { [F.campaignId]: camp, [F.assignedToId]: AMEL.id, [F.assignedTo]: 'Amel' }),
    leadRecord('recL2AAAAAAAAAAAA', { [F.campaignId]: camp, [F.assignedToId]: BILEL.id, [F.assignedTo]: 'Bilel' }),
  ];
  const writes = mock({ campaigns: [campaignRecord(camp)], leads });
  const res = response(); await handler(request({ action: 'update', id: camp, campaign: { ...newCampaign, agents: [AMEL] } }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.deepEqual(leadPatches(writes).map(record => [record.id, record.fields[F.assignedToId], record.fields[F.campaignId]]), [['recL2AAAAAAAAAAAA', null, camp]]);
});

test('reassign moves only never-called leads when asked', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const mine = { [F.campaignId]: camp, [F.assignedToId]: AMEL.id, [F.assignedTo]: 'Amel' };
  const leads = [leadRecord('recNewAAAAAAAAAAA', mine), leadRecord('recCalledAAAAAAAA', mine)];
  const calls = [{ id: 'recCallAAAAAAAAAA', fields: { [C.leadId]: 'recCalledAAAAAAAA', [C.reachable]: 'Joignable', [C.detail]: 'Disponible pour parler', [C.calledAt]: '2026-12-20T10:00:00.000Z' } }];
  const writes = mock({ campaigns: [campaignRecord(camp)], leads, calls });
  const res = response(); await handler(request({ action: 'reassign', id: camp, fromAgentId: AMEL.id, onlyNew: true }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.equal(res.body.moved, 1);
  assert.deepEqual(leadPatches(writes).map(record => [record.id, record.fields[F.assignedToId]]), [['recNewAAAAAAAAAAA', BILEL.id]]);
});

test('reassign with no other agent is refused', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const writes = mock({ campaigns: [campaignRecord(camp, { [K.agents]: JSON.stringify([AMEL]) })], leads: [leadRecord('recL1AAAAAAAAAAAA', { [F.campaignId]: camp, [F.assignedToId]: AMEL.id })] });
  const res = response(); await handler(request({ action: 'reassign', id: camp, fromAgentId: AMEL.id }), res, env);
  assert.equal(res.code, 400); assert.match(res.body.error, /Aucun agent/); assert.equal(writes.length, 0);
});

const crmRequest = body => ({ ...request(body), url: '/api/facebook-ads' });

test('a new lead never joins a running task by itself: typed in, imported, or moved to its source', async () => {
  const campaigns = [campaignRecord('recCampAAAAAAAAAA', { [K.mode]: 'Automatique' })];
  const saved = async (body, leads = []) => {
    const writes = mock({ role: 'Editor', campaigns, leads });
    const res = response(); await crmHandler(crmRequest(body), res, env);
    assert.equal(res.code, 200, res.body?.error);
    return writes.find(write => write.path.includes(FACEBOOK_ADS_TABLE)).body.records[0].fields;
  };
  const lead = { phone: '+216 22 333 444', firstName: 'Lobna', lastName: 'B', source: 'FB01' };
  for (const fields of [await saved({ action: 'create', lead }), await saved({ action: 'import', source: 'FB01', rows: [lead] }),
    await saved({ action: 'update', id: 'recL1AAAAAAAAAAAA', lead }, [leadRecord('recL1AAAAAAAAAAAA', { [F.source]: 'LOST2026' })])]) {
    assert.equal(fields[F.assignedToId] ?? null, null);
    assert.equal(fields[F.campaignId] ?? null, null);
  }
});

test('a recorded call keeps the caller id and the lead campaign', async () => {
  const writes = mock({ role: 'Editor', leads: [leadRecord('recL1AAAAAAAAAAAA', { [F.campaignId]: 'recCampAAAAAAAAAA', [F.assignedToId]: AMEL.id })] });
  const res = response(); await crmHandler(crmRequest({ action: 'contact', id: 'recL1AAAAAAAAAAAA', reachable: 'Injoignable', detail: 'Sonne' }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  const saved = writes.find(write => write.path.includes(FACEBOOK_CALLS_TABLE)).body.records[0].fields;
  assert.equal(saved[C.calledById], 'recActor');
  assert.equal(saved[C.campaignId], 'recCampAAAAAAAAAA');
});

test('moving a lead to a source without campaign clears its assignment', async () => {
  const leads = [leadRecord('recL1AAAAAAAAAAAA', { [F.source]: 'FB01', [F.campaignId]: 'recCampAAAAAAAAAA', [F.assignedToId]: AMEL.id })];
  const writes = mock({ role: 'Editor', campaigns: [campaignRecord('recCampAAAAAAAAAA')], leads });
  const res = response(); await crmHandler(crmRequest({ action: 'update', id: 'recL1AAAAAAAAAAAA', lead: { phone: '+21622333444', source: 'LOST2026' } }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  const patched = writes.find(write => write.method === 'PATCH' && write.path.includes(FACEBOOK_ADS_TABLE)).body.records[0].fields;
  assert.equal(patched[F.assignedToId], null);
  assert.equal(patched[F.campaignId], null);
});

test('a manual campaign assigns nothing on save and stores its options', async () => {
  const writes = mock({ leads: [leadRecord('recL1AAAAAAAAAAAA')] });
  const res = response(); await handler(request({ action: 'create', campaign: { ...newCampaign, mode: 'manual', includeRecalls: false } }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.equal(res.body.assigned, 0);
  assert.equal(leadPatches(writes).length, 0);
  const saved = writes.find(write => write.path.includes(CAMPAIGNS_TABLE)).body.records[0].fields;
  assert.equal(saved[K.mode], 'Manuelle');
  assert.equal(saved[K.noRecalls], true);
});

test('removing an agent from a manual campaign unassigns their open leads', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const leads = [leadRecord('recL1AAAAAAAAAAAA', { [F.campaignId]: camp, [F.assignedToId]: BILEL.id, [F.assignedTo]: 'Bilel' })];
  const writes = mock({ campaigns: [campaignRecord(camp, { [K.mode]: 'Manuelle' })], leads });
  const res = response(); await handler(request({ action: 'update', id: camp, campaign: { ...newCampaign, mode: 'manual', agents: [AMEL] } }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.deepEqual(leadPatches(writes).map(record => [record.id, record.fields[F.assignedToId], record.fields[F.campaignId]]), [['recL1AAAAAAAAAAAA', null, camp]]);
});

test('admin assigns chosen leads to an agent of the running campaign', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const writes = mock({ campaigns: [campaignRecord(camp, { [K.mode]: 'Manuelle' })], leads: [leadRecord('recL1AAAAAAAAAAAA'), leadRecord('recL2AAAAAAAAAAAA')] });
  const res = response(); await handler(request({ action: 'assign', leadIds: ['recL1AAAAAAAAAAAA', 'recL2AAAAAAAAAAAA'], agentId: BILEL.id }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.equal(res.body.assigned, 2);
  assert.ok(leadPatches(writes).every(record => record.fields[F.assignedToId] === BILEL.id && record.fields[F.assignedTo] === 'Bilel' && record.fields[F.campaignId] === camp));
});

test('assigning to someone outside the campaign is refused', async () => {
  const writes = mock({ campaigns: [campaignRecord('recCampAAAAAAAAAA', { [K.agents]: JSON.stringify([AMEL]) })], leads: [leadRecord('recL1AAAAAAAAAAAA')] });
  const res = response(); await handler(request({ action: 'assign', leadIds: ['recL1AAAAAAAAAAAA'], agentId: BILEL.id }), res, env);
  assert.equal(res.code, 400); assert.equal(writes.length, 0);
});

test('unassigning clears the agent and campaign', async () => {
  const writes = mock({ leads: [leadRecord('recL1AAAAAAAAAAAA', { [F.assignedToId]: AMEL.id, [F.campaignId]: 'recCampAAAAAAAAAA' })] });
  const res = response(); await handler(request({ action: 'assign', leadIds: ['recL1AAAAAAAAAAAA'], agentId: null }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  const [patch] = leadPatches(writes);
  assert.equal(patch.fields[F.assignedToId], null); assert.equal(patch.fields[F.campaignId], null);
});

test('non-admin cannot assign', async () => {
  const writes = mock({ role: 'Editor', leads: [leadRecord('recL1AAAAAAAAAAAA')] });
  const res = response(); await handler(request({ action: 'assign', leadIds: ['recL1AAAAAAAAAAAA'], agentId: null }), res, env);
  assert.equal(res.code, 403); assert.equal(writes.length, 0);
});

test('deleting a campaign unassigns its leads then removes it', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const leads = [
    leadRecord('recL1AAAAAAAAAAAA', { [F.campaignId]: camp, [F.assignedToId]: AMEL.id }),
    leadRecord('recL2AAAAAAAAAAAA', { [F.campaignId]: camp, [F.assignedToId]: BILEL.id, [F.status]: 'Non intéressé' }),
    leadRecord('recL3AAAAAAAAAAAA', { [F.campaignId]: 'recOtherAAAAAAAAA', [F.assignedToId]: AMEL.id }),
  ];
  const writes = mock({ campaigns: [campaignRecord(camp)], leads });
  const res = response(); await handler(request({ action: 'delete', id: camp }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.equal(res.body.unassigned, 2);
  assert.deepEqual(leadPatches(writes).map(record => record.id).sort(), ['recL1AAAAAAAAAAAA', 'recL2AAAAAAAAAAAA']);
  assert.ok(leadPatches(writes).every(record => record.fields[F.assignedToId] === null && record.fields[F.campaignId] === null));
  const deletion = writes.at(-1);
  assert.equal(deletion.method, 'DELETE');
  assert.ok(deletion.path.endsWith(`${CAMPAIGNS_TABLE}/${camp}`));
});

test('non-admin cannot delete a campaign', async () => {
  const writes = mock({ role: 'Editor', campaigns: [campaignRecord('recCampAAAAAAAAAA')] });
  const res = response(); await handler(request({ action: 'delete', id: 'recCampAAAAAAAAAA' }), res, env);
  assert.equal(res.code, 403); assert.equal(writes.length, 0);
});

test('spreading chosen leads evenly between the campaign agents', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const leads = [
    leadRecord('recOwnedAAAAAAAAA', { [F.campaignId]: camp, [F.assignedToId]: AMEL.id }),
    leadRecord('recL1AAAAAAAAAAAA'), leadRecord('recL2AAAAAAAAAAAA'), leadRecord('recL3AAAAAAAAAAAA'),
  ];
  const writes = mock({ campaigns: [campaignRecord(camp, { [K.mode]: 'Manuelle' })], leads });
  const res = response(); await handler(request({ action: 'assign', leadIds: ['recL1AAAAAAAAAAAA', 'recL2AAAAAAAAAAAA', 'recL3AAAAAAAAAAAA'], agentId: '*' }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.equal(res.body.assigned, 3);
  const counts = leadPatches(writes).reduce((map, record) => map.set(record.fields[F.assignedToId], (map.get(record.fields[F.assignedToId]) || 0) + 1), new Map());
  assert.equal(counts.get(BILEL.id), 2); assert.equal(counts.get(AMEL.id), 1);
});

test('attach puts chosen leads in the campaign, with an agent or waiting', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const leads = [leadRecord('recL1AAAAAAAAAAAA'), leadRecord('recL2AAAAAAAAAAAA'), leadRecord('recL3AAAAAAAAAAAA')];
  const writes = mock({ campaigns: [campaignRecord(camp)], leads });
  const groups = [{ agentId: AMEL.id, leadIds: ['recL1AAAAAAAAAAAA', 'recL2AAAAAAAAAAAA'] }, { agentId: null, leadIds: ['recL3AAAAAAAAAAAA'] }];
  const res = response(); await handler(request({ action: 'attach', id: camp, groups }), res, env);
  assert.equal(res.code, 200, res.body?.error);
  assert.deepEqual(res.body, { attached: 3, assigned: 2 });
  assert.deepEqual(leadPatches(writes).map(record => [record.id, record.fields[F.assignedToId], record.fields[F.assignedTo], record.fields[F.campaignId]]), [
    ['recL1AAAAAAAAAAAA', AMEL.id, 'Amel', camp], ['recL2AAAAAAAAAAAA', AMEL.id, 'Amel', camp], ['recL3AAAAAAAAAAAA', null, null, camp],
  ]);
});

test('attach refuses another source or an agent outside the campaign', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const leads = [leadRecord('recL1AAAAAAAAAAAA'), leadRecord('recFb2AAAAAAAAAAA', { [F.source]: 'FB02' })];
  let writes = mock({ campaigns: [campaignRecord(camp)], leads });
  let res = response(); await handler(request({ action: 'attach', id: camp, groups: [{ agentId: null, leadIds: ['recFb2AAAAAAAAAAA'] }] }), res, env);
  assert.equal(res.code, 400); assert.match(res.body.error, /source/); assert.equal(writes.length, 0);
  writes = mock({ campaigns: [campaignRecord(camp)], leads });
  res = response(); await handler(request({ action: 'attach', id: camp, groups: [{ agentId: 'recStrangerAAAAAA', leadIds: ['recL1AAAAAAAAAAAA'] }] }), res, env);
  assert.equal(res.code, 400); assert.match(res.body.error, /agent/); assert.equal(writes.length, 0);
});

test('a recorded call keeps the channel it was made from', async () => {
  for (const [channel, expected] of [['WhatsApp', 'WhatsApp'], ['Téléphone', 'Téléphone'], ['Pigeon', undefined]]) {
    const writes = mock({ role: 'Editor', leads: [leadRecord('recL1AAAAAAAAAAAA')] });
    const res = response(); await crmHandler(crmRequest({ action: 'contact', id: 'recL1AAAAAAAAAAAA', reachable: 'Injoignable', detail: 'Sonne', channel }), res, env);
    assert.equal(res.code, 200, res.body?.error);
    assert.equal(writes.find(write => write.path.includes(FACEBOOK_CALLS_TABLE)).body.records[0].fields[C.channel], expected);
  }
});

test('CRM sources are listed by converted student only', async () => {
  const writes = mock({ role: 'Editor', leads: [
    leadRecord('recL1AAAAAAAAAAAA', { [F.source]: 'TT02', [F.convertedStudentId]: 'recStudentA' }),
    leadRecord('recL2AAAAAAAAAAAA', { [F.source]: undefined, [F.convertedStudentId]: 'recStudentB' }),
    leadRecord('recL3AAAAAAAAAAAA'),
  ] });
  const res = response(); await crmHandler({ ...request(null, 'GET'), url: '/api/facebook-ads?sources' }, res, env);
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { sources: { recStudentA: 'TT02', recStudentB: 'FB01' } });
  assert.equal(writes.length, 0);
});

test('giving a lead to someone needs no task; it stays in its task only with an agent of that task', async () => {
  const camp = 'recCampAAAAAAAAAA';
  const give = async (userId, extra = {}, agents = [AMEL]) => {
    const writes = mock({ campaigns: [campaignRecord(camp, { [K.agents]: JSON.stringify(agents) })], leads: [leadRecord('recL1AAAAAAAAAAAA', extra)] });
    const res = response(); await handler(request({ action: 'give', leadIds: ['recL1AAAAAAAAAAAA'], userId }), res, env);
    assert.equal(res.code, 200, res.body?.error);
    const [{ fields }] = leadPatches(writes);
    return [fields[F.assignedToId], fields[F.assignedTo], fields[F.campaignId]];
  };
  assert.deepEqual(await give(BILEL.id), [BILEL.id, 'Bilel', null]);
  assert.deepEqual(await give(BILEL.id, { [F.campaignId]: camp, [F.assignedToId]: AMEL.id }), [BILEL.id, 'Bilel', null]);
  assert.deepEqual(await give(BILEL.id, { [F.campaignId]: camp, [F.assignedToId]: AMEL.id }, [AMEL, BILEL]), [BILEL.id, 'Bilel', camp]);
  assert.deepEqual(await give(null, { [F.campaignId]: camp, [F.assignedToId]: AMEL.id }), [null, null, null]);
});

test('giving is for admins, to an active account, and only known leads', async () => {
  const send = async (body, role) => {
    const writes = mock({ role, leads: [leadRecord('recL1AAAAAAAAAAAA')] });
    const res = response(); await handler(request({ action: 'give', ...body }), res, env);
    assert.equal(writes.length, 0);
    return res.code;
  };
  assert.equal(await send({ leadIds: ['recL1AAAAAAAAAAAA'], userId: BILEL.id }, 'Editor'), 403);
  assert.equal(await send({ leadIds: ['recL1AAAAAAAAAAAA'], userId: CHAIMA.id }), 400);
  assert.equal(await send({ leadIds: ['recL1AAAAAAAAAAAA'], userId: 'x' }), 400);
  assert.equal(await send({ leadIds: [], userId: BILEL.id }), 400);
  assert.equal(await send({ leadIds: ['recL9AAAAAAAAAAAA'], userId: BILEL.id }), 404);
});
