const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const fullMonths = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const dayMs = 86_400_000;
export const SOON_DAYS = 30;
const URGENT_DAYS = 14;
const tunisDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' });
/** Today as YYYY-MM-DD, like the dates stored in Airtable. */
export const todayKey = (now = new Date()) => tunisDate.format(now);

/** "apr", "April" or "sept" → 1 to 12, otherwise 0. */
export function monthNumber(name) {
  const key = String(name).toLowerCase();
  return 1 + (key.length === 3 ? months.indexOf(key) : key === 'sept' ? 8 : fullMonths.indexOf(key));
}

export function parseAdmissionDate(value) {
  const text = String(value ?? '').trim().toLowerCase();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const monthFirst = /^([a-z]+)\s+(\d{1,2})[,.]?\s+(\d{4})$/.exec(text);
  const dayFirst = /^(\d{1,2})\s+([a-z]+)[,.]?\s+(\d{4})$/.exec(text);
  let year, month, day;
  if (iso) [, year, month, day] = iso;
  else if (monthFirst) [year, month, day] = [monthFirst[3], monthNumber(monthFirst[1]), monthFirst[2]];
  else if (dayFirst) [year, month, day] = [dayFirst[3], monthNumber(dayFirst[2]), dayFirst[1]];
  else return null;
  const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const time = Date.parse(key);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === key ? time : null;
}

/** First year of the academic cycle, which starts in August: 2026 on 29 December 2026 and in July 2027. */
export const cycleStart = today => Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 8 ? 1 : 0);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / dayMs);

// In the order of the table.
export const STATUSES = [
  { key: 'open', label: 'Ouvert', filter: 'Ouverts', badge: 'bg-emerald-100 text-emerald-900', dot: '#217A50' },
  { key: 'check', label: 'À vérifier', filter: 'À vérifier', badge: 'bg-amber-100 text-amber-900', dot: '#B87A00' },
  { key: 'soon', label: 'Ouvre bientôt', filter: 'Bientôt', badge: 'bg-sky-100 text-navy', dot: '#2C8FC0' },
  { key: 'later', label: 'Plus tard', filter: 'Plus tard', badge: 'bg-slate-100 text-slate-700', dot: '#7C8EA1' },
  { key: 'unknown', label: 'Date inconnue', filter: 'Date inconnue', badge: 'bg-slate-100 text-slate-700', dot: '#7C8EA1' },
  { key: 'closed', label: 'Clôturé', filter: 'Clôturés', badge: 'bg-slate-200 text-slate-700', dot: '#4B5B6B' },
];
export const statusOf = key => STATUSES.find(status => status.key === key);

export function callStatus({ opening, deadline, alreadyOpen }, today) {
  if (deadline && deadline < today) return 'closed';
  const opened = !!opening && opening <= today;
  if (opened && deadline) return 'open';
  if (opened || alreadyOpen) return 'check';
  if (!opening) return 'unknown';
  return daysBetween(today, opening) <= SOON_DAYS ? 'soon' : 'later';
}

/** The line under the dates: { text, urgent }. */
export function countdown(call, status, today) {
  if (status === 'closed') return { text: 'Clôturé' };
  if (status === 'check') return { text: 'Date limite non publiée' };
  if (status === 'unknown') return { text: 'Aucune date publiée' };
  const days = daysBetween(today, status === 'open' ? call.deadline : call.opening);
  if (status !== 'open') return { text: days === 1 ? 'Ouvre demain' : `Ouvre dans ${days} j` };
  return { text: days === 0 ? 'Ferme aujourd’hui' : `Ferme dans ${days} j`, urgent: days < URGENT_DAYS };
}

const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayMonthYear = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** The year is only written when it is not obvious: after the current cycle. */
export function formatDay(value, today) {
  if (!value) return '';
  return (today && Math.abs(daysBetween(today, value)) < 300 ? dayMonth : dayMonthYear).format(Date.parse(value));
}

export function feesLabel({ fees, feesText }) {
  if (fees === 0) return 'Gratuit';
  if (typeof fees === 'number') return `${String(fees).replace('.', ',')} €`;
  return (feesText || '').replace(/no fee/gi, 'Gratuit') || 'Non publié';
}
export const cgpaLabel = value => value || 'Aucune exigée';

export const EMPTY_FILTERS = { query: '', status: 'all', region: '', free: false, noIelts: false, noAverage: false };
export function matchesFilters(call, status, filters) {
  const search = universitySearchKey(filters.query);
  return (filters.status === 'all' || (filters.status === 'now' ? status === 'open' || status === 'check' : status === filters.status))
    && (!filters.region || call.region === filters.region)
    && (!filters.free || call.fees === 0)
    && (!filters.noIelts || call.english !== 'IELTS obligatoire')
    && (!filters.noAverage || !call.cgpa)
    && (!search || [call.name, call.sourceName, call.city, call.call].some(value => universitySearchKey(value).includes(search)));
}

const collator = new Intl.Collator('fr', { sensitivity: 'base' });
export function compareCalls(a, b) {
  const rank = row => STATUSES.findIndex(status => status.key === row.status);
  const date = row => (row.status === 'open' ? row.deadline : row.opening) || '9999';
  return rank(a) - rank(b) || date(a).localeCompare(date(b)) || collator.compare(a.name, b.name);
}

export function safeUniversityUrl(value) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol)) return url.href;
  } catch { /* The source may contain plain text. */ }
  return null;
}

export function universitySearchKey(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

// ---- Checking a university on its official site ----
export const CHECKED_FIELDS = [
  ['frais', 'Frais de dossier', feesLabel],
  ['ouverture', 'Ouverture', call => (call.opening ? `${dayMonthYear.format(Date.parse(call.opening))}${call.estimated ? ' (estimée)' : ''}` : 'Non publiée')],
  ['date limite', 'Date limite', call => (call.deadline ? dayMonthYear.format(Date.parse(call.deadline)) : 'Non publiée')],
  ['anglais', 'Anglais', call => call.english || 'Non publié'],
  ['moyenne', 'Moyenne', call => cgpaLabel(call.cgpa)],
  ['portail', 'Portail', call => call.link || 'Non publié'],
];
export const CHECK_STATUSES = { 'confirmé': 'Confirmé', 'différent': 'Différent', introuvable: 'Introuvable' };

export function verificationPrompt(call, today) {
  const cycle = cycleStart(today);
  return `Vérifie l'appel à candidatures de cette université publique italienne pour des étudiants non européens.

Université : ${call.name}${call.name === call.sourceName ? '' : ` (${call.sourceName})`}, ${call.city || 'Italie'}
Appel : ${call.call || 'appel principal'}
Cycle : ${cycle}/${cycle + 1}, rentrée ${cycle + 1}/${cycle + 2}

Nos valeurs actuelles :
${CHECKED_FIELDS.map(([key, , value]) => `- ${key} : ${value(call)}`).join('\n')}

Cherche sur le web en utilisant seulement le site officiel de l'université ou universitaly.it. N'invente rien : si une valeur n'est pas publiée, réponds « introuvable ».

Réponds uniquement avec ce JSON, avec les 6 champs (${CHECKED_FIELDS.map(([key]) => key).join(', ')}) :
{"fields":[{"field":"frais","official":"...","status":"confirmé|différent|introuvable","source":"https://..."}],"portal":"https://...","summary":"2 à 3 phrases en français"}`;
}

/** The pasted answer → { fields, portal, summary }. Throws a message for the user. */
export function parseVerification(text) {
  const raw = String(text ?? '');
  let data;
  try { data = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); }
  catch { throw new Error('Cette réponse n’est pas complète. Copiez toute la réponse de Claude, de { à }.'); }
  const text1 = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const fields = CHECKED_FIELDS.flatMap(([key]) => {
    const item = (Array.isArray(data.fields) ? data.fields : []).find(field => universitySearchKey(field?.field) === key);
    const status = Object.keys(CHECK_STATUSES).find(name => universitySearchKey(name) === universitySearchKey(item?.status));
    return status ? [{ field: key, official: text1(item.official, 500), status, source: safeUniversityUrl(item.source) || '' }] : [];
  });
  if (!fields.length) throw new Error('Cette réponse ne contient aucun champ vérifié.');
  return { fields, portal: safeUniversityUrl(data.portal) || '', summary: text1(data.summary, 2000) };
}

export function verificationResult(fields) {
  if (fields.some(field => field.status === 'différent')) return 'Différent';
  return fields.length === CHECKED_FIELDS.length && fields.every(field => field.status === 'confirmé') ? 'Confirmé' : 'Partiel';
}

/** What is kept in Airtable: the summary, then one line per field with its source. */
export function verificationText({ fields, summary }) {
  const label = key => CHECKED_FIELDS.find(([name]) => name === key)[1];
  return [summary, fields.map(item => `• ${label(item.field)} – ${CHECK_STATUSES[item.status]}${item.official ? ` : ${item.official}` : ''}${item.source ? ` (${item.source})` : ''}`).join('\n')].filter(Boolean).join('\n\n');
}
