import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/_lib/facebook-ads.js';
import { FACEBOOK_ADS_TABLE, FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALLS_TABLE, FACEBOOK_CALL_FIELDS as C, activityInput, leadTimeline } from '../src/lib/facebookAds.js';
import { agentTask } from '../src/lib/smartProspection.js';

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });
const env = { AIRTABLE_API_KEY: 'test', APP_ORIGIN: 'https://dashboard.example', NODE_ENV: 'production' };
const ID = 'recAAAAAAAAAAAAAA';
async function send(body, { role = 'Editor', calls = [] } = {}) {
  const writes = [];
  const lead = { id: ID, fields: { [F.phone]: '+21600000001', [F.firstName]: 'Sara', [F.source]: 'FB01', [F.assignedToId]: 'u', [F.campaignId]: 'T' } };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url), json = value => ({ ok: true, json: async () => value });
    if (path.includes('tblJ85bJE0loqwNvU')) return json({ records: [{ id: 'recSession', fields: { user: ['recActor'], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
    if (path.endsWith('/recActor')) return json({ id: 'recActor', fields: { username: 'agent', display_name: 'Agent', is_active: true, role } });
    if (init.method && init.method !== 'GET') { const data = JSON.parse(init.body); writes.push({ path, method: init.method, fields: data.records[0].fields }); return json({ records: data.records.map(record => ({ id: 'recNew', ...record })) }); }
    if (path.includes(FACEBOOK_CALLS_TABLE)) return json({ records: calls });
    return json(path.includes(`${FACEBOOK_ADS_TABLE}/`) ? lead : { records: [lead] });
  };
  const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.body = value; } };
  await handler({ method: body ? 'POST' : 'GET', url: '/api/facebook-ads', headers: { host: 'dashboard.example', origin: env.APP_ORIGIN, cookie: 'jeexpert_session=' + 'ab'.repeat(32) }, body }, res, env);
  return { res, writes };
}
const at = '2026-12-20T10:00:00.000Z';

test('an activity adds one line to the history and never touches the lead', async () => {
  const { res, writes } = await send({ action: 'activity', id: ID, type: ' Visite au  bureau ', at, note: 'Avec son père' });
  assert.equal(res.code, 200, res.body?.error);
  assert.equal(writes.length, 1);
  assert.ok(writes[0].path.includes(FACEBOOK_CALLS_TABLE));
  assert.deepEqual([writes[0].fields[C.result], writes[0].fields[C.channel], writes[0].fields[C.calledAt], writes[0].fields[C.calledBy], writes[0].fields[C.reachable]], ['Visite au bureau', 'Activité', at, 'Agent', undefined]);
  assert.equal(res.body.call.note, 'Avec son père');
});

test('missing name, bad or future date, and empty note are refused without writing', async () => {
  for (const [input, message] of [[{ type: '', at }, /activité/], [{ type: 'Email', at: 'x' }, /date/], [{ type: 'Email', at: new Date(Date.now() + 864e5).toISOString() }, /futur/], [{ type: 'Note', at }, /note/]]) {
    assert.match(activityInput(input)[1], message);
    const { res, writes } = await send({ action: 'activity', id: ID, ...input });
    assert.equal(res.code, 400); assert.equal(writes.length, 0);
  }
  assert.equal((await send({ action: 'activity', id: ID, type: 'Email', at }, { role: 'Viewer' })).writes.length, 0);
});

test('an activity shows in the timeline but keeps the recall and does not count as a call', async () => {
  const record = (id, fields) => ({ id, fields: { [C.leadId]: ID, ...fields } });
  const { res } = await send(null, { calls: [
    record('visit', { [C.result]: 'Visite au bureau', [C.channel]: 'Activité', [C.calledAt]: '2026-12-22T10:00:00.000Z' }),
    record('call', { [C.reachable]: 'Joignable', [C.detail]: 'Rappeler', [C.recallDate]: '2026-12-25', [C.recallTime]: '14:00', [C.recallAssignee]: 'Agent', [C.calledAt]: at }),
  ] });
  const [lead] = res.body.leads;
  assert.deepEqual(leadTimeline(lead).map(item => item.id), ['visit', 'call']);
  assert.deepEqual(lead.history.map(item => item.id), ['call']);
  const campaign = { id: 'T', source: 'FB01', agents: [{ id: 'u', name: 'Agent' }], includeRecalls: true, goalCalls: 1, goalInterested: 0 };
  const view = (item, now) => agentTask(campaign, { id: 'u', name: 'Agent' }, [item], { booked: new Map(), now, nowMs: Date.parse(at) });
  assert.match(view(lead, '2026-12-23T09:00').why.get(ID).text, /Rappel prévu le 25\/12/);
  assert.equal(view({ ...lead, history: [] }, '2026-12-23T09:00').progress.called, 0);
});
