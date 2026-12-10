import { airtable, requireUser, checkOrigin, authError, sendAuthError, USERS_TABLE } from './auth.js';
import { plannerRecords, savePlanner, serializeWrite } from './todo.js';
import { emptyState, newTask } from '../../src/components/todo/model.js';
import { RAPPEL_LIST } from '../../src/lib/teamLists.js';
import {
  FACEBOOK_ADS_BASE, FACEBOOK_ADS_TABLE, FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALLS_TABLE, FACEBOOK_CALL_FIELDS as C,
  normalizeFacebookInput, facebookLeadError, facebookLeadFromRecord, phoneKey,
  contactError, contactLabel, leadDisplayName, callFromRecord, profileFromInput, profileExtrasError,
} from '../../src/lib/facebookAds.js';

const recordId = value => /^rec[A-Za-z0-9]{14}$/.test(value || '');

async function activeUsers(env) {
  const users = []; let offset;
  do {
    const query = new URLSearchParams({ pageSize: '100', filterByFormula: '{is_active}' });
    if (offset) query.set('offset', offset);
    const page = await airtable(`${USERS_TABLE}?${query}`, { env });
    users.push(...page.records.map(({ id, fields }) => ({ id, displayName: fields.display_name || fields.username })));
    offset = page.offset;
  } while (offset);
  return users.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
}

// The recall task lives in the caller's planner, in the team-wide Rappel list,
// assigned to the chosen person (the same model as Standup tasks).
async function addRecallTask(user, { title, due, notes, assignee }, env) {
  return serializeWrite(user.id, async () => {
    const states = await plannerRecords(env);
    const previous = states.get(user.id) || emptyState();
    const task = newTask({ title, listId: RAPPEL_LIST, due, pri: 0, notes, assignee: assignee === user.id ? null : assignee });
    await savePlanner(user.id, { ...previous, tasks: [...previous.tasks, task], updated: Math.max(Date.now(), (previous.updated || 0) + 1) }, env);
    return task;
  });
}

// Serialize writes so two quick registrations of the same number cannot both pass the duplicate check.
let queue = Promise.resolve();
function queued(work) {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

export default async function facebookAds(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const { user } = await requireUser(req, env);
    if (req.method === 'POST') checkOrigin(req, env);
    const token = env.AIRTABLE_PROSPECTION_TOKEN || env.AIRTABLE_API_KEY;
    if (!token) throw authError(503, 'Connexion Airtable non configurée.');
    const request = async (path, method = 'GET', body) => {
      const response = await fetch(`https://api.airtable.com/v0/${FACEBOOK_ADS_BASE}/${path}`, {
        method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw authError(503, response.status === 403 ? 'Le token Airtable doit avoir accès à la base Prospection.' : 'Airtable indisponible. Réessayez.');
      return response.json();
    };
    const listRecords = async table => {
      const records = []; let offset;
      do {
        const query = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
        if (offset) query.set('offset', offset);
        const page = await request(`${table}?${query}`);
        records.push(...page.records); offset = page.offset;
      } while (offset);
      return records;
    };
    const list = async () => (await listRecords(FACEBOOK_ADS_TABLE)).map(facebookLeadFromRecord);

    if (req.method === 'GET') {
      if (new URL(req.url, 'http://internal').searchParams.has('users')) return res.json({ users: await activeUsers(env) });
      const [leads, calls] = await Promise.all([list(), listRecords(FACEBOOK_CALLS_TABLE)]);
      const history = new Map();
      for (const call of calls.map(callFromRecord)) {
        if (!history.has(call.leadId)) history.set(call.leadId, []);
        history.get(call.leadId).push(call);
      }
      for (const entries of history.values()) entries.sort((a, b) => b.at.localeCompare(a.at));
      return res.json({ leads: leads.map(lead => ({ ...lead, history: history.get(lead.id) || [] }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')) });
    }

    const body = req.body || {};
    if (!['create', 'update', 'delete', 'contact', 'converted'].includes(body.action)) throw authError(400, 'Action inconnue.');
    if (body.action !== 'create' && !recordId(body.id)) throw authError(400, 'Lead invalide.');
    if (body.action === 'delete') {
      await queued(() => request(`${FACEBOOK_ADS_TABLE}/${body.id}`, 'DELETE'));
      return res.json({ id: body.id });
    }
    // "Convertir en lead": remember the Students record so the button is shown as done.
    if (body.action === 'converted') {
      if (!recordId(body.studentId)) throw authError(400, 'Étudiant invalide.');
      const result = await queued(() => request(FACEBOOK_ADS_TABLE, 'PATCH', { typecast: false, returnFieldsByFieldId: true,
        records: [{ id: body.id, fields: { [F.convertedStudentId]: body.studentId, [F.convertedBy]: user.displayName } }] }));
      return res.json({ lead: facebookLeadFromRecord(result.records[0]) });
    }
    if (body.action === 'contact') {
      const outcome = { reachable: body.reachable, detail: body.detail, recallDate: body.recallDate, recallTime: body.recallTime, assignee: body.assignee };
      const invalid = contactError(outcome);
      if (invalid) throw authError(400, invalid);
      const talk = outcome.detail === 'Disponible pour parler';
      let profile = null;
      if (talk) {
        const [parsed, profileError] = profileFromInput(body.profile);
        if (profileError) throw authError(400, profileError);
        profile = parsed;
      }
      const current = facebookLeadFromRecord(await request(`${FACEBOOK_ADS_TABLE}/${body.id}?returnFieldsByFieldId=true`));
      const lead = profile ? { ...current, ...profile } : current;
      const name = leadDisplayName(lead);
      const recall = outcome.detail === 'Rappeler';
      let assigneeName = '';
      if (recall) {
        const people = await activeUsers(env);
        assigneeName = people.find(person => person.id === outcome.assignee)?.displayName;
        if (!assigneeName) throw authError(400, 'Cette personne n’est plus active.');
      }
      const label = contactLabel(outcome.reachable, outcome.detail);
      const now = new Date().toISOString();
      const saved = await queued(() => request(FACEBOOK_CALLS_TABLE, 'POST', { typecast: false, returnFieldsByFieldId: true, records: [{ fields: {
        [C.result]: label, [C.reachable]: outcome.reachable, [C.detail]: outcome.detail, [C.leadId]: lead.id,
        [C.phone]: lead.phone, [C.name]: name, [C.calledBy]: user.displayName, [C.calledAt]: now,
        ...(profile ? { [C.status]: profile.status, [C.note]: profile.note } : {}),
        ...(recall ? { [C.recallDate]: outcome.recallDate, [C.recallTime]: outcome.recallTime, [C.recallAssignee]: assigneeName } : {}),
      } }] }));
      const updated = await queued(() => request(FACEBOOK_ADS_TABLE, 'PATCH', { typecast: false, returnFieldsByFieldId: true,
        records: [{ id: lead.id, fields: { [F.lastContact]: label, [F.lastContactAt]: now,
          ...(profile ? { [F.lastName]: profile.lastName, [F.firstName]: profile.firstName, [F.age]: profile.age, [F.city]: profile.city,
            [F.diplomas]: profile.diplomas, [F.studyFields]: profile.studyFields, [F.status]: profile.status, [F.note]: profile.note } : {}) } }] }));
      let task = null;
      if (recall) {
        const notes = [`Rappel prévu à ${outcome.recallTime}`, `Facebook Ads Prospection — ${lead.phone}`, lead.city && `Ville : ${lead.city}`, `Contacté par ${user.displayName}`].filter(Boolean).join('\n');
        task = await addRecallTask(user, { title: `Rappeler ${name || lead.phone} à ${outcome.recallTime} – ${lead.phone}`, due: outcome.recallDate, notes, assignee: outcome.assignee }, env);
      }
      return res.json({ lead: facebookLeadFromRecord(updated.records[0]), call: callFromRecord(saved.records[0]), task: task && { id: task.id, title: task.title, due: task.due, assignee: assigneeName } });
    }
    const lead = normalizeFacebookInput(body.lead);
    const invalid = facebookLeadError(lead);
    if (invalid) throw authError(400, invalid);
    let extras = null;
    if (body.action === 'update') {
      const source = body.lead || {};
      extras = { diplomas: source.diplomas ?? [], studyFields: source.studyFields ?? [],
        note: typeof source.note === 'string' ? source.note.trim() : source.note ?? '', status: source.status ?? '' };
      const extrasError = profileExtrasError(extras);
      if (extrasError) throw authError(400, extrasError);
    }
    return await queued(async () => {
      const key = phoneKey(lead.phone);
      const existing = await list();
      if (body.action === 'update' && !existing.some(item => item.id === body.id)) throw authError(404, 'Lead introuvable.');
      if (existing.some(item => item.id !== body.id && phoneKey(item.phone) === key)) throw authError(409, 'Ce numéro est déjà enregistré.');
      const fields = {
        [F.phone]: lead.phone, [F.lastName]: lead.lastName, [F.firstName]: lead.firstName, [F.city]: lead.city, [F.age]: lead.age,
      };
      if (body.action === 'update') {
        Object.assign(fields, { [F.diplomas]: extras.diplomas, [F.studyFields]: extras.studyFields, [F.note]: extras.note, [F.status]: extras.status || null });
        const result = await request(FACEBOOK_ADS_TABLE, 'PATCH', { records: [{ id: body.id, fields }], typecast: false, returnFieldsByFieldId: true });
        return res.json({ lead: facebookLeadFromRecord(result.records[0]) });
      }
      fields[F.registeredBy] = user.displayName;
      fields[F.registeredById] = user.id;
      fields[F.createdAt] = new Date().toISOString();
      const result = await request(FACEBOOK_ADS_TABLE, 'POST', { records: [{ fields }], typecast: false, returnFieldsByFieldId: true });
      return res.json({ lead: facebookLeadFromRecord(result.records[0]) });
    });
  } catch (error) {
    return sendAuthError(res, error);
  }
}
