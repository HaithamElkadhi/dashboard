import { airtable, requireUser, checkOrigin, authError, sendAuthError, USERS_TABLE } from './auth.js';
import { plannerRecords, savePlanner, serializeWrite } from './todo.js';
import { emptyState, newTask } from '../../src/components/todo/model.js';
import { RAPPEL_LIST } from '../../src/lib/teamLists.js';
import {
  FACEBOOK_ADS_BASE, FACEBOOK_ADS_TABLE, FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALLS_TABLE, FACEBOOK_CALL_FIELDS as C,
  normalizeFacebookInput, normalizeSource, facebookLeadError, facebookLeadFromRecord, phoneKey,
  contactError, contactLabel, leadDisplayName, callFromRecord, profileFromInput, profileExtrasError, recallTask,
  FORCED_QUALIFICATIONS, quickChanges, ACTIVITY_CHANNEL, activityInput, splitHistory,
} from '../../src/lib/facebookAds.js';
import { phoneMatchKey } from '../../src/lib/facebookAdsMatching.js';
import { ownsLead, requireOwnStudent } from './commercial.js';
import { sendDocumentsMail } from './documentsMail.js';

const recordId = value => /^rec[A-Za-z0-9]{14}$/.test(value || '');

async function activeUsers(env) {
  const users = []; let offset;
  do {
    const query = new URLSearchParams({ pageSize: '100', filterByFormula: '{is_active}' });
    if (offset) query.set('offset', offset);
    const page = await airtable(`${USERS_TABLE}?${query}`, { env });
    users.push(...page.records.map(({ id, fields }) => ({ id, displayName: fields.display_name || fields.username, ...(fields.role === 'Commercial' && { commercial: true }) })));
    offset = page.offset;
  } while (offset);
  return users.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
}

// The recall task lives in the caller's planner, in the team-wide Rappel list,
// assigned to the chosen person (the same model as Standup tasks).
async function addRecallTask(user, { title, due, notes, assignee, pri = 0 }, env) {
  return serializeWrite(user.id, async () => {
    const states = await plannerRecords(env);
    const previous = states.get(user.id) || emptyState();
    const task = newTask({ title, listId: RAPPEL_LIST, due, pri, notes, assignee: assignee === user.id ? null : assignee });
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
    const { user } = await requireUser(req, env, { allowCommercial: true });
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
    const senders = { default: env.RESEND_FROM, contact: env.RESEND_FROM_CONTACT, ecole: env.RESEND_FROM_CONTACT_Ecole || 'Ecole <maitre@jeexpert-study.com>' };
    // A Commercial sees and changes only their leads.
    const seen = lead => !user.isCommercial || ownsLead(lead, user);
    // "Assigner à moi", ticked by a Commercial who adds leads. Nobody is ever assigned without it.
    const toMe = user.isCommercial && req.body?.assignToMe === true ? { [F.assignedToId]: user.id, [F.assignedTo]: user.displayName } : {};
    const KNOWN_PHONE = user.isCommercial ? 'Ce numéro est déjà dans le CRM. Demandez à un admin de vous l’assigner.' : 'Ce numéro est déjà enregistré.';
    // With or without +216: for a Commercial the same number is always the same person.
    const samePhone = (a, b) => phoneKey(a) === phoneKey(b) || (user.isCommercial && !!phoneMatchKey(a) && phoneMatchKey(a) === phoneMatchKey(b));
    if (req.method === 'GET') {
      if (new URL(req.url, 'http://internal').searchParams.has('users')) return res.json({ users: user.isCommercial ? [{ id: user.id, displayName: user.displayName }] : await activeUsers(env) });
      if (new URL(req.url, 'http://internal').searchParams.has('senders')) return res.json({ senders: Object.entries(senders).filter(([, address]) => address).map(([key, address]) => ({ key, address })) });
      if (new URL(req.url, 'http://internal').searchParams.has('sources')) return res.json({ sources: Object.fromEntries((await list()).filter(lead => lead.convertedStudentId && seen(lead)).map(lead => [lead.convertedStudentId, lead.source])) });
      // For the bookings: the leads that have an agent.
      if (new URL(req.url, 'http://internal').searchParams.has('agents')) return res.json({ agents: (await list()).filter(lead => lead.assignedToId && seen(lead)).map(lead => ({ phone: phoneMatchKey(lead.phone), studentId: lead.convertedStudentId, id: lead.assignedToId, name: lead.assignedTo })) });
      const [leads, calls] = await Promise.all([list(), listRecords(FACEBOOK_CALLS_TABLE)]);
      const entries = splitHistory(calls.map(callFromRecord));
      return res.json({ leads: leads.filter(seen).map(lead => ({ ...lead, history: [], activities: [], ...entries.get(lead.id) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')) });
    }

    const body = req.body || {};
    if (!['create', 'update', 'delete', 'contact', 'converted', 'email', 'import', 'documents', 'quick', 'activity'].includes(body.action)) throw authError(400, 'Action inconnue.');
    if (user.isCommercial && body.action === 'delete') throw authError(403, 'Votre accès ne permet pas de supprimer un lead.');
    // Excel / CSV import: up to 10 rows per call; numbers already in the CRM are skipped (so a retried batch creates nothing twice).
    if (body.action === 'import') {
      if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 10) throw authError(400, 'Import invalide : 10 lignes maximum par lot.');
      const source = normalizeSource(body.source);
      const rows = body.rows.map(row => {
        const lead = normalizeFacebookInput(row);
        const invalid = facebookLeadError(lead);
        if (invalid) throw authError(400, `${lead.phone || 'Ligne'} : ${invalid}`);
        return lead;
      });
      return await queued(async () => {
        const current = await list();
        const known = new Set(current.map(item => phoneKey(item.phone)));
        const taken = phone => known.has(phoneKey(phone)) || (user.isCommercial && current.some(item => samePhone(item.phone, phone)));
        const now = new Date().toISOString();
        const fresh = [], skipped = [];
        for (const lead of rows) {
          const key = phoneKey(lead.phone);
          if (taken(lead.phone)) { skipped.push(lead.phone); continue; }
          known.add(key);
          fresh.push({ fields: { [F.source]: source, [F.phone]: lead.phone, [F.lastName]: lead.lastName, [F.firstName]: lead.firstName, [F.city]: lead.city, [F.age]: lead.age,
            ...(lead.email ? { [F.email]: lead.email } : {}), [F.registeredBy]: user.displayName, [F.registeredById]: user.id, [F.createdAt]: now, ...toMe } });
        }
        const created = fresh.length ? (await request(FACEBOOK_ADS_TABLE, 'POST', { records: fresh, typecast: false, returnFieldsByFieldId: true })).records : [];
        return res.json({ leads: created.map(facebookLeadFromRecord), skipped });
      });
    }
    if (body.action === 'documents') return res.json(await sendDocumentsMail(body, { user, senders, env }));
    if (body.action !== 'create' && !recordId(body.id)) throw authError(400, 'Lead invalide.');
    if (user.isCommercial && body.action !== 'create' && !(await list()).some(lead => lead.id === body.id && seen(lead))) throw authError(403, 'Ce lead ne vous est pas assigné.');
    if (body.action === 'email') {
      if (!/^[a-zA-Z0-9-]{8,100}$/.test(body.key || '') || typeof body.subject !== 'string' || !body.subject.trim() || body.subject.length > 200 || /[\r\n]/.test(body.subject)
        || typeof body.message !== 'string' || !body.message.trim() || body.message.length > 20000) throw authError(400, 'Email invalide.');
      const from = Object.hasOwn(senders, body.fromKey) && senders[body.fromKey];
      if (!from) throw authError(400, 'Choisissez un expéditeur configuré.');
      if (!env.RESEND_API_KEY) throw authError(503, 'Envoi email non configuré.');
      const lead = facebookLeadFromRecord(await request(`${FACEBOOK_ADS_TABLE}/${body.id}?returnFieldsByFieldId=true`));
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) throw authError(400, 'Adresse email du lead manquante ou invalide.');
      const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `crm-${user.id}-${body.key}` },
        body: JSON.stringify({ from, to: [lead.email], subject: body.subject.trim(), text: body.message.trim() }), signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw authError(503, 'Envoi non confirmé. Réessayez avec le même message.');
      return res.json({ success: true });
    }
    // Qualification or status changed in the table: nothing else of the lead is written.
    if (body.action === 'quick') {
      const [changes, invalid] = quickChanges(body.changes);
      if (invalid) throw authError(400, invalid);
      const fields = {
        ...('age' in changes ? { [F.age]: changes.age } : {}),
        ...('diplomas' in changes ? { [F.diplomas]: changes.diplomas } : {}),
        ...('forcedQualification' in changes ? { [F.forcedQualification]: FORCED_QUALIFICATIONS[changes.forcedQualification] || null } : {}),
        ...('status' in changes ? { [F.status]: changes.status || null } : {}),
      };
      const result = await queued(() => request(FACEBOOK_ADS_TABLE, 'PATCH', { typecast: false, returnFieldsByFieldId: true, records: [{ id: body.id, fields }] }));
      return res.json({ lead: facebookLeadFromRecord(result.records[0]) });
    }
    if (body.action === 'delete') {
      await queued(() => request(`${FACEBOOK_ADS_TABLE}/${body.id}`, 'DELETE'));
      return res.json({ id: body.id });
    }
    // "Convertir en lead": remember the Students record so the button is shown as done.
    if (body.action === 'converted') {
      if (!recordId(body.studentId)) throw authError(400, 'Étudiant invalide.');
      if (user.isCommercial) await requireOwnStudent(user, env, body.studentId);
      const result = await queued(() => request(FACEBOOK_ADS_TABLE, 'PATCH', { typecast: false, returnFieldsByFieldId: true,
        records: [{ id: body.id, fields: { [F.convertedStudentId]: body.studentId, [F.convertedBy]: user.displayName } }] }));
      return res.json({ lead: facebookLeadFromRecord(result.records[0]) });
    }
    // An activity written by hand: one more line in the history, the lead itself does not change.
    if (body.action === 'activity') {
      const [activity, invalid] = activityInput(body);
      if (invalid) throw authError(400, invalid);
      const lead = facebookLeadFromRecord(await request(`${FACEBOOK_ADS_TABLE}/${body.id}?returnFieldsByFieldId=true`));
      const saved = await queued(() => request(FACEBOOK_CALLS_TABLE, 'POST', { typecast: false, returnFieldsByFieldId: true, records: [{ fields: {
        [C.result]: activity.type, [C.channel]: ACTIVITY_CHANNEL, [C.note]: activity.note, [C.leadId]: lead.id, [C.phone]: lead.phone, [C.name]: leadDisplayName(lead),
        [C.calledBy]: user.displayName, [C.calledById]: user.id, [C.calledAt]: activity.at,
      } }] }));
      return res.json({ call: callFromRecord(saved.records[0]) });
    }
    if (body.action === 'contact') {
      const outcome = { reachable: body.reachable, detail: body.detail, recallDate: body.recallDate, recallTime: body.recallTime, assignee: body.assignee,
        recallReason: body.recallReason, recallNote: typeof body.recallNote === 'string' ? body.recallNote.trim() : '' };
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
        const people = (await activeUsers(env)).filter(person => !user.isCommercial || person.id === user.id);
        assigneeName = people.find(person => person.id === outcome.assignee)?.displayName;
        if (!assigneeName) throw authError(400, 'Cette personne n’est plus active.');
      }
      const label = contactLabel(outcome.reachable, outcome.detail);
      const now = new Date().toISOString();
      const saved = await queued(() => request(FACEBOOK_CALLS_TABLE, 'POST', { typecast: false, returnFieldsByFieldId: true, records: [{ fields: {
        [C.result]: label, [C.reachable]: outcome.reachable, [C.detail]: outcome.detail, [C.leadId]: lead.id,
        [C.phone]: lead.phone, [C.name]: name, [C.calledBy]: user.displayName, [C.calledAt]: now, [C.calledById]: user.id,
        ...(lead.campaignId ? { [C.campaignId]: lead.campaignId } : {}),
        ...(['Téléphone', 'WhatsApp'].includes(body.channel) ? { [C.channel]: body.channel } : {}),
        ...(profile ? { [C.status]: profile.status, [C.note]: profile.note } : {}),
        ...(recall ? { [C.recallDate]: outcome.recallDate, [C.recallTime]: outcome.recallTime, [C.recallAssignee]: assigneeName,
          [C.note]: [`Motif : ${outcome.recallReason}`, outcome.recallNote].filter(Boolean).join('\n') } : {}),
      } }] }));
      const updated = await queued(() => request(FACEBOOK_ADS_TABLE, 'PATCH', { typecast: false, returnFieldsByFieldId: true,
        records: [{ id: lead.id, fields: { [F.lastContact]: label, [F.lastContactAt]: now,
          ...(profile ? { [F.lastName]: profile.lastName, [F.firstName]: profile.firstName, [F.age]: profile.age, [F.city]: profile.city,
            [F.diplomas]: profile.diplomas, [F.studyFields]: profile.studyFields, [F.status]: profile.status, [F.note]: profile.note } : {}) } }] }));
      let task = null;
      if (recall) {
        const fields = recallTask({ name, phone: lead.phone, city: lead.city, source: lead.source, time: outcome.recallTime,
          reason: outcome.recallReason, note: outcome.recallNote, calledBy: user.displayName });
        task = await addRecallTask(user, { ...fields, due: outcome.recallDate, assignee: outcome.assignee }, env);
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
      const existing = await list();
      if (body.action === 'update' && !existing.some(item => item.id === body.id)) throw authError(404, 'Lead introuvable.');
      if (existing.some(item => item.id !== body.id && samePhone(item.phone, lead.phone))) throw authError(409, KNOWN_PHONE);
      const fields = {
        [F.phone]: lead.phone, [F.lastName]: lead.lastName, [F.firstName]: lead.firstName, [F.city]: lead.city, [F.age]: lead.age,
        [F.email]: lead.email || null,
      };
      if (body.action === 'create' || body.lead?.source !== undefined) fields[F.source] = normalizeSource(body.lead?.source);
      if (body.action === 'update') {
        // Correcting the source keeps the agent and the task: a task holds chosen leads, not a source.
        Object.assign(fields, { [F.diplomas]: extras.diplomas, [F.studyFields]: extras.studyFields, [F.note]: extras.note, [F.status]: extras.status || null });
        const result = await request(FACEBOOK_ADS_TABLE, 'PATCH', { records: [{ id: body.id, fields }], typecast: false, returnFieldsByFieldId: true });
        return res.json({ lead: facebookLeadFromRecord(result.records[0]) });
      }
      fields[F.registeredBy] = user.displayName;
      fields[F.registeredById] = user.id;
      Object.assign(fields, toMe);
      fields[F.createdAt] = new Date().toISOString();
      const result = await request(FACEBOOK_ADS_TABLE, 'POST', { records: [{ fields }], typecast: false, returnFieldsByFieldId: true });
      return res.json({ lead: facebookLeadFromRecord(result.records[0]) });
    });
  } catch (error) {
    return sendAuthError(res, error);
  }
}
