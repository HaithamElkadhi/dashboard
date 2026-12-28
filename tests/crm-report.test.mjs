import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, compareLabel, crmEvents, dayReport, daySentences, reportText } from '../src/lib/crmReport.js';

// Tunis is UTC+1.
let n = 0;
const call = (at, extra = {}) => ({ id: `c${n += 1}`, at, reachable: 'Joignable', detail: 'Disponible pour parler', status: '', calledBy: 'Amal', ...extra });
const lead = (id, history = [], extra = {}) => ({ id, firstName: 'Secret', lastName: id, phone: '1', source: 'FB01', createdAt: '2026-12-01T09:00:00Z', registeredBy: 'Amal', history, activities: [], ...extra });
const now = '2026-12-28T15:00';
const report = (data, day = '2026-12-28') => dayReport(crmEvents({ leads: [], ...data }), day, now);

test('people are counted once, calls each time, with the last status noted that day', () => {
  const found = report({ leads: [
    lead('a', [call('2026-12-28T10:00:00Z', { status: 'Intéressé' }), call('2026-12-28T08:00:00Z', { status: 'Hésite' })]),
    lead('b', [call('2026-12-28T09:10:00Z', { reachable: 'Injoignable', calledBy: 'Bilel' })]),
  ] });
  assert.deepEqual([found.calls, found.called, found.reached, found.reachedRate, found.interested, found.hesitant], [3, 2, 1, 50, 1, 0]);
  assert.deepEqual(found.agents, [{ name: 'Amal', calls: 2, reached: 1, interested: 1 }, { name: 'Bilel', calls: 1, reached: 0, interested: 0 }]);
  assert.deepEqual(found.hours.filter(row => row.calls).map(row => [row.hour, row.calls, row.reached]), [[9, 1, 1], [10, 1, 0], [11, 1, 1]]);
});

test('the day changes at midnight in Tunis', () => {
  const leads = [lead('a', [call('2026-12-27T23:30:00Z')])];
  assert.equal(report({ leads }).calls, 1);
  assert.equal(report({ leads }, '2026-12-27').calls, 0);
});

test('today is compared up to the same time, with the last day that had calls', () => {
  const friday = [call('2026-12-25T09:00:00Z'), call('2026-12-25T16:00:00Z')];
  const found = report({ leads: [lead('a', [call('2026-12-28T09:00:00Z'), call('2026-12-28T09:30:00Z'), ...friday])] });
  assert.equal(found.previousDay, '2026-12-25');
  assert.equal(found.previous.calls, 1);
  assert.equal(compareLabel(found), 'vendredi à la même heure');
  assert.match(daySentences(found).join(' '), /1 appel de plus que vendredi à la même heure/);
  assert.equal(report({ leads: [lead('a', friday)] }, '2026-12-26').previous.calls, 2);
  assert.equal(report({ leads: [] }).previous, null);
  const yesterday = report({ leads: [lead('a', [call('2026-12-28T09:00:00Z'), call('2026-12-27T09:00:00Z')])] });
  assert.match(daySentences(yesterday).join(' '), /Autant d’appels qu’hier à la même heure/);
});

test('activities, bookings, invoices and an import are events, not calls', () => {
  const added = ['x', 'y', 'z'].map(id => lead(id, [], { createdAt: '2026-12-28T08:00:20Z' }));
  added[0].activities = [call('2026-12-28T09:00:00Z', { label: 'Visite au bureau', channel: 'Activité' })];
  const found = report({ leads: added, bookings: [{ booking: { id: 'b', createdTime: '2026-12-28T10:00:00Z' }, lead: added[0] }], invoices: [{ payment: { id: 'p', createdTime: '2026-12-28T11:00:00Z' }, lead: added[0] }, { payment: { id: 'q', createdTime: null }, lead: added[1] }] });
  assert.deepEqual([found.calls, found.activities, found.bookings, found.invoices, found.newLeads], [0, 1, 1, 1, 3]);
  assert.deepEqual(found.timeline.map(event => [event.kind, event.count]), [['invoice', 1], ['booking', 1], ['activity', 1], ['lead', 3]]);
});

test('empty days, week strip, and the copied text has no student name', () => {
  assert.deepEqual(daySentences(report({})), ['Rien d’enregistré pour l’instant aujourd’hui.']);
  assert.deepEqual(daySentences(report({}, '2026-12-20')), ['Aucune activité enregistrée ce jour-là.']);
  assert.equal(report({}, '2026-12-25').week.at(-1).day, '2026-12-28');
  assert.equal(report({}, '2026-12-10').week.at(-1).day, '2026-12-10');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  const text = reportText(report({ leads: [lead('a', [call('2026-12-28T10:00:00Z')])] }));
  assert.match(text, /Amal : 1 appel, 1 joint, 0 intéressé/);
  assert.doesNotMatch(text, /Secret/);
});
