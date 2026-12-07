import test from 'node:test';
import assert from 'node:assert/strict';
import todo from '../api/_lib/todo.js';
import { clean, emptyState, generateDueRoutines, generateRoutine, newRoutine, newTask, toggleTask } from '../src/components/todo/model.js';

test('monthly routines clamp to the last day and generate stable tasks only once', () => {
  const today = '2027-02-28';
  const routine = { ...newRoutine('prospection'), mode: 'month', dom: 31, name: 'Monthly checks', description: 'Review files' };
  const initial = { ...emptyState(), routines: [routine] };
  assert.equal(generateRoutine(initial, routine, '2027-02-27'), initial);
  const first = generateRoutine(initial, routine, today);
  assert.equal(first.tasks[0].id, routine.id + '@' + today);
  assert.deepEqual(first.tasks[0].subs, []);
  assert.equal(first.tasks[0].notes, 'Review files');
  assert.equal(generateRoutine(first, first.routines[0], today), first);
  assert.equal(generateRoutine(first, first.routines[0], today, true).tasks.length, 1);
});

test('weekday routines use their title and keep the selected assignee in Today', () => {
  const today = '2026-12-01';
  const state = emptyState();
  const routine = { ...newRoutine('prospection'), assignee: 'recNada', as: 'tasks' };
  assert.equal(generateRoutine(state, routine, today), state);
  const filled = { ...routine, name: 'Check Visa Status On Universitaly Plateform', description: 'Review visa decisions' };
  const result = generateDueRoutines({ ...state, routines: [filled] }, today);
  assert.deepEqual(result.tasks.map(({ due, assignee, title }) => ({ due, assignee, title })), [
    { due: today, assignee: 'recNada', title: filled.name },
  ]);
  assert.equal(result.tasks[0].notes, filled.description);
  assert.equal(generateDueRoutines(result, today), result);
  const legacy = { ...filled, description: undefined, last: today, items: [{ id: 'old', t: 'Review decisions' }] };
  const previousTask = newTask({ title: 'Review decisions', due: today, assignee: 'recNada', routine: legacy.id + '@' + today });
  const upgraded = generateDueRoutines({ ...state, routines: [legacy], tasks: [previousTask] }, today);
  assert.equal(upgraded.tasks.length, 1);
  assert.equal(upgraded.tasks[0].id, previousTask.id);
  assert.equal(upgraded.tasks[0].title, filled.name);
  assert.equal(upgraded.tasks[0].notes, 'Review decisions');
});

test('completion advances recurring tasks, resets steps and updates the daily log', () => {
  const task = newTask({ due: '2027-02-26', repeat: 'weekdays', subs: [{ id: 'step', t: 'Review', d: true }] });
  const result = toggleTask({ ...emptyState(), tasks: [task] }, task, '2027-02-26');
  const [done, next] = result.tasks;
  assert.equal(done.repeat, '');
  assert.equal(next.due, '2027-03-01');
  assert.equal(next.subs[0].d, false);
  assert.equal(result.log['2027-02-26'], 1);
  assert.equal(toggleTask(result, done, '2027-03-01').log['2027-02-26'], 0);
  assert.equal(clean({ ...result, updated: 99 }, '2027-04-27').updated, 99);
  assert.deepEqual(clean(result, '2027-04-27').tasks, [next]);
});

test('planner reads and upserts only the profile from the session, and rejects stale revisions', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let saved = null;
  let writes = 0;
  let role = 'View';
  globalThis.fetch = async (target, options) => {
    const url = new URL(target);
    if (url.pathname.endsWith('/tblJ85bJE0loqwNvU')) {
      return Response.json({ records: [{ fields: { user: ['recPlanner'], expires_at: '2099-01-01' } }] });
    }
    if (url.pathname.endsWith('/recPlanner')) {
      return Response.json({ id: 'recPlanner', fields: { username: 'test', is_active: true, role } });
    }
    assert.ok(url.pathname.endsWith('/tblTWUFQe7Fwe4gql'));
    if (options.method === 'PATCH') {
      const body = JSON.parse(options.body);
      assert.deepEqual(body.performUpsert.fieldsToMergeOn, ['Profile ID']);
      assert.equal(body.records[0].fields['Profile ID'], 'recPlanner');
      saved = body.records[0];
      writes++;
    } else assert.equal(url.searchParams.get('filterByFormula'), "{Profile ID}='recPlanner'");
    return Response.json({ records: saved ? [saved] : [] });
  };
  const env = { AIRTABLE_API_KEY: 'test', APP_ORIGIN: 'https://dashboard.example' };
  async function call(method, body, origin = env.APP_ORIGIN) {
    const req = { method, url: '/api/todo?profile=recOther', body, headers: {
      host: 'dashboard.example', origin, cookie: 'jeexpert_session=' + 'aa'.repeat(32),
    } };
    const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.value = value; } };
    await todo(req, res, env);
    return res;
  }
  assert.equal((await call('GET')).value.state, null);
  const state = { ...emptyState(), updated: 1, notes: { '2026-12-01': 'Private note' } };
  assert.equal((await call('POST', { state, expected: 0 }, 'https://untrusted.example')).code, 403);
  assert.equal((await call('POST', { state, expected: 0, profile: 'recOther' })).code, 200);
  assert.deepEqual((await call('GET')).value.state, state);
  assert.equal((await call('POST', { state: { ...state, updated: 2 }, expected: 0 })).code, 409);
  assert.equal(writes, 1);
  const hiddenTask = newTask({ assignee: 'recOther', title: 'Private assignment' });
  const hiddenRoutine = { ...newRoutine('prospection'), assignee: 'recOther' };
  const shared = { ...state, updated: 2, tasks: [hiddenTask], routines: [hiddenRoutine] };
  role = 'Admin';
  assert.equal((await call('POST', { state: shared, expected: 1 })).code, 200);
  assert.deepEqual((await call('GET')).value.state, shared);
  role = 'View';
  const personal = { ...state, updated: 2 };
  assert.deepEqual((await call('GET')).value.state, personal);
  assert.deepEqual((await call('POST', { state: { ...personal, updated: 3 }, expected: 1 })).value.state, personal);
  assert.equal((await call('POST', { state: { ...shared, updated: 3 }, expected: 2 })).code, 403);
  assert.equal((await call('POST', { state: { ...personal, updated: 3 }, expected: 2 })).code, 200);
  assert.deepEqual(JSON.parse(saved.fields.State).tasks, [hiddenTask]);
  assert.deepEqual(JSON.parse(saved.fields.State).routines, [hiddenRoutine]);
});

test('shared assignments and lists respect the viewer and completion updates the owner', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let viewer = 'recNada';
  const assigned = newTask({ id: 'assigned', assignee: 'recNada', due: '2026-12-01', listId: 'private' });
  const teammate = newTask({ id: 'teammate', assignee: 'recOther', listId: 'shared' });
  const states = {
    recOwner: { ...emptyState(), updated: 1, notes: { '2026-12-01': 'Private note' },
      lists: [{ id: 'private', name: 'Private' }, { id: 'shared', name: 'Operations', sharedWith: ['recNada'] }],
      rgroups: [{ id: 'weekly', name: 'Weekly', sharedWith: ['recNada'] }, { id: 'private', name: 'Private' }],
      routines: [{ ...newRoutine('weekly'), name: 'Weekly review' }, { ...newRoutine('private'), name: 'Private routine' }],
      tasks: [assigned, teammate, newTask({ id: 'followup', assignee: 'recOther', listId: 'standup/shared' })] },
  };
  globalThis.fetch = async (target, options) => {
    const url = new URL(target);
    if (url.pathname.endsWith('/tblJ85bJE0loqwNvU')) {
      return Response.json({ records: [{ fields: { user: [viewer], expires_at: '2099-01-01' } }] });
    }
    if (url.pathname.endsWith('/' + viewer)) {
      return Response.json({ id: viewer, fields: { username: 'test', is_active: true, role: viewer === 'recOwner' ? 'Admin' : 'View' } });
    }
    assert.ok(url.pathname.endsWith('/tblTWUFQe7Fwe4gql'));
    if (options.method === 'PATCH') {
      const row = JSON.parse(options.body).records[0].fields;
      states[row['Profile ID']] = JSON.parse(row.State);
    }
    const filter = url.searchParams.get('filterByFormula');
    return Response.json({ records: Object.entries(states).filter(([id]) => !filter || filter === "{Profile ID}='" + id + "'")
      .map(([id, state]) => ({ fields: { 'Profile ID': id, State: JSON.stringify(state) } })) });
  };
  const env = { AIRTABLE_API_KEY: 'test', APP_ORIGIN: 'https://dashboard.example' };
  async function call(method, body, query = '?shared') {
    const req = { method, url: '/api/todo' + query, body, headers: {
      host: 'dashboard.example', origin: env.APP_ORIGIN, cookie: 'jeexpert_session=' + 'aa'.repeat(32),
    } };
    const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(value) { this.value = value; } };
    await todo(req, res, env);
    return res;
  }
  const incoming = (await call('GET')).value;
  assert.deepEqual(incoming.lists.map(list => list.id), ['standup/shared', 'rappel/shared', 'recOwner/shared']);
  assert.deepEqual(incoming.rgroups.map(group => group.id), ['recOwner/weekly']);
  assert.deepEqual(incoming.routines.map(routine => routine.name), ['Weekly review']);
  assert.deepEqual(incoming.tasks.map(task => [task.id, task.listId]), [['recOwner/assigned', null], ['recOwner/followup', 'standup/shared']]);
  assert.equal(incoming.tasks.find(task => task.id === 'recOwner/followup').canComplete, false);
  assert.equal((await call('POST', { owner: 'recOwner', id: 'teammate', done: true, expected: false })).code, 404);
  assert.equal((await call('POST', { owner: 'recOwner', id: 'assigned', done: true, expected: false })).code, 200);
  assert.equal(states.recOwner.tasks[0].done, true);
  const ownState = { ...emptyState(), updated: 2, tasks: [newTask({ title: 'Contribution', listId: 'recOwner/shared' })],
    routines: [{ ...newRoutine('recOwner/weekly'), name: 'Nada’s routine' }] };
  assert.equal((await call('POST', { state: ownState, expected: 0 }, '')).code, 200);
  viewer = 'recOwner';
  const ownerView = (await call('GET')).value;
  assert.equal(ownerView.routines[0].groupId, 'weekly');
  const contribution = ownerView.tasks[0];
  assert.equal(contribution.listId, 'shared');
  assert.equal(contribution.title, 'Contribution');
  viewer = 'recNada';
  states.recOwner.lists[1].sharedWith = [];
  states.recOwner.rgroups[0].sharedWith = [];
  assert.deepEqual((await call('GET')).value.lists.map(list => list.id), ['standup/shared', 'rappel/shared']);
  assert.equal((await call('POST', { state: { ...ownState, updated: 3, routines: [newRoutine('recOwner/weekly')] }, expected: 2 }, '')).code, 403);
  const afterRevocation = { ...ownState, updated: 3, tasks: [...ownState.tasks, newTask({ listId: 'recOwner/shared' })] };
  assert.equal((await call('POST', { state: afterRevocation, expected: 2 }, '')).code, 403);
});
