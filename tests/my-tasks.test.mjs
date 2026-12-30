import test from 'node:test';
import assert from 'node:assert/strict';
import { agentTask, agentProgress } from '../src/lib/smartProspection.js';

const AMEL = { id: 'recAmel', name: 'Amel' }, BILEL = { id: 'recBilel', name: 'Bilel' };
const campaign = { id: 'recTask', name: 'FB01 janvier', source: 'FB01', start: '2026-12-10', includeRecalls: true, goalCalls: 5, goalInterested: 0, agents: [{ ...AMEL, goalInterested: 1, goalBooked: 1 }, BILEL] };
const now = '2026-12-21T10:00', nowMs = Date.parse('2026-12-21T09:00:00.000Z');
const call = extra => ({ reachable: 'Joignable', detail: 'Disponible pour parler', at: '2026-12-15T09:00:00.000Z', status: '', recallDate: '', recallTime: '', recallAssignee: '', ...extra });
const lead = (id, extra) => ({ id, source: 'FB01', campaignId: 'recTask', assignedToId: AMEL.id, status: '', convertedStudentId: '', createdAt: '2026-12-01T00:00:00.000Z', history: [], ...extra });
const leads = [
  lead('new'),
  lead('old-call', { history: [call({ at: '2026-12-02T09:00:00.000Z' })] }),
  lead('later', { status: 'Intéressé', history: [call({ detail: 'Rappeler', recallDate: '2026-12-25', recallTime: '14:00', recallAssignee: 'Amel' })] }),
  lead('booked', { history: [call()] }),
  lead('refused', { status: 'Non intéressé', history: [call()] }),
  lead('bilel', { assignedToId: BILEL.id }),
  lead('bilel-recall-for-amel', { assignedToId: BILEL.id, history: [call({ detail: 'Rappeler', recallDate: '2026-12-21', recallTime: '09:00', recallAssignee: 'Amel' })] }),
  lead('nobody', { assignedToId: '', campaignId: '' }),
  lead('other-task', { campaignId: 'recElse' }),
];
const booked = new Map([['booked', { bookingStatus: 'Scheduled' }]]);

test('a task lists each student of the agent once, those to call first, never those of others', () => {
  const task = agentTask(campaign, AMEL, leads, { booked, now, nowMs });
  const ids = task.leads.map(item => item.id);
  assert.deepEqual(ids.slice(0, 3), ['bilel-recall-for-amel', 'old-call', 'new']);
  assert.deepEqual([...ids].sort(), ['bilel-recall-for-amel', 'booked', 'later', 'new', 'old-call', 'refused']);
  assert.equal(task.due.length, 3);
  assert.deepEqual(task.why.get('bilel-recall-for-amel'), { due: true, text: 'À appeler : rappel à 09:00' });
  assert.equal(task.why.get('later').due, false);
  assert.match(task.why.get('later').text, /Rappel prévu le 25\/12 à 14:00/);
  assert.equal(task.why.size, ids.length);
});

test('goals count only the agent’s students of this task, and calls since it started', () => {
  const { total, progress, targets, reached } = agentProgress(campaign, AMEL.id, leads.filter(item => item.source === 'FB01'), booked);
  assert.equal(total, 5);
  assert.deepEqual(progress, { called: 3, interested: 1, booked: 1 });
  assert.deepEqual(targets, { called: 5, interested: 1, booked: 1 });
  assert.equal(reached, false);
});

test('a lead already interested before the task counts only once called again', () => {
  const before = lead('x', { status: 'Intéressé', history: [call({ at: '2026-12-02T09:00:00.000Z' })] });
  assert.equal(agentProgress(campaign, AMEL.id, [before], new Map()).progress.interested, 0);
  assert.equal(agentProgress(campaign, AMEL.id, [{ ...before, history: [call(), ...before.history] }], new Map()).progress.interested, 1);
});

test('a task without students has nothing to call and is not reached', () => {
  const task = agentTask(campaign, AMEL, [], { booked: new Map(), now, nowMs });
  assert.deepEqual([task.leads, task.due, task.reached], [[], [], false]);
});
