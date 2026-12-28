import assert from 'node:assert/strict';
import test from 'node:test';
import { orientationCompletion, emptyOrientationData } from '../src/lib/orientationItaly/orientationMapping.js';
import { emptyProposalData } from '../src/lib/proposalItaly/initialData.js';
import { NEED_LABELS, NEED_SCORE, REPORT_STEP, firstOpenStep, missingBySteps } from '../src/lib/orientationItaly/orientationSteps.js';

const empty = () => ({ ...emptyProposalData(), orientation: emptyOrientationData() });

test('every required answer belongs to one step and has a French name', () => {
  const completion = orientationCompletion(empty());
  const placed = missingBySteps(completion).flat();
  assert.deepEqual([...placed].sort(), [...completion.missing].sort());
  placed.forEach((m) => assert.ok(NEED_LABELS[m], m));
  assert.equal(firstOpenStep(completion), 0);
});

test('a diploma without average keeps the Parcours step open, a full file opens the report', () => {
  assert.deepEqual(missingBySteps({ missing: [], hasScore: false })[1], [NEED_SCORE]);
  assert.equal(firstOpenStep({ missing: [], hasScore: false }), 1);
  assert.equal(firstOpenStep({ missing: ['Primary field'], hasScore: true }), 2);
  assert.equal(firstOpenStep({ missing: [], hasScore: true }), REPORT_STEP);
});

test('emptied answers are emptied in Airtable, answers never filled are left alone', async () => {
  const { clearedOrientationFields } = await import('../src/lib/airtable.js');
  const { PF } = await import('../src/lib/config.js');
  const before = empty();
  before.phone = '123';
  before.studentProfile.languages = ['English'];
  before.studyPreferences.targetDegreeLevel = 'master';
  const after = structuredClone(before);
  after.phone = ' ';
  after.studentProfile.languages = [];
  assert.deepEqual(clearedOrientationFields(before, after), { [PF.phone]: null, [PF.languages]: null, [PF.languageRecordDescription]: null });
  assert.deepEqual(clearedOrientationFields(null, after), {});
});

test('an EF SET test alone does not count as an official certificate', async () => {
  const { computeScore } = await import('../src/lib/orientationItaly/orientationEngine.js');
  const language = (cert) => computeScore({ form: { tlang: 'en', rlang: 'fr' }, languages: [{ language: 'English', level: 'B2', cert }] }).criteria[1].p;
  assert.ok(language('EF SET') < language('IELTS'));
  assert.ok(language('EF SET') > language(''));
});

test('the Proposal email attaches the PDF read from Airtable', async () => {
  const { sendProposalEmail } = await import('../api/_lib/sendEmail.js');
  const original = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, options) => { sent = JSON.parse(options.body); return new Response(JSON.stringify({ id: 'mail1' }), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
  try {
    const mail = { toName: 'Ada', toEmail: 'ada@example.com', subject: 'S', body: 'Bonjour', storedFiles: [{ path: 'https://evil.example/x' }] };
    const options = { storedFiles: [{ filename: 'P.pdf', path: 'https://files.example/P.pdf' }], plainText: true };
    assert.equal((await sendProposalEmail(mail, { RESEND_API_KEY: 'test' }, options)).status, 200);
    assert.equal(sent.text, 'Bonjour');
    assert.deepEqual(sent.attachments.map((a) => [a.filename, a.path]), [['P.pdf', 'https://files.example/P.pdf']]);
    await sendProposalEmail(mail, { RESEND_API_KEY: 'test' });
    assert.ok(!sent.attachments, 'an address sent by the browser is ignored');
  } finally { globalThis.fetch = original; }
});

test('the email route picks the PDF in the student record; an unknown PDF sends no email', async () => {
  const { default: handler } = await import('../api/send-email.js');
  const { PF } = await import('../src/lib/config.js');
  const env = { AIRTABLE_API_KEY: 'test', RESEND_API_KEY: 'test', NODE_ENV: 'production', APP_ORIGIN: 'https://dashboard.example' };
  const original = globalThis.fetch;
  const sent = [];
  const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.includes('resend.com')) { sent.push(JSON.parse(init.body)); return json({ id: 'mail1' }); }
    if (url.includes('/rec12345678901234')) return json({ fields: { [PF.orientationReport]: [{ id: 'att1', filename: 'P.pdf', url: 'https://files.example/P.pdf' }] } });
    if (url.endsWith('/recEditor')) return json({ id: 'recEditor', fields: { username: 'editor', is_active: true, role: 'Editor' } });
    if (init.method === 'POST') return json({ id: 'recHistory' });
    return json({ records: [{ id: 'recSession', fields: { user: ['recEditor'], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
  };
  const call = async (attachmentId) => {
    const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    await handler({
      method: 'POST', url: '/api/send-email',
      headers: { host: 'dashboard.example', origin: 'https://dashboard.example', cookie: `jeexpert_session=${'cc'.repeat(32)}` },
      body: { toName: 'Ada', toEmail: 'ada@example.com', subject: 'S', body: 'Bonjour', orientationReport: { studentId: 'rec12345678901234', attachmentId } },
    }, res, env);
    return res.code;
  };
  try {
    assert.equal(await call('attOther'), 404);
    assert.equal(sent.length, 0);
    assert.equal(await call('att1'), 200);
    assert.equal(sent[0].attachments[0].path, 'https://files.example/P.pdf');
  } finally { globalThis.fetch = original; }
});
