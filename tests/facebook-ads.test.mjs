import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFacebookInput, facebookLeadError, facebookLeadFromRecord, phoneKey, FACEBOOK_ADS_FIELDS as F } from '../src/lib/facebookAds.js';

test('validates phone, name and age', () => {
  const ok = normalizeFacebookInput({ phone: ' +216 22 333 444 ', lastName: ' Ben  Ali ', firstName: '', age: '21', city: 'Sfax' });
  assert.deepEqual(ok, { phone: '+216 22 333 444', lastName: 'Ben Ali', firstName: '', age: 21, city: 'Sfax', email: '' });
  assert.equal(facebookLeadError(ok), '');
  assert.match(facebookLeadError({ ...ok, phone: 'abc' }), /téléphone/);
  assert.match(facebookLeadError({ ...ok, phone: '123' }), /téléphone/);
  assert.equal(facebookLeadError({ ...ok, lastName: '', firstName: '' }), ''); // name is optional
  assert.match(facebookLeadError({ ...ok, age: 5 }), /Âge/);
  assert.match(facebookLeadError({ ...ok, age: 21.5 }), /Âge/);
  assert.equal(facebookLeadError({ ...ok, age: null, city: '' }), '');
});

test('phone key ignores formatting for duplicate detection', () => {
  assert.equal(phoneKey('+216 22-333-444'), phoneKey('00216 22 333 444'));
});

test('maps Airtable records by field id', () => {
  const lead = facebookLeadFromRecord({ id: 'recX', createdTime: '2026-01-01T00:00:00.000Z', fields: { [F.phone]: '+21622333444', [F.lastName]: 'Ben Ali', [F.age]: 22 } });
  assert.deepEqual(lead, { id: 'recX', phone: '+21622333444', lastName: 'Ben Ali', firstName: '', age: 22, city: '', registeredBy: '', registeredById: '', createdAt: '2026-01-01T00:00:00.000Z', lastContact: '', lastContactAt: '', diplomas: [], studyFields: [], status: '', note: '', convertedStudentId: '', convertedBy: '', source: 'FB01', email: '', assignedToId: '', assignedTo: '', campaignId: '', forcedQualification: '' });
});

test('contact outcomes follow the joignable / injoignable flow', async () => {
  const { contactError } = await import('../src/lib/facebookAds.js');
  assert.equal(contactError({ reachable: 'Joignable', detail: 'Disponible pour parler' }), '');
  assert.equal(contactError({ reachable: 'Injoignable', detail: 'Sonne' }), '');
  assert.equal(contactError({ reachable: 'Injoignable', detail: 'Ne sonne pas' }), '');
  assert.match(contactError({ reachable: 'Injoignable', detail: 'Rappeler' }), /invalide/);
  assert.match(contactError({ reachable: 'Peut-être', detail: 'Sonne' }), /invalide/);
  assert.match(contactError({ reachable: 'Joignable', detail: 'Rappeler', assignee: 'recAAAAAAAAAAAAAA' }), /date/);
  assert.match(contactError({ reachable: 'Joignable', detail: 'Rappeler', recallDate: '2026-12-08', recallTime: '09:00' }), /personne/);
  assert.equal(contactError({ reachable: 'Joignable', detail: 'Rappeler', recallDate: '2026-12-08', recallTime: '09:00', assignee: 'recAAAAAAAAAAAAAA', recallReason: 'Autre' }), '');
});

test('Rappel is a team-wide To do list next to Standup', async () => {
  const { TEAM_LISTS, isTeamList, RAPPEL_LIST } = await import('../src/lib/teamLists.js');
  assert.deepEqual(TEAM_LISTS.map(list => list.name), ['Standup', 'Rappel']);
  assert.ok(isTeamList(RAPPEL_LIST));
  assert.ok(!isTeamList('work'));
});

test('Rappeler needs a valid time', async () => {
  const { contactError, callFromRecord, FACEBOOK_CALL_FIELDS: C } = await import('../src/lib/facebookAds.js');
  const base = { reachable: 'Joignable', detail: 'Rappeler', recallDate: '2026-12-08', assignee: 'recAAAAAAAAAAAAAA' };
  assert.match(contactError(base), /heure/);
  assert.match(contactError({ ...base, recallTime: '25:00' }), /heure/);
  assert.equal(contactError({ ...base, recallTime: '14:30', recallReason: 'Autre' }), '');
  const call = callFromRecord({ id: 'recC', fields: { [C.leadId]: 'recL', [C.recallTime]: '14:30', [C.detail]: 'Rappeler' } });
  assert.equal(call.leadId, 'recL'); assert.equal(call.recallTime, '14:30');
});

test('qualification: under 35 with at least the Bac', async () => {
  const { qualification } = await import('../src/lib/facebookAds.js');
  assert.equal(qualification({ age: 22, diplomas: ['Bac'] }), 'qualified');
  assert.equal(qualification({ age: 34, diplomas: ['Master (Bac+5)'] }), 'qualified');
  assert.equal(qualification({ age: 35, diplomas: ['Bac'] }), 'unqualified');
  assert.equal(qualification({ age: 20, diplomas: [] }), 'unqualified');
  assert.equal(qualification({ age: 20, diplomas: ['Autre'] }), 'unqualified');
  assert.equal(qualification({ age: null, diplomas: ['Bac'] }), 'incomplete');
});

test('profile from "Disponible pour parler" is validated', async () => {
  const { profileFromInput } = await import('../src/lib/facebookAds.js');
  const input = { lastName: 'Ben Ali', firstName: 'Sami', age: '21', city: 'Sfax', diplomas: ['Bac', 'Licence (Bac+3)'], studyFields: ['Informatique'], note: ' Veut Milan ', status: 'Intéressé' };
  const [profile, error] = profileFromInput(input);
  assert.equal(error, '');
  assert.equal(profile.age, 21); assert.equal(profile.note, 'Veut Milan');
  assert.match(profileFromInput({ ...input, status: '' })[1], /Intéressé/);
  assert.match(profileFromInput({ ...input, diplomas: ['PhD'] })[1], /Diplômes/);
  assert.match(profileFromInput({ ...input, diplomas: ['Bac', 'Bac'] })[1], /Diplômes/);
  assert.match(profileFromInput({ ...input, studyFields: 'Droit' })[1], /Domaines/);
});

test('edit form may leave the status empty but still validates the lists', async () => {
  const { profileExtrasError } = await import('../src/lib/facebookAds.js');
  const ok = { diplomas: ['Bac'], studyFields: ['Droit'], note: '', status: '' };
  assert.equal(profileExtrasError(ok), '');
  assert.equal(profileExtrasError({ ...ok, status: 'Hésite' }), '');
  assert.match(profileExtrasError(ok, { statusRequired: true }), /Intéressé/);
  assert.match(profileExtrasError({ ...ok, status: 'Peut-être' }), /Intéressé/);
  assert.match(profileExtrasError({ ...ok, diplomas: ['PhD'] }), /Diplômes/);
});

test('WhatsApp invite only for interested and qualified leads, with the orientation form', async () => {
  const { canInviteOnWhatsApp, whatsappInviteLink } = await import('../src/lib/facebookAds.js');
  const lead = { phone: '+39 349 158 8131', firstName: 'Haitham', lastName: 'Elkadhi', age: 25, diplomas: ['Bac'], status: 'Intéressé' };
  assert.ok(canInviteOnWhatsApp(lead));
  assert.ok(!canInviteOnWhatsApp({ ...lead, status: 'Hésite' }));
  assert.ok(!canInviteOnWhatsApp({ ...lead, age: 40 }));
  const url = new URL(whatsappInviteLink({ ...lead, phone: '0039 349 158 8131' }));
  assert.equal(url.origin + url.pathname, 'https://wa.me/393491588131');
  const text = url.searchParams.get('text');
  assert.match(text, /^Bonjour Haitham Elkadhi,\n\nMerci pour cet échange/);
  assert.match(text, /\nhttps:\/\/forms\.jeexpert\.com\/italy\n/);
  assert.match(text, /nous sommes là pour vous/);
});

test('table WhatsApp opens a plain chat', async () => {
  const { whatsappChatLink } = await import('../src/lib/facebookAds.js');
  assert.equal(whatsappChatLink({ phone: '+39 349 158 8131' }), 'https://wa.me/393491588131');
  assert.equal(whatsappChatLink({ phone: '12345' }), null);
});

test('missed-call WhatsApp message asks to call back the Tunisian number', async () => {
  const { whatsappMissedCallLink } = await import('../src/lib/facebookAds.js');
  const url = new URL(whatsappMissedCallLink({ phone: '+216 22 333 444', firstName: 'Sami', lastName: 'Ben Ali' }));
  assert.equal(url.pathname, '/21622333444');
  const text = url.searchParams.get('text');
  assert.match(text, /^Bonjour Sami Ben Ali, nous avons tenté de vous appeler/);
  assert.match(text, /université publique en Italie et une bourse/);
  assert.match(text, /\+216 50 511 915/);
});

test('converted leads keep the Students record id, and convert pre-fills the lead form', async () => {
  const { facebookLeadToLeadForm } = await import('../src/lib/facebookAds.js');
  const lead = facebookLeadFromRecord({ id: 'recLeadAAAAAAAAAAA', fields: {
    [F.phone]: '+216 50 000 000', [F.firstName]: 'Sami', [F.convertedStudentId]: 'recStudentAAAAAAA', [F.convertedBy]: 'Eya' } });
  assert.equal(lead.convertedStudentId, 'recStudentAAAAAAA');
  assert.equal(lead.convertedBy, 'Eya');
  assert.equal(facebookLeadFromRecord({ id: 'recLeadBBBBBBBBBBB', fields: {} }).convertedStudentId, '');
  const form = facebookLeadToLeadForm({ firstName: 'Sami', lastName: 'Ben Ali', phone: '+216', age: 22, city: 'Sfax',
    diplomas: ['Bac', 'Licence (Bac+3)', 'Autre'], studyFields: ['Informatique', 'Autre'] });
  assert.deepEqual(form.diplomas, ['Bac', 'Licence']);
  assert.equal(form.interests, 'Informatique');
  assert.equal(facebookLeadToLeadForm({ status: 'Intéressé' }).interestLevel, 'Élevé');
  assert.equal(facebookLeadToLeadForm({ status: 'Hésite' }).interestLevel, 'Moyen');
  assert.equal(facebookLeadToLeadForm({ status: 'Non intéressé' }).interestLevel, 'Faible');
  assert.equal(facebookLeadToLeadForm({}).interestLevel, '');
});

test('convert carries the email, the CRM note and a summary of the calls', async () => {
  const { facebookLeadToLeadForm } = await import('../src/lib/facebookAds.js');
  const form = facebookLeadToLeadForm({ email: 'sami@example.com', note: 'Veut partir en septembre', history: [
    { at: '2026-12-22T09:30:00.000Z', reachable: 'Joignable', detail: 'Disponible pour parler', status: 'Intéressé', note: 'Budget OK', calledBy: 'Nada' },
    { at: '2026-12-20T15:00:00.000Z', reachable: 'Injoignable', detail: 'Sonne', calledBy: 'Nada' },
  ] });
  assert.equal(form.email, 'sami@example.com');
  assert.equal(form.note, 'Veut partir en septembre\n\nAppels :\n- 22/12/2026 Joignable – Disponible pour parler · Intéressé · Nada · Budget OK\n- 20/12/2026 Injoignable – Sonne · Nada');
  assert.equal(facebookLeadToLeadForm({}).note, '');
});

test('CRM source: FB01 by default, codes are cleaned', async () => {
  const { normalizeSource, emptyFacebookLead } = await import('../src/lib/facebookAds.js');
  assert.equal(normalizeSource(''), 'FB01');
  assert.equal(normalizeSource(undefined), 'FB01');
  assert.equal(normalizeSource(' ig02 '), 'IG02');
  assert.equal(normalizeSource('tk 01!'), 'TK01');
  assert.equal(emptyFacebookLead().source, 'FB01');
  const { LEAD_SOURCES, sourceLabel } = await import('../src/lib/facebookAds.js');
  assert.deepEqual(Object.values(LEAD_SOURCES), ['Personal Contact', 'Partner', 'Facebook', 'Instagram']);
  for (const code of Object.keys(LEAD_SOURCES)) assert.equal(normalizeSource(code), code); // saved as it is
  assert.deepEqual(['PERSONAL-CONTACT', 'FB01', 'SALON01'].map(sourceLabel), ['Personal Contact', 'FB01 – Facebook Ads', 'SALON01']);
  assert.equal(facebookLeadFromRecord({ id: 'recZ', fields: { [F.source]: 'IG02' } }).source, 'IG02');
});

test('a recall needs a known reason and a short description', async () => {
  const { contactError, RECALL_REASONS } = await import('../src/lib/facebookAds.js');
  const base = { reachable: 'Joignable', detail: 'Rappeler', recallDate: '2026-12-08', recallTime: '09:00', assignee: 'recAAAAAAAAAAAAAA' };
  assert.match(contactError(base), /motif/);
  assert.match(contactError({ ...base, recallReason: 'Inventé' }), /motif/);
  assert.match(contactError({ ...base, recallReason: RECALL_REASONS[0].value, recallNote: 'x'.repeat(501) }), /500/);
  assert.equal(contactError({ ...base, recallReason: RECALL_REASONS[0].value, recallNote: 'Rappeler après 18h' }), '');
});

test('the recall reason sets the task title, priority and notes', async () => {
  const { recallTask, RECALL_REASONS } = await import('../src/lib/facebookAds.js');
  const hot = RECALL_REASONS.find(reason => reason.pri === 3);
  const task = recallTask({ name: 'Sami Ben Ali', phone: '+21620000001', city: 'Sfax', source: 'FB01', time: '10:00', reason: hot.value, note: 'Veut le prix du Master', calledBy: 'Amel' });
  assert.equal(task.title, `Rappeler Sami Ben Ali à 10:00 – ${hot.value}`);
  assert.equal(task.pri, 3);
  assert.equal(task.notes, `Motif : ${hot.value}\nVeut le prix du Master\n\nTéléphone : +21620000001\nVille : Sfax\nSource : FB01\nContacté par Amel`);
  assert.equal(recallTask({ phone: '+21620000001', time: '09:00', reason: RECALL_REASONS[0].value, calledBy: 'Amel' }).title, `Rappeler +21620000001 à 09:00 – ${RECALL_REASONS[0].value}`);
});

test('only a booked, qualified and interested lead can be converted', async () => {
  const { conversionMissing } = await import('../src/lib/facebookAds.js');
  const ready = { age: 22, diplomas: ['Bac'], status: 'Intéressé' };
  assert.deepEqual(conversionMissing(ready, true), []);
  assert.deepEqual(conversionMissing(ready, false), ['booké']);
  assert.deepEqual(conversionMissing({ ...ready, age: null }, true), ['qualifié']);
  assert.deepEqual(conversionMissing({ ...ready, age: 40 }, true), ['qualifié']);
  assert.deepEqual(conversionMissing({ ...ready, status: 'Hésite' }, true), ['intéressé']);
  assert.deepEqual(conversionMissing({ diplomas: [], status: '' }, false), ['booké', 'qualifié', 'intéressé']);
});

test('a converted lead carries its CRM answers to the fields Orientation reads', async () => {
  const { leadToStudent } = await import('../src/lib/facebookAds.js');
  const student = leadToStudent({ firstName: 'Sami', lastName: 'Ben Ali', phone: '+21650000000', email: 'sami@example.com', age: 22, city: 'Sfax',
    diplomas: ['Bac', 'Licence (Bac+3)', 'Autre'], studyFields: ['Informatique', 'Droit'], status: 'Intéressé', note: 'Veut Milan', history: [] });
  assert.equal(student.declaredAge, 22);
  assert.deepEqual(student.profile.obtainedDiploma, ['Bac', 'Licence']);
  assert.deepEqual(student.preferences, { fieldOfStudyPrimary: 'Informatique', alternativeField: 'Droit' });
  assert.equal(student.interestLevel, 'Élevé');
  assert.match(student.profile.note, /Sfax/); assert.match(student.profile.note, /Veut Milan/); assert.match(student.profile.note, /autre diplôme/);
  const empty = leadToStudent({ firstName: 'A', lastName: 'B', phone: '1' });
  assert.equal(empty.declaredAge, null); assert.equal(empty.preferences.fieldOfStudyPrimary, '');
});

test('a Students record is still a CRM lead until it moves past Lead', async () => {
  const { isStudentLead } = await import('../src/lib/facebookAds.js');
  assert.equal(isStudentLead({ situations: ['Lead'] }), true);
  assert.equal(isStudentLead({ situations: [] }), true);
  assert.equal(isStudentLead({ situations: ['Lead', 'Prospect'] }), false);
  assert.equal(isStudentLead({ situations: ['Lost'] }), false);
});

test('invoices of a person add up to paid, due and late amounts per currency', async () => {
  const { paymentTotals } = await import('../src/lib/facebookAds.js');
  const pay = (status, amount, currency = 'EUR', dueDate = '') => ({ status, amount, currency, dueDate });
  assert.deepEqual(paymentTotals([pay('À payer', 200), pay('Payé', 100), pay('Payé', 50), pay('Payé', 300, 'TND'), pay('Exonéré', 80),
    pay('À payer', 70, 'EUR', '2026-12-01'), pay('En retard', 30), pay('À payer', 0)], '2026-12-27'), [
    { kind: 'paid', currency: 'EUR', amount: 150 }, { kind: 'paid', currency: 'TND', amount: 300 },
    { kind: 'due', currency: 'EUR', amount: 200 }, { kind: 'late', currency: 'EUR', amount: 100 }]);
  assert.deepEqual(paymentTotals([], '2026-12-27'), []);
});
