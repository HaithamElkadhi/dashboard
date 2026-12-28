import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingRecalls } from '../src/lib/smartProspection.js';

const recall = (day, time) => ({ reachable: 'Joignable', detail: 'Rappeler', recallDate: day, recallTime: time });
const lead = (id, history, extra) => ({ id, status: '', history, ...extra });
const now = '2026-12-28T15:00';

test('recalls to make: late, due now and coming, whatever the booking or invoice', () => {
  const found = pendingRecalls([lead('late', [recall('2026-12-27', '10:00')]), lead('now', [recall('2026-12-28', '15:00')]),
    lead('next', [recall('2026-12-28', '15:01')]), lead('student', [recall('2026-12-30', '')], { convertedStudentId: 'recS' })], now);
  assert.deepEqual([...found].map(([id, item]) => [id, item.late]), [['late', true], ['now', true], ['next', false], ['student', false]]);
});

test('a newer call or a refusal clears the recall, an activity does not', () => {
  const old = recall('2026-12-27', '10:00');
  const found = pendingRecalls([lead('called', [{ reachable: 'Injoignable', detail: 'Sonne' }, old]), lead('refused', [old], { status: 'Non intéressé' }),
    lead('never', []), lead('none'), lead('activity', [old], { activities: [{ channel: 'Activité', at: '2026-12-28T10:00:00.000Z' }] })], now);
  assert.deepEqual([...found.keys()], ['activity']);
});
