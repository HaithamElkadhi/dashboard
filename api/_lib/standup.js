import { airtable, authError, checkOrigin, requireUser, sendAuthError, USERS_TABLE } from './auth.js';
import { plannerRecords, savePlanner, serializeWrite } from './todo.js';
import { emptyState, newTask } from '../../src/components/todo/model.js';
import {
  DAY, STANDUP_TABLE, STANDUP_LIST, entryFromRecord, tunisDay,
} from '../../src/lib/standup.js';

const validDay = day => typeof day === 'string' && DAY.test(day) &&
  Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
const recordId = /^rec[A-Za-z0-9]{14}$/;

async function listAuth(table, formula, env) {
  const records = [];
  let offset;
  do {
    const query = new URLSearchParams({ pageSize: '100', filterByFormula: formula });
    if (offset) query.set('offset', offset);
    const page = await airtable(`${table}?${query}`, { env });
    records.push(...page.records);
    offset = page.offset;
  } while (offset);
  return records;
}

async function load(date, user, env) {
  const people = (await listAuth(USERS_TABLE, '{is_active}', env))
    .map(({ id, fields }) => ({ id, displayName: fields.display_name || fields.username }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
  const [record] = await listAuth(STANDUP_TABLE, `{Key}='${date}|team'`, env);
  const report = record ? entryFromRecord(record).report : null;
  const states = await plannerRecords(env);
  const byId = new Map(people.map(person => [person.id, { ...person, tasks: [] }]));
  for (const [owner, state] of states) {
    for (const task of state.tasks) {
      const assignee = task.assignee || owner;
      if (!user.isAdmin && assignee !== user.id && task.listId !== STANDUP_LIST) continue;
      const id = owner + '/' + task.id;
      if (task.done && task.doneAt !== date) continue;
      byId.get(assignee)?.tasks.push({ id, title: task.title, due: task.due, done: task.done });
    }
  }
  return { report, people: [...byId.values()] };
}

async function addTask(user, body, env) {
  const { userId, title, due, pri, notes } = body;
  if (!recordId.test(userId) || typeof title !== 'string' || !title.trim() || title.length > 300 ||
      (due !== null && !validDay(due)) || ![0, 1, 2, 3].includes(pri) || typeof notes !== 'string' || notes.length > 5000) {
    throw authError(400, 'Tâche invalide.');
  }
  // The task lives in the manager's planner, assigned to the team member —
  // exactly like assigning from the To do page.
  return serializeWrite(user.id, async () => {
    const states = await plannerRecords(env);
    const previous = states.get(user.id) || emptyState();
    const task = newTask({ title: title.trim(), listId: STANDUP_LIST, due, pri, notes: notes.trim(), assignee: userId === user.id ? null : userId });
    await savePlanner(user.id, { ...previous, tasks: [...previous.tasks, task], updated: Math.max(Date.now(), (previous.updated || 0) + 1) }, env);
    return { task: { id: task.id, owner: user.id, title: task.title, due: task.due, pri: task.pri, doneAt: null, overdue: !!due && due < tunisDay() } };
  });
}

async function saveEntry(user, body, env) {
  const { date, entry } = body;
  if (!validDay(date) || !entry ||
      !['prospects', 'visits'].every(key => Number.isInteger(entry[key]) && entry[key] >= 0 && entry[key] <= 100000) ||
      !Number.isInteger(entry.paymentMillimes) || entry.paymentMillimes < 0 || entry.paymentMillimes > 1000000000) {
    throw authError(400, 'Rapport invalide.');
  }
  const result = await airtable(STANDUP_TABLE, { env, method: 'PATCH', body: {
    performUpsert: { fieldsToMergeOn: ['Key'] }, typecast: false,
    records: [{ fields: {
      Key: `${date}|team`, Date: date,
      'Daily Report': JSON.stringify({ prospects: entry.prospects, visits: entry.visits,
        paymentMillimes: entry.paymentMillimes }),
      'Reviewed By': user.displayName, 'Updated At': new Date().toISOString(),
    } }],
  } });
  const saved = entryFromRecord(result.records[0]);
  return { report: saved.report };
}

export default async function standup(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { user } = await requireUser(req, env);
    if (req.method === 'GET') {
      const params = new URL(req.url, 'http://internal').searchParams;
      if (params.has('history')) {
        const records = await listAuth(STANDUP_TABLE, "RIGHT({Key}, 5)='|team'", env);
        const history = records.map(entryFromRecord).filter(entry => validDay(entry.date) && entry.report)
          .map(({ date, report }) => ({ date, ...report }))
          .sort((a, b) => b.date.localeCompare(a.date));
        return res.json({ history });
      }
      const date = params.get('date') || tunisDay();
      if (!validDay(date)) throw authError(400, 'Date invalide.');
      return res.json(await load(date, user, env));
    }
    if (req.method !== 'POST') throw authError(405, 'Method not allowed.');
    checkOrigin(req, env);
    const body = req.body || {};
    if (body.action === 'task') return res.json(await addTask(user, body, env));
    if (body.action === 'save') return res.json(await saveEntry(user, body, env));
    throw authError(400, 'Action inconnue.');
  } catch (error) {
    return sendAuthError(res, error);
  }
}
