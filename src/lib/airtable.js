import { readStudyProject, writeStudyChoices } from './studyProject.js';
import { normalizeIntake } from './schoolYears.js';
import { bookingConflictMessage, findBookingConflict, findUpdateConflict } from './bookings/conflicts.js';
import { tunisToday } from './ticketing.js';
import { accountQueries, candidatureEmail } from './preparationIdentity.js';
import { ACADEMIC_LEVEL_LABELS, normalizeAcademicLevel, previousStudies } from './proposalItaly/academicProfile.js';
import {
  BASE_ID,
  EXPENSES_BASE_ID,
  TABLES,
  PF,
  PAID_STATUS,
  DUE_STATUS,
  TF,
  PICKER,
  FIN,
  ACC,
  EXP,
  BK,
  KPI,
  LOG,
  GOAL,
  DELEGATION_CHOICES,
} from './config.js';
import {
  buildAcademicDescription,
  buildLanguageDescription,
  parseAcademicDescription,
  parseLanguageDescription,
} from './proposalItaly/recordDescriptions.js';
import { emptyProposalData } from './proposalItaly/initialData.js';
import { OF, orientationAirtableFields, orientationCompletion, orientationFromRecord } from './orientationItaly/orientationMapping.js';

// All requests go through the Vite / Vercel proxy at /api/airtable, which
// injects the Authorization header server-side. Attachment uploads use
// /api/airtable-content → content.airtable.com (required by Airtable).
const PROXY_BASE = '/api/airtable';
const CONTENT_PROXY_BASE = '/api/at-content';

async function parseError(res) {
  let detail = '';
  let refused = ''; // said by our server for a limited access, in plain words
  try {
    const body = await res.json();
    if (body?.error?.type === 'ACCESS') refused = body.error.message;
    detail =
      body?.error?.message ||
      body?.error?.type ||
      (Array.isArray(body?.error?.errors)
        ? body.error.errors.map((e) => e.message || JSON.stringify(e)).join('; ')
        : '') ||
      '';
  } catch {
    /* ignore */
  }
  if (refused) throw new Error(refused);
  throw new Error(
    `Airtable ${res.status} ${res.statusText}${detail ? ` — ${detail}` : ''}`
  );
}

// `scope: 'admission'`: read by the server for a Commercial only, who then gets the candidates given to them.
async function fetchAll(tableId, fieldIds, offset = null, acc = [], scope = '') {
  const params = new URLSearchParams();
  if (scope) params.set('scope', scope);
  fieldIds.forEach((f) => params.append('fields[]', f));
  params.set('pageSize', '100');
  params.set('returnFieldsByFieldId', 'true');
  if (offset) params.set('offset', offset);

  const url = `${PROXY_BASE}/${BASE_ID}/${tableId}?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) await parseError(res);

  const data = await res.json();
  const all = [...acc, ...(data.records || [])];
  return data.offset ? fetchAll(tableId, fieldIds, data.offset, all, scope) : all;
}

// Field-name variant (Tasks / picker tables use names from the Airtable UI).
async function fetchAllByName(tableId, fieldNames, offset = null, acc = []) {
  const params = new URLSearchParams();
  fieldNames.forEach((f) => params.append('fields[]', f));
  params.set('pageSize', '100');
  if (offset) params.set('offset', offset);

  const url = `${PROXY_BASE}/${BASE_ID}/${tableId}?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) await parseError(res);

  const data = await res.json();
  const all = [...acc, ...(data.records || [])];
  return data.offset
    ? fetchAllByName(tableId, fieldNames, data.offset, all)
    : all;
}

async function airtableWrite(method, path, body, { contentHost = false } = {}) {
  const base = contentHost ? CONTENT_PROXY_BASE : PROXY_BASE;
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) await parseError(res);
  if (res.status === 204) return null;
  return res.json();
}

/** Accounts of one student, without their passwords, and the valid application e-mail among them. */
export async function fetchStudentAccounts(studentId) {
  const response = await fetch(`${PROXY_BASE}/${BASE_ID}/${TABLES.prospects}/${encodeURIComponent(studentId)}?returnFieldsByFieldId=true`);
  if (!response.ok) await parseError(response);
  const student = await response.json();
  const accounts = new Map();
  for (const query of accountQueries([student])) {
    const page = await fetch(`${PROXY_BASE}/${BASE_ID}/${TABLES.accounts}?${query}&student=${encodeURIComponent(studentId)}`);
    if (!page.ok) await parseError(page);
    for (const account of (await page.json()).records || []) accounts.set(account.id, account);
  }
  const own = [...accounts.values()].filter((account) => asArray(account.fields?.[ACC.prospectLink]).includes(studentId));
  return {
    email: candidatureEmail(student, accounts),
    accounts: own.map(({ id, fields }) => ({ id, mailUser: fields[ACC.mailUser] || '', labels: asArray(fields[ACC.label]) })),
  };
}

function toNumber(v) {
  if (v == null) return 0;
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

// Join on the actual Airtable record link, never the display Prospect ID:
// codes such as "SL" can belong to several different students.
function buildPaymentMap(payments) {
  const today = tunisToday();
  return payments.reduce((acc, pay) => {
    const f = pay.fields || {};
    const ids = asArray(f[FIN.prospects]);
    const amt = toNumber(f[FIN.amount]);
    const cur = f[FIN.currency];
    const st = f[FIN.status];

    ids.forEach((id) => {
      if (!acc[id]) acc[id] = { eurPaid: 0, eurDue: 0, tndPaid: 0, tndDue: 0 };
      if (amt > 0 && (st === PAID_STATUS || st === DUE_STATUS)) acc[id].tracked = true;
      if (amt > 0 && st === DUE_STATUS) {
        const dueDate = f[FIN.dueDate];
        if (!dueDate) acc[id].undated = true;
        else if (dueDate.slice(0, 10) < today) acc[id].overdue = true;
      }
      if (cur === 'EUR' && st === PAID_STATUS) acc[id].eurPaid += amt;
      if (cur === 'EUR' && st === DUE_STATUS) acc[id].eurDue += amt;
      if (cur === 'TND' && st === PAID_STATUS) acc[id].tndPaid += amt;
      if (cur === 'TND' && st === DUE_STATUS) acc[id].tndDue += amt;
    });
    return acc;
  }, {});
}

function asArray(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

// Fields read for the Proposal percentage: same student file as Orientation — Italy.
const STUDENT_FILE_FIELDS = [
  'nationality', 'birthday', 'orientationDeclaredAge', 'currentStatus', 'lastAcademicLevel', 'obtainedDiplomas',
  'orientationDiplomas', 'academicRecordDescription', 'languages', 'languageRecordDescription',
  'entryLevel', 'intendedIntake', 'primaryFieldOfStudy', 'programLanguages',
];

/** Same percentage as Orientation — Italy. @returns {{ percent: number, missing: string[] }} */
function proposalCompleteness(record) {
  const { pct, missing, hasScore } = orientationCompletion(orientationDataFromRecord(record));
  return { percent: pct, missing: hasScore ? missing : [...missing, 'Diploma average'] };
}

// Intended Intake options exist in two spellings ("26 - 27 " and "2026/2027");
// both become "2026/2027" so the same school year is one filter.
export { normalizeIntake } from './schoolYears.js';

// The five "📅 Date …" stage fields of a prospect record.
export const STAGE_DATE_KEYS = ['dateLead', 'dateProspect', 'dateCandidate', 'dateStudent', 'dateLost'];
function stageDatesOf(f) {
  return Object.fromEntries(STAGE_DATE_KEYS.map((k) => [k, f[PF[k]] || '']));
}

// First attachment of the Photo field, as a thumbnail (fast, avatar-sized).
// Airtable attachment URLs expire after a few hours — Avatar falls back to
// initials if a cached one no longer loads.
function photoUrl(attachments) {
  const a = asArray(attachments).find((x) => x?.type?.startsWith('image/') || x?.thumbnails);
  if (!a) return '';
  return a.thumbnails?.large?.url || a.thumbnails?.small?.url || a.url || '';
}

function normalizeProspect(record, payMap) {
  const f = record.fields || {};
  const prospectId = f[PF.prospectId] || '';
  const pay = payMap[record.id] || {
    eurPaid: 0,
    eurDue: 0,
    tndPaid: 0,
    tndDue: 0,
  };

  const approved = f[PF.approvedUniversity];
  const applicationUnis = asArray(f[PF.applicationUniversity]);
  const university =
    (approved && String(approved).trim()) ||
    applicationUnis.filter(Boolean).join(', ') ||
    '';

  return {
    id: record.id,
    createdTime: record.createdTime || '',
    fullName: f[PF.fullName] || '',
    email: f[PF.email] || '',
    firstName: f[PF.name] || '',
    lastName: f[PF.surname] || '',
    prospectId,
    situations: asArray(f[PF.situation]),
    lostReason: f[PF.lostReason] || '',
    lostNote: f[PF.lostNote] || '',
    nbrApplications: f[PF.nbrApplications] ?? 0,
    admissionStatus: asArray(f[PF.admissionStatus]),
    university,
    scholarshipStatus: f[PF.scholarshipStatus] || '',
    visaStatus: f[PF.visaStatus] || '',
    visaAppointmentDate: f[PF.visaAppointmentDate] || null,
    universitalyValidation: f[PF.universitalyValidation] || '',
    scholarshipFolder: f[PF.scholarshipFolder] || '',
    scholarshipType: f[PF.scholarshipType] || '',
    scholarshipSubmissionDate: f[PF.scholarshipSubmissionDate] || null,
    scholarshipPayment: f[PF.scholarshipPayment] || '',
    scholarshipDDL: f[PF.scholarshipDDL] || null,
    regionAuthority: f[PF.regionAuthority] || '',
    counsellorId: f[PF.counsellorId] || '',
    counsellor: f[PF.counsellor] || '',
    photoUrl: photoUrl(f[PF.photo]),
    whatsappLink: f[PF.whatsappLink] || '',
    phone: f[PF.phone] || '',
    whatsappNumber: f[PF.whatsappNumber] || '',
    proposal: proposalCompleteness(record),
    lastContact: f[PF.lastContact] || null,
    interestLevel: f[PF.interestLevel] || '',
    source: f[PF.source] || '',
    heardAbout: String(f[PF.heardAbout] || '').trim(),
    intakes: [...new Set(asArray(f[PF.intendedIntake]).map(normalizeIntake).filter(Boolean))],
    intakeRaw: asArray(f[PF.intendedIntake]),
    ...readStudyProject(f[PF.entryLevel], f[PF.programLanguages], f[PF.studyFieldCategory]),
    ...stageDatesOf(f),
    contactHistory: f[PF.contactHistory] || '',
    pay,
  };
}

// Reads the base schema so badge colors and filter choices are driven entirely
// by Airtable. Returns per-field { order: [names], colors: { name: token } }.
// Requires the PAT to have the `schema.bases:read` scope; on failure the caller
// falls back to data-derived choices with neutral colors.
async function fetchSchema() {
  const res = await fetch(`${PROXY_BASE}/meta/bases/${BASE_ID}/tables`);
  if (!res.ok) throw new Error(`Schema ${res.status}`);
  const data = await res.json();
  const table = (data.tables || []).find((t) => t.id === TABLES.prospects);
  if (!table) throw new Error('Prospects table not found in schema');

  const fieldById = (id) => (table.fields || []).find((f) => f.id === id);

  const extract = (fieldId) => {
    const field = fieldById(fieldId);
    const choices = field?.options?.choices || [];
    const order = [];
    const colors = {};
    for (const c of choices) {
      order.push(c.name);
      colors[c.name] = c.color;
    }
    return { order, colors };
  };

  return {
    situation: extract(PF.situation),
    scholarship: extract(PF.scholarshipStatus),
    visa: extract(PF.visaStatus),
    admission: extract(PF.admissionStatus),
    universitaly: extract(PF.universitalyValidation),
    scholarshipType: extract(PF.scholarshipType),
    scholarshipPayment: extract(PF.scholarshipPayment),
    regionAuthority: extract(PF.regionAuthority),
    intake: extract(PF.intendedIntake),
  };
}

/** Fields safe to send on update — Prospect ID and the payment totals are
 * computed elsewhere (formula/lookup or joined from Paiements), so they're
 * never included here. Nbr Applications is intentionally not editable from
 * the popup — it's derived from the linked Applications, not a manual count. */
function toProspectFields(input) {
  const fields = {};
  if (input.situations?.includes('Lost') && !input.lostReason?.trim()) {
    throw new Error('Sélectionnez un motif pour passer au statut Lost.');
  }
  if (input.name !== undefined) fields[PF.name] = input.name || '';
  if (input.surname !== undefined) fields[PF.surname] = input.surname || '';
  if (input.situations !== undefined) fields[PF.situation] = input.situations || [];
  if (input.lostReason !== undefined) fields[PF.lostReason] = input.lostReason || null;
  if (input.lostNote !== undefined) fields[PF.lostNote] = input.lostNote.trim();
  if (input.admissionStatus !== undefined) {
    fields[PF.admissionStatus] = input.admissionStatus || [];
  }
  if (input.approvedUniversity !== undefined) {
    fields[PF.approvedUniversity] = input.approvedUniversity || '';
  }
  if (input.scholarshipStatus !== undefined) {
    fields[PF.scholarshipStatus] = input.scholarshipStatus || null;
  }
  if (input.visaStatus !== undefined) {
    fields[PF.visaStatus] = input.visaStatus || null;
  }
  if (input.visaAppointmentDate !== undefined) {
    fields[PF.visaAppointmentDate] = input.visaAppointmentDate || null;
  }
  if (input.universitalyValidation !== undefined) {
    fields[PF.universitalyValidation] = input.universitalyValidation || null;
  }
  if (input.scholarshipFolder !== undefined) {
    fields[PF.scholarshipFolder] = input.scholarshipFolder || '';
  }
  if (input.scholarshipType !== undefined) {
    fields[PF.scholarshipType] = input.scholarshipType || null;
  }
  if (input.scholarshipSubmissionDate !== undefined) {
    fields[PF.scholarshipSubmissionDate] = input.scholarshipSubmissionDate || null;
  }
  if (input.scholarshipPayment !== undefined) {
    fields[PF.scholarshipPayment] = input.scholarshipPayment || null;
  }
  if (input.scholarshipDDL !== undefined) {
    fields[PF.scholarshipDDL] = input.scholarshipDDL || null;
  }
  if (input.regionAuthority !== undefined) {
    fields[PF.regionAuthority] = input.regionAuthority || null;
  }
  if (input.counsellorId !== undefined) fields[PF.counsellorId] = input.counsellorId || ''; // the server adds the name
  if (input.studyLevels !== undefined) fields[PF.entryLevel] = writeStudyChoices('studyLevels', input.studyLevels);
  if (input.studyLanguages !== undefined) fields[PF.programLanguages] = writeStudyChoices('studyLanguages', input.studyLanguages);
  if (input.studyFields !== undefined) fields[PF.studyFieldCategory] = input.studyFields[0] || null;
  if (input.intendedIntake !== undefined) {
    fields[PF.intendedIntake] = input.intendedIntake || [];
  }
  STAGE_DATE_KEYS.forEach((k) => {
    if (input[k] !== undefined) fields[PF[k]] = input[k] || null;
  });
  return fields;
}

// Same returnFieldsByFieldId + typecast requirement as the other write
// endpoints (see updatePaiement) — select fields are written by field ID.
export async function updateProspect(recordId, input) {
  const data = await airtableWrite(
    'PATCH',
    `${BASE_ID}/${TABLES.prospects}/${recordId}`,
    {
      fields: toProspectFields(input),
      returnFieldsByFieldId: true,
      typecast: true,
    }
  );
  const f = data.fields || {};
  return {
    fullName: f[PF.fullName] || '',
    firstName: f[PF.name] || '',
    lastName: f[PF.surname] || '',
    situations: asArray(f[PF.situation]),
    lostReason: f[PF.lostReason] || '',
    lostNote: f[PF.lostNote] || '',
    admissionStatus: asArray(f[PF.admissionStatus]),
    approvedUniversity: f[PF.approvedUniversity] || '',
    scholarshipStatus: f[PF.scholarshipStatus] || '',
    visaStatus: f[PF.visaStatus] || '',
    visaAppointmentDate: f[PF.visaAppointmentDate] || null,
    universitalyValidation: f[PF.universitalyValidation] || '',
    scholarshipFolder: f[PF.scholarshipFolder] || '',
    scholarshipType: f[PF.scholarshipType] || '',
    scholarshipSubmissionDate: f[PF.scholarshipSubmissionDate] || null,
    scholarshipPayment: f[PF.scholarshipPayment] || '',
    scholarshipDDL: f[PF.scholarshipDDL] || null,
    regionAuthority: f[PF.regionAuthority] || '',
    counsellorId: f[PF.counsellorId] || '',
    counsellor: f[PF.counsellor] || '',
    intakeRaw: asArray(f[PF.intendedIntake]),
    ...readStudyProject(f[PF.entryLevel], f[PF.programLanguages], f[PF.studyFieldCategory]),
    intakes: [...new Set(asArray(f[PF.intendedIntake]).map(normalizeIntake).filter(Boolean))],
    ...stageDatesOf(f),
  };
}

export async function deleteProspect(recordId) {
  await airtableWrite('DELETE', `${BASE_ID}/${TABLES.prospects}/${recordId}`);
  return recordId;
}

export async function fetchDashboardData({ admission = false } = {}) {
  const prospectFields = [
    PF.email,
    PF.fullName,
    PF.name,
    PF.surname,
    PF.prospectId,
    PF.situation,
    PF.lostReason,
    PF.lostNote,
    PF.nbrApplications,
    PF.admissionStatus,
    PF.applicationUniversity,
    PF.approvedUniversity,
    PF.scholarshipStatus,
    PF.visaStatus,
    PF.visaAppointmentDate,
    PF.universitalyValidation,
    PF.scholarshipFolder,
    PF.scholarshipType,
    PF.scholarshipSubmissionDate,
    PF.scholarshipPayment,
    PF.scholarshipDDL,
    PF.regionAuthority,
    PF.photo,
    PF.whatsappLink,
    PF.lastContact,
    PF.contactHistory,
    PF.interestLevel,
    PF.source,
    PF.heardAbout,
    PF.phone,
    PF.whatsappNumber,
    ...STAGE_DATE_KEYS.map((k) => PF[k]),
    PF.studyFieldCategory,
    ...STUDENT_FILE_FIELDS.map((k) => PF[k]),
    PF.counsellorId,
    PF.counsellor,
  ];
  const paymentFields = [
    FIN.reference,
    FIN.prospects,
    FIN.amount,
    FIN.currency,
    FIN.status,
    FIN.dueDate,
  ];

  const [prospectRecords, paymentRecords, schemaResult] = await Promise.all([
    fetchAll(TABLES.prospects, prospectFields, null, [], admission ? 'admission' : ''),
    fetchAll(TABLES.paiements, paymentFields),
    fetchSchema().catch(() => null), // schema is best-effort
  ]);

  const payMap = buildPaymentMap(paymentRecords);
  const prospects = prospectRecords.map((r) => normalizeProspect(r, payMap));

  return { prospects, schema: schemaResult };
}

// ─── Tasks ───────────────────────────────────────────────────────────────────

const TASK_FIELDS = [
  'Assigned User ID', 'Assigned User Name', 'Type', 'Objet', 'Linked Prospect', 'Client Email', 'Client Phone', 'Attachment', 'Date de création',
  TF.status,
  TF.priority,
  TF.type,
  TF.assignedTo,
  TF.ddl,
  TF.prospectName,
  TF.description,
  TF.notes,
  TF.ticketId,
];

export function normalizeTask(record) {
  const f = record.fields || {};
  const description = f[TF.description] || '';
  return {
    id: record.id,
    // App "name"/title = Airtable Description (Name field removed)
    recordKind: f.Type || '',
    subject: f.Objet || '',
    linkedProspectIds: f['Linked Prospect'] || [],
    email: f['Client Email'] || '', phone: f['Client Phone'] || '',
    attachments: f.Attachment || [], createdAt: f['Date de création'] || record.createdTime || '',
    name: f.Type === 'Ticket' ? (f.Objet || description) : description,
    status: f[TF.status] || (f.Type === 'Ticket' ? '' : 'Todo'),
    priority: f[TF.priority] || '',
    type: f[TF.type] || '',
    assignedTo: f.Type === 'Ticket' ? f['Assigned User ID'] || '' : f['Assigned User Name'] || f[TF.assignedTo] || '',
    assignedUserId: f['Assigned User ID'] || '',
    assignedToName: f['Assigned User Name'] || '', legacyAssignedTo: f.Type === 'Ticket' ? f[TF.assignedTo] || '' : '',
    ddl: f[TF.ddl] || '',
    prospectName: f[TF.prospectName] || '',
    description,
    notes: f[TF.notes] || '',
    ticketId: f[TF.ticketId] || '',
  };
}

/** Fields safe to send on create/update — never include Ticket ID. */
function toAirtableFields(input) {
  const fields = {};
  if (input.status != null) fields[TF.status] = input.status;
  if (input.priority != null) fields[TF.priority] = input.priority;
  if (input.type != null) fields[TF.type] = input.type;
  if (input.assignedTo != null) {
    if (/^rec[A-Za-z0-9]+$/.test(input.assignedTo)) fields['Assigned User ID'] = input.assignedTo;
    else {
      fields[TF.assignedTo] = input.assignedTo;
      fields['Assigned User ID'] = '';
      fields['Assigned User Name'] = '';
    }
  }
  if (input.ddl !== undefined) {
    fields[TF.ddl] = input.ddl || null;
  }
  if (input.prospectName !== undefined) {
    fields[TF.prospectName] = input.prospectName || '';
  }
  // Title from the form (`name`) is stored in Description
  if (input.name != null || input.description !== undefined) {
    fields[TF.description] =
      (input.name != null ? input.name : input.description) || '';
  }
  if (input.notes !== undefined) {
    fields[TF.notes] = input.notes || '';
  }
  return fields;
}

export async function fetchTasks() {
  const records = await fetchAllByName(TABLES.tasks, TASK_FIELDS);
  return records.map(normalizeTask);
}

export async function createTask(input) {
  const data = await airtableWrite('POST', `${BASE_ID}/${TABLES.tasks}`, {
    fields: toAirtableFields(input),
  });
  return normalizeTask(data);
}

export async function updateTask(recordId, input) {
  const data = await airtableWrite(
    'PATCH',
    `${BASE_ID}/${TABLES.tasks}/${recordId}`,
    { fields: toAirtableFields(input) }
  );
  return normalizeTask(data);
}

export async function deleteTask(recordId) {
  await airtableWrite('DELETE', `${BASE_ID}/${TABLES.tasks}/${recordId}`);
  return recordId;
}

export async function fetchPeopleForPicker() {
  const [prospectRecords, leadRecords] = await Promise.all([
    fetchAllByName(TABLES.prospects, [
      PICKER.prospectFullName,
      PICKER.prospectId,
      PICKER.prospectPhone,
    ]),
    fetchAllByName(TABLES.leads, [PICKER.leadFullName]),
  ]);

  const prospects = prospectRecords.map((r) => {
    const f = r.fields || {};
    return {
      key: `prospect:${r.id}`,
      recordId: r.id,
      fullName: f[PICKER.prospectFullName] || '',
      badgeId: f[PICKER.prospectId] || '',
      phone: f[PICKER.prospectPhone] || '',
      source: 'Prospect',
    };
  });

  const leads = leadRecords.map((r) => {
    const f = r.fields || {};
    return {
      key: `lead:${r.id}`,
      recordId: r.id,
      fullName: f[PICKER.leadFullName] || '',
      badgeId: r.id.slice(0, 8),
      source: 'Lead',
    };
  });

  return [...prospects, ...leads].filter((p) => p.fullName);
}

// Prospects only (with contact fields) — used by the Operations tools'
// "Search Airtable" pickers to auto-fill a student's name/email/phone.
export async function fetchProspectsForSearch({ admission = false } = {}) {
  const records = await fetchAll(TABLES.prospects, [PF.fullName, PF.email, PF.phone], null, [], admission ? 'admission' : '');
  return records
    .map((r) => {
      const f = r.fields || {};
      return {
        id: r.id,
        fullName: f[PF.fullName] || '',
        email: f[PF.email] || '',
        phone: f[PF.phone] || '',
      };
    })
    .filter((p) => p.fullName);
}

/** Names, phone numbers, stage and orientation file progress of every student, to match them with CRM leads. */
export async function fetchStudentsForMatching() {
  const records = await fetchAll(TABLES.prospects, [PF.fullName, PF.name, PF.surname, PF.phone, PF.whatsappNumber, PF.situation, ...STUDENT_FILE_FIELDS.map((k) => PF[k])]);
  return records.map((r) => {
    const f = r.fields || {};
    return {
      id: r.id,
      fullName: f[PF.fullName] || '',
      firstName: f[PF.name] || '',
      lastName: f[PF.surname] || '',
      phone: f[PF.phone] || '',
      whatsapp: f[PF.whatsappNumber] || '',
      situations: asArray(f[PF.situation]),
      orientation: proposalCompleteness(r),
    };
  });
}

/** Email + phone of one prospect, to pre-fill forms after picking it. */
export async function fetchProspectContact(recordId) {
  const res = await fetch(
    `${PROXY_BASE}/${BASE_ID}/${TABLES.prospects}/${encodeURIComponent(recordId)}?returnFieldsByFieldId=true`
  );
  if (!res.ok) await parseError(res);
  const f = (await res.json()).fields || {};
  return { email: f[PF.email] || '', phone: f[PF.phone] || '' };
}

// ─── Finance (Paiements) ───────────────────────────────────────────────────

const FIN_FIELDS = Object.values(FIN);

function normalizePaiement(record) {
  const f = record.fields || {};
  return {
    id: record.id,
    createdTime: record.createdTime || null,
    reference: f[FIN.reference] || '',
    prospectRecordIds: asArray(f[FIN.prospects]),
    fullName: (asArray(f[FIN.fullName])[0] || '').toString(),
    email: (asArray(f[FIN.email])[0] || '').toString(),
    prospectId: (asArray(f[FIN.prospectId])[0] || '').toString(),
    amount: toNumber(f[FIN.amount]),
    currency: f[FIN.currency] || 'EUR',
    status: f[FIN.status] || '',
    purpose: asArray(f[FIN.purpose]),
    purposeComment: f[FIN.purposeComment] || '',
    dueDate: f[FIN.dueDate] || null,
    paymentDate: f[FIN.paymentDate] || null,
    paymentMethod: f[FIN.paymentMethod] || '',
    comment: f[FIN.comment] || '',
    exemptionReason: f[FIN.exemptionReason] || '',
    billingAddress: f[FIN.billingAddress] || '',
    taxe: f[FIN.taxe] ?? 0,
    commCommercial: f[FIN.commCommercial] ?? 0,
    soldeConfirme: !!f[FIN.soldeConfirme],
    netARecevoir: toNumber(f[FIN.netARecevoir]),
    moezType: f[FIN.moezType] || null,
    moezValeur: f[FIN.moezValeur] ?? 0,
    commissionMoez: toNumber(f[FIN.commissionMoez]),
    agentId: f[FIN.agentId] || '',
    agentName: f[FIN.agent] || '',
    agentType: f[FIN.agentType] || null,
    agentValeur: f[FIN.agentValeur] ?? 0,
    invoice: f[FIN.invoice] || [],
    proofOfPayment: f[FIN.proofOfPayment] || [],
  };
}

/** Fields safe to send on create/update — formula/lookup fields are never included. */
function toPaiementFields(input) {
  const fields = {};
  if (input.prospectRecordIds !== undefined) {
    fields[FIN.prospects] = input.prospectRecordIds || [];
  }
  if (input.amount !== undefined) fields[FIN.amount] = String(input.amount);
  if (input.currency !== undefined) fields[FIN.currency] = input.currency;
  if (input.status !== undefined) fields[FIN.status] = input.status;
  if (input.purpose !== undefined) fields[FIN.purpose] = input.purpose || [];
  if (input.purposeComment !== undefined) {
    fields[FIN.purposeComment] = (input.purposeComment || '').trim();
  }
  if (input.dueDate !== undefined) fields[FIN.dueDate] = input.dueDate || null;
  if (input.paymentDate !== undefined) {
    fields[FIN.paymentDate] = input.paymentDate || null;
  }
  if (input.paymentMethod !== undefined) {
    fields[FIN.paymentMethod] = input.paymentMethod || '';
  }
  if (input.comment !== undefined) fields[FIN.comment] = input.comment || '';
  if (input.exemptionReason !== undefined) {
    fields[FIN.exemptionReason] = input.exemptionReason || '';
  }
  if (input.billingAddress !== undefined) {
    fields[FIN.billingAddress] = input.billingAddress || '';
  }
  if (input.taxe !== undefined) fields[FIN.taxe] = Number(input.taxe) || 0;
  if (input.commCommercial !== undefined) {
    fields[FIN.commCommercial] = Number(input.commCommercial) || 0;
  }
  if (input.soldeConfirme !== undefined) {
    fields[FIN.soldeConfirme] = !!input.soldeConfirme;
  }
  if (input.moezType !== undefined) fields[FIN.moezType] = input.moezType || null;
  if (input.moezValeur !== undefined) {
    fields[FIN.moezValeur] = Number(input.moezValeur) || 0;
  }
  if (input.agentId !== undefined) fields[FIN.agentId] = input.agentId || '';
  if (input.agentType !== undefined) fields[FIN.agentType] = input.agentType || null;
  if (input.agentValeur !== undefined) {
    fields[FIN.agentValeur] = Number(input.agentValeur) || 0;
  }
  return fields;
}

export async function fetchPaiements() {
  const records = await fetchAll(TABLES.paiements, FIN_FIELDS);
  return records.map(normalizePaiement);
}

// Live choices for the Paiements select fields (Status, Currency, Purpose,
// Commission Moez Type), read from the Airtable schema so the lists — and the
// Status badge colors — always match what's configured in Airtable (renaming
// or adding an option there needs no code change). Best-effort — the caller
// falls back to the static lists in config.js if this fails, e.g. missing
// `schema.bases:read` PAT scope.
export async function fetchPaiementChoices() {
  const res = await fetch(`${PROXY_BASE}/meta/bases/${BASE_ID}/tables`);
  if (!res.ok) throw new Error(`Schema ${res.status}`);
  const data = await res.json();
  const table = (data.tables || []).find((t) => t.id === TABLES.paiements);
  if (!table) throw new Error('Paiements table not found in schema');
  const fields = table.fields || [];
  const choicesOf = (id) =>
    (fields.find((f) => f.id === id)?.options?.choices || []).map((c) => ({
      name: c.name,
      color: c.color || null,
    }));
  const names = (id) => choicesOf(id).map((c) => c.name);
  return {
    statuses: choicesOf(FIN.status),
    currencies: names(FIN.currency),
    purposes: names(FIN.purpose),
  };
}

// PATCH/POST responses are keyed by field NAME by default — FIN.* are field
// IDs (to match fetchPaiements' returnFieldsByFieldId GETs), so writes must
// request the same keying or normalizePaiement silently reads undefined for
// every field (e.g. a checkbox flip would always normalize back to false).
// Unlike GET, Airtable only honors this as a body param on write endpoints —
// a `?returnFieldsByFieldId=true` query string is silently ignored there.
// `typecast: true` is also required: without it, writing a select field by
// field ID with a plain option-name string (e.g. Purpose) makes Airtable try
// to CREATE a new option with that name instead of matching the existing one
// — and fails with "Insufficient permissions to create new select option".
export async function createPaiement(input) {
  const data = await airtableWrite('POST', `${BASE_ID}/${TABLES.paiements}`, {
    fields: toPaiementFields(input),
    returnFieldsByFieldId: true,
    typecast: true,
  });
  return normalizePaiement(data);
}

export async function deletePaiement(recordId) {
  await airtableWrite('DELETE', `${BASE_ID}/${TABLES.paiements}/${recordId}`);
  return recordId;
}

export async function updatePaiement(recordId, input) {
  const data = await airtableWrite(
    'PATCH',
    `${BASE_ID}/${TABLES.paiements}/${recordId}`,
    {
      fields: toPaiementFields(input),
      returnFieldsByFieldId: true,
      typecast: true,
    }
  );
  return normalizePaiement(data);
}

// ─── Client Account Management (CAM) ───────────────────────────────────────

// Live choices for Accounts.label (type de compte) and Accounts.delegation,
// read from the Airtable schema so renaming/adding options in Airtable needs
// no code change. Best-effort — the caller falls back to ACCOUNT_LABELS /
// DELEGATION_CHOICES if this fails (e.g. missing `schema.bases:read` scope).
export async function fetchAccountSelectChoices() {
  const res = await fetch(`${PROXY_BASE}/meta/bases/${BASE_ID}/tables`);
  if (!res.ok) throw new Error(`Schema ${res.status}`);
  const data = await res.json();
  const table = (data.tables || []).find((t) => t.id === TABLES.accounts);
  if (!table) throw new Error('Accounts table not found in schema');
  const fields = table.fields || [];
  const labelField = fields.find((f) => f.id === ACC.label);
  const delegationField = fields.find((f) => f.id === ACC.delegation);
  // Delegations: Airtable's options + the known addresses not created there
  // yet (Airtable creates the option on first save — writes use typecast).
  // Trimmed & de-duplicated: "jeexpert.service@gmail.com" exists twice in
  // Airtable (once with a trailing line break).
  const delegations = [
    ...(delegationField?.options?.choices || []).map((c) => c.name.trim()),
    ...DELEGATION_CHOICES,
  ].filter((d, i, all) => d && all.indexOf(d) === i);
  return {
    labels: (labelField?.options?.choices || []).map((c) => c.name),
    delegations,
  };
}

function normalizeProspectForAccounts(record) {
  const f = record.fields || {};
  return {
    id: record.id,
    fullName: f[PF.fullName] || '',
    prospectId: f[PF.prospectId] || '',
    situations: asArray(f[PF.situation]),
    email: f[PF.email] || '',
    phone: f[PF.phone] || '',
    accountRecordIds: asArray(f[PF.accountsLink]),
  };
}

// Lighter than fetchDashboardData — only the fields CAM needs, so this page
// doesn't pull in admission/university/scholarship/payment fields it never
// uses.
export async function fetchProspectsForAccounts() {
  const fields = [
    PF.fullName,
    PF.prospectId,
    PF.situation,
    PF.email,
    PF.phone,
    PF.accountsLink,
  ];
  const records = await fetchAll(TABLES.prospects, fields);
  return records.map(normalizeProspectForAccounts);
}

function normalizeAccount(record) {
  const f = record.fields || {};
  return {
    id: record.id,
    mailUser: f[ACC.mailUser] || '',
    labels: asArray(f[ACC.label]),
    prospectRecordIds: asArray(f[ACC.prospectLink]),
    prospectId: (asArray(f[ACC.prospectId])[0] || '').toString(),
    link: f[ACC.link] || '',
    password: f[ACC.password] || '',
    delegation: f[ACC.delegation] || '',
  };
}

// The whole Accounts table in one fetch (it's small) — the caller joins to
// prospects client-side via prospectRecordIds, avoiding one request per
// prospect.
export async function fetchAccounts() {
  const fields = Object.values(ACC);
  const records = await fetchAll(TABLES.accounts, fields);
  return records.map(normalizeAccount);
}

function toAccountFields(input) {
  const fields = {};
  if (input.mailUser !== undefined) fields[ACC.mailUser] = input.mailUser || '';
  if (input.label !== undefined) {
    fields[ACC.label] = input.label ? [input.label] : [];
  }
  if (input.prospectRecordId !== undefined) {
    fields[ACC.prospectLink] = input.prospectRecordId ? [input.prospectRecordId] : [];
  }
  if (input.link !== undefined) fields[ACC.link] = input.link || '';
  if (input.password !== undefined) fields[ACC.password] = input.password || '';
  if (input.delegation !== undefined) fields[ACC.delegation] = input.delegation || null;
  return fields;
}

// Same returnFieldsByFieldId + typecast requirement as Paiements above:
// `label`/`delegation` are select fields written by field ID, so without
// typecast Airtable tries to create new options instead of matching existing
// ones and fails with a permissions error.
export async function createAccount(input) {
  const data = await airtableWrite('POST', `${BASE_ID}/${TABLES.accounts}`, {
    fields: toAccountFields(input),
    returnFieldsByFieldId: true,
    typecast: true,
  });
  return normalizeAccount(data);
}

export async function updateAccount(recordId, input) {
  const data = await airtableWrite(
    'PATCH',
    `${BASE_ID}/${TABLES.accounts}/${recordId}`,
    {
      fields: toAccountFields(input),
      returnFieldsByFieldId: true,
      typecast: true,
    }
  );
  return normalizeAccount(data);
}

export async function deleteAccount(recordId) {
  await airtableWrite('DELETE', `${BASE_ID}/${TABLES.accounts}/${recordId}`);
  return recordId;
}

// ─── Expenses (separate Airtable base) ─────────────────────────────────────

const EXP_FIELDS = [
  EXP.description,
  EXP.amount,
  EXP.currency,
  EXP.date,
  EXP.category,
  EXP.paymentMethod,
  EXP.status,
  EXP.paidBy,
  EXP.notes,
  EXP.invoice,
];

async function fetchAllInBase(baseId, tableId, fieldIds, offset = null, acc = []) {
  const params = new URLSearchParams();
  fieldIds.forEach((f) => params.append('fields[]', f));
  params.set('pageSize', '100');
  params.set('returnFieldsByFieldId', 'true');
  if (offset) params.set('offset', offset);

  const url = `${PROXY_BASE}/${baseId}/${tableId}?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) await parseError(res);

  const data = await res.json();
  const all = [...acc, ...(data.records || [])];
  return data.offset
    ? fetchAllInBase(baseId, tableId, fieldIds, data.offset, all)
    : all;
}

function normalizeExpense(record) {
  const f = record.fields || {};
  const invoices = asArray(f[EXP.invoice]).map((att) => ({
    id: att.id || '',
    url: att.url || '',
    filename: att.filename || 'Invoice',
    type: att.type || '',
    size: att.size || 0,
  }));
  return {
    id: record.id,
    description: f[EXP.description] || '',
    amount: toNumber(f[EXP.amount]),
    currency: f[EXP.currency] || 'EUR',
    date: f[EXP.date] || null,
    categories: asArray(f[EXP.category]),
    paymentMethod: f[EXP.paymentMethod] || '',
    status: f[EXP.status] || 'Paid',
    paidBy: f[EXP.paidBy] || '',
    notes: f[EXP.notes] || '',
    invoices,
  };
}

function toExpenseFields(input) {
  const fields = {};
  if (input.description !== undefined) {
    fields[EXP.description] = (input.description || '').trim();
  }
  if (input.amount !== undefined) fields[EXP.amount] = Number(input.amount);
  if (input.currency !== undefined) fields[EXP.currency] = input.currency || 'EUR';
  if (input.date !== undefined) fields[EXP.date] = input.date || null;
  if (input.category !== undefined) {
    // Form uses a single choice; Airtable field is multipleSelects.
    const cats = Array.isArray(input.category)
      ? input.category
      : input.category
        ? [input.category]
        : [];
    fields[EXP.category] = cats;
  }
  if (input.paymentMethod !== undefined) {
    fields[EXP.paymentMethod] = input.paymentMethod || null;
  }
  if (input.status !== undefined) fields[EXP.status] = input.status || 'Paid';
  if (input.paidBy !== undefined) fields[EXP.paidBy] = (input.paidBy || '').trim();
  if (input.notes !== undefined) fields[EXP.notes] = input.notes || '';
  return fields;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

const MAX_INVOICE_BYTES = 5 * 1024 * 1024;

/** Append a file to the Invoice / Bill attachment field (max 5 MB). */
export async function uploadExpenseInvoice(recordId, file) {
  if (!file) throw new Error('No file selected');
  if (file.size > MAX_INVOICE_BYTES) {
    throw new Error(`“${file.name}” is over 5 MB. Compress it or upload a smaller file.`);
  }
  const base64 = await fileToBase64(file);
  // Airtable's uploadAttachment lives on content.airtable.com (not api.airtable.com).
  const data = await airtableWrite(
    'POST',
    `${EXPENSES_BASE_ID}/${recordId}/${EXP.invoice}/uploadAttachment`,
    {
      contentType: file.type || 'application/octet-stream',
      file: base64,
      filename: file.name || 'invoice',
    },
    { contentHost: true }
  );
  return normalizeExpense(data);
}

export async function fetchExpenses() {
  const records = await fetchAllInBase(
    EXPENSES_BASE_ID,
    TABLES.expenses,
    EXP_FIELDS
  );
  return records.map(normalizeExpense);
}

export async function createExpense(input) {
  const data = await airtableWrite(
    'POST',
    `${EXPENSES_BASE_ID}/${TABLES.expenses}`,
    {
      fields: toExpenseFields(input),
      returnFieldsByFieldId: true,
      typecast: true,
    }
  );
  return normalizeExpense(data);
}

export async function updateExpense(recordId, input) {
  const data = await airtableWrite(
    'PATCH',
    `${EXPENSES_BASE_ID}/${TABLES.expenses}/${recordId}`,
    {
      fields: toExpenseFields(input),
      returnFieldsByFieldId: true,
      typecast: true,
    }
  );
  return normalizeExpense(data);
}

export async function deleteExpense(recordId) {
  await airtableWrite(
    'DELETE',
    `${EXPENSES_BASE_ID}/${TABLES.expenses}/${recordId}`
  );
  return recordId;
}

// ─── Bookings ──────────────────────────────────────────────────────────────

const BK_FIELDS = Object.values(BK);

function normalizeBooking(record) {
  const f = record.fields || {};
  return {
    id: record.id,
    createdTime: record.createdTime || null,
    name: f[BK.name] || '',
    studentName: f[BK.studentName] || '',
    email: f[BK.email] || '',
    phone: f[BK.phone] || '',
    dateTime: f[BK.dateTime] || null,
    duration: f[BK.duration] ?? null,
    meetingType: f[BK.meetingType] || '',
    bookingStatus: f[BK.bookingStatus] || '',
    prospectRecordIds: asArray(f[BK.linkedProspect]),
    meetingLink: f[BK.meetingLink] || '',
    notes: f[BK.notes] || '',
    mode: f[BK.mode] || '',
    motif: f[BK.motif] || '',
    noTime: Boolean(f[BK.noTime]),
    assignedTo: f[BK.assignedTo] || '',
    assignedToId: f[BK.assignedToId] || '',
    taken: record.taken === true, // somebody else's booking, sent to a Commercial as a taken time only
  };
}

/** Fields safe to send on create/update. */
function toBookingFields(input) {
  const fields = {};
  if (input.name !== undefined) fields[BK.name] = input.name || '';
  if (input.studentName !== undefined) fields[BK.studentName] = input.studentName || '';
  if (input.email !== undefined) fields[BK.email] = input.email || '';
  if (input.phone !== undefined) fields[BK.phone] = input.phone || '';
  if (input.dateTime !== undefined) fields[BK.dateTime] = input.dateTime || null;
  if (input.duration !== undefined) {
    fields[BK.duration] =
      input.duration === '' || input.duration === null
        ? null
        : Number(input.duration);
  }
  if (input.meetingType !== undefined) fields[BK.meetingType] = input.meetingType || null;
  if (input.bookingStatus !== undefined) {
    fields[BK.bookingStatus] = input.bookingStatus || null;
  }
  if (input.prospectRecordIds !== undefined) {
    fields[BK.linkedProspect] = input.prospectRecordIds || [];
  }
  if (input.meetingLink !== undefined) fields[BK.meetingLink] = input.meetingLink || '';
  if (input.notes !== undefined) fields[BK.notes] = input.notes || '';
  if (input.mode !== undefined) fields[BK.mode] = input.mode || null;
  if (input.motif !== undefined) fields[BK.motif] = input.motif || null;
  if (input.noTime !== undefined) fields[BK.noTime] = Boolean(input.noTime);
  if (input.assignedToId !== undefined) fields[BK.assignedToId] = input.assignedToId || '';
  return fields;
}

export async function fetchBookings() {
  const records = await fetchAll(TABLES.bookings, BK_FIELDS);
  return records.map(normalizeBooking);
}

export async function fetchBookingNotificationData() {
  const records = await fetchAll(TABLES.bookings,
    [BK.name, BK.studentName, BK.dateTime, BK.meetingType, BK.bookingStatus, BK.noTime]);
  return records.map(normalizeBooking);
}

export async function fetchStudentNotificationData() {
  const records = await fetchAll(TABLES.prospects, [PF.fullName, PF.name, PF.surname]);
  return records.map((record) => ({ id: record.id, createdTime: record.createdTime || null,
    fullName: record.fields?.[PF.fullName] ||
      [record.fields?.[PF.name], record.fields?.[PF.surname]].filter(Boolean).join(' ') }));
}

// Live Meeting Type / Booking Status choices from the Airtable schema.
export async function fetchBookingSelectChoices() {
  const res = await fetch(`${PROXY_BASE}/meta/bases/${BASE_ID}/tables`);
  if (!res.ok) throw new Error(`Schema ${res.status}`);
  const data = await res.json();
  const table = (data.tables || []).find((t) => t.id === TABLES.bookings);
  if (!table) throw new Error('Bookings table not found in schema');
  const fields = table.fields || [];
  const statusField = fields.find((f) => f.id === BK.bookingStatus);
  const typeField = fields.find((f) => f.id === BK.meetingType);
  return {
    statuses: (statusField?.options?.choices || []).map((c) => c.name),
    meetingTypes: (typeField?.options?.choices || []).map((c) => c.name),
  };
}

// Reads the agenda again right before saving, so a booking made meanwhile by a
// student or a colleague is seen.
async function assertBookingTimeFree(findConflict) {
  const conflict = findConflict(await fetchBookings());
  if (conflict) throw new Error(bookingConflictMessage(conflict));
}

export async function createBooking(input) {
  await assertBookingTimeFree((bookings) => findBookingConflict(bookings, input));
  const data = await airtableWrite('POST', `${BASE_ID}/${TABLES.bookings}`, {
    fields: toBookingFields(input),
    returnFieldsByFieldId: true,
    typecast: true,
  });
  window.dispatchEvent(new Event('bookings-changed'));
  return normalizeBooking(data);
}

export async function updateBooking(recordId, input) {
  if (['dateTime', 'duration', 'noTime', 'bookingStatus'].some((key) => input[key] !== undefined)) {
    await assertBookingTimeFree((bookings) => findUpdateConflict(bookings, recordId, input));
  }
  const data = await airtableWrite(
    'PATCH',
    `${BASE_ID}/${TABLES.bookings}/${recordId}`,
    {
      fields: toBookingFields(input),
      returnFieldsByFieldId: true,
      typecast: true,
    }
  );
  window.dispatchEvent(new Event('bookings-changed'));
  return normalizeBooking(data);
}

export async function deleteBooking(recordId) {
  await airtableWrite('DELETE', `${BASE_ID}/${TABLES.bookings}/${recordId}`);
  window.dispatchEvent(new Event('bookings-changed'));
  return recordId;
}

// ─── KPIs (funnel snapshots) ────────────────────────────────────────────────

const KPI_FIELDS = Object.values(KPI);

function normalizeKpiSnapshot(record) {
  const f = record.fields || {};
  return {
    id: record.id,
    date: f[KPI.createdTime] || record.createdTime,
    totalProspect: f[KPI.totalProspect] ?? 0,
    admitted: f[KPI.admitted] ?? 0,
    lost: f[KPI.lost] ?? 0,
    lead: f[KPI.lead] ?? 0,
    prospect: f[KPI.prospect] ?? 0,
    candidate: f[KPI.candidate] ?? 0,
    student: f[KPI.student] ?? 0,
  };
}

// Snapshots come back in Airtable insertion order, not chronological — sort
// ascending by date so trend charts can plot them directly.
export async function fetchKpiSnapshots() {
  const records = await fetchAll(TABLES.kpis, KPI_FIELDS);
  return records
    .map(normalizeKpiSnapshot)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

// ─── Proposal Italy → Prospects + linked Academic / Language Records ───────

// Labels MUST match existing Airtable select options (typecast cannot create
// new options without schema write permission — mismatches cause 422).

const DEGREE_LEVEL_LABELS = {
  bachelor: 'Bachelor',
  master: 'Master',
  phd: 'Phd',
};



const LANGUAGE_LABELS = {
  English: 'English',
  French: 'French',
  Italian: 'ITALIAN',
  Spanish: 'SPANISH',
  German: 'DEUTSCH',
  Arabic: 'Arabic',
};

const INTAKE_LABELS = {
  '2026/2027': '26 - 27 ',
  '2027/2028': '2027/2028',
};

const CITY_PREFERENCE_LABELS = {
  large_international: 'Large / international city',
  student_city: 'Student city',
  affordable_south: 'Affordable southern region',
  no_preference: 'No preference',
};

const FINANCING_LABELS = {
  'scholarship-only': 'Scholarship only',
  'scholarship-plus-personal': 'Scholarship + personal funds',
  'personal-family-only': 'Personal / family only',
  'not-sure-yet': 'Not sure yet',
};

const GUARANTOR_LABELS = {
  self: 'Self',
  parent: 'Parent',
  relative: 'Relative',
  sponsor: 'Sponsor',
};

const YES_NO_LABELS = { yes: 'Yes', no: 'No' };

const SERVICE_VALUE_ALIASES = {
  'Admission (1 300 DT)': 'Phase 1 — Admission (1 300 DT)',
  'Bourse (1 200 DT)': 'Phase 2 — Bourse (1 200 DT)',
  'Visa + Intégration (500 DT)': 'Phase 3 — Visa + Intégration (500 DT)',
  'Admission + Bourse + Visa + Intégration (2 300 DT)':
    'Pack tout inclus (2 300 DT)',
};

const VALID_SERVICES = new Set([
  'Phase 1 — Admission (1 300 DT)',
  'Phase 2 — Bourse (1 200 DT)',
  'Phase 3 — Visa + Intégration (500 DT)',
  'Pack tout inclus (2 300 DT)',
]);

function normalizeSelectedServices(selected) {
  return (selected || [])
    .map((s) => SERVICE_VALUE_ALIASES[s] || s)
    .filter((s) => VALID_SERVICES.has(s));
}

// Common demonym → country for Nationality multipleSelects
const NATIONALITY_TO_COUNTRY = {
  tunisian: 'Tunisia',
  tunisien: 'Tunisia',
  tunisienne: 'Tunisia',
  algerian: 'Algeria',
  algérien: 'Algeria',
  algerien: 'Algeria',
  moroccan: 'Morocco',
  marocain: 'Morocco',
  marocaine: 'Morocco',
  french: 'France',
  français: 'France',
  francais: 'France',
  italian: 'Italy',
  italien: 'Italy',
  italienne: 'Italy',
};

function splitFullName(full) {
  const parts = (full || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { name: '', surname: '' };
  if (parts.length === 1) return { name: parts[0], surname: '' };
  return { name: parts[0], surname: parts.slice(1).join(' ') };
}

function mapLabel(map, value) {
  if (!value) return null;
  return map[value] || null;
}

function mapNationality(raw) {
  const v = (raw || '').trim();
  if (!v) return null;
  const keyed = NATIONALITY_TO_COUNTRY[v.toLowerCase()];
  if (keyed) return keyed;
  // Already a country name (e.g. Tunisia)
  return v;
}

function mapLanguages(list) {
  return (list || [])
    .map((l) => LANGUAGE_LABELS[l] || null)
    .filter(Boolean);
}

export async function findProspectIdByEmail(email) {
  const needle = (email || '').trim().toLowerCase();
  if (!needle) return null;
  const safe = needle.replace(/'/g, "\\'");
  const params = new URLSearchParams();
  params.append('fields[]', PF.email);
  params.set('pageSize', '1');
  params.set('returnFieldsByFieldId', 'true');
  params.set('filterByFormula', `LOWER({Email})='${safe}'`);
  const res = await fetch(
    `${PROXY_BASE}/${BASE_ID}/${TABLES.prospects}?${params}`
  );
  if (!res.ok) await parseError(res);
  const data = await res.json();
  return data.records?.[0]?.id || null;
}

function toProposalProspectFields(data) {
  const sp = data.studentProfile || {};
  const prefs = data.studyPreferences || {};
  const svc = data.services || {};
  const { name, surname } = splitFullName(data.studentName);

  const fields = {
    [PF.name]: name,
    [PF.surname]: surname,
    [PF.email]: (data.email || '').trim(),
  };

  if ((data.phone || '').trim()) fields[PF.phone] = data.phone.trim();

  const nationality = mapNationality(data.nationality);
  if (nationality) fields[PF.nationality] = [nationality];

  if (data.proposalDate) fields[PF.proposalDate] = data.proposalDate;
  if (data.validUntil) fields[PF.validUntil] = data.validUntil;

  if (sp.currentStatus) fields[PF.currentStatus] = sp.currentStatus;

  const academicLevel = mapLabel(ACADEMIC_LEVEL_LABELS, sp.academicLevel);
  if (academicLevel) fields[PF.lastAcademicLevel] = academicLevel;

  if (sp.obtainedDiploma?.length) {
    fields[PF.obtainedDiplomas] = sp.obtainedDiploma;
  }

  fields[PF.previousStudies] = (sp.fieldOfPreviousStudies || '').trim();
  if (!fields[PF.previousStudies]) fields[PF.background] = [];

  if (sp.yearOfGraduation !== '' && sp.yearOfGraduation != null) {
    const y = Number(sp.yearOfGraduation);
    if (Number.isFinite(y)) fields[PF.yearOfGraduation] = y;
  }
  if ((sp.currentOccupation || '').trim()) {
    fields[PF.currentOccupation] = sp.currentOccupation.trim();
  }

  const langs = mapLanguages(sp.languages);
  if (langs.length) fields[PF.languages] = langs;

  // Descriptions: what's in the form (auto-generated from the records, possibly
  // edited, or loaded from Airtable); regenerated when empty, e.g. a proposal
  // saved locally before this field existed. Never written empty, so a
  // description already on the prospect isn't wiped.
  const academicDescription =
    (sp.academicDescription || '').trim() || buildAcademicDescription(sp.academicRecords);
  if (academicDescription) fields[PF.academicRecordDescription] = academicDescription;
  const languageDescription =
    (sp.languageDescription || '').trim() || buildLanguageDescription(sp.languageRecords);
  if (languageDescription) fields[PF.languageRecordDescription] = languageDescription;

  if ((sp.note || '').trim()) fields[PF.studentRequestNote] = sp.note.trim();

  const degreeLabel = mapLabel(DEGREE_LEVEL_LABELS, prefs.targetDegreeLevel);
  if (degreeLabel) fields[PF.entryLevel] = [degreeLabel];

  const intake = mapLabel(INTAKE_LABELS, prefs.intendedIntake);
  if (intake) fields[PF.intendedIntake] = [intake];

  if ((prefs.fieldOfStudyPrimary || '').trim()) {
    fields[PF.primaryFieldOfStudy] = prefs.fieldOfStudyPrimary.trim();
  }
  if ((prefs.alternativeField || '').trim()) {
    fields[PF.alternativeField] = prefs.alternativeField.trim();
  }
  if (prefs.programLanguages?.length) {
    fields[PF.programLanguages] = prefs.programLanguages;
  }

  const cityLabel = mapLabel(CITY_PREFERENCE_LABELS, prefs.cityPreferenceType);
  if (cityLabel) fields[PF.cityPreferenceType] = cityLabel;

  if ((prefs.preferredCityUniversity || '').trim()) {
    fields[PF.preferredCityUniversity] = prefs.preferredCityUniversity.trim();
  }

  const financing = mapLabel(FINANCING_LABELS, prefs.financingPlan);
  if (financing) fields[PF.financingPlan] = financing;
  const guarantor = mapLabel(GUARANTOR_LABELS, prefs.financialGuarantor);
  if (guarantor) fields[PF.financialGuarantor] = guarantor;
  const blocked = mapLabel(YES_NO_LABELS, prefs.blockedAccount);
  if (blocked) fields[PF.blockedAccount] = blocked;
  const abroad = mapLabel(YES_NO_LABELS, prefs.hasAbroadSupport);
  if (abroad) fields[PF.supportFromAbroad] = abroad;
  if ((prefs.abroadSupportDetails || '').trim()) {
    fields[PF.abroadSupportDetails] = prefs.abroadSupportDetails.trim();
  }
  if (prefs.projectBudget !== '' && prefs.projectBudget != null) {
    const n = Number(prefs.projectBudget);
    if (Number.isFinite(n)) fields[PF.availableBudget] = n;
  }

  const services = normalizeSelectedServices(svc.selected);
  if (services.length) fields[PF.selectedServices] = services;
  if ((svc.note || '').trim()) fields[PF.servicesNote] = svc.note.trim();

  return fields;
}

async function createProspectRecord(fields) {
  const data = await airtableWrite('POST', `${BASE_ID}/${TABLES.prospects}`, {
    fields,
    returnFieldsByFieldId: true,
    typecast: true,
  });
  window.dispatchEvent(new Event('students-changed'));
  return data.id;
}

export async function createLeadProspect({ firstName, lastName, profile, preferences, email, phone, interestLevel, declaredAge = null }) {
  // A CRM lead may have only one of the two, or none: the phone then stands for the name until it is known.
  const surname = lastName.trim();
  const name = firstName.trim() || (surname ? '' : phone.trim());
  if (!name && !surname) throw new Error('Renseigne le prénom, le nom ou le téléphone.');

  const fields = toProposalProspectFields({
    studentName: `${name} ${surname}`,
    email,
    phone,
    studentProfile: profile,
    studyPreferences: preferences,
  });
  fields[PF.name] = name;
  fields[PF.surname] = surname;
  fields[PF.situation] = ['Lead'];
  fields[PF.dateLead] = tunisToday();
  if (!name) delete fields[PF.name];
  if (!surname) delete fields[PF.surname];
  if (!email.trim()) delete fields[PF.email];
  if (phone.trim()) fields[PF.whatsappNumber] = phone.trim();
  if (interestLevel) fields[PF.interestLevel] = interestLevel;
  if (declaredAge != null) fields[OF.declaredAge] = declaredAge;
  return createProspectRecord(fields);
}

async function updateProspectRecord(recordId, fields) {
  await airtableWrite('PATCH', `${BASE_ID}/${TABLES.prospects}/${recordId}`, {
    fields,
    returnFieldsByFieldId: true,
    typecast: true,
  });
  return recordId;
}

// ─── Proposal — Italy: load a Prospect back into the form ──────────────────

const norm = (v) => String(v ?? '').trim().toLowerCase();

// Airtable holds either the form's own value (written by the /italy form, e.g.
// "master") or the mapped label (written by the dashboard, e.g. "Master").
// Returns the form value for either, or '' when nothing matches.
function fromAirtable(map, raw, extraValues = []) {
  const n = norm(raw);
  if (!n) return '';
  const hit =
    Object.keys(map).find((k) => norm(k) === n || norm(map[k]) === n) ||
    extraValues.find((v) => norm(v) === n);
  return hit || '';
}

const first = (v) => (Array.isArray(v) ? v[0] : v) ?? '';

/**
 * Map every Proposal field of a Prospect record back to form data — the
 * reverse of toProposalProspectFields. Academic / language rows are rebuilt
 * from the description fields; the descriptions themselves are kept verbatim.
 */
export function normalizeProposalRecord(record) {
  const f = record.fields || {};
  const base = emptyProposalData();

  const academicDescription = f[PF.academicRecordDescription] || '';
  const languageDescription = f[PF.languageRecordDescription] || '';
  const parsedAcademic = parseAcademicDescription(academicDescription);
  const parsedLanguages = parseLanguageDescription(languageDescription);

  // Diplomas: the multi-select plus any diploma only mentioned in the description.
  const diplomas = [...asArray(f[PF.obtainedDiplomas])];
  parsedAcademic.forEach((r) => {
    if (!diplomas.some((d) => norm(d) === norm(r.diploma))) diplomas.push(r.diploma);
  });
  const academicRecords = diplomas.flatMap((diploma) => {
    const records = parsedAcademic.filter((record) => norm(record.diploma) === norm(diploma));
    return records.length ? records : [{ diploma, score: '', maxScore: '' }];
  });

  const languages = [];
  [...asArray(f[PF.languages]), ...parsedLanguages.map((r) => r.language)].forEach((raw) => {
    const lang = fromAirtable(LANGUAGE_LABELS, raw, ['Other']) || raw;
    if (lang && !languages.some((l) => norm(l) === norm(lang))) languages.push(lang);
  });
  const languageRecords = languages.map(
    (l) =>
      parsedLanguages.find((r) => norm(r.language) === norm(l)) || { language: l, level: '', certificate: '' }
  );

  const fullName =
    f[PF.fullName] || [f[PF.name], f[PF.surname]].filter(Boolean).join(' ');
  const budget = f[PF.availableBudget];
  const year = f[PF.yearOfGraduation];

  return {
    ...base,
    prospectRecordId: record.id,
    proposalDate: f[PF.proposalDate] || '',
    validUntil: f[PF.validUntil] || '',
    studentName: fullName,
    email: f[PF.email] || '',
    phone: f[PF.phone] || '',
    nationality: first(f[PF.nationality]),
    studentProfile: {
      ...base.studentProfile,
      currentStatus: f[PF.currentStatus] || '',
      academicLevel: normalizeAcademicLevel(f[PF.lastAcademicLevel]),
      obtainedDiploma: diplomas,
      academicRecords,
      academicDescription,
      fieldOfPreviousStudies: previousStudies(f, PF.previousStudies, PF.background),
      yearOfGraduation: year != null ? String(year) : '',
      currentOccupation: f[PF.currentOccupation] || '',
      languages,
      languageRecords,
      languageDescription,
      note: f[PF.studentRequestNote] || '',
    },
    studyPreferences: {
      ...base.studyPreferences,
      targetDegreeLevel: fromAirtable(DEGREE_LEVEL_LABELS, first(f[PF.entryLevel]), [
        'researcher',
        'formation-prof',
      ]),
      intendedIntake: fromAirtable(INTAKE_LABELS, first(f[PF.intendedIntake]), ['Flexible']),
      fieldOfStudyPrimary: f[PF.primaryFieldOfStudy] || '',
      alternativeField: f[PF.alternativeField] || '',
      programLanguages: asArray(f[PF.programLanguages]),
      cityPreferenceType: fromAirtable(CITY_PREFERENCE_LABELS, f[PF.cityPreferenceType]),
      preferredCityUniversity: f[PF.preferredCityUniversity] || '',
      financingPlan: fromAirtable(FINANCING_LABELS, f[PF.financingPlan]),
      financialGuarantor: fromAirtable(GUARANTOR_LABELS, f[PF.financialGuarantor]),
      blockedAccount: fromAirtable(YES_NO_LABELS, f[PF.blockedAccount]),
      hasAbroadSupport: fromAirtable(YES_NO_LABELS, f[PF.supportFromAbroad]),
      abroadSupportDetails: f[PF.abroadSupportDetails] || '',
      projectBudget: budget != null ? String(budget) : '',
    },
    services: {
      selected: normalizeSelectedServices(asArray(f[PF.selectedServices])),
      note: f[PF.servicesNote] || '',
    },
  };
}

// ─── Orientation — Italy: same Prospect fields as the Proposal + Orientation fields ──

// Former Proposal fields (finances, services, dates): no longer in the form, so never
// written. Values already in Airtable stay there.
const ORIENTATION_SKIPPED_FIELDS = [
  'financingPlan',
  'financialGuarantor',
  'blockedAccount',
  'supportFromAbroad',
  'abroadSupportDetails',
  'availableBudget',
  'selectedServices',
  'servicesNote',
  'proposalDate',
  'validUntil',
];

/** Proposal data + `orientation` (extended diplomas, experience, goals) + uploaded reports. */
export async function fetchOrientationFromProspect(recordId) {
  const res = await fetch(
    `${PROXY_BASE}/${BASE_ID}/${TABLES.prospects}/${recordId}?returnFieldsByFieldId=true`
  );
  if (!res.ok) await parseError(res);
  return orientationDataFromRecord(await res.json());
}

export function orientationDataFromRecord(record) {
  const proposal = normalizeProposalRecord(record);
  const orientation = orientationFromRecord(record, proposal, PF);
  return { ...proposal, orientation, orientationReports: asArray(record.fields?.[PF.orientationReport]) };
}

/**
 * Received requests: prospects with orientation answers (the public orientation form or
 * this page) and no uploaded report yet, newest first.
 */
export async function fetchOrientationRequests() {
  // Every field is read: the completion uses the same mapping as the Orientation file.
  const records = [];
  let offset = null;
  do {
    const params = new URLSearchParams();
    params.set('filterByFormula', 'AND({Orientation — Diplomas}, NOT({Orientation — Report}))');
    params.set('pageSize', '100');
    params.set('returnFieldsByFieldId', 'true');
    if (offset) params.set('offset', offset);
    const res = await fetch(`${PROXY_BASE}/${BASE_ID}/${TABLES.prospects}?${params.toString()}`);
    if (!res.ok) await parseError(res);
    const data = await res.json();
    records.push(...(data.records || []));
    offset = data.offset || null;
  } while (offset);

  return records
    .map((r) => {
      const f = r.fields || {};
      const { pct, missing } = orientationCompletion(orientationDataFromRecord(r));
      return {
        id: r.id,
        pct,
        missing,
        fullName: [f[PF.name], f[PF.surname]].map((s) => String(s || '').trim()).filter(Boolean).join(' '),
        contact: f[PF.email] || f[PF.phone] || '',
        studyGoal: f[PF.orientationStudyGoal] || '',
        receivedAt: r.createdTime || '',
      };
    })
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

/** Upsert the Prospect from the Orientation page or the Proposal (find by email when there is no record id). */
/** Answers of the form that the user emptied since `previous`: the save skips empty values otherwise. */
export function clearedOrientationFields(previous, data) {
  if (!previous) return {};
  const answers = (d) => ({
    phone: d.phone,
    nationality: d.nationality,
    currentStatus: d.studentProfile.currentStatus,
    lastAcademicLevel: d.studentProfile.academicLevel,
    yearOfGraduation: d.studentProfile.yearOfGraduation,
    currentOccupation: d.studentProfile.currentOccupation,
    languages: d.studentProfile.languages,
    languageRecordDescription: d.studentProfile.languages,
    academicRecordDescription: d.orientation.diplomas,
    studentRequestNote: d.studentProfile.note,
    entryLevel: d.studyPreferences.targetDegreeLevel,
    intendedIntake: d.studyPreferences.intendedIntake,
    primaryFieldOfStudy: d.studyPreferences.fieldOfStudyPrimary,
    alternativeField: d.studyPreferences.alternativeField,
    programLanguages: d.studyPreferences.programLanguages,
    cityPreferenceType: d.studyPreferences.cityPreferenceType,
    preferredCityUniversity: d.studyPreferences.preferredCityUniversity,
  });
  const empty = (v) => (Array.isArray(v) ? v.length === 0 : String(v ?? '').trim() === '');
  const before = answers(previous);
  return Object.fromEntries(Object.entries(answers(data))
    .filter(([key, v]) => empty(v) && !empty(before[key]))
    .map(([key]) => [PF[key], null]));
}

/** Every field this file writes. */
function orientationFileFields(data) {
  const fields = toProposalProspectFields(data);
  ORIENTATION_SKIPPED_FIELDS.forEach((key) => delete fields[PF[key]]);
  return Object.assign(fields, orientationAirtableFields(data, PF));
}

/**
 * `previous`: the file as last loaded or saved. Only what changed since is written (emptied
 * answers included), so answers the student sent meanwhile with their own form are kept.
 */
export async function saveOrientationToAirtable(data, previous = null, names = undefined) {
  if (!data?.studentName?.trim()) {
    throw new Error('Student name is required to save to Airtable');
  }
  if (!data.prospectRecordId && !data.email?.trim()) {
    throw new Error('Email is required to save to Airtable');
  }

  const fields = orientationFileFields(data);
  if (previous && data.prospectRecordId) {
    const before = orientationFileFields(previous);
    for (const id of Object.keys(fields)) if (JSON.stringify(fields[id]) === JSON.stringify(before[id])) delete fields[id];
  }
  Object.assign(fields, clearedOrientationFields(previous, data));
  // `names`: first and last name known apart; null leaves the record's names alone.
  if (names) { fields[PF.name] = names.firstName; fields[PF.surname] = names.lastName; }
  else if (names === null) { delete fields[PF.name]; delete fields[PF.surname]; }

  let prospectRecordId = data.prospectRecordId || null;
  let created = false;
  if (!prospectRecordId) prospectRecordId = await findProspectIdByEmail(data.email);
  if (prospectRecordId) {
    if (Object.keys(fields).length) await updateProspectRecord(prospectRecordId, fields);
    window.dispatchEvent(new Event('students-changed'));
  } else {
    prospectRecordId = await createProspectRecord(fields);
    created = true;
  }
  return { prospectRecordId, created };
}

/** Appends a PDF to "Orientation — Report" (max 5 MB); returns the field's attachments. */
export async function uploadOrientationReport(recordId, file) {
  if (!recordId) throw new Error('Save the prospect to Airtable first.');
  if (!file) throw new Error('No file selected');
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name || '')) {
    throw new Error('Please choose a PDF file.');
  }
  if (file.size > MAX_INVOICE_BYTES) throw new Error(`“${file.name}” is over 5 MB.`);
  const uploaded = await airtableWrite(
    'POST',
    `${BASE_ID}/${recordId}/${PF.orientationReport}/uploadAttachment`,
    { contentType: 'application/pdf', file: await fileToBase64(file), filename: file.name || 'orientation.pdf' },
    { contentHost: true }
  );
  return asArray(uploaded?.fields?.[PF.orientationReport]);
}

/** Removes one PDF from "Orientation — Report"; returns the PDFs that stay. */
export async function deleteOrientationReport(recordId, attachmentId) {
  // Read again first, so a PDF added meanwhile by a colleague is kept.
  const current = (await fetchOrientationFromProspect(recordId)).orientationReports;
  const kept = current.filter((x) => x.id !== attachmentId);
  await updateProspectRecord(recordId, { [PF.orientationReport]: kept.map((x) => ({ id: x.id })) });
  return kept;
}

// ─── Fiche client (Prospects: personal & contact details) ──────────────────

// Editable text / date fields of the fiche; formulas (Full Name, Prospect ID,
// Age) and Photo are handled separately.
const FICHE_TEXT_FIELDS = [
  'name',
  'surname',
  'birthday',
  'cityOfBirth',
  'fullAddress',
  'email',
  'secondaryEmail',
  'applicationEmail',
  'phone',
  'whatsappNumber',
];

function normalizeFiche(record) {
  const f = record.fields || {};
  const out = {
    id: record.id,
    fullName: f[PF.fullName] || '',
    prospectId: f[PF.prospectId] || '',
    age: f[PF.age] ?? null,
    gender: f[PF.gender] || '',
    nationality: asArray(f[PF.nationality]),
    countryOfResidence: f[PF.countryOfResidence] || '',
    photoUrl: photoUrl(f[PF.photo]),
  };
  FICHE_TEXT_FIELDS.forEach((k) => {
    out[k] = f[PF[k]] ?? '';
  });
  return out;
}

export async function fetchClientFiche(recordId) {
  const res = await fetch(
    `${PROXY_BASE}/${BASE_ID}/${TABLES.prospects}/${recordId}?returnFieldsByFieldId=true`
  );
  if (!res.ok) await parseError(res);
  return normalizeFiche(await res.json());
}

/** Writes the editable fiche fields; empty values clear the Airtable field. */
export async function updateClientFiche(recordId, input) {
  const fields = {};
  FICHE_TEXT_FIELDS.forEach((k) => {
    if (input[k] === undefined) return;
    const v = String(input[k] ?? '').trim();
    fields[PF[k]] = v || null;
  });
  if (input.gender !== undefined) fields[PF.gender] = input.gender || null;
  if (input.countryOfResidence !== undefined) {
    fields[PF.countryOfResidence] = input.countryOfResidence || null;
  }
  if (input.nationality !== undefined) fields[PF.nationality] = input.nationality;
  const data = await airtableWrite('PATCH', `${BASE_ID}/${TABLES.prospects}/${recordId}`, {
    fields,
    returnFieldsByFieldId: true,
    typecast: true,
  });
  return normalizeFiche(data);
}

/** Replace the prospect's Photo with an image file (max 5 MB). */
export async function uploadProspectPhoto(recordId, file) {
  if (!file) throw new Error('No file selected');
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.');
  if (file.size > MAX_INVOICE_BYTES) throw new Error(`“${file.name}” is over 5 MB.`);
  const uploaded = await airtableWrite(
    'POST',
    `${BASE_ID}/${recordId}/${PF.photo}/uploadAttachment`,
    { contentType: file.type, file: await fileToBase64(file), filename: file.name || 'photo' },
    { contentHost: true }
  );
  // uploadAttachment appends — keep only the new file so it becomes the photo.
  const all = asArray(uploaded?.fields?.[PF.photo]);
  const newest = all[all.length - 1];
  if (all.length > 1 && newest?.id) {
    const data = await airtableWrite('PATCH', `${BASE_ID}/${TABLES.prospects}/${recordId}`, {
      fields: { [PF.photo]: [{ id: newest.id }] },
      returnFieldsByFieldId: true,
    });
    return normalizeFiche(data);
  }
  return fetchClientFiche(recordId);
}

let ficheChoicesPromise = null;

/** Dropdown options (Gender, Nationality, Country of residence) from the schema. */
export function fetchClientFicheChoices() {
  if (!ficheChoicesPromise) {
    ficheChoicesPromise = fetch(`${PROXY_BASE}/meta/bases/${BASE_ID}/tables`)
      .then(async (res) => {
        if (!res.ok) await parseError(res);
        const table = (await res.json()).tables.find((t) => t.id === TABLES.prospects);
        const choices = (id) =>
          (table?.fields.find((fl) => fl.id === id)?.options?.choices || []).map((c) => c.name);
        return {
          gender: choices(PF.gender).filter((g) => g !== 'Gender'),
          nationality: choices(PF.nationality),
          countryOfResidence: choices(PF.countryOfResidence),
        };
      })
      .catch((err) => {
        ficheChoicesPromise = null;
        throw err;
      });
  }
  return ficheChoicesPromise;
}

// ─── Contact log (Dernier contact + Historique contacts) ────────────────────

/** "28/09/2026 — Appel" lines → [{ date: '2026-09-28', reason: 'Appel' }], newest first. */
export function parseContactHistory(text) {
  return String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*[—–-]\s*(.*)$/);
      if (!m) return { date: '', reason: line };
      const [, d, mo, y, reason] = m;
      return { date: `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`, reason };
    });
}

/**
 * Add one contact to the prospect: a new line in Historique contacts (never
 * overwrites) and Dernier contact moved to that date if it's the most recent.
 * Re-reads the record first so a stale cached history is never written back.
 */
export async function addContactLog(recordId, { date, reason, expectedHistory }) {
  const response = await fetch('/api/student-contact', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recordId, date, reason, expectedHistory }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to add contact.');
  return data;
}
/** Set (or clear with '') the prospect's Niveau d'intérêt. */
export async function updateInterestLevel(recordId, value) {
  const data = await airtableWrite('PATCH', `${BASE_ID}/${TABLES.prospects}/${recordId}`, {
    fields: { [PF.interestLevel]: value || null },
    returnFieldsByFieldId: true,
  });
  return data.fields?.[PF.interestLevel] || '';
}

/**
 * Situation changes of one prospect, from the Log table, newest first.
 * Empty log rows (no new situation) are skipped.
 * @returns {Promise<{ id: string, at: string, situation: string, by: string, notes: string }[]>}
 */
export async function fetchProspectLogs(recordId) {
  const params = new URLSearchParams();
  params.set('filterByFormula', `RECORD_ID()='${recordId}'`);
  params.append('fields[]', PF.logLinks);
  params.set('returnFieldsByFieldId', 'true');
  const res = await fetch(`${PROXY_BASE}/${BASE_ID}/${TABLES.prospects}?${params}`);
  if (!res.ok) await parseError(res);
  const ids = asArray((await res.json()).records?.[0]?.fields?.[PF.logLinks]);
  if (!ids.length) return [];

  const logs = [];
  // Airtable formulas get long — fetch the linked rows in chunks.
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const q = new URLSearchParams();
    q.set('filterByFormula', `OR(${chunk.map((id) => `RECORD_ID()='${id}'`).join(',')})`);
    [LOG.newSituation, LOG.changedAt, LOG.changedBy, LOG.notes].forEach((f) => q.append('fields[]', f));
    q.set('returnFieldsByFieldId', 'true');
    const r = await fetch(`${PROXY_BASE}/${BASE_ID}/${TABLES.log}?${q}`);
    if (!r.ok) await parseError(r);
    ((await r.json()).records || []).forEach((rec) => {
      const f = rec.fields || {};
      const situation = String(f[LOG.newSituation] || '').trim();
      if (!situation) return;
      logs.push({
        id: rec.id,
        at: f[LOG.changedAt] || rec.createdTime,
        situation,
        by: String(f[LOG.changedBy] || '').trim(),
        notes: String(f[LOG.notes] || '').trim(),
      });
    });
  }
  return logs.sort((a, b) => b.at.localeCompare(a.at));
}

// ─── Goals (MOS table) ─────────────────────────────────────────────────────

const GOAL_NUMBER_KEYS = [
  'targetLeads',
  'actualLeads',
  'targetProspects',
  'actualProspects',
  'targetCandidates',
  'actualCandidates',
  'duePayments',
  'collectedPayments',
  'targetRevenue',
  'actualRevenue',
  'targetCollection',
];

function normalizeGoal(record) {
  const f = record.fields || {};
  const goal = {
    id: record.id,
    createdTime: record.createdTime,
    name: f[GOAL.name] || '',
    periodType: f[GOAL.periodType] || '',
    startDate: f[GOAL.startDate] || '',
    endDate: f[GOAL.endDate] || '',
  };
  GOAL_NUMBER_KEYS.forEach((k) => {
    const v = f[GOAL[k]];
    goal[k] = typeof v === 'number' ? v : null;
  });
  return goal;
}

function toGoalFields(input) {
  const fields = {
    [GOAL.name]: (input.name || '').trim() || null,
    [GOAL.periodType]: input.periodType || null,
    [GOAL.startDate]: input.startDate || null,
    [GOAL.endDate]: input.endDate || null,
  };
  GOAL_NUMBER_KEYS.forEach((k) => {
    if (!(k in input)) return; // not part of the form — leave Airtable as is
    const v = input[k];
    fields[GOAL[k]] = v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  });
  return fields;
}

export async function fetchGoals() {
  const records = await fetchAll(TABLES.goals, Object.values(GOAL));
  return records.map(normalizeGoal);
}

export async function createGoal(input) {
  const data = await airtableWrite('POST', `${BASE_ID}/${TABLES.goals}`, {
    fields: toGoalFields(input),
    returnFieldsByFieldId: true,
    typecast: true,
  });
  return normalizeGoal(data);
}

export async function updateGoal(recordId, input) {
  const data = await airtableWrite('PATCH', `${BASE_ID}/${TABLES.goals}/${recordId}`, {
    fields: toGoalFields(input),
    returnFieldsByFieldId: true,
    typecast: true,
  });
  return normalizeGoal(data);
}

export async function deleteGoal(recordId) {
  await airtableWrite('DELETE', `${BASE_ID}/${TABLES.goals}/${recordId}`);
}

/**
 * Everything needed to compute goal results automatically, for any period:
 * - stageDates: "📅 Date Prospect / Candidate / …" of every prospect (main source)
 * - logs: situation changes (Log table), fallback while a stage date is empty
 * - leadDates: creation date of every row of the LEADS table
 * - payments: invoiced / paid amounts (Paiements), for the collection rate
 */
const PICKER_LEAD_FIELD_ID = 'fldlHoRJSGDj6loWU'; // LEADS › Full Name (any field works; we only need createdTime)

export async function fetchGoalSources() {
  const [stageRecords, logRecords, leadRecords, paymentRecords] = await Promise.all([
    fetchAll(TABLES.prospects, [PF.dateLead, PF.dateProspect, PF.dateCandidate, PF.dateStudent, PF.dateLost]),
    fetchAll(TABLES.log, [LOG.prospect, LOG.newSituation, LOG.changedAt]),
    fetchAll(TABLES.leads, [PICKER_LEAD_FIELD_ID]),
    fetchAll(TABLES.paiements, [FIN.status, FIN.dueDate, FIN.paymentDate, FIN.amount, FIN.currency]),
  ]);
  const logs = logRecords
    .map((rec) => {
      const f = rec.fields || {};
      return {
        prospectId: asArray(f[LOG.prospect])[0] || '',
        at: f[LOG.changedAt] || rec.createdTime,
        situations: String(f[LOG.newSituation] || '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      };
    })
    .filter((l) => l.prospectId && l.situations.length);
  const leadDates = leadRecords.map((rec) => rec.createdTime);
  // First date each person reached each stage (the "📅 Date …" fields).
  const stageDates = {};
  stageRecords.forEach((rec) => {
    const f = rec.fields || {};
    stageDates[rec.id] = {
      Lead: f[PF.dateLead] || '',
      Prospect: f[PF.dateProspect] || '',
      Candidate: f[PF.dateCandidate] || '',
      Student: f[PF.dateStudent] || '',
      Lost: f[PF.dateLost] || '',
    };
  });
  const payments = paymentRecords
    .map((rec) => {
      const f = rec.fields || {};
      return {
        status: f[FIN.status] || '',
        // Period of a payment = its due date (when it was invoiced for),
        // or its payment date when no due date was set.
        date: f[FIN.dueDate] || f[FIN.paymentDate] || '',
        amount: toNumber(f[FIN.amount]),
        currency: f[FIN.currency] || 'EUR',
      };
    })
    .filter((p) => p.date && p.status !== 'Canceled');
  return { stageDates, logs, leadDates, payments };
}

/** Save the number to use for WhatsApp ("WhatsApp Number" field). */
export async function updateWhatsappNumber(recordId, number) {
  const data = await airtableWrite('PATCH', `${BASE_ID}/${TABLES.prospects}/${recordId}`, {
    fields: { [PF.whatsappNumber]: String(number || '').trim() || null },
    returnFieldsByFieldId: true,
  });
  return data.fields?.[PF.whatsappNumber] || '';
}

export async function fetchTicketChoices() {
  const [res, usersRes] = await Promise.all([fetch(PROXY_BASE + '/meta/bases/' + BASE_ID + '/tables'), fetch('/api/ticketing?users=1')]);
  if (!res.ok || !usersRes.ok) throw new Error('Cannot load ticket choices and platform users. Retry before saving.');
  const [data, directory] = await Promise.all([res.json(), usersRes.json()]);
  const table = data.tables.find(t => t.id === TABLES.tasks);
  const users = directory.users || [];
  return {
    ...Object.fromEntries([['status','Task Status'],['priority','Priority'],['type','Task Type']].map(([key,name]) => [key, table?.fields.find(f => f.name === name)?.options?.choices?.map(c => c.name) || []])),
    assignedTo: users.map(user => user.id),
    assigneeLabels: Object.fromEntries(users.map(user => [user.id, `${user.displayName} (${user.username})`])),
  };
}
export async function saveTicket(input, recordId, activity = {}) {
  const res = await fetch('/api/ticketing', { method: recordId ? 'PATCH' : 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ input, recordId, ...activity }) });
  const data = await res.json();
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Cannot save ticket.');
  return { ...normalizeTask(data), warning: data.warning };
}

export async function fetchTicketHistory(recordId) {
  const res = await fetch('/api/ticketing?recordId=' + encodeURIComponent(recordId));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Cannot load history.');
  return data.records || [];
}
export async function deleteTicket(recordId, expected) {
  const res = await fetch('/api/ticketing', { method: 'DELETE', headers: {'Content-Type':'application/json'}, body: JSON.stringify({recordId, expected, confirmDelete: true}) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Cannot delete ticket.');
  return data;
}
