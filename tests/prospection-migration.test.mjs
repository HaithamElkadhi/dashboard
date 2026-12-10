import test from 'node:test';
import assert from 'node:assert/strict';
import { crmFieldsFromProspection, crmCallFields, planLeads, callLeadId } from '../src/lib/prospectionMigration.js';
import { FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALL_FIELDS as C } from '../src/lib/facebookAds.js';

const record = (id, fields) => ({ id, createdTime: '2026-10-12T15:46:13.000Z', fields });

test('Prospection lead → CRM lead with source LOST2026', () => {
  const fields = crmFieldsFromProspection(record('recOld1', { Nom: 'El Feni', 'Prénom': 'Fedi', Email: 'fedi@x.tn', 'Phone Number': '216 55 253 178',
    'Intérêt': 'Intéressé', 'Source prospection': 'Prospects', 'Follow-up Date': '2026-11-02', 'Last Contacted': '2026-10-20T10:00:00.000Z' }));
  assert.equal(fields[F.source], 'LOST2026');
  assert.equal(fields[F.prospectionLeadId], 'recOld1');
  assert.equal(fields[F.firstName], 'Fedi');
  assert.equal(fields[F.lastName], 'El Feni');
  assert.equal(fields[F.email], 'fedi@x.tn');
  assert.equal(fields[F.status], 'Intéressé');
  assert.equal(fields[F.createdAt], '2026-10-12T15:46:13.000Z');
  assert.match(fields[F.note], /Ancienne source : Prospects/);
  assert.match(fields[F.note], /Date de rappel : 02\/11\/2026/);
});

test('Injoignable and Non contacté get no CRM status', () => {
  const injoignable = crmFieldsFromProspection(record('r2', { Nom: 'A', 'Intérêt': 'Injoignable' }));
  assert.equal(injoignable[F.status], undefined);
  assert.equal(injoignable[F.lastContact], 'Injoignable');
  const fresh = crmFieldsFromProspection(record('r3', { Nom: 'B', 'Intérêt': 'Non contacté', Email: 'not-an-email' }));
  assert.equal(fresh[F.status], undefined);
  assert.equal(fresh[F.email], undefined);
});

test('duplicates by phone are skipped and already-copied leads are not copied twice', () => {
  const old = [record('o1', { Nom: 'A', 'Phone Number': '+216 95 738 358' }), record('o2', { Nom: 'B', 'Phone Number': '22 111 222' }),
    record('o3', { Nom: 'C', 'Phone Number': '22111222' }), record('o4', { Nom: 'D' })];
  const plan = planLeads(old, [{ id: 'crm1', phone: '216 95 738 358' }, { id: 'crm9', phone: '', prospectionLeadId: 'o4' }]);
  assert.deepEqual(plan.create.map(item => item.record.id), ['o2']);
  assert.deepEqual(plan.duplicates.map(item => [item.record.id, item.crmLeadId]), [['o1', 'crm1'], ['o3', 'pending:o2']]);
});

test('old calls link by Lead ID, or by phone + name, and map to CRM history', () => {
  const old = [record('o1', { Name: 'Fedi El Feni', 'Phone Number': '216 55 253 178' })];
  assert.equal(callLeadId({ fields: { 'Lead ID': 'o9' } }, old), 'o9');
  assert.equal(callLeadId({ fields: { 'Full Name': 'Fedi El Feni', 'Phone number': '216 55 253 178' } }, old), 'o1');
  const fields = crmCallFields({ id: 'call1', fields: { 'Intérêt': 'Injoignable', 'Canal of Call': 'WhatsApp', Comment: 'pas de réponse', 'Called By': 'Eya', 'Date et Heure': '2026-10-20T10:00:00.000Z' } },
    { id: 'crmA', name: 'Fedi El Feni', phone: '216 55 253 178' });
  assert.equal(fields[C.leadId], 'crmA');
  assert.equal(fields[C.result], 'WhatsApp – Injoignable');
  assert.equal(fields[C.reachable], 'Injoignable');
  assert.equal(fields[C.prospectionCallId], 'call1');
  assert.equal(fields[C.note], 'pas de réponse');
});
