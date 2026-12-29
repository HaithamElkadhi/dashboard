export const FACEBOOK_ADS_BASE = 'appK0Trc6L5MEKcR2';
export const FACEBOOK_ADS_TABLE = 'tblzdMUJV8rCmcMx0';
export const FACEBOOK_ADS_FIELDS = Object.freeze({
  phone: 'fldXfoEuwZ9tGWPdw',
  lastName: 'fldHEIt4h2PcJ10oZ',
  firstName: 'fldAvKTNm8WxxbNHW',
  age: 'fldex2hyYieFhOjQZ',
  city: 'fldUTqCgD3ZuzwQqN',
  registeredBy: 'flduVuEmTSLWL79pG',
  createdAt: 'fldDJYUXYmaeukG1p',
  registeredById: 'fldo7LLhdhEiJF3TU',
  lastContact: 'fldQDt5oRnU3Lsvjc',
  lastContactAt: 'fldLZtvvCxpvXkNtP',
  diplomas: 'fldWO9yVIQj0Ierxa',
  studyFields: 'fldNaVudcmeNWj1d2',
  status: 'fldtmnHrj7XVq0Y9t',
  note: 'fldX4NV2lBCGIbPsK',
  convertedStudentId: 'fldAMObB7mH3gPS1n',
  convertedBy: 'fldJWf4aLGQbCMjjM',
  source: 'fld1CnehaSR6Gl2fs',
  email: 'fldAwsSP5ddj8F46R',
  prospectionLeadId: 'fldHtthihfNuyTUz2',
  assignedToId: 'fldN0MgIbtb5Fzgsn',
  assignedTo: 'fldGIjGGNqmYw0rNk',
  campaignId: 'fldf6GPSaY9Jc9R2K',
  forcedQualification: 'fldXs809WuDPCEQYd',
});
// Leads moved from the old /operations/prospection page.
export const LOST_SOURCE = 'LOST2026';

// Usual choices when a lead is added by hand: saved code → name shown.
export const LEAD_SOURCES = Object.freeze({ 'PERSONAL-CONTACT': 'Personal Contact', PARTNER: 'Partner', FACEBOOK: 'Facebook', INSTAGRAM: 'Instagram' });
export const SOURCE_NAMES = Object.freeze({ FB01: 'Facebook Ads', STUDENTS: 'Anciens leads de Students', [LOST_SOURCE]: 'Ancienne page Prospection' });
export const sourceLabel = code => LEAD_SOURCES[code] || (SOURCE_NAMES[code] ? `${code} – ${SOURCE_NAMES[code]}` : code);

// CRM source code. Leads saved before the Source field existed all came from Facebook Ads.
export const DEFAULT_SOURCE = 'FB01';
/** Upper-case code, letters/digits/dash only, max 20 chars; empty → FB01. */
export function normalizeSource(value) {
  const code = String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
  return code || DEFAULT_SOURCE;
}
export const FACEBOOK_CALLS_TABLE = 'tblyIdSmTHoG9aw00';
export const FACEBOOK_CALL_FIELDS = Object.freeze({
  result: 'fldg3Sq0KnK6lEFeo',
  reachable: 'fldheJuXMu2DFlLL8',
  detail: 'fldiAKuV5cofVV0mA',
  leadId: 'fldLCBpXuswOKSnJo',
  phone: 'fldBP9RaWjbwZCVnr',
  name: 'fldRRyhOZc5Yo1gTK',
  recallDate: 'fldWKtXl3XIPtchFx',
  recallTime: 'fldKI82I43piY0D4G',
  recallAssignee: 'fld8bmVLp0CgxylTb',
  calledBy: 'fldqKYiu8PQGp7jJj',
  calledAt: 'fldRmSPyIw593JGLz',
  note: 'fldTP2pfANF98nJSL',
  status: 'fldWl9BmIMkokU7PG',
  channel: 'fldE5F6kkye7DWhBB',
  prospectionCallId: 'fld7EgmxzwG2C8xzG',
  calledById: 'fldLp4cYNAa9hgln8',
  campaignId: 'fld8k1powIsFZpgxC',
});

export const DIPLOMAS = Object.freeze(['Bac', 'Bac+2 (BTS)', 'Licence (Bac+3)', 'Master (Bac+5)', 'Doctorat', 'Autre']);
export const STUDY_FIELDS = Object.freeze(['Informatique', 'Ingénierie', 'Médecine / Santé', 'Économie / Gestion', 'Droit', 'Architecture', 'Lettres / Langues', 'Sciences', 'Arts / Design', 'Autre']);
// Facebook status → student "Niveau d'intérêt".
const LEAD_INTEREST = { 'Intéressé': 'Élevé', 'Hésite': 'Moyen', 'Non intéressé': 'Faible', 'Perdu': 'Faible' };
const LEAD_DIPLOMAS = { 'Bac': 'Bac', 'Bac+2 (BTS)': 'BTS', 'Licence (Bac+3)': 'Licence', 'Master (Bac+5)': 'Master', 'Doctorat': 'PhD' };
/** Pre-fill values for the student "Ajouter un lead" form from a Facebook Ads lead. */
const CALL_DAY = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric' });
/** CRM note followed by one line per call (newest first), for the Students lead. */
function crmNote(lead) {
  const calls = (lead.history || []).map(call => '- ' + [
    `${call.at ? CALL_DAY.format(new Date(call.at)) + ' ' : ''}${call.label || [call.reachable, call.detail].filter(Boolean).join(' – ')}`,
    call.status, call.calledBy, call.note,
  ].filter(Boolean).join(' · '));
  return [lead.note?.trim(), calls.length && `Appels :\n${calls.join('\n')}`].filter(Boolean).join('\n\n');
}
export function facebookLeadToLeadForm(lead) {
  return {
    email: lead.email || '',
    note: crmNote(lead),
    firstName: lead.firstName || '',
    lastName: lead.lastName || '',
    phone: lead.phone || '',
    age: lead.age ?? '',
    city: lead.city || '',
    diplomas: (lead.diplomas || []).map(item => LEAD_DIPLOMAS[item]).filter(Boolean),
    interests: (lead.studyFields || []).filter(item => item !== 'Autre').join(', '),
    interestLevel: LEAD_INTEREST[lead.status] || '',
  };
}

/** What a CRM lead becomes in Students (createLeadProspect); Orientation reads the same fields. */
export function leadToStudent(lead) {
  const form = facebookLeadToLeadForm(lead);
  const [primary = '', ...others] = (lead.studyFields || []).filter(item => item !== 'Autre');
  const note = [
    form.city && `Ville actuelle : ${form.city}`,
    lead.diplomas?.includes('Autre') && 'A aussi un autre diplôme (à préciser)',
    lead.studyFields?.includes('Autre') && 'Intéressé aussi par un autre domaine (à préciser)',
    form.note && `Suivi CRM :\n${form.note}`,
  ].filter(Boolean).join('\n');
  return {
    firstName: form.firstName, lastName: form.lastName, email: form.email, phone: form.phone,
    declaredAge: lead.age ?? null, interestLevel: form.interestLevel,
    profile: { obtainedDiploma: form.diplomas, note },
    preferences: { fieldOfStudyPrimary: primary, alternativeField: others.join(', ') },
  };
}

// Statuses the team chooses, saved in Airtable.
export const STATUSES = Object.freeze(['Intéressé', 'Hésite', 'Non intéressé', 'Perdu']);
// Every status shown in the CRM. "Facturé" and "Payé" follow the invoices: never chosen, never saved.
export const CRM_STATUSES = Object.freeze(['Intéressé', 'Hésite', 'Non intéressé', 'Facturé', 'Payé', 'Perdu']);
/**
 * Status shown for a lead: { status, why }, `why` being filled when it is automatic.
 * A payment received comes first, then "Perdu" (chosen, or Lost in Students), then an invoice, then not qualified = "Perdu", then the team's choice.
 */
export function crmStatus(lead, { invoiced, paid, lostInStudents } = {}) {
  if (paid) return { status: 'Payé', why: 'un paiement est reçu' };
  if (lostInStudents && lead.status !== 'Perdu') return lead.status === 'Non intéressé' ? { status: lead.status, why: '' } : { status: 'Perdu', why: 'Lost dans Students' };
  if (invoiced && lead.status !== 'Perdu') return { status: 'Facturé', why: 'une facture existe' };
  if (!invoiced && qualification(lead) === 'unqualified') return { status: 'Perdu', why: 'non qualifié' };
  return { status: STATUSES.includes(lead.status) ? lead.status : '', why: '' };
}
/** At least one payment received, even if a part is still due. */
export const hasPaid = (payments = []) => payments.some(({ status, amount }) => status === 'Payé' && amount > 0);
// Any listed diploma except "Autre" means at least the Bac.
const BAC_OR_HIGHER = DIPLOMAS.filter(item => item !== 'Autre');

/** What the team can decide itself, whatever the age and diplomas say → its Airtable choice. */
export const FORCED_QUALIFICATIONS = Object.freeze({ qualified: 'Qualifié', unqualified: 'Non qualifié' });
/** 'qualified' when under 35 with at least the Bac, 'incomplete' while the age is unknown, else 'unqualified'. */
export function autoQualification({ age, diplomas = [] } = {}) {
  if (!Number.isInteger(age)) return 'incomplete';
  return age < 35 && diplomas.some(item => BAC_OR_HIGHER.includes(item)) ? 'qualified' : 'unqualified';
}
/** The team's own decision when there is one, else the calculation. */
export const qualification = (lead = {}) => lead.forcedQualification || autoQualification(lead);

/** Changes made straight in the CRM table: only the given values. Returns [changes, error]. */
export function quickChanges(input) {
  const { age, diplomas, forcedQualification, status } = input && typeof input === 'object' ? input : {}, changes = {};
  if (age !== undefined) {
    changes.age = normalizeFacebookInput({ age }).age;
    if (changes.age !== null && (!Number.isInteger(changes.age) || changes.age < 10 || changes.age > 99)) return [null, 'Âge invalide (10 à 99).'];
  }
  if (diplomas !== undefined) {
    if (!uniqueFrom(diplomas, DIPLOMAS)) return [null, 'Diplômes invalides.'];
    changes.diplomas = diplomas;
  }
  if (forcedQualification !== undefined) {
    if (forcedQualification !== '' && !Object.hasOwn(FORCED_QUALIFICATIONS, forcedQualification)) return [null, 'Qualification invalide.'];
    changes.forcedQualification = forcedQualification;
  }
  if (status !== undefined) {
    if (status !== '' && !STATUSES.includes(status)) return [null, 'Statut invalide.'];
    changes.status = status;
  }
  return Object.keys(changes).length ? [changes, ''] : [null, 'Aucune modification.'];
}

/** Only a booked, qualified and interested contact gets an orientation file or an invoice. Returns the conditions still missing. */
export function conversionMissing(lead, booked) {
  return [!booked && 'booké', qualification(lead) !== 'qualified' && 'qualifié', lead.status !== 'Intéressé' && 'intéressé'].filter(Boolean);
}

/** What a person paid and still owes, from their invoices: [{ kind: 'paid' | 'due' | 'late', currency, amount }]. */
export function paymentTotals(payments, today) {
  const totals = new Map();
  for (const { status, amount, currency, dueDate } of payments) {
    const late = status === 'En retard' || (status === 'À payer' && !!dueDate && dueDate.slice(0, 10) < today);
    const kind = status === 'Payé' ? 'paid' : late ? 'late' : status === 'À payer' ? 'due' : '';
    if (!kind || !(amount > 0)) continue;
    const key = `${kind}|${currency}`;
    totals.set(key, { kind, currency, amount: (totals.get(key)?.amount || 0) + amount });
  }
  const order = ['paid', 'due', 'late'];
  return [...totals.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** A Students record still at the lead stage: the person is followed in the CRM until the first invoice. */
export const isStudentLead = student => (student.situations || []).every(item => item === 'Lead');

const uniqueFrom = (values, allowed) => Array.isArray(values) && values.every(value => allowed.includes(value)) && new Set(values).size === values.length;

/** Profile collected when the contact is available to talk. Returns [profile, error]. */
export function profileFromInput(input = {}) {
  const base = normalizeFacebookInput(input);
  const profile = { lastName: base.lastName, firstName: base.firstName, age: base.age, city: base.city,
    diplomas: input.diplomas, studyFields: input.studyFields, note: typeof input.note === 'string' ? input.note.trim() : '', status: input.status };
  if (!profile.lastName && !profile.firstName) return [null, 'Indiquez au moins le nom ou le prénom.'];
  if (profile.lastName.length > 100 || profile.firstName.length > 100 || profile.city.length > 100) return [null, 'Texte trop long.'];
  if (profile.age !== null && (!Number.isInteger(profile.age) || profile.age < 10 || profile.age > 99)) return [null, 'Âge invalide (10 à 99).'];
  const invalid = profileExtrasError(profile, { statusRequired: true });
  return invalid ? [null, invalid] : [profile, ''];
}

/** Diplomas, fields of study, note and status. The edit form may leave the status empty. */
export function profileExtrasError({ diplomas, studyFields, note, status }, { statusRequired = false } = {}) {
  if (!uniqueFrom(diplomas, DIPLOMAS)) return 'Diplômes invalides.';
  if (!uniqueFrom(studyFields, STUDY_FIELDS)) return 'Domaines d’étude invalides.';
  if (typeof note !== 'string' || note.length > 5000) return 'Note trop longue.';
  if (statusRequired ? !STATUSES.includes(status) : !(status === '' || STATUSES.includes(status))) return 'Choisissez : Intéressé, Hésite, Non intéressé ou Perdu.';
  return '';
}

// Contacter flow: first reachable or not, then the detail allowed for that answer.
export const CONTACT_OUTCOMES = Object.freeze({
  Joignable: ['Disponible pour parler', 'Rappeler'],
  Injoignable: ['Sonne', 'Ne sonne pas'],
});
export const contactLabel = (reachable, detail) => `${reachable} – ${detail}`;
const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Why the client asked to be called back; `pri` is the To do task priority (0 none … 3 high).
export const RECALL_REASONS = [
  { value: 'Occupé, rappeler plus tard', pri: 1 },
  { value: 'Veut réfléchir / en parler à la famille', pri: 2 },
  { value: 'Attend ses notes ou documents', pri: 2 },
  { value: 'Demande des infos (prix, programme)', pri: 3 },
  { value: 'Prêt à booker un rendez-vous', pri: 3 },
  { value: 'Autre', pri: 1 },
];
export const RECALL_NOTE_MAX = 500;

/** The To do task for a recall: the reason goes in the title, sets the priority and opens the notes. */
export function recallTask({ name, phone, city, source, time, reason, note, calledBy }) {
  const known = RECALL_REASONS.find(item => item.value === reason);
  const why = [`Motif : ${reason}`, note?.trim()].filter(Boolean).join('\n');
  const contact = [phone && `Téléphone : ${phone}`, city && `Ville : ${city}`, source && `Source : ${source}`, calledBy && `Contacté par ${calledBy}`].filter(Boolean).join('\n');
  return { title: `Rappeler ${name || phone} à ${time} – ${reason}`, pri: known?.pri ?? 1, notes: [why, contact].filter(Boolean).join('\n\n') };
}

export function contactError({ reachable, detail, recallDate, recallTime, assignee, recallReason, recallNote } = {}) {
  if (!Object.hasOwn(CONTACT_OUTCOMES, reachable) || !CONTACT_OUTCOMES[reachable].includes(detail)) return 'Résultat de contact invalide.';
  if (detail === 'Rappeler') {
    if (!validDay(recallDate)) return 'Choisissez la date du rappel.';
    if (!validTime(recallTime)) return 'Choisissez l’heure du rappel.';
    if (!/^rec[A-Za-z0-9]{14}$/.test(assignee || '')) return 'Choisissez la personne qui rappellera.';
    if (!RECALL_REASONS.some(item => item.value === recallReason)) return 'Choisissez le motif du rappel.';
    if (typeof recallNote === 'string' && recallNote.trim().length > RECALL_NOTE_MAX) return `La description du rappel dépasse ${RECALL_NOTE_MAX} caractères.`;
  }
  return '';
}
export function callFromRecord(record) {
  const f = record.fields || {};
  return {
    id: record.id, leadId: f[FACEBOOK_CALL_FIELDS.leadId] || '', reachable: f[FACEBOOK_CALL_FIELDS.reachable] || '',
    detail: f[FACEBOOK_CALL_FIELDS.detail] || '', label: f[FACEBOOK_CALL_FIELDS.result] || '',
    calledBy: f[FACEBOOK_CALL_FIELDS.calledBy] || '', at: f[FACEBOOK_CALL_FIELDS.calledAt] || record.createdTime || '',
    recallDate: f[FACEBOOK_CALL_FIELDS.recallDate] || '', recallTime: f[FACEBOOK_CALL_FIELDS.recallTime] || '',
    recallAssignee: f[FACEBOOK_CALL_FIELDS.recallAssignee] || '',
    note: f[FACEBOOK_CALL_FIELDS.note] || '', status: f[FACEBOOK_CALL_FIELDS.status] || '',
    channel: f[FACEBOOK_CALL_FIELDS.channel] || '',
    calledById: f[FACEBOOK_CALL_FIELDS.calledById] || '', campaignId: f[FACEBOOK_CALL_FIELDS.campaignId] || '',
  };
}
// Activities written by hand live in the calls table, marked by their channel. They are kept apart from the calls
// (`lead.activities`, not `lead.history`): recalls, the list of people to call and the counters only follow real calls.
export const ACTIVITY_CHANNEL = 'Activité';
export const ACTIVITY_TYPES = Object.freeze(['Visite au bureau', 'Message WhatsApp', 'Email', 'Document reçu', 'Note']);
/** { type, at, note } → [clean activity, '' or the message to show]. */
export function activityInput(input = {}, nowMs = Date.now()) {
  const type = clean(input.type).slice(0, 60), note = (typeof input.note === 'string' ? input.note : '').trim().slice(0, 2000), time = Date.parse(input.at);
  if (!type) return [null, 'Choisissez l’activité.'];
  if (!Number.isFinite(time)) return [null, 'Choisissez la date et l’heure.'];
  if (time > nowMs + 5 * 60e3) return [null, 'La date ne peut pas être dans le futur. Pour prévoir un appel, utilisez un rappel.'];
  if (type === 'Note' && !note) return [null, 'Écrivez votre note dans le commentaire.'];
  return [{ type, note, at: new Date(time).toISOString() }, ''];
}
/** Calls-table entries by lead id: { history: calls, activities }, each newest first. */
export function splitHistory(entries) {
  const byLead = new Map();
  for (const entry of entries) {
    if (!byLead.has(entry.leadId)) byLead.set(entry.leadId, { history: [], activities: [] });
    byLead.get(entry.leadId)[entry.channel === ACTIVITY_CHANNEL ? 'activities' : 'history'].push(entry);
  }
  for (const lists of byLead.values()) for (const list of Object.values(lists)) list.sort((a, b) => b.at.localeCompare(a.at));
  return byLead;
}
/** Everything that happened with a lead, newest first. */
export const leadTimeline = lead => [...(lead.history || []), ...(lead.activities || [])].sort((a, b) => b.at.localeCompare(a.at));
export const leadDisplayName = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ');

export const emptyFacebookLead = () => ({ source: DEFAULT_SOURCE, phone: '', lastName: '', firstName: '', email: '', age: '', city: '' });
const clean = value => (typeof value === 'string' ? value : '').trim().replace(/\s+/g, ' ');
export const phoneKey = value => clean(value).replace(/[^\d+]/g, '').replace(/^00/, '+');

export function normalizeFacebookInput(input = {}) {
  const ageText = clean(String(input.age ?? ''));
  return {
    phone: clean(input.phone), lastName: clean(input.lastName), firstName: clean(input.firstName),
    age: ageText === '' ? null : Number(ageText), city: clean(input.city), email: clean(input.email).replace(/\s/g, ''),
  };
}

export function facebookLeadError(lead) {
  const digits = lead.phone.replace(/\D/g, '');
  if (!lead.phone || lead.phone.length > 30 || !/^\+?[\d\s().-]+$/.test(lead.phone) || digits.length < 6 || digits.length > 15) return 'Numéro de téléphone invalide.';
  if (lead.lastName.length > 100 || lead.firstName.length > 100 || lead.city.length > 100) return 'Texte trop long.';
  if (lead.email && (lead.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email))) return 'Adresse email invalide.';
  if (lead.age !== null && (!Number.isInteger(lead.age) || lead.age < 10 || lead.age > 99)) return 'Âge invalide (10 à 99).';
  return '';
}

export function facebookLeadFromRecord(record) {
  const f = record.fields || {};
  const F = FACEBOOK_ADS_FIELDS;
  return {
    id: record.id, phone: f[F.phone] || '', lastName: f[F.lastName] || '', firstName: f[F.firstName] || '',
    age: Number.isFinite(f[F.age]) ? f[F.age] : null, city: f[F.city] || '',
    registeredBy: f[F.registeredBy] || '', registeredById: f[F.registeredById] || '',
    createdAt: f[F.createdAt] || record.createdTime || '',
    lastContact: f[F.lastContact] || '', lastContactAt: f[F.lastContactAt] || '',
    diplomas: f[F.diplomas] || [], studyFields: f[F.studyFields] || [], status: f[F.status] || '', note: f[F.note] || '',
    convertedStudentId: f[F.convertedStudentId] || '', convertedBy: f[F.convertedBy] || '',
    source: normalizeSource(f[F.source]),
    email: f[F.email] || '',
    assignedToId: f[F.assignedToId] || '', assignedTo: f[F.assignedTo] || '', campaignId: f[F.campaignId] || '',
    forcedQualification: Object.keys(FORCED_QUALIFICATIONS).find(key => FORCED_QUALIFICATIONS[key] === f[F.forcedQualification]) || '',
  };
}

export const ORIENTATION_FORM_URL = 'https://forms.jeexpert.com/italy';
/** WhatsApp is offered once the lead is interested and qualified. */
export const canInviteOnWhatsApp = lead => lead.status === 'Intéressé' && qualification(lead) === 'qualified';
const whatsappDigits = phone => (phone || '').replace(/\D/g, '').replace(/^00/, '');
/** Plain chat, no message. Null when the number cannot be a WhatsApp number (8 to 15 digits with country code). */
export function whatsappChatLink(lead) {
  const digits = whatsappDigits(lead.phone);
  return digits.length >= 8 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}
export function whatsappInviteLink(lead) {
  const digits = whatsappDigits(lead.phone);
  const name = leadDisplayName(lead);
  const message = [
    `Bonjour${name ? ' ' + name : ''},`,
    '',
    'Merci pour cet échange ! 😊',
    '',
    'Pour la suite, merci de remplir ce formulaire afin de programmer votre réunion d’orientation :',
    ORIENTATION_FORM_URL,
    '',
    `Si vous avez des questions, nous sommes là pour vous : écrivez-nous ici ou appelez-nous au ${JEEXPERT_TUNISIA_PHONE}.`,
    '',
    'L’équipe Jeexpert',
  ].join('\n');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// Same "WhatsApp Tunisie" number as the student onboarding email.
export const JEEXPERT_TUNISIA_PHONE = '+216 50 511 915';
/** Message for a lead we could not reach (Injoignable → Sonne / Ne sonne pas). */
export function whatsappMissedCallLink(lead) {
  const name = leadDisplayName(lead);
  const message = `Bonjour${name ? ' ' + name : ''}, nous avons tenté de vous appeler pour discuter de la possibilité de vous accompagner à trouver une université publique en Italie et une bourse, mais vous n’étiez pas joignable. Merci de nous rappeler au ${JEEXPERT_TUNISIA_PHONE} ou de nous écrire sur WhatsApp à ce numéro.`;
  return `https://wa.me/${whatsappDigits(lead.phone)}?text=${encodeURIComponent(message)}`;
}
