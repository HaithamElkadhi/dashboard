import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMetrics, periodStart } from '../src/lib/facebookAdsMetrics.js';

const now = new Date('2026-12-07T15:00:00');
const call = (at, fields) => ({ id: at + JSON.stringify(fields), at, calledBy: 'Sara', ...fields });
const leads = [
  { id: 'a', registeredBy: 'Sara', createdAt: '2026-12-07T09:00:00', age: 22, diplomas: ['Bac'], status: 'Intéressé',
    history: [call('2026-12-07T10:00:00', { reachable: 'Joignable', detail: 'Disponible pour parler', status: 'Intéressé' })] },
  { id: 'b', registeredBy: 'Ali', createdAt: '2026-12-01T09:00:00', age: 40, diplomas: ['Bac'], status: 'Hésite',
    history: [call('2026-12-06T10:00:00', { reachable: 'Joignable', detail: 'Rappeler', recallDate: '2026-12-09' }),
      call('2026-11-01T10:00:00', { reachable: 'Injoignable', detail: 'Sonne' })] },
  { id: 'c', registeredBy: 'Ali', createdAt: '2026-10-01T09:00:00', age: null, diplomas: [], status: '', history: [] },
];

test('period start counts today as day one', () => {
  assert.equal(periodStart('today', now), '2026-12-07');
  assert.equal(periodStart('7d', now), '2026-12-01');
  assert.equal(periodStart('all', now), null);
});

test('activity follows the period, pipeline does not', () => {
  const week = computeMetrics(leads, '7d', now);
  assert.equal(week.newLeads, 2);
  assert.equal(week.calls, 2);
  assert.equal(week.reachableRate, 100);
  assert.equal(week.talked, 1);
  assert.equal(week.upcomingRecalls, 1);
  assert.equal(week.neverContacted, 1);
  assert.deepEqual(week.status, { 'Intéressé': 1, 'Hésite': 1, 'Non intéressé': 0 });
  assert.deepEqual(week.qualification, { qualified: 1, unqualified: 1, incomplete: 1 });
  assert.equal(week.qualifiedRate, 50);
  assert.equal(week.qualifiedInterested, 1);

  const all = computeMetrics(leads, 'all', now);
  assert.equal(all.calls, 3);
  assert.equal(all.reachableRate, 67);
  assert.equal(computeMetrics([], 'all', now).reachableRate, null);
});

test('per-agent rows count calls by caller and leads by registrant', () => {
  const [sara, ali] = computeMetrics(leads, 'all', now).agents;
  assert.deepEqual(sara, { name: 'Sara', added: 1, calls: 3, reachable: 2, interested: 1, recalls: 1 });
  assert.deepEqual(ali, { name: 'Ali', added: 2, calls: 0, reachable: 0, interested: 0, recalls: 0 });
});
