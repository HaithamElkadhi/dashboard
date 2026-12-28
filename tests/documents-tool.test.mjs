import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/_lib/facebook-ads.js';
import { selectLevel } from '../src/lib/admissionRequirements.js';
import { DOCUMENTS_SUBJECT, documentsFilename, documentsMessage, levelOf } from '../src/lib/documentsTool.js';

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });
const env = { AIRTABLE_API_KEY: 'test', RESEND_API_KEY: 'test', RESEND_FROM_CONTACT: 'contact@example.test', APP_ORIGIN: 'https://dashboard.example', NODE_ENV: 'production' };
const selected = selectLevel('terminale');
const mail = { action: 'documents', key: '12345678-abcd', selected, name: 'Élève Test', email: 'eleve@example.test', fromKey: 'contact', subject: DOCUMENTS_SUBJECT, message: documentsMessage('Élève') };

async function send(body, { role = 'Editor', resend = true, history = true } = {}) {
  const mails = [], records = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url), json = value => ({ ok: true, json: async () => value });
    if (path.includes('tblJ85bJE0loqwNvU')) return json({ records: [{ id: 'recSession', fields: { user: ['recActor'], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
    if (path.endsWith('/recActor')) return json({ id: 'recActor', fields: { username: 'agent', display_name: 'Agent', is_active: true, role } });
    if (path.startsWith('https://api.resend.com')) { mails.push({ key: init.headers['Idempotency-Key'], ...JSON.parse(init.body) }); return resend ? json({ id: 'mail1' }) : { ok: false, status: 500 }; }
    records.push({ path, method: init.method, body: JSON.parse(init.body) });
    return history ? json({ id: 'recHistory' }) : { ok: false, status: 500 };
  };
  const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.body = value; } };
  await handler({ method: 'POST', url: '/api/facebook-ads', headers: { host: 'dashboard.example', origin: env.APP_ORIGIN, cookie: 'jeexpert_session=' + 'ab'.repeat(32) }, body: { ...mail, ...body } }, res, env);
  return { res, mails, records };
}

test('the mail carries the list, the moussadaka guide and the translators', async () => {
  const { res, mails, records } = await send();
  assert.equal(res.code, 200, res.body?.error);
  assert.deepEqual(res.body, { success: true });
  assert.deepEqual(mails[0].to, ['eleve@example.test']);
  assert.deepEqual(mails[0].attachments.map(file => file.filename), ['JEEXPERT_Documents_Admission_Eleve_Test.pdf', 'Guide_authentification_diplomes_Tunisie.pdf', 'Traducteurs_assermentes_italien.pdf']);
  for (const file of mails[0].attachments) assert.equal(Buffer.from(file.content, 'base64').subarray(0, 5).toString(), '%PDF-');
  // Only the mail history is written: no lead and no student is changed.
  assert.equal(records.length, 1);
  assert.equal(records[0].body.fields.Recipient, 'eleve@example.test');
});

test('a retry sends exactly the same mail, so it cannot arrive twice', async () => {
  const first = await send({}, { resend: false });
  assert.equal(first.res.code, 503);
  assert.equal(first.records.length, 0);
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.deepEqual((await send()).mails, first.mails);
});

test('a sent mail stays sent when its history cannot be written', async () => {
  const { res } = await send({}, { history: false });
  assert.equal(res.code, 200);
  assert.match(res.body.warning, /parti/);
});

test('wrong address, empty list, unknown sender and read-only users send nothing', async () => {
  for (const wrong of [{ email: 'a@b' }, { email: 'a@example.test, b@example.test' }, { selected: [] }, { selected: ['unknown'] }, { fromKey: 'other' }, { subject: 'a\nb' }, { message: '' }]) {
    const { res, mails } = await send(wrong);
    assert.equal(res.code, 400, JSON.stringify(wrong)); assert.equal(mails.length, 0);
  }
  const { res, mails } = await send({}, { role: 'View' });
  assert.equal(res.code, 403); assert.equal(mails.length, 0);
});

test('message, level and file name follow what is chosen', () => {
  assert.match(documentsMessage('Sara'), /^Bonjour Sara,\n/);
  assert.match(documentsMessage(''), /^Bonjour,\n/);
  assert.ok(!documentsMessage('').includes('{{'));
  assert.equal(levelOf(selected), 'terminale');
  assert.equal(levelOf(selected.slice(1)), '');
  assert.equal(documentsFilename('', selected), 'JEEXPERT_Documents_Admission_Bac_en_cours.pdf');
});
