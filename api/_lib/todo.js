import { airtable, authError, checkOrigin, requireUser, sendAuthError } from './auth.js';
import { BASE_ID, TABLES } from '../../src/lib/config.js';

const plannerTable = 'tblTWUFQe7Fwe4gql';
const studentFields = ['Full Name Native', 'Prospect ID', 'Prospect Situation', 'Current Status', 'Phone', 'Email', 'whatsapp link', 'Country of residence', 'Sales Representative', "Niveau d'intérêt", 'Dernier contact'];
const studentCache = new Map();
const pending = new Map();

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
    const write = (pending.get(profile) || Promise.resolve()).catch(() => {}).then(async () => {
      const previous = await read();
      if ((previous?.updated ?? 0) !== expected) return { conflict: true, state: visibleState(previous) };
      let saved = state;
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
      const payload = JSON.stringify(saved);
      if (payload.length > 99000) throw authError(413, 'The planner has reached its online storage limit.');
      await airtable(plannerTable, { env, method: 'PATCH', body: {
        performUpsert: { fieldsToMergeOn: ['Profile ID'] },
        records: [{ fields: { 'Profile ID': profile, State: payload, Updated: state.updated } }],
      } });
      return { state };
    });
    pending.set(profile, write);
    try {
      const result = await write;
      return result.conflict ? res.status(409).json(result) : res.json(result);
    } finally {
      if (pending.get(profile) === write) pending.delete(profile);
    }
  } catch (error) {
    return sendAuthError(res, error);
  }
}
