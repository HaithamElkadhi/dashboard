import { airtable, authError, checkOrigin, requireUser, sendAuthError } from './auth.js';
import { BASE_ID, TABLES } from '../../src/lib/config.js';
import { STANDUP_LIST } from '../../src/lib/standup.js';
import { toggleTask } from '../../src/components/todo/model.js';

const plannerTable = 'tblTWUFQe7Fwe4gql';
const studentFields = ['Full Name Native', 'Prospect ID', 'Prospect Situation', 'Current Status', 'Phone', 'Email', 'whatsapp link', 'Country of residence', 'Sales Representative', "Niveau d'intérêt", 'Dernier contact'];
const studentCache = new Map();
const pending = new Map();
const profileId = /^rec[A-Za-z0-9]+$/;
const listKey = (owner, id) => owner + '/' + id;

export async function plannerRecords(env) {
  const states = new Map();
  let offset;
  do {
    const query = new URLSearchParams({ pageSize: '100', 'sort[0][field]': 'Updated', 'sort[0][direction]': 'desc' });
    if (offset) query.set('offset', offset);
    const page = await airtable(`${plannerTable}?${query}`, { env });
    for (const { fields } of page.records) {
      const owner = fields['Profile ID'];
      if (profileId.test(owner) && !states.has(owner)) states.set(owner, JSON.parse(fields.State));
    }
    offset = page.offset;
  } while (offset);
  return states;
}

function sharedAccess(states, viewer, field = 'lists') {
  const lists = new Map();
  for (const [owner, state] of states) {
    for (const list of state[field]) {
      if (owner === viewer || list.sharedWith?.includes(viewer)) lists.set(listKey(owner, list.id), { owner, list });
    }
  }
  return lists;
}

function foreignTasks(states, viewer, isAdmin, lists) {
  const tasks = [];
  for (const [owner, state] of states) {
    for (const task of state.tasks) {
      if (task.listId === STANDUP_LIST) {
        const assignee = task.assignee || owner;
        if (owner !== viewer || (!isAdmin && assignee !== viewer)) {
          tasks.push({ ...task, id: listKey(owner, task.id), sourceId: task.id, owner, assignee,
            canComplete: assignee === viewer });
        }
        continue;
      }
      if (owner === viewer) continue;
      const key = typeof task.listId === 'string' && task.listId.includes('/') ? task.listId : listKey(owner, task.listId);
      const shared = lists.get(key);
      const inSharedList = shared && (shared.owner === owner || shared.list.sharedWith?.includes(owner));
      const assignee = task.assignee || owner;
      if (assignee !== viewer && !(inSharedList && isAdmin)) continue;
      tasks.push({ ...task, id: listKey(owner, task.id), sourceId: task.id, owner, assignee,
        listId: inSharedList ? (shared.owner === viewer ? shared.list.id : key) : null,
        canComplete: assignee === viewer });
    }
  }
  return tasks;
}

export async function savePlanner(profile, state, env) {
  const payload = JSON.stringify(state);
  if (payload.length > 99000) throw authError(413, 'The planner has reached its online storage limit.');
  await airtable(plannerTable, { env, method: 'PATCH', body: {
    performUpsert: { fieldsToMergeOn: ['Profile ID'] },
    records: [{ fields: { 'Profile ID': profile, State: payload, Updated: state.updated } }],
  } });
}

export async function serializeWrite(profile, operation) {
  const write = (pending.get(profile) || Promise.resolve()).catch(() => {}).then(operation);
  pending.set(profile, write);
  try { return await write; }
  finally { if (pending.get(profile) === write) pending.delete(profile); }
}

async function students(env, refresh) {
  const token = env.AIRTABLE_API_KEY;
  if (!token) throw authError(503, 'Airtable is not connected.');
  const cached = studentCache.get(token);
  if (!refresh && cached && Date.now() - cached.updated < 600000) return cached;
  const records = [];
  let offset;
  do {
    const params = new URLSearchParams({ pageSize: '100', 'sort[0][field]': studentFields[0] });
    for (const field of studentFields) params.append('fields[]', field);
    if (offset) params.set('offset', offset);
    const url = `https://api.airtable.com/v0/${BASE_ID}/${TABLES.prospects}?${params}`;
    const request = () => fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    let response = await request().catch(() => null);
    if (!response || response.status >= 500) response = await request().catch(() => null);
    if (!response) throw authError(503, 'No response from Airtable.');
    if (response.status === 401) throw authError(503, 'Reconnect Airtable.');
    if (response.status === 403) throw authError(403, 'Airtable access is not allowed.');
    if (!response.ok) throw authError(503, 'Airtable could not load students.');
    const page = await response.json();
    records.push(...page.records.map(({ id, fields }) => {
      const [name, pid, situation, status, phone, email, whatsapp, country, representative, interest, lastContact] = studentFields.map(key => fields[key] ?? '');
      return { id, name, pid, situation, status, phone, email, whatsapp, country, representative, interest, lastContact };
    }));
    offset = page.offset;
  } while (offset);
  const result = { records, updated: Date.now() };
  studentCache.set(token, result);
  return result;
}

export default async function todo(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { user } = await requireUser(req, env, { allowOwnPlanner: true });
    const params = new URL(req.url, 'http://internal').searchParams;
    if (req.method === 'GET' && params.has('students')) return res.json(await students(env, params.has('refresh')));
    if (!['GET', 'POST'].includes(req.method)) throw authError(405, 'Method not allowed.');
    const profile = user.id;
    if (params.has('shared')) {
      if (req.method === 'GET') {
        const states = await plannerRecords(env);
        const access = sharedAccess(states, profile);
        const lists = [...access].filter(([, entry]) => entry.owner !== profile)
          .map(([id, { list }]) => ({ id, name: list.name, color: list.color, shared: true }));
        const groups = sharedAccess(states, profile, 'rgroups');
        const rgroups = [...groups].filter(([, entry]) => entry.owner !== profile)
          .map(([id, { list }]) => ({ id, name: list.name, color: list.color, shared: true }));
        const routines = [];
        for (const [owner, state] of states) {
          if (owner === profile) continue;
          for (const routine of state.routines) {
            const key = typeof routine.groupId === 'string' && routine.groupId.includes('/')
              ? routine.groupId : listKey(owner, routine.groupId);
            const group = groups.get(key);
            if (!group) continue;
            if (group.owner !== owner && !group.list.sharedWith?.includes(owner)) continue;
            routines.push({ id: listKey(owner, routine.id), groupId: group.owner === profile ? group.list.id : key,
              name: routine.name, description: routine.description ?? (routine.items || []).map(item => item.t).join('\n'),
              on: routine.on, mode: routine.mode, days: routine.days, dom: routine.dom, last: routine.last, shared: true });
          }
        }
        return res.json({ lists: [{ id: STANDUP_LIST, name: 'Standup', color: '#2F5BEA', shared: true }, ...lists], rgroups, routines, tasks: foreignTasks(states, profile, user.isAdmin, access) });
      }
      checkOrigin(req, env);
      const { owner, id, done, expected } = req.body || {};
      if (!profileId.test(owner) || owner === profile || typeof id !== 'string' || typeof done !== 'boolean' || typeof expected !== 'boolean') {
        throw authError(400, 'Invalid shared task update.');
      }
      return res.json(await serializeWrite(owner, async () => {
        const states = await plannerRecords(env);
        const source = states.get(owner);
        const task = source?.tasks.find(item => item.id === id && item.assignee === profile);
        if (!task) throw authError(404, 'Assigned task is no longer available.');
        if (task.done === done) return { done, doneAt: task.doneAt };
        if (task.done !== expected) throw authError(409, 'Task status changed. Refresh and retry.');
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' }).format();
        const next = toggleTask(source, task, today);
        await savePlanner(owner, { ...next, updated: Math.max(Date.now(), source.updated + 1) }, env);
        return { done, doneAt: done ? today : null };
      }));
    }
    const own = item => item && (!item.assignee || item.assignee === profile);
    const visibleState = state => {
      if (!state || user.isAdmin) return state;
      const tasks = state.tasks.filter(own);
      const log = {};
      for (const task of tasks) {
        if (task.done && /^\d{4}-\d{2}-\d{2}$/.test(task.doneAt)) log[task.doneAt] = (log[task.doneAt] || 0) + 1;
      }
      return { ...state, tasks, routines: state.routines.filter(own), log };
    };
    if (!/^rec[A-Za-z0-9]+$/.test(profile)) throw authError(403, 'Invalid profile.');
    const lookup = new URLSearchParams({ filterByFormula: `{Profile ID}='${profile}'`, 'sort[0][field]': 'Updated', 'sort[0][direction]': 'desc', maxRecords: '1' });
    const read = async () => {
      const { records } = await airtable(`${plannerTable}?${lookup}`, { env });
      return records[0] ? JSON.parse(records[0].fields.State) : null;
    };
    if (req.method === 'GET') return res.json({ state: visibleState(await read()) });
    checkOrigin(req, env);
    const { state, expected } = req.body || {};
    const encoded = JSON.stringify(state);
    if (state?.v !== 1 || !Number.isSafeInteger(state.updated) || !Number.isSafeInteger(expected) || expected < 0 || state.updated <= expected ||
        !['lists', 'tasks', 'rgroups', 'routines'].every(key => Array.isArray(state[key])) ||
        !['notes', 'log'].every(key => state[key] && typeof state[key] === 'object' && !Array.isArray(state[key]))) {
      throw authError(400, 'Invalid planner state.');
    }
    if (encoded.length > 99000) throw authError(413, 'The planner has reached its online storage limit.');
    const result = await serializeWrite(profile, async () => {
      const previous = await read();
      if ((previous?.updated ?? 0) !== expected) return { conflict: true, state: visibleState(previous) };
      let saved = state;
      if ([...state.lists, ...state.rgroups].some(list => typeof list?.id !== 'string' || list.id.includes('/') ||
        (list.sharedWith !== undefined && (!Array.isArray(list.sharedWith) || list.sharedWith.some(id => !profileId.test(id)))))) {
        throw authError(400, 'Invalid list sharing settings.');
      }
      const oldLinks = new Map((previous?.tasks || []).map(task => [task.id, task.listId]));
      const links = state.tasks.filter(task => typeof task?.listId === 'string' && task.listId.includes('/') && oldLinks.get(task.id) !== task.listId);
      const oldGroups = new Map((previous?.routines || []).map(routine => [routine.id, routine.groupId]));
      const groupLinks = state.routines.filter(routine => typeof routine?.groupId === 'string' &&
        routine.groupId.includes('/') && oldGroups.get(routine.id) !== routine.groupId);
      if (links.length || groupLinks.length) {
        const states = await plannerRecords(env);
        const access = sharedAccess(states, profile);
        if (links.some(task => !access.has(task.listId))) throw authError(403, 'This list is no longer shared with you.');
        const groups = sharedAccess(states, profile, 'rgroups');
        if (groupLinks.some(routine => !groups.has(routine.groupId))) throw authError(403, 'This routine list is no longer shared with you.');
      }
      if (!user.isAdmin) {
        saved = { ...state };
        for (const key of ['tasks', 'routines']) {
          const hidden = (previous?.[key] || []).filter(item => !own(item));
          const hiddenIds = new Set(hidden.map(item => item.id));
          if (state[key].some(item => !own(item) || hiddenIds.has(item.id))) {
            throw authError(403, 'You can only manage your own tasks and routines.');
          }
          saved[key] = [...state[key], ...hidden];
        }
        saved.log = { ...previous?.log };
        const oldLog = visibleState(previous)?.log || {};
        for (const date of new Set([...Object.keys(oldLog), ...Object.keys(state.log)])) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isSafeInteger(state.log[date] ?? 0)) continue;
          saved.log[date] = Math.max(0, (saved.log[date] ?? 0) + (state.log[date] ?? 0) - (oldLog[date] ?? 0));
        }
      }
      await savePlanner(profile, saved, env);
      return { state };
    });
    return result.conflict ? res.status(409).json(result) : res.json(result);
  } catch (error) {
    return sendAuthError(res, error);
  }
}
