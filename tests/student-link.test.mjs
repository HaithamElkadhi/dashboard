import test from 'node:test';
import assert from 'node:assert/strict';
import { studentFormLink, studentFormMessage } from '../src/lib/orientationItaly/studentLink.js';
import { bookingWhatsAppLink } from '../src/lib/bookings/emailTemplates.js';

const link = studentFormLink('recAAAAAAAAAAAAAA');
test('the personal link opens the form of this student only', () => {
  assert.equal(link, 'https://forms.jeexpert.com/orientation-italy/recAAAAAAAAAAAAAA');
  assert.match(studentFormMessage('Sara Test', link), /^Bonjour Sara,\n/);
  assert.match(studentFormMessage('', link), /^Bonjour,\n/);
  assert.match(studentFormMessage('+216 20 000 000', link), /^Bonjour,\n/, 'a phone is not a name');
  assert.ok(studentFormMessage('Sara', link).split('\n').includes(link), 'alone on its line, so it stays clickable');
});
test('WhatsApp opens with the message and the link', () => {
  const url = new URL(bookingWhatsAppLink({ phone: '20 000 000' }, studentFormMessage('Sara', link)));
  assert.equal(url.pathname, '/21620000000');
  assert.ok(url.searchParams.get('text').includes(link));
  assert.equal(bookingWhatsAppLink({ phone: '' }, 'x'), null);
});

test('a CRM lead gets its file with one name, or with its phone when there is none', async () => {
  globalThis.window ??= { dispatchEvent() {} };
  const { createLeadProspect } = await import('../src/lib/airtable.js');
  const { PF } = await import('../src/lib/config.js');
  const { leadToStudent } = await import('../src/lib/facebookAds.js');
  const original = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, options = {}) => { sent = JSON.parse(options.body).fields; return { ok: true, status: 200, json: async () => ({ id: 'recNEW', fields: {} }) }; };
  const names = async lead => { await createLeadProspect(leadToStudent({ phone: '+21620000000', history: [], ...lead })); return [sent[PF.name], sent[PF.surname]]; };
  try {
    assert.deepEqual(await names({ firstName: 'Sara', lastName: 'Test' }), ['Sara', 'Test']);
    assert.deepEqual(await names({ firstName: 'Sara' }), ['Sara', undefined]);
    assert.deepEqual(await names({ lastName: 'Test' }), [undefined, 'Test']);
    assert.deepEqual(await names({}), ['+21620000000', undefined]);
  } finally { globalThis.fetch = original; }
});

test('saving an open file writes only what changed, so the answers the student just sent are kept', async () => {
  globalThis.window ??= { dispatchEvent() {} };
  const { saveOrientationToAirtable, fetchOrientationFromProspect } = await import('../src/lib/airtable.js');
  const { PF } = await import('../src/lib/config.js');
  const record = { id: 'recAAAAAAAAAAAAAA', fields: { [PF.name]: 'Sara', [PF.surname]: 'Test', [PF.phone]: '+21620000000', [PF.previousStudies]: 'Info' } };
  const writes = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'PATCH') {
      const body = JSON.parse(options.body);
      const fields = body.fields || body.records[0].fields;
      writes.push(fields); Object.assign(record.fields, fields);
    }
    return { ok: true, status: 200, json: async () => structuredClone(record) };
  };
  try {
    const open = await fetchOrientationFromProspect(record.id);
    // Meanwhile the student answers with the personal link.
    Object.assign(record.fields, { [PF.primaryFieldOfStudy]: 'Informatique', [PF.previousStudies]: 'Maths', [PF.email]: 'sara@example.com' });
    const edited = structuredClone(open);
    edited.phone = '+21621111111';
    await saveOrientationToAirtable(edited, open);
    assert.deepEqual(writes, [{ [PF.phone]: '+21621111111' }]);
    assert.equal(record.fields[PF.previousStudies], 'Maths');
    assert.equal(record.fields[PF.email], 'sara@example.com');
    await saveOrientationToAirtable(edited, edited);
    assert.equal(writes.length, 1, 'nothing changed: nothing written');
  } finally { globalThis.fetch = original; }
});
