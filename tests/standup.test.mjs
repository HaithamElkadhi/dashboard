import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStandup, callUsername, entryError, previousWorkday } from '../src/lib/standup.js';
import standup from '../api/_lib/standup.js';

test('previous working day skips the weekend', () => {
  assert.equal(previousWorkday('2026-12-04'), '2026-12-03'); // Fri -> Thu
  assert.equal(previousWorkday('2026-12-07'), '2026-12-04'); // Mon -> Fri
});

test('call author is read from "Name (username)"', () => {
  assert.equal(callUsername('yasmine ben khelifa (yasmine)'), 'yasmine');
  assert.equal(callUsername('no username'), '');
});

test('buildStandup groups done, today, overdue and calls per person', () => {
  const users = [{ id: 'recManager000000a', username: 'boss', displayName: 'Boss' }, { id: 'recSara0000000000', username: 'sara', displayName: 'Sara' }];
  const states = new Map([
    ['recManager000000a', { tasks: [
      { id: '1', title: 'Assigned done', done: true, doneAt: '2026-12-05', assignee: 'recSara0000000000' }, // Saturday, counted on Monday
      { id: '2', title: 'Assigned late', done: false, due: '2026-12-01', assignee: 'recSara0000000000' },
      { id: '3', title: 'Own today', done: false, due: '2026-12-07' },
      { id: '4', title: 'Future', done: false, due: '2026-12-09', assignee: 'recSara0000000000' },
      { id: '5', title: 'Too old', done: true, doneAt: '2026-12-03', assignee: 'recSara0000000000' },
    ] }],
  ]);
  const calls = [
    { calledBy: 'Sara (sara)', date: '2026-12-04T09:00:00Z', interest: 'Intéressé' },
    { calledBy: 'Sara (sara)', date: '2026-12-06T23:30:00Z', interest: 'Injoignable' }, // Mon 07 in Tunis -> excluded
  ];
  const { from, people } = buildStandup({ states, users, calls, date: '2026-12-07' });
  assert.equal(from, '2026-12-04');
  const [boss, sara] = people;
  assert.deepEqual(sara.done.map(t => t.title), ['Assigned done']);
  assert.deepEqual(sara.today.map(t => [t.title, t.overdue]), [['Assigned late', true]]);
  assert.equal(sara.overdue, 1);
  assert.equal(sara.calls, 1);
  assert.equal(sara.interested, 1);
  assert.deepEqual(boss.today.map(t => t.title), ['Own today']);
});

test('entry validation', () => {
  const ok = { commitment: '', blocker: '', observation: '', score: 3, present: true, tasksDone: 1, tasksToday: 0, overdue: 0, calls: 2, interested: 0 };
  assert.equal(entryError(ok), '');
  assert.notEqual(entryError({ ...ok, score: 6 }), '');
  assert.notEqual(entryError({ ...ok, calls: -1 }), '');
});

test('standup API requires a session', async () => {
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await standup({ method: 'GET', url: '/api/standup', headers: {} }, res, {});
  assert.equal(res.code, 401);
});
