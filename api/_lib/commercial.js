// "Commercial" access: this person only reaches the candidates given to them in Admission, the CRM leads given to them, the student files, emails, bookings and invoices of these leads,
// and the bookings and commissions given to them. Everything is
// checked here, on the server: hiding a button in the browser protects nothing.
import { authError } from './auth.js';
import { ACC, BASE_ID, TABLES, PF, BK, FIN, DUE_STATUS } from '../../src/lib/config.js';
import { accountQueries } from '../../src/lib/preparationIdentity.js';
import { OF } from '../../src/lib/orientationItaly/orientationMapping.js';
import { FACEBOOK_ADS_BASE, FACEBOOK_ADS_TABLE, facebookLeadFromRecord, isStudentLead } from '../../src/lib/facebookAds.js';
import { bookingsForLead, phoneMatchKey } from '../../src/lib/facebookAdsMatching.js';

const AIRTABLE = 'https://api.airtable.com/v0';
const CONTENT = 'https://content.airtable.com/v0';
const list = value => (Array.isArray(value) ? value : value ? [value] : []);

/** Given to this person. Having added the lead is not enough. */
export const ownsLead = (lead, user) => !!user.id && lead.assignedToId === user.id;

async function airtableJson(url, token, init = {}) {
  const response = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw authError(503, 'Airtable indisponible. Réessayez.');
  return response.json();
}
async function listAll(base, table, fields, token) {
  const records = []; let offset;
  do {
    const query = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
    for (const field of fields) query.append('fields[]', field);
    if (offset) query.set('offset', offset);
    const page = await airtableJson(`${AIRTABLE}/${base}/${table}?${query}`, token);
    records.push(...page.records); offset = page.offset;
  } while (offset);
  return records;
}

const studentPhones = record => [PF.phone, PF.whatsappNumber].map(id => phoneMatchKey(record.fields?.[id])).filter(Boolean);
const emailKey = value => String(value || '').trim().toLowerCase();
const situations = record => list(record.fields?.[PF.situation]);

// The CRM opens several lists at once: they share one reading. Kept a few seconds only.
const KEEP_MS = 5000;
const scopes = new Map();
export const forgetCommercialScopes = () => scopes.clear();

async function readScope(user, env) {
  const [leadRecords, students] = await Promise.all([
    listAll(FACEBOOK_ADS_BASE, FACEBOOK_ADS_TABLE, [], env.AIRTABLE_PROSPECTION_TOKEN || env.AIRTABLE_API_KEY),
    listAll(BASE_ID, TABLES.prospects, [PF.phone, PF.whatsappNumber, PF.email, PF.situation], env.AIRTABLE_API_KEY),
  ]);
  const everyLead = leadRecords.map(facebookLeadFromRecord);
  const leads = everyLead.filter(lead => ownsLead(lead, user));
  const linked = new Set(leads.map(lead => lead.convertedStudentId).filter(Boolean));
  const phones = new Set(leads.map(lead => phoneMatchKey(lead.phone)).filter(Boolean));
  // Same phone is enough only while the person is still a lead: typing a client's number
  // on a lead must not open that client's file.
  const mine = new Map(students.filter(record => linked.has(record.id)
    || (isStudentLead({ situations: situations(record) }) && studentPhones(record).some(key => phones.has(key)))).map(record => [record.id, record]));
  const otherPhones = new Set([
    ...everyLead.filter(lead => !ownsLead(lead, user)).map(lead => phoneMatchKey(lead.phone)),
    ...students.filter(record => !mine.has(record.id)).flatMap(studentPhones),
  ].filter(key => key && !phones.has(key)));
  const otherEmails = new Set([
    ...everyLead.filter(lead => !ownsLead(lead, user)).map(lead => emailKey(lead.email)),
    ...students.filter(record => !mine.has(record.id)).map(record => emailKey(record.fields?.[PF.email])),
  ].filter(Boolean));
  return { userId: user.id, leads, phones, students, mine, otherPhones, otherEmails };
}
/** `fresh`: read again now, before refusing or writing something. */
export function commercialScope(user, env, { fresh = false } = {}) {
  const known = scopes.get(user.id);
  if (!fresh && known && Date.now() - known.at < KEEP_MS) return known.promise;
  const promise = readScope(user, env);
  scopes.set(user.id, { at: Date.now(), promise });
  promise.catch(() => { if (scopes.get(user.id)?.promise === promise) scopes.delete(user.id); });
  return promise;
}
/** The scope in which `allowed` is true, reading Airtable again before saying no. */
async function scopeWhere(user, env, allowed, message) {
  let scope = await commercialScope(user, env);
  if (allowed(scope)) return scope;
  scope = await commercialScope(user, env, { fresh: true });
  if (!allowed(scope)) throw authError(403, message);
  return scope;
}
const NOT_YOURS = 'Cette fiche n’est pas celle d’un de vos leads.';
export const requireOwnStudent = (user, env, id) => scopeWhere(user, env, scope => scope.mine.has(id), NOT_YOURS);

// ── Admission ──
/** The admission file of this student is given to this person (Admission → Assigner un conseiller). */
export const followsAdmission = (record, user) => !!user.id && record?.fields?.[PF.counsellorId] === user.id;
const readStudent = (id, env) => airtableJson(`${AIRTABLE}/${BASE_ID}/${TABLES.prospects}/${id}?returnFieldsByFieldId=true`, env.AIRTABLE_API_KEY);
/** Read in Airtable each time: a file taken back is closed at once. */
export async function requireOwnAdmission(user, env, id) {
  const record = await readStudent(id, env);
  if (!followsAdmission(record, user)) throw authError(403, 'Ce dossier d’admission ne vous est pas assigné.');
  return record;
}
/** For the admission routes: nothing to check for the rest of the team. */
export const checkAdmissionAccess = async (user, env, id) => { if (user.isCommercial) await requireOwnAdmission(user, env, id); };
/** The file of one of their leads, or of a candidate given to them. */
export async function requireFollowedStudent(user, env, id) {
  const record = await readStudent(id, env);
  if (!followsAdmission(record, user)) await requireOwnStudent(user, env, id);
  return record;
}
/** Typed addresses: never the one of somebody else's lead or client. */
export const refuseOthersEmails = (user, env, emails) => scopeWhere(user, env, scope => !emails.some(email => scope.otherEmails.has(emailKey(email))), 'Cette adresse est celle d’un lead ou d’un client suivi par quelqu’un d’autre.');

// ── Bookings ──
const bookingView = fields => ({ phone: fields[BK.phone] || '', studentName: fields[BK.studentName] || '', name: fields[BK.name] || '', prospectRecordIds: list(fields[BK.linkedProspect]) });
function ownBooking(fields, scope) {
  if (scope.userId && fields[BK.assignedToId] === scope.userId) return true;
  const booking = bookingView(fields), key = phoneMatchKey(booking.phone);
  if (booking.prospectRecordIds.some(id => scope.mine.has(id)) || (key && scope.phones.has(key))) return true;
  // Same name only: refused when the booking clearly belongs to somebody else.
  if (booking.prospectRecordIds.length || (key && scope.otherPhones.has(key))) return false;
  return scope.leads.some(lead => bookingsForLead(lead, [booking]).length > 0);
}
// Other people's bookings are only a taken time, so that a slot is never booked twice.
const SLOT_FIELDS = [BK.dateTime, BK.duration, BK.noTime, BK.bookingStatus];
const takenSlot = record => ({ id: record.id, createdTime: record.createdTime, taken: true, fields: {
  ...Object.fromEntries(SLOT_FIELDS.filter(id => record.fields?.[id] !== undefined).map(id => [id, record.fields[id]])), [BK.studentName]: 'Créneau occupé' } });
const isUpcoming = record => record.fields?.[BK.bookingStatus] === 'Scheduled' && Date.parse(record.fields?.[BK.dateTime]) > Date.now() - 86400000;

// ── Invoices ──
// The commissions of Moez and of the other Commercials stay between the admins. Their own: with what it is calculated on.
const HIDDEN_PAYMENT = [FIN.commCommercial, FIN.moezType, FIN.moezValeur, FIN.commissionMoez];
const OWN_COMMISSION = [FIN.agent, FIN.agentId, FIN.agentType, FIN.agentValeur, FIN.soldeConfirme, FIN.netARecevoir];
const earns = (record, userId) => !!userId && record.fields?.[FIN.agentId] === userId;
const shownPayment = (record, userId) => {
  const hidden = earns(record, userId) ? HIDDEN_PAYMENT : [...HIDDEN_PAYMENT, ...OWN_COMMISSION];
  return { ...record, fields: Object.fromEntries(Object.entries(record.fields || {}).filter(([id]) => !hidden.includes(id))) };
};

// ── What may be written ──
const LEAD_FILE = ['name', 'surname', 'situation', 'email', 'phone', 'whatsappNumber', 'dateLead', 'dateProspect', 'interestLevel', 'source', 'heardAbout',
  'birthday', 'countryOfResidence', 'nationality', 'currentStatus', 'lastAcademicLevel', 'obtainedDiplomas', 'previousStudies', 'background', 'yearOfGraduation',
  'currentOccupation', 'languages', 'studentRequestNote', 'studyFieldCategory', 'entryLevel', 'intendedIntake', 'primaryFieldOfStudy', 'alternativeField',
  'programLanguages', 'cityPreferenceType', 'preferredCityUniversity', 'financingPlan', 'financialGuarantor', 'blockedAccount', 'supportFromAbroad',
  'abroadSupportDetails', 'availableBudget', 'selectedServices', 'servicesNote', 'proposalDate', 'validUntil', 'academicRecordDescription', 'languageRecordDescription'];
const WRITABLE = {
  [TABLES.prospects]: new Set([...LEAD_FILE.map(key => PF[key]), ...Object.values(OF)]),
  // Who a booking is for is decided by the admins.
  [TABLES.bookings]: new Set(Object.values(BK).filter(id => id !== BK.assignedTo && id !== BK.assignedToId)),
  [TABLES.paiements]: new Set([FIN.prospects, FIN.amount, FIN.currency, FIN.status, FIN.purpose, FIN.purposeComment, FIN.dueDate]),
};
// On a candidate given to them, also the follow-up and the personal details. Never the counsellor, the situation or its dates.
const ADMISSION_FILE = new Set([...WRITABLE[TABLES.prospects], ...['admissionStatus', 'approvedUniversity', 'scholarshipStatus', 'visaStatus', 'visaAppointmentDate',
  'universitalyValidation', 'scholarshipFolder', 'scholarshipType', 'scholarshipSubmissionDate', 'scholarshipPayment', 'scholarshipDDL', 'regionAuthority',
  'gender', 'cityOfBirth', 'fullAddress', 'secondaryEmail', 'applicationEmail', 'photo'].map(key => PF[key])]);
for (const key of ['situation', 'dateLead', 'dateProspect']) ADMISSION_FILE.delete(PF[key]);
const NEW_ACCOUNT = new Set([ACC.mailUser, ACC.label, ACC.prospectLink, ACC.link, ACC.password, ACC.delegation]);
function writtenFields(table, body, writable = WRITABLE[table]) {
  let input = body;
  if (typeof body === 'string') { try { input = JSON.parse(body); } catch { input = null; } }
  const fields = input?.fields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) || input.records) throw authError(400, 'Modification invalide.');
  if (Object.keys(fields).some(id => !writable.has(id))) throw authError(403, 'Votre accès ne permet pas de modifier cette information.');
  return fields;
}
const onlySituation = (fields, allowed) => fields[PF.situation] === undefined || (list(fields[PF.situation]).length === 1 && allowed.includes(list(fields[PF.situation])[0]));

async function checkNewStudent(fields, user, env) {
  const keys = [fields[PF.phone], fields[PF.whatsappNumber]].map(phoneMatchKey).filter(Boolean);
  if (!onlySituation(fields, ['Lead'])) throw authError(403, 'Une nouvelle fiche commence toujours en Lead.');
  const { phones, students } = await commercialScope(user, env, { fresh: true });
  if (!keys.length || keys.some(key => !phones.has(key))) throw authError(403, 'Ajoutez d’abord cette personne dans vos leads, avec le même téléphone.');
  const email = String(fields[PF.email] || '').trim().toLowerCase();
  if (students.some(record => studentPhones(record).some(key => keys.includes(key)) || (email && String(record.fields?.[PF.email] || '').trim().toLowerCase() === email)))
    throw authError(409, 'Cette personne a déjà une fiche dans Students. Demandez à un admin de la relier à votre lead.');
}

/** Answers /api/airtable and /api/at-content for a Commercial. `path` was already checked by the proxy. */
export async function commercialProxy({ method, path, content, query, body }, user, env) {
  const parts = path.split('/'), token = env.AIRTABLE_API_KEY;
  const refuse = () => { throw authError(403, 'Votre accès ne permet pas cette action.'); };
  const send = (url, verb, fields) => airtableJson(url, token, { method: verb, body: JSON.stringify({ fields, returnFieldsByFieldId: true, typecast: true }) });

  if (content) {
    const [base, id, field] = parts;
    if (base !== BASE_ID || ![PF.orientationReport, PF.photo].includes(field)) refuse();
    await (field === PF.photo ? requireOwnAdmission : requireFollowedStudent)(user, env, id);
    return airtableJson(`${CONTENT}/${path}`, token, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
  }
  if (parts[0] === 'meta') {
    if (parts[2] !== BASE_ID) refuse();
    const { tables = [] } = await airtableJson(`${AIRTABLE}/${path}`, token);
    return { tables: tables.filter(table => [TABLES.prospects, TABLES.bookings, TABLES.paiements].includes(table.id)) };
  }
  const [base, table, id] = parts;
  if (base !== BASE_ID) refuse();

  if (method === 'GET') {
    // The old website leads are not part of the CRM: the person picker just shows none.
    if (table === TABLES.leads && !id) return { records: [] };
    if (table === TABLES.prospects && id) return requireFollowedStudent(user, env, id);
    if (id) refuse();
    // Accounts of one candidate given to them, without the passwords. The formula of the browser is not used.
    if (table === TABLES.accounts) {
      const student = query.get('student') || '';
      if (!/^rec[A-Za-z0-9]+$/.test(student)) refuse();
      const record = await requireOwnAdmission(user, env, student), records = [];
      for (const params of accountQueries([record])) records.push(...(await airtableJson(`${AIRTABLE}/${BASE_ID}/${table}?${params}`, token)).records);
      const shown = [ACC.prospectLink, ACC.label, ACC.mailUser];
      return { records: records.filter(account => list(account.fields?.[ACC.prospectLink]).includes(student))
        .map(account => ({ id: account.id, fields: Object.fromEntries(shown.filter(field => account.fields[field] !== undefined).map(field => [field, field === ACC.prospectLink ? [student] : account.fields[field]])) })) };
    }
    if (table === TABLES.bookings) {
      const [scope, records] = await Promise.all([commercialScope(user, env), listAll(BASE_ID, table, Object.values(BK), token)]);
      return { records: records.flatMap(record => (ownBooking(record.fields || {}, scope) ? [record] : isUpcoming(record) ? [takenSlot(record)] : [])) };
    }
    if (table === TABLES.paiements) {
      const [scope, records] = await Promise.all([commercialScope(user, env), listAll(BASE_ID, table, Object.values(FIN).filter(field => !HIDDEN_PAYMENT.includes(field)), token)]);
      return { records: records.filter(record => earns(record, user.id) || list(record.fields?.[FIN.prospects]).some(student => scope.mine.has(student))).map(record => shownPayment(record, user.id)) };
    }
    // Admission: the candidates given to them, and nobody else, whatever the browser asked.
    if (table === TABLES.prospects && query.get('scope') === 'admission') {
      const records = []; let offset;
      do {
        const params = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true', filterByFormula: `{${PF.counsellorId}}='${user.id}'` });
        for (const field of new Set([...query.getAll('fields[]'), PF.counsellorId])) params.append('fields[]', field);
        if (offset) params.set('offset', offset);
        const page = await airtableJson(`${AIRTABLE}/${BASE_ID}/${table}?${params}`, token);
        records.push(...page.records); offset = page.offset;
      } while (offset);
      return { records: records.filter(record => followsAdmission(record, user)) };
    }
    if (table === TABLES.prospects) {
      const { mine } = await commercialScope(user, env);
      const ids = [...mine.keys()], records = [], formula = query.get('filterByFormula');
      for (let index = 0; index < ids.length; index += 80) {
        const one = `OR(${ids.slice(index, index + 80).map(student => `RECORD_ID()='${student}'`).join(',')})`;
        const params = new URLSearchParams({ pageSize: '100', filterByFormula: formula ? `AND(${one},${formula})` : one });
        for (const field of query.getAll('fields[]')) params.append('fields[]', field);
        if (query.get('returnFieldsByFieldId')) params.set('returnFieldsByFieldId', 'true');
        records.push(...(await airtableJson(`${AIRTABLE}/${BASE_ID}/${table}?${params}`, token)).records);
      }
      // Checked again on the answer, whatever the formula said. No offset: this is the whole list.
      return { records: records.filter(record => mine.has(record.id)) };
    }
    return refuse();
  }

  if (table === TABLES.accounts) {
    if (method !== 'POST' || id) refuse();
    const fields = writtenFields(table, body, NEW_ACCOUNT), people = list(fields[ACC.prospectLink]);
    if (people.length !== 1) throw authError(400, 'Choisissez un candidat.');
    await requireOwnAdmission(user, env, people[0]);
    return send(`${AIRTABLE}/${BASE_ID}/${table}`, method, fields);
  }
  if (!WRITABLE[table] || !['POST', 'PATCH'].includes(method) || (method === 'POST') !== !id) refuse();
  const follows = table === TABLES.prospects && id && followsAdmission(await readStudent(id, env), user);
  // Passing one of their leads to Prospect keeps the rules of the CRM.
  const admission = follows && !Object.hasOwn((typeof body === 'string' ? {} : body)?.fields || {}, PF.situation);
  const fields = writtenFields(table, body, admission ? ADMISSION_FILE : undefined);
  const target = `${AIRTABLE}/${BASE_ID}/${table}${id ? `/${id}` : ''}`;
  try {
    if (table === TABLES.prospects) {
      if (method === 'POST') await checkNewStudent(fields, user, env);
      else if (!admission) {
        const { mine } = await requireOwnStudent(user, env, id);
        const stage = situations(mine.get(id));
        if (!onlySituation(fields, ['Prospect']) || (fields[PF.situation] !== undefined && stage.some(item => !['Lead', 'Prospect'].includes(item)))) throw authError(403, 'Votre accès permet seulement de passer un lead en Prospect.');
      }
      return await send(target, method, fields);
    }
    if (table === TABLES.bookings) {
      const linkedMine = scope => list(fields[BK.linkedProspect]).every(student => scope.mine.has(student));
      if (method === 'POST') {
        await scopeWhere(user, env, scope => linkedMine(scope) && ownBooking(fields, scope), 'Ce booking doit être pour un de vos leads (même téléphone).');
        fields[BK.assignedToId] = user.id; fields[BK.assignedTo] = user.displayName || user.username;
      }
      else {
        const current = await airtableJson(`${target}?returnFieldsByFieldId=true`, token);
        const before = list(current.fields?.[BK.linkedProspect]);
        // The link it already has may stay: a booking given to them can be for somebody else's lead.
        await scopeWhere(user, env, scope => ownBooking(current.fields || {}, scope) && list(fields[BK.linkedProspect]).every(student => before.includes(student) || scope.mine.has(student)), 'Ce booking n’est pas celui d’un de vos leads.');
      }
      return await send(target, method, fields);
    }
    // Invoices: a new one, to pay, for one of their leads. Correcting it is for the admins.
    if (method !== 'POST') refuse();
    const people = list(fields[FIN.prospects]);
    if (!people.length || fields[FIN.status] !== DUE_STATUS) throw authError(400, 'La facture doit être « À payer », pour un de vos leads.');
    await scopeWhere(user, env, scope => people.every(student => scope.mine.has(student)), NOT_YOURS);
    // The commission of their own invoice is for them; an admin decides how much.
    Object.assign(fields, { [FIN.agentId]: user.id, [FIN.agent]: user.displayName || user.username, [FIN.agentType]: '%', [FIN.agentValeur]: 0 });
    return shownPayment(await send(target, method, fields), user.id);
  } finally { scopes.delete(user.id); }
}
