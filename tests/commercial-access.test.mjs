import test from 'node:test';
import assert from 'node:assert/strict';
import { publicUser } from '../api/_lib/auth.js';
import { forgetCommercialScopes, ownsLead } from '../api/_lib/commercial.js';
import proxy from '../api/proxy.js';
import crm from '../api/_lib/facebook-ads.js';
import tasks from '../api/_lib/smart-prospection.js';
import email from '../api/send-email.js';
import me from '../api/auth/me.js';
import logout from '../api/auth/logout.js';
import users from '../api/admin/users.js';
import ticketing from '../api/ticketing.js';
import studentDocuments from '../api/student-documents.js';
import contactActivity from '../api/contact-activity.js';
import { operationHandlers } from '../api/operations.js';
import { BASE_ID, EXPENSES_BASE_ID, TABLES, PF, BK, FIN } from '../src/lib/config.js';
import { COMMERCIAL_TOOLS, commercialPath } from '../src/lib/commercialAccess.js';
import { CAMPAIGNS_TABLE, CAMPAIGN_FIELDS as K } from '../src/lib/smartProspection.js';
import { FACEBOOK_ADS_TABLE, FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALLS_TABLE } from '../src/lib/facebookAds.js';

const env = { AIRTABLE_API_KEY: 'test', RESEND_API_KEY: 'test', RESEND_FROM: 'a@example.com', NODE_ENV: 'production', APP_ORIGIN: 'https://dashboard.example' };
const original = globalThis.fetch;
test.beforeEach(forgetCommercialScopes);
test.afterEach(() => { globalThis.fetch = original; });

const id = name => 'rec' + name.padEnd(14, 'A');
const ME = id('Me'), OTHER = id('Other');
const lead = (name, phone, extra = {}) => ({ id: id(name), fields: { [F.phone]: phone, [F.firstName]: name, [F.lastName]: 'Test', [F.source]: 'FB01', ...extra } });
const student = (name, phone, situation, extra = {}) => ({ id: id(name), fields: { [PF.phone]: phone, [PF.name]: name, [PF.situation]: [situation], ...extra } });
const seed = () => ({
  leads: [
    lead('Mine', '+21620000001', { [F.assignedToId]: ME }),
    lead('Linked', '+21620000002', { [F.assignedToId]: ME, [F.convertedStudentId]: id('SLinked') }),
    lead('Added', '+21620000003', { [F.registeredById]: ME }),
    lead('Solo', '+21620000008', { [F.assignedToId]: ME }),
    lead('Moved', '+21620000004', { [F.registeredById]: ME, [F.assignedToId]: OTHER }),
    lead('Theirs', '+21620000005', { [F.assignedToId]: OTHER }),
    lead('Free', '+21620000006', { [F.registeredById]: OTHER }),
    lead('Client', '+21620000007', { [F.assignedToId]: ME }), // same phone as a paying student, not linked
  ],
  students: [
    student('SMine', '20 000 001', 'Lead', { [PF.email]: 'mine@example.com' }), student('SLinked', '99999999', 'Student'),
    student('STheirs', '20000005', 'Lead', { [PF.email]: 'theirs@example.com' }), student('SClient', '20000007', 'Student'),
  ],
  bookings: [
    { id: id('BMine'), fields: { [BK.phone]: '20000001', [BK.studentName]: 'Mine Test', [BK.dateTime]: '2099-01-01T10:00:00Z', [BK.bookingStatus]: 'Scheduled' } },
    { id: id('BTheirs'), fields: { [BK.phone]: '20000005', [BK.studentName]: 'Secret Person', [BK.notes]: 'private', [BK.meetingLink]: 'https://meet', [BK.dateTime]: '2099-01-01T11:00:00Z', [BK.bookingStatus]: 'Scheduled' } },
    { id: id('BOld'), fields: { [BK.phone]: '20000005', [BK.studentName]: 'Secret Person', [BK.dateTime]: '2020-01-01T11:00:00Z', [BK.bookingStatus]: 'Scheduled' } },
    { id: id('BSameName'), fields: { [BK.phone]: '20000005', [BK.studentName]: 'Mine Test', [BK.dateTime]: '2020-01-01T11:00:00Z', [BK.bookingStatus]: 'Completed' } },
  ],
  payments: [
    { id: id('PLinked'), fields: { [FIN.prospects]: [id('SLinked')], [FIN.amount]: '350', [FIN.commissionMoez]: 40, [FIN.netARecevoir]: 300 } },
    { id: id('PClient'), fields: { [FIN.prospects]: [id('SClient')], [FIN.amount]: '900' } },
  ],
});
function mock({ role = 'Commercial', campaigns = [], data = seed() } = {}) {
  const writes = [];
  const json = body => ({ ok: true, status: 200, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) });
  globalThis.fetch = async (url, init = {}) => {
    const path = decodeURIComponent(String(url)), method = init.method || 'GET';
    if (path.includes('tblJ85bJE0loqwNvU')) { if (method !== 'GET') return json({}); return json({ records: [{ id: 'recSession', fields: { user: [ME], expires_at: new Date(Date.now() + 60000).toISOString() } }] }); }
    if (path.endsWith(`/${ME}`)) return json({ id: ME, fields: { username: 'amal', display_name: 'Amal', is_active: true, role } });
    if (path.includes('tblYzfwb0CBFXOFsz')) return json({ records: [{ id: ME, fields: { username: 'amal', is_active: true } }, { id: OTHER, fields: { username: 'bilel', is_active: true } }] });
    if (method !== 'GET') {
      const body = init.body ? JSON.parse(init.body) : undefined;
      writes.push({ path, method, body });
      return json(body?.records ? { records: body.records.map(record => ({ id: record.id || id('New'), fields: record.fields })) } : { id: id('New'), fields: body?.fields || {} });
    }
    if (path.includes('/meta/')) return json({ tables: Object.values(TABLES).map(table => ({ id: table })) });
    const [table, rows] = [[FACEBOOK_ADS_TABLE, data.leads], [FACEBOOK_CALLS_TABLE, []], [CAMPAIGNS_TABLE, campaigns], [TABLES.prospects, data.students], [TABLES.bookings, data.bookings], [TABLES.paiements, data.payments]].find(([name]) => path.includes(name)) || [];
    if (!table) return { ok: false, status: 404, json: async () => ({}) };
    const one = path.match(new RegExp(`${table}/(rec[A-Za-z0-9]{14})`));
    return json(one ? rows.find(row => row.id === one[1]) : { records: rows, ...(path.includes('filterByFormula') ? { offset: 'more' } : {}) });
  };
  return writes;
}
const response = () => ({ code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; }, send(body) { this.body = body; return this; } });
async function call(handler, method, url, body = {}) {
  const res = response();
  await handler({ method, url, body, headers: { host: 'dashboard.example', origin: env.APP_ORIGIN, cookie: 'jeexpert_session=' + 'ab'.repeat(32) } }, res, env);
  return res;
}
const at = (path, extra = '') => `/api/proxy?__p=${encodeURIComponent(path)}${extra}`;
const table = (name, record = '') => at(`${BASE_ID}/${TABLES[name]}${record && '/' + record}`);
const ids = res => res.body.records.map(record => record.id).sort();
const crmPost = body => call(crm, 'POST', '/api/facebook-ads', body);

test('Commercial writes in the CRM but is never an admin', () => {
  const user = publicUser({ id: ME, fields: { role: 'Commercial', is_admin: true } });
  assert.deepEqual([user.canWrite, user.isAdmin, user.isCommercial], [true, false, true]);
  assert.equal(publicUser({ fields: { role: 'Editor' } }).isCommercial, false);
  assert.equal(ownsLead({ assignedToId: '', registeredById: '' }, { id: '' }), false);
});

test('every other route is closed to a Commercial, reading included', async () => {
  const writes = mock();
  // Information: read only for them, see information.test.mjs.
  // Admission routes: only for the candidates given to them, see commercial-admission.test.mjs.
  const open = ['facebook-ads', 'smart-prospection', 'mailing', 'information', 'applications', 'courses', 'preparation-list', 'pre-candidatures', 'admission-documents', 'documents-workspace'];
  const closed = [...Object.entries(operationHandlers).filter(([name]) => !open.includes(name)).map(([name, handler]) => [handler, `/api/${name}`]),
    [users, '/api/admin/users'], [ticketing, '/api/ticketing'], [studentDocuments, `/api/student-documents?studentId=${id('SMine')}`], [contactActivity, '/api/contact-activity']];
  assert.ok(closed.length > 15);
  // Together, so that they share one session check.
  await Promise.all(closed.flatMap(([handler, url]) => ['GET', 'POST'].map(async method => {
    const { code } = await call(handler, method, url);
    assert.ok([403, 405].includes(code), `${method} ${url} answered ${code}`);
  })));
  assert.equal(writes.length, 0);
  assert.equal((await call(me, 'GET', '/api/auth/me')).body.user.isCommercial, true);
  assert.equal((await call(logout, 'POST', '/api/auth/logout')).code, 200);
});

test('the CRM only shows the leads given to them: having added one is not enough', async () => {
  mock();
  const { body } = await call(crm, 'GET', '/api/facebook-ads');
  assert.deepEqual(body.leads.map(item => item.firstName).sort(), ['Client', 'Linked', 'Mine', 'Solo']);
  assert.deepEqual((await call(crm, 'GET', '/api/facebook-ads?users')).body.users.map(user => user.id), [ME]);
  mock({ role: 'Editor' });
  assert.equal((await call(crm, 'GET', '/api/facebook-ads')).body.leads.length, 8);
});

test('no deleting, and no action on somebody else’s lead', async () => {
  const writes = mock();
  assert.equal((await crmPost({ action: 'delete', id: id('Mine') })).code, 403);
  for (const body of [{ action: 'quick', changes: { status: 'Hésite' } }, { action: 'update', lead: { phone: '+21620000005' } }, { action: 'activity', type: 'Note', note: 'x' },
    { action: 'contact', reachable: 'Injoignable', detail: 'Occupé' }, { action: 'converted', studentId: id('SMine') }, { action: 'email', key: 'abcdefgh1', subject: 'a', message: 'b', fromKey: 'default' }])
    await Promise.all(['Theirs', 'Moved', 'Free', 'Added'].map(async name => assert.equal((await crmPost({ ...body, id: id(name) })).code, 403, `${body.action} ${name}`)));
  assert.equal(writes.length, 0);
  assert.equal((await crmPost({ action: 'quick', id: id('Mine'), changes: { status: 'Hésite' } })).code, 200);
  assert.equal(writes.length, 1);
});

test('adding a lead: nobody is assigned, and a number already in the CRM is refused with or without +216', async () => {
  const writes = mock();
  const added = await crmPost({ action: 'create', lead: { phone: '+21625555555', firstName: 'New', source: 'FB01' } });
  assert.equal(added.code, 200);
  assert.equal(writes[0].body.records[0].fields[F.assignedToId], undefined);
  assert.equal(writes[0].body.records[0].fields[F.registeredById], ME);
  const known = await crmPost({ action: 'create', lead: { phone: '20000005', firstName: 'X', source: 'FB01' } });
  assert.equal(known.code, 409); assert.match(known.body.error, /admin/);
  const imported = await crmPost({ action: 'import', source: 'FB01', rows: [{ phone: '20000005' }, { phone: '+21626666666' }] });
  assert.deepEqual(imported.body.skipped, ['20000005']); assert.equal(imported.body.leads.length, 1);
});

test('"Assigner à moi": only when ticked, only for oneself, only for a Commercial', async () => {
  const lead = { phone: '+21625555555', source: 'FB01' }, rows = [{ phone: '+21626666666' }];
  const assigned = async (role, body) => { const writes = mock({ role }); assert.equal((await crmPost(body)).code, 200); const { fields } = writes[0].body.records[0]; return [fields[F.assignedToId], fields[F.assignedTo]]; };
  assert.deepEqual(await assigned('Commercial', { action: 'create', lead, assignToMe: true }), [ME, 'Amal']);
  assert.deepEqual(await assigned('Commercial', { action: 'import', source: 'FB01', rows, assignToMe: true }), [ME, 'Amal']);
  assert.deepEqual(await assigned('Commercial', { action: 'import', source: 'FB01', rows }), [undefined, undefined]);
  assert.deepEqual(await assigned('Commercial', { action: 'create', lead: { ...lead, assignedToId: OTHER }, assignToMe: OTHER }), [undefined, undefined]);
  assert.deepEqual(await assigned('Editor', { action: 'create', lead, assignToMe: true }), [undefined, undefined]);
});

test('correcting the source keeps the lead with its Commercial', async () => {
  const writes = mock();
  assert.equal((await crmPost({ action: 'update', id: id('Mine'), lead: { phone: '+21620000001', source: 'TIKTOK' } })).code, 200);
  assert.equal(F.assignedToId in writes[0].body.records[0].fields, false);
});

test('tasks: only theirs, without the goals of the others, and no change', async () => {
  const task = (name, agents) => ({ id: id(name), fields: { [K.name]: name, [K.source]: 'FB01', [K.agents]: JSON.stringify(agents), [K.goalCalls]: 10, [K.status]: 'Active' } });
  const writes = mock({ campaigns: [task('One', [{ id: ME, name: 'Amal', goalCalls: 5 }, { id: OTHER, name: 'Bilel', goalCalls: 9 }]), task('Two', [{ id: OTHER, name: 'Bilel' }])] });
  const { body } = await call(tasks, 'GET', '/api/smart-prospection');
  assert.deepEqual(body.campaigns.map(item => item.name), ['One']);
  assert.deepEqual(body.campaigns[0].agents.map(agent => agent.goalCalls), [5, undefined]);
  for (const action of ['give', 'create', 'update', 'delete', 'attach', 'assign']) assert.equal((await call(tasks, 'POST', '/api/smart-prospection', { action, leadIds: [id('Free')], userId: ME })).code, 403);
  assert.equal(writes.length, 0);
});

test('Students: only the files of their leads; a paying client is not opened by a phone number', async () => {
  mock();
  assert.deepEqual(ids(await call(proxy, 'GET', table('prospects'))), [id('SLinked'), id('SMine')]);
  const guess = await call(proxy, 'GET', table('prospects') + '&filterByFormula=' + encodeURIComponent('1),OR(1'));
  assert.deepEqual(ids(guess), [id('SLinked'), id('SMine')]); assert.equal(guess.body.offset, undefined);
  assert.equal((await call(proxy, 'GET', table('prospects', id('SMine')))).code, 200);
  for (const name of ['STheirs', 'SClient']) assert.equal((await call(proxy, 'GET', table('prospects', id(name)))).code, 403);
  for (const name of ['tasks', 'accounts', 'kpis', 'goals', 'log']) assert.equal((await call(proxy, 'GET', table(name))).code, 403, name);
  assert.equal((await call(proxy, 'GET', at(`${EXPENSES_BASE_ID}/${TABLES.expenses}`))).code, 403);
  assert.deepEqual((await call(proxy, 'GET', table('leads'))).body.records, []);
  assert.deepEqual((await call(proxy, 'GET', at(`meta/bases/${BASE_ID}/tables`))).body.tables.length, 3);
});

test('bookings: theirs in full, the others only as a taken time', async () => {
  mock();
  const res = await call(proxy, 'GET', table('bookings'));
  assert.deepEqual(ids(res), [id('BMine'), id('BTheirs')]);
  assert.doesNotMatch(JSON.stringify(res.body), /Secret|private|meet|20000005/);
});

test('a booking given to a Commercial is theirs, online or not, even for somebody else’s lead', async () => {
  const data = seed(), given = { [BK.assignedToId]: ME, [BK.assignedTo]: 'Amal', [BK.mode]: 'En présence', [BK.linkedProspect]: [id('STheirs')] };
  for (const name of ['BTheirs', 'BOld']) Object.assign(data.bookings.find(item => item.id === id(name)).fields, given);
  const writes = mock({ data });
  const { body } = await call(proxy, 'GET', table('bookings'));
  assert.deepEqual(body.records.map(record => [record.id, !!record.taken]).sort(), [[id('BMine'), false], [id('BOld'), false], [id('BTheirs'), false]]);
  const patch = fields => call(proxy, 'PATCH', table('bookings', id('BTheirs')), { fields });
  assert.equal((await patch({ [BK.bookingStatus]: 'Completed', [BK.linkedProspect]: [id('STheirs')] })).code, 200);
  assert.equal((await patch({ [BK.linkedProspect]: [id('SClient')] })).code, 403);
  // The booking only: neither the student file nor the lead.
  assert.equal((await call(proxy, 'GET', table('prospects', id('STheirs')))).code, 403);
  assert.equal(writes.length, 1);
  mock();
  forgetCommercialScopes();
  assert.deepEqual((await call(proxy, 'GET', table('bookings'))).body.records.map(record => !!record.taken), [false, true]);
});

test('agents of the leads: a Commercial only gets their own', async () => {
  mock();
  const mine = (await call(crm, 'GET', '/api/facebook-ads?agents')).body.agents;
  assert.ok(mine.length === 4 && mine.every(item => item.id === ME));
  mock({ role: 'Editor' });
  const all = (await call(crm, 'GET', '/api/facebook-ads?agents')).body.agents;
  assert.deepEqual([all.length, all.filter(item => item.id === OTHER).length], [6, 2]);
  assert.deepEqual(Object.keys(all[0]).sort(), ['id', 'name', 'phone', 'studentId']);
});

test('an Editor chooses the agent; the name comes from the account', async () => {
  const writes = mock({ role: 'Editor' });
  const patch = value => call(proxy, 'PATCH', table('bookings', id('BMine')), { fields: { [BK.assignedToId]: value, [BK.assignedTo]: 'Faux nom' } });
  assert.equal((await patch(ME)).code, 200);
  assert.equal((await patch('')).code, 200);
  assert.equal((await patch('x"y')).code, 400);
  assert.deepEqual(writes.map(({ body }) => (typeof body === 'string' ? JSON.parse(body) : body).fields[BK.assignedTo]), ['Amal', '']);
});

test('payments: a Commercial sees their commission, never the ones of Moez or of somebody else', async () => {
  const data = seed(), secret = { [FIN.commissionMoez]: 40, [FIN.moezType]: '%', [FIN.moezValeur]: 20, [FIN.netARecevoir]: 777, [FIN.soldeConfirme]: true };
  const pay = (name, owner, student) => ({ id: id(name), fields: { [FIN.prospects]: [id(student)], [FIN.amount]: '900', ...secret, [FIN.agentId]: owner, [FIN.agent]: 'Nom', [FIN.agentType]: '%', [FIN.agentValeur]: 15 } });
  data.payments = [pay('PGiven', ME, 'STheirs'), pay('POther', OTHER, 'SMine'), pay('PHidden', OTHER, 'STheirs')];
  mock({ data });
  const { records } = (await call(proxy, 'GET', table('paiements'))).body;
  assert.deepEqual(records.map(record => record.id), [id('PGiven'), id('POther')]);
  assert.deepEqual(Object.keys(records[0].fields).sort(), [FIN.prospects, FIN.amount, FIN.netARecevoir, FIN.soldeConfirme, FIN.agentId, FIN.agent, FIN.agentType, FIN.agentValeur].sort());
  assert.deepEqual(Object.keys(records[1].fields).sort(), [FIN.prospects, FIN.amount].sort());
});

test('payments: an admin chooses the Commercial; the name comes from the account', async () => {
  const writes = mock({ role: 'Admin' });
  const post = agent => call(proxy, 'POST', table('paiements'), { fields: { [FIN.amount]: '100', [FIN.agentId]: agent, [FIN.agent]: 'Faux' } });
  assert.equal((await post(ME)).code, 200); assert.equal((await post('')).code, 200); assert.equal((await post('nope')).code, 400);
  assert.deepEqual(writes.map(({ body }) => body.fields[FIN.agent]), ['Amal', '']);
});

test('invoices: only those of their leads, without the commissions', async () => {
  mock();
  const res = await call(proxy, 'GET', table('paiements'));
  assert.deepEqual(ids(res), [id('PLinked')]);
  assert.deepEqual(Object.keys(res.body.records[0].fields).sort(), [FIN.prospects, FIN.amount].sort());
});

test('Students: what may be written', async () => {
  const writes = mock();
  const fields = { [PF.name]: 'New', [PF.surname]: 'One', [PF.phone]: '+21620000008', [PF.situation]: ['Lead'] };
  const create = extra => call(proxy, 'POST', table('prospects'), { fields: { ...fields, ...extra } });
  const patch = (name, change) => call(proxy, 'PATCH', table('prospects', id(name)), { fields: change });
  assert.equal((await create({ [PF.phone]: '+21628888888' })).code, 403); // not one of their leads
  assert.equal((await create({ [PF.situation]: ['Student'] })).code, 403);
  assert.equal((await create({ [PF.phone]: '+21620000007' })).code, 409); // already a client
  assert.equal((await create({ [PF.email]: 'Theirs@example.com' })).code, 409);
  assert.equal((await patch('STheirs', { [PF.name]: 'x' })).code, 403);
  assert.equal((await patch('SMine', { [PF.accountsLink]: ['x'] })).code, 403);
  assert.equal((await patch('SMine', { 'Full Name': 'x' })).code, 403);
  assert.equal((await patch('SMine', { [PF.situation]: ['Student'] })).code, 403);
  assert.equal((await patch('SLinked', { [PF.situation]: ['Prospect'] })).code, 403); // already further
  assert.equal((await call(proxy, 'PATCH', table('prospects'), { records: [{ id: id('STheirs'), fields: {} }] })).code, 403);
  assert.equal((await call(proxy, 'DELETE', table('prospects', id('SMine')))).code, 403);
  assert.equal(writes.length, 0);
  assert.equal((await create()).code, 200);
  assert.equal((await patch('SMine', { [PF.situation]: ['Prospect'] })).code, 200);
  assert.equal(writes.length, 2);
});

test('bookings and invoices: what may be written', async () => {
  const writes = mock();
  const book = extra => call(proxy, 'POST', table('bookings'), { fields: { [BK.phone]: '20000001', [BK.studentName]: 'Mine Test', ...extra } });
  const bill = extra => call(proxy, 'POST', table('paiements'), { fields: { [FIN.prospects]: [id('SMine')], [FIN.amount]: '350', [FIN.status]: 'À payer', ...extra } });
  assert.equal((await book({ [BK.phone]: '20000005', [BK.studentName]: 'Theirs Test' })).code, 403);
  assert.equal((await book({ [BK.linkedProspect]: [id('STheirs')] })).code, 403);
  assert.equal((await call(proxy, 'PATCH', table('bookings', id('BTheirs')), { fields: { [BK.bookingStatus]: 'Cancelled' } })).code, 403);
  assert.equal((await call(proxy, 'DELETE', table('bookings', id('BMine')))).code, 403);
  assert.equal((await bill({ [FIN.prospects]: [id('SMine'), id('SClient')] })).code, 403);
  assert.equal((await bill({ [FIN.prospects]: [] })).code, 400);
  assert.equal((await bill({ [FIN.status]: 'Payé' })).code, 400);
  for (const field of [FIN.moezValeur, FIN.agentValeur, FIN.agentId, FIN.soldeConfirme]) assert.equal((await bill({ [field]: 5 })).code, 403);
  assert.equal((await call(proxy, 'PATCH', table('paiements', id('PLinked')), { fields: { [FIN.amount]: '1' } })).code, 403);
  assert.equal(writes.length, 0);
  assert.equal((await book({ [BK.assignedToId]: OTHER })).code, 403);
  assert.equal((await call(proxy, 'PATCH', table('bookings', id('BMine')), { fields: { [BK.assignedToId]: '' } })).code, 403);
  assert.equal(writes.length, 0);
  assert.equal((await book()).code, 200);
  assert.deepEqual([writes[0].body.fields[BK.assignedToId], writes[0].body.fields[BK.assignedTo]], [ME, 'Amal']);
  assert.equal((await call(proxy, 'PATCH', table('bookings', id('BMine')), { fields: { [BK.bookingStatus]: 'Completed' } })).code, 200);
  assert.equal((await bill()).code, 200);
  assert.deepEqual([FIN.agentId, FIN.agent, FIN.agentValeur].map(field => writes[2].body.fields[field]), [ME, 'Amal', 0]);
  assert.equal(writes.length, 3);
});

test('a lead is never linked to somebody else’s file; PDFs only go on their files', async () => {
  const writes = mock();
  for (const name of ['STheirs', 'SClient']) assert.equal((await crmPost({ action: 'converted', id: id('Client'), studentId: id(name) })).code, 403);
  const upload = (name, field) => call(proxy, 'POST', at(`${BASE_ID}/${id(name)}/${field}/uploadAttachment`, '&__host=content'), { file: 'x' });
  assert.equal((await upload('STheirs', PF.orientationReport)).code, 403);
  assert.equal((await upload('SMine', PF.photo)).code, 403);
  assert.equal((await call(email, 'POST', '/api/send-email', { orientationReport: { studentId: id('STheirs'), attachmentId: 'att1' } })).code, 403);
  assert.equal(writes.length, 0);
  assert.equal((await crmPost({ action: 'converted', id: id('Mine'), studentId: id('SMine') })).code, 200);
  assert.equal((await upload('SMine', PF.orientationReport)).code, 200);
});

test('an admin or an Editor keeps the whole proxy', async () => {
  mock({ role: 'Editor' });
  assert.equal(JSON.parse((await call(proxy, 'GET', table('prospects'))).body).records.length, 4);
});

test('pages open to a Commercial', () => {
  for (const path of ['/operations/crm', '/bookings', '/finance', '/operations/proposal-italy', '/operations', '/operations/mailing', '/admission', '/operations/documents', '/finance/paiements/rec1/document']) assert.equal(commercialPath(path), true);
  for (const path of ['/', '/prospects', '/finance/x', '/bookings/x', '/accounts', '/operations/preparation', '/operations/application', '/operations/visa-checker', '/operations/orientation-italy', '/admin/users', '/finance/paiements/rec1/document/x']) assert.equal(commercialPath(path), false);
});

test('Operations: a Commercial finds Mailing and nothing else', () => {
  assert.deepEqual(COMMERCIAL_TOOLS, ['/operations/mailing']);
});

const HISTORY = 'tblh1SfFHOgW7gLPK';
const mailing = async (body, query = '') => {
  const request = { method: body ? 'POST' : 'GET', url: `/api/mailing${query}`, body, headers: { host: 'dashboard.example', origin: 'https://dashboard.example', cookie: `jeexpert_session=${'ab'.repeat(32)}` } };
  const response = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.body = value; } };
  await operationHandlers.mailing(request, response, env);
  return response;
};
/** The usual mock, with the email provider and the sending history. */
const mailMock = (options) => {
  const writes = mock(options), base = globalThis.fetch, sent = [], read = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = decodeURIComponent(String(url));
    if (path.includes('api.resend.com')) { sent.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ id: 'mail-1' }) }; }
    if (path.includes(HISTORY) && !init.body) { if (path.includes('Provider')) return { ok: true, status: 200, json: async () => ({ records: [] }) }; read.push(path); return { ok: true, status: 200, json: async () => ({ records: [{ id: 'recH', fields: { Subject: 'Old mail', Recipient: 'x' } }] }) }; }
    if (path.includes('Mailing Templates') && !init.body) return { ok: true, status: 200, json: async () => ({ records: [] }) };
    return base(url, init);
  };
  return { writes, sent, read };
};
const mail = { action: 'send', subject: 'Bonjour {{firstName}}', body: 'Message', cc: '', fromKey: 'default', attachments: [], idempotencyKey: 'unique-request-1234' };

test('Mailing: a Commercial writes only to the students of their leads', async () => {
  const { sent, read, writes } = mailMock();
  assert.equal((await mailing()).code, 200);
  const own = await mailing(null, `?studentId=${id('SMine')}`);
  assert.equal(own.code, 200); assert.equal(own.body.student.email, 'mine@example.com'); assert.equal(own.body.history.length, 1);
  for (const name of ['STheirs', 'SClient']) {
    assert.equal((await mailing(null, `?studentId=${id(name)}`)).code, 403, name);
    assert.equal((await mailing({ ...mail, studentId: id(name) })).code, 403, name);
  }
  assert.equal(sent.length, 0); assert.equal(read.length, 1);
  assert.equal((await mailing({ ...mail, studentId: id('SMine') })).code, 200);
  assert.deepEqual(sent.map(item => item.to), [['mine@example.com']]);
  assert.ok(writes.some(item => item.path.includes(HISTORY)));
});

test('Mailing: typing somebody else’s email on their lead does not open that person’s history', async () => {
  const data = seed();
  data.students[0].fields[PF.email] = 'Theirs@example.com';
  const { read } = mailMock({ data });
  const response = await mailing(null, `?studentId=${id('SMine')}`);
  assert.equal(response.code, 200); assert.deepEqual(response.body.history, []); assert.equal(read.length, 0);
});

test('Mailing: the shared templates are changed by the team only', async () => {
  const save = { action: 'save-template', input: { name: 'Model', subject: 'S', body: 'B', cc: '', fromKey: 'default', attachments: [] } };
  const mine = mailMock();
  assert.equal((await mailing(save)).code, 403); assert.equal(mine.writes.length, 0);
  mailMock({ role: 'Editor' });
  assert.equal((await mailing(save)).code, 200);
  assert.equal((await mailing(null, `?studentId=${id('STheirs')}`)).code, 200);
});

test('Mailing: a Commercial may write outside the database, never to somebody else’s lead or client', async () => {
  const data = seed();
  data.leads.find(record => record.id === id('Free')).fields[F.email] = 'free@example.com';
  const { sent } = mailMock({ data });
  const other = (email, extra = {}) => mailing({ ...mail, recipient: { email, firstName: '' }, ...extra });
  for (const email of ['theirs@example.com', 'THEIRS@example.com', 'free@example.com']) assert.equal((await other(email)).code, 403, email);
  assert.equal((await other('guest@example.com', { cc: 'Theirs@example.com' })).code, 403);
  assert.equal((await mailing({ ...mail, studentId: id('SMine'), cc: 'theirs@example.com' })).code, 403);
  assert.equal(sent.length, 0);
  assert.equal((await other('guest@example.com')).code, 200);
  assert.equal((await other('mine@example.com')).code, 200);
  assert.deepEqual(sent.map(item => item.to[0]), ['guest@example.com', 'mine@example.com']);
  const team = mailMock({ role: 'Editor', data });
  assert.equal((await other('theirs@example.com')).code, 200); assert.equal(team.sent.length, 1);
});
