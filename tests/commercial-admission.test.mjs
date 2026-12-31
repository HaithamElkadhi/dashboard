import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetCommercialScopes } from '../api/_lib/commercial.js';
import proxy from '../api/proxy.js';
import studentDocuments from '../api/student-documents.js';
import studentContact from '../api/student-contact.js';
import { operationHandlers } from '../api/operations.js';
import { ACC, BASE_ID, PF, TABLES } from '../src/lib/config.js';

const env = { AIRTABLE_API_KEY: 'test', NODE_ENV: 'production', APP_ORIGIN: 'https://dashboard.example' };
const original = globalThis.fetch;
test.beforeEach(forgetCommercialScopes);
test.afterEach(() => { globalThis.fetch = original; });

const id = name => 'rec' + name.padEnd(14, 'A');
const ME = id('Me'), OTHER = id('Other'), MINE = id('Mine'), THEIRS = id('Theirs'), FREE = id('Free');
const candidate = (record, counsellor) => ({ id: record, fields: { [PF.fullName]: record, [PF.situation]: ['Candidate'], ...(counsellor && { [PF.counsellorId]: counsellor }) } });

// Airtable here ignores every formula, as if the filter had failed: the server must check the answers itself.
function mock({ role = 'Commercial' } = {}) {
  const writes = [], read = [];
  const students = [candidate(MINE, ME), candidate(THEIRS, OTHER), candidate(FREE)];
  students[0].fields[PF.accountsLink] = [id('AccMine'), id('AccTheirs')];
  const accounts = [
    { id: id('AccMine'), fields: { [ACC.prospectLink]: [MINE], [ACC.mailUser]: 'mine@example.com', [ACC.label]: ['Email Candidature'], [ACC.password]: 'secret' } },
    { id: id('AccTheirs'), fields: { [ACC.prospectLink]: [THEIRS], [ACC.mailUser]: 'theirs@example.com', [ACC.password]: 'secret' } },
  ];
  const json = body => ({ ok: true, status: 200, headers: new Headers(), json: async () => structuredClone(body), text: async () => JSON.stringify(body) });
  globalThis.fetch = async (url, init = {}) => {
    const path = decodeURIComponent(String(url)), method = init.method || 'GET';
    if (path.includes('tblJ85bJE0loqwNvU')) return json({ records: [{ id: 'recSession', fields: { user: [ME], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
    if (path.endsWith(`/${ME}`)) return json({ id: ME, fields: { username: 'amal', display_name: 'Amal', is_active: true, role } });
    if (method !== 'GET') { const body = JSON.parse(init.body); writes.push({ path, method, body }); return json({ id: id('New'), fields: body.fields || {} }); }
    read.push(path);
    if (path.includes(TABLES.accounts)) return json({ records: accounts });
    if (path.includes(TABLES.prospects)) {
      const one = path.match(new RegExp(`${TABLES.prospects}/(rec[A-Za-z0-9]{14})`));
      return json(one ? students.find(row => row.id === one[1]) : { records: students });
    }
    return json({ records: [] });
  };
  return { writes, read };
}
async function call(handler, method, url, body = {}) {
  const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; }, send(value) { this.body = value; return this; } };
  await handler({ method, url, body, headers: { host: 'dashboard.example', origin: env.APP_ORIGIN, cookie: 'jeexpert_session=' + 'ab'.repeat(32) } }, res, env);
  return res;
}
const at = (table, record = '', extra = '') => `/api/proxy?__p=${encodeURIComponent(`${BASE_ID}/${TABLES[table]}${record && '/' + record}`)}${extra}`;
const ids = res => res.body.records.map(record => record.id);
const ops = operationHandlers;

test('the list only holds the candidates given to them, whatever Airtable answers', async () => {
  const { read } = mock();
  assert.deepEqual(ids(await call(proxy, 'GET', at('prospects', '', '&scope=admission&filterByFormula=1'))), [MINE]);
  assert.ok(read.some(path => path.includes(`{${PF.counsellorId}}='${ME}'`)) && !read.some(path => path.includes('scope=')));
  assert.deepEqual((await call(ops['preparation-list'], 'GET', '/api/preparation-list?year=all')).body.students.map(item => item.id), [MINE]);
  assert.equal((await call(ops['preparation-list'], 'GET', '/api/preparation-list?mode=years')).body.total, 1);
});

test('being a candidate’s counsellor does not add them to the CRM lists', async () => {
  mock();
  assert.deepEqual(ids(await call(proxy, 'GET', at('prospects'))), []);
});

test('every Admission route refuses a file given to somebody else, or to nobody', async () => {
  const { writes } = mock();
  for (const student of [THEIRS, FREE]) {
    const query = `studentId=${student}`;
    for (const [handler, method, url, body] of [
      [proxy, 'GET', at('prospects', student)],
      [proxy, 'PATCH', at('prospects', student), { fields: { [PF.visaStatus]: 'x' } }],
      [proxy, 'GET', at('accounts', '', `&student=${student}`)],
      [proxy, 'POST', at('accounts'), { fields: { [ACC.mailUser]: 'a', [ACC.prospectLink]: [student] } }],
      [ops.applications, 'GET', `/api/applications?${query}`],
      [ops.applications, 'POST', '/api/applications', { studentId: student, input: {} }],
      [ops['pre-candidatures'], 'GET', `/api/pre-candidatures?${query}`],
      [ops['pre-candidatures'], 'PATCH', '/api/pre-candidatures', { studentId: student, rowId: id('Row') }],
      [ops.courses, 'GET', `/api/courses?favoritesFor=${student}`],
      [ops['admission-documents'], 'GET', `/api/admission-documents?${query}&preparation=1`],
      [ops['admission-documents'], 'GET', `/api/admission-documents?${query}&checklist=1`],
      [ops['admission-documents'], 'POST', '/api/admission-documents', { studentId: student, action: 'save-mousad9a', done: true, expected: false }],
      [ops['documents-workspace'], 'GET', `/api/documents-workspace?${query}`],
      [ops['documents-workspace'], 'POST', `/api/documents-workspace?${query}`, { action: 'request', source: 'Academic', name: 'x' }],
      [studentDocuments, 'GET', `/api/student-documents?${query}`],
      [studentContact, 'POST', '/api/student-contact', { recordId: student, date: '2026-01-01', reason: 'Appel', expectedHistory: '' }],
    ]) assert.equal((await call(handler, method, url, body)).code, 403, `${method} ${url}`);
  }
  assert.equal(writes.length, 0);
});

test('on their own candidate: the follow-up, never the counsellor, the situation or its dates', async () => {
  const { writes } = mock();
  const patch = fields => call(proxy, 'PATCH', at('prospects', MINE), { fields });
  assert.equal((await call(proxy, 'GET', at('prospects', MINE))).code, 200);
  for (const [key, value] of [['counsellorId', OTHER], ['counsellor', 'x'], ['situation', ['Student']], ['situation', ['Prospect']], ['dateLead', '2026-01-01'], ['dateCandidate', '2026-01-01'], ['lostReason', 'x'], ['accountsLink', ['x']]])
    assert.equal((await patch({ [PF[key]]: value })).code, 403, key);
  assert.equal((await call(proxy, 'PATCH', at('prospects', MINE), JSON.stringify({ fields: { [PF.situation]: ['Student'] } }))).code, 403);
  assert.equal((await call(proxy, 'DELETE', at('prospects', MINE))).code, 403);
  assert.equal(writes.length, 0);
  assert.equal((await patch({ [PF.admissionStatus]: ['Admitted'], [PF.visaStatus]: 'x' })).code, 200);
  assert.equal((await call(ops['admission-documents'], 'POST', '/api/admission-documents', { studentId: MINE, action: 'save-mousad9a', done: true, expected: false })).code, 200);
  assert.equal((await call(studentContact, 'POST', '/api/student-contact', { recordId: MINE, date: '2026-01-01', reason: 'Appel', expectedHistory: '' })).code, 200);
  assert.equal(writes.length, 3);
});

test('accounts: those of their candidate, without the passwords; adding only', async () => {
  const { writes } = mock();
  const res = await call(proxy, 'GET', at('accounts', '', `&student=${MINE}&filterByFormula=1`));
  assert.deepEqual(ids(res), [id('AccMine')]);
  assert.doesNotMatch(JSON.stringify(res.body), /secret|theirs/);
  assert.equal((await call(proxy, 'GET', at('accounts'))).code, 403);
  assert.equal((await call(proxy, 'GET', at('accounts', id('AccMine'), `&student=${MINE}`))).code, 403);
  const add = links => call(proxy, 'POST', at('accounts'), { fields: { [ACC.mailUser]: 'new@example.com', [ACC.prospectLink]: links } });
  assert.equal((await add([MINE, THEIRS])).code, 400); assert.equal((await add([])).code, 400);
  for (const method of ['PATCH', 'DELETE']) assert.equal((await call(proxy, method, at('accounts', id('AccMine')), { fields: { [ACC.mailUser]: 'x' } })).code, 403);
  assert.equal(writes.length, 0);
  assert.equal((await add([MINE])).code, 200); assert.equal(writes.length, 1);
});

test('documents: opened and added, never deleted; no team-wide favourites, no course email', async () => {
  const { writes } = mock();
  assert.equal((await call(ops['documents-workspace'], 'GET', `/api/documents-workspace?studentId=${MINE}`)).code, 200);
  assert.equal((await call(ops['documents-workspace'], 'POST', `/api/documents-workspace?studentId=${MINE}`, { action: 'delete', keys: ['x'], expected: [] })).code, 403);
  assert.equal((await call(ops.courses, 'GET', '/api/courses?favoriteCounts=1')).code, 403);
  assert.equal((await call(ops.courses, 'POST', '/api/courses', { studentId: MINE })).code, 403);
  assert.equal(writes.length, 0);
});

test('the team keeps every file, and Airtable never receives the parameters of the Commercial', async () => {
  const { read } = mock({ role: 'Editor' });
  assert.equal(JSON.parse((await call(proxy, 'GET', at('prospects', '', '&scope=admission'))).body).records.length, 3);
  assert.equal(JSON.parse((await call(proxy, 'GET', at('accounts', '', `&student=${MINE}`))).body).records.length, 2);
  assert.ok(!read.some(path => /scope=|student=/.test(path)));
  assert.equal((await call(ops['documents-workspace'], 'GET', `/api/documents-workspace?studentId=${THEIRS}`)).code, 200);
});
