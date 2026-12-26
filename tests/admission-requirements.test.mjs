import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import handler from '../api/_lib/admission-documents.js';
import { PF } from '../src/lib/config.js';
import { REQUESTED_DOCUMENTS_FIELD } from '../src/lib/admissionDocuments.js';
import { ADMISSION_REQUIREMENTS_FIELD as F, ADMISSION_LEVELS, ADMISSION_SECTIONS, readSavedSelection, selectLevel, validateSelection } from '../src/lib/admissionRequirements.js';
import { buildAdmissionDocumentsPdf } from '../src/lib/admissionDocumentsPdf.js';
import { availableRequiredDocuments } from '../src/lib/documentSuggestions.js';
import { preparationStats } from '../src/lib/preparationCohort.js';

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });
const env = { AIRTABLE_API_KEY: 'test', APP_ORIGIN: 'https://dashboard.example', NODE_ENV: 'production' };
const ids = ADMISSION_SECTIONS.flatMap(section => section.documents.map(doc => doc.id));
const oldChecklist = { version: 1, profile: { notes: 'Ancienne note', received: ['photo'] }, documents: [{ id: 'photo', name: 'Photo d’identité' }, { id: 'bac_dip', name: 'Diplôme' }, { id: 'equivalence:Bac', name: 'Équivalence' }, { id: 'equivalence:Licence', name: 'Équivalence' }, { id: 'gap:work', name: 'Travail' }], updatedAt: '2026-10-01T10:00:00.000Z', updatedBy: 'Expert' };
const req = body => ({ method: body ? 'POST' : 'GET', url: '/api/admission-documents?studentId=recStudent&checklist=1', headers: { cookie: 'jeexpert_session=' + 'ab'.repeat(32), host: 'dashboard.example', origin: env.APP_ORIGIN }, ...(body ? { body: { action: 'save-checklist', studentId: 'recStudent', ...body } } : {}) });
const res = () => ({ code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } });
function mock({ role = 'Editor', fields = {}, failSave = false } = {}) {
  const record = { id: 'recStudent', fields: { [PF.fullName]: 'Ada Test', [PF.obtainedDiplomas]: ['Bac'], [REQUESTED_DOCUMENTS_FIELD]: 'Existing custom requests', ...fields } };
  const writes = [];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('tblJ85bJE0loqwNvU')) return { ok: true, json: async () => ({ records: [{ id: 'recSession', fields: { user: ['recUser'], expires_at: new Date(Date.now() + 60000).toISOString() } }] }) };
    if (String(url).endsWith('/recUser')) return { ok: true, json: async () => ({ id: 'recUser', fields: { username: 'operator', display_name: 'Expert', is_active: true, role } }) };
    assert.ok(String(url).includes('/recStudent?returnFieldsByFieldId=true'));
    if (init.method === 'PATCH') {
      if (failSave) return { ok: false, status: 503 };
      const payload = JSON.parse(init.body); writes.push(payload.fields); Object.assign(record.fields, payload.fields);
    }
    return { ok: true, json: async () => structuredClone(record) };
  };
  return { record, writes };
}
async function call(body) { const response = res(); await handler(req(body), response, env); return response; }

test('level lists follow the PDF, include general documents and keep situation ticks only', () => {
  assert.equal(new Set(ids).size, ids.length);
  const counts = { terminale: 3, bac: 2, 'licence-current': 7, licence: 7, 'master-current': 11, master: 11, phd: 13, 'engineer-prepa': 9, 'engineer-licence': 11 };
  for (const level of ADMISSION_LEVELS) {
    assert.ok(level.documents.every(id => ids.includes(id)), level.id);
    assert.equal(selectLevel(level.id).length, 7 + counts[level.id], level.id);
  }
  const licence = selectLevel('licence-current'), master = selectLevel('master-current');
  assert.ok(['lic_enrolment3', 'lic_pass2'].every(id => licence.includes(id)) && !['lic_dip', 'lic_tr3'].some(id => licence.includes(id)));
  assert.ok(['lic_dip', 'mas_enrolment2', 'mas_pass1'].every(id => master.includes(id)) && !['mas_dip', 'mas_tr2'].some(id => master.includes(id)));
  const switched = selectLevel('bac', [...selectLevel('master'), 'gap:work']);
  assert.ok(switched.includes('gap:work') && !switched.includes('mas_dip'));
});

test('selection validation rejects empty, duplicate and unknown documents and sorts the rest', () => {
  for (const invalid of [undefined, [], ['photo', 'photo'], ['foreign'], [{}]]) assert.throws(() => validateSelection(invalid));
  assert.deepEqual(validateSelection(['cv', 'photo']), ['photo', 'cv']);
});

test('ticks are saved per student without touching any other Airtable field, then reloaded', async () => {
  const state = mock(); const initial = await call();
  assert.equal(initial.code, 200); assert.equal(initial.body.configured, false); assert.deepEqual(initial.body.selected, []);
  const saved = await call({ selected: ['bac_dip', 'photo'], expected: initial.body.expected });
  assert.equal(saved.code, 200); assert.deepEqual(saved.body.selected, ['photo', 'bac_dip']);
  assert.equal(saved.body.updatedBy, 'Expert (operator)'); assert.equal(saved.body.student.fullName, 'Ada Test');
  assert.deepEqual(Object.keys(state.writes[0]), [F]);
  assert.deepEqual((await call()).body, saved.body);
  assert.equal(preparationStats([state.record], new Map())[2].done, 1);
});

test('lists from the former questionnaire open ticked, and its answers stay archived after saving', async () => {
  const state = mock({ fields: { [F]: JSON.stringify(oldChecklist) } }); const initial = await call();
  assert.deepEqual(initial.body.selected, ['photo', 'bac_dip', 'equivalence', 'gap:work']); assert.equal(state.writes.length, 0);
  const first = await call({ selected: ['photo'], expected: initial.body.expected });
  const second = await call({ selected: ['photo', 'cv'], expected: first.body.expected });
  assert.equal(second.code, 200);
  assert.deepEqual(JSON.parse(state.record.fields[F]).legacy, oldChecklist);
});

test('stale lists, View role, foreign origins, extra fields and anonymous users cannot write', async () => {
  let state = mock(); const initial = await call();
  assert.equal((await call({ selected: ['photo'], expected: initial.body.expected })).code, 200);
  assert.equal((await call({ selected: ['cv'], expected: initial.body.expected })).code, 409); assert.equal(state.writes.length, 1);
  assert.equal((await call({ selected: ['cv'], expected: initial.body.expected, fields: { other: 'bad' } })).code, 400);
  assert.equal((await call({ selected: ['foreign'], expected: initial.body.expected })).code, 400);
  const foreign = req({ selected: ['cv'], expected: initial.body.expected }); foreign.headers.origin = 'https://evil.example';
  let response = res(); await handler(foreign, response, env); assert.equal(response.code, 403);
  const anonymous = req(); anonymous.headers = {}; response = res(); await handler(anonymous, response, env); assert.equal(response.code, 401);
  assert.equal(state.writes.length, 1);
  state = mock({ role: 'View' }); const view = await call(); assert.equal(view.code, 200);
  assert.equal((await call({ selected: ['cv'], expected: view.body.expected })).code, 403); assert.equal(state.writes.length, 0);
});

test('failed writes and unreadable saved data return errors without resetting anything', async () => {
  let state = mock({ failSave: true }); const initial = await call();
  assert.equal((await call({ selected: ['photo'], expected: initial.body.expected })).code, 503); assert.equal(state.record.fields[F], undefined);
  for (const broken of ['{broken', '{"version":3}']) { state = mock({ fields: { [F]: broken } }); assert.equal((await call()).code, 409); assert.equal(state.writes.length, 0); }
  assert.throws(() => readSavedSelection({ version: 1 }));
});

test('files deposited under a former document name still count as deposited', () => {
  const required = ADMISSION_SECTIONS.flatMap(section => section.documents).filter(doc => ['ddv', 'bac_tr', 'plan_master', 'passport'].includes(doc.id));
  const existing = ['Déclaration de valeur ou CIMEA', 'Relevé de notes Bac', 'Plan d’études - Master', 'Passeport (vérifier la date d’expiration)'].map(name => ({ source: 'Academic', name, files: [{ id: 'att' }] }));
  assert.deepEqual(availableRequiredDocuments(required, existing), []);
});

test('PDF is created for short and complete lists and refuses an empty one', async () => {
  const options = { dateLabel: '26/12/2026', assetLoader: async path => (await readFile(new URL(`../public${path}`, import.meta.url))).toString('base64') };
  for (const level of ADMISSION_LEVELS) assert.equal((await buildAdmissionDocumentsPdf({ fullName: 'Ada Test' }, selectLevel(level.id), options)).getNumberOfPages(), 1, level.id);
  assert.ok((await buildAdmissionDocumentsPdf({}, ids, options)).getNumberOfPages() <= 2);
  await assert.rejects(() => buildAdmissionDocumentsPdf({}, [], options));
});
