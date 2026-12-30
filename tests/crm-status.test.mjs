import test from 'node:test';
import assert from 'node:assert/strict';
import { crmStatus as shown, hasPaid, quickChanges, STATUSES, CRM_STATUSES } from '../src/lib/facebookAds.js';
import { waitingForInvoice } from '../src/lib/crmFilters.js';
import { isOpenLead, pendingRecalls, queueOverview } from '../src/lib/smartProspection.js';
import { crmEvents, dayReport } from '../src/lib/crmReport.js';

test('the invoices decide "Facturé" and "Payé", the team decides the rest', () => {
  const crmStatus = (...input) => shown(...input).status, lead = { status: 'Intéressé' };
  assert.equal(crmStatus(lead), 'Intéressé');
  assert.equal(crmStatus(lead, { invoiced: true }), 'Facturé');
  assert.equal(crmStatus(lead, { invoiced: true, paid: true }), 'Payé');
  assert.equal(crmStatus({ status: 'Perdu' }, { invoiced: true }), 'Perdu');
  assert.equal(crmStatus({ status: 'Perdu' }, { invoiced: true, paid: true }), 'Payé');
  assert.equal(crmStatus({ status: '' }), '');
  for (const status of STATUSES) assert.ok(CRM_STATUSES.includes(crmStatus({ status })));
});

test('not qualified, or Lost in Students, is automatically "Perdu"', () => {
  const old = { status: 'Intéressé', age: 40, diplomas: ['Bac'] };
  assert.deepEqual(shown(old), { status: 'Perdu', why: 'non qualifié' });
  assert.equal(shown({ ...old, status: 'Non intéressé' }).status, 'Perdu');
  assert.equal(shown({ ...old, forcedQualification: 'qualified' }).status, 'Intéressé');
  assert.equal(shown({ status: '', forcedQualification: 'unqualified' }).status, 'Perdu');
  assert.equal(shown({ status: 'Hésite', age: null }).status, 'Hésite'); // still to qualify
  assert.equal(shown(old, { invoiced: true }).status, 'Facturé');
  assert.deepEqual(shown({ status: 'Intéressé' }, { lostInStudents: true, invoiced: true }), { status: 'Perdu', why: 'Lost dans Students' });
  assert.equal(shown({ status: 'Non intéressé' }, { lostInStudents: true }).status, 'Non intéressé');
  assert.equal(shown({ status: '' }, { lostInStudents: true, paid: true }).status, 'Payé');
  assert.equal(isOpenLead(old), false);
  assert.equal(isOpenLead({ ...old, lost: false }), true);
  assert.equal(isOpenLead({ status: 'Intéressé', lost: true }), false);
});

test('one payment received is enough, a bill or an empty amount is not', () => {
  assert.equal(hasPaid([{ status: 'À payer', amount: 300 }, { status: 'Payé', amount: 50 }]), true);
  assert.equal(hasPaid([{ status: 'À payer', amount: 300 }, { status: 'En retard', amount: 50 }, { status: 'Exonéré', amount: 50 }]), false);
  assert.equal(hasPaid([{ status: 'Payé', amount: 0 }]), false);
  assert.equal(hasPaid(), false);
});

test('"Perdu" can be saved by hand, the automatic statuses cannot', () => {
  assert.deepEqual(quickChanges({ status: 'Perdu' }), [{ status: 'Perdu' }, '']);
  assert.equal(quickChanges({ status: 'Facturé' })[1], 'Statut invalide.');
  assert.equal(quickChanges({ status: 'Payé' })[1], 'Statut invalide.');
});

test('a lost lead leaves the calls and the recalls, and is counted in the report', () => {
  const call = { id: 'c', at: '2026-12-28T09:00:00Z', reachable: 'Joignable', detail: 'Rappeler', recallDate: '2026-12-29', recallTime: '10:00', status: 'Perdu' };
  const lost = { id: 'l', status: 'Perdu', assignedToId: 'a', createdAt: '2026-12-01T09:00:00Z', history: [call] };
  assert.equal(isOpenLead(lost), false);
  assert.equal(pendingRecalls([lost], '2026-12-29T12:00').size, 0);
  const { due, closed } = queueOverview([lost], { agent: { id: 'a', name: 'A' }, now: '2026-12-29T12:00', nowMs: Date.parse('2026-12-29T11:00:00Z') });
  assert.deepEqual([due.length, closed[0].reason], [0, 'Perdu']);
  assert.equal(dayReport(crmEvents({ leads: [lost] }), '2026-12-28', '2026-12-29T12:00').lost, 1);
});

test('a client who already has an invoice is no longer "À facturer"', () => {
  const leads = ['new', 'billed', 'paid', 'blocked', 'unknown'].map(id => ({ id }));
  const flags = new Map([['new', { invoiced: false }], ['billed', { status: 'Facturé', invoiced: true }], ['paid', { status: 'Payé', invoiced: true }], ['blocked', { invoiced: false }]]);
  // "billed" is still a Lead in Students, so nothing else blocks it.
  assert.deepEqual([...waitingForInvoice(leads, flags, lead => (lead.id === 'blocked' ? 'Il manque : booking' : ''))], ['new', 'unknown']);
});
