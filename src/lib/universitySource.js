// Reads the public table of hussainsilat.com and compares it with the admissions kept in Airtable.
import { cycleStart, daysBetween, monthNumber, parseAdmissionDate, safeUniversityUrl } from './universities.js';

export const SOURCE_URL = 'https://hussainsilat.com/italian-public-universities/';
const COLUMNS = 10;
const MIN_CALLS = 20;
const MIN_SHARE = 0.85;

const entities = { amp: '&', nbsp: ' ', quot: '"', lt: '<', gt: '>', rsquo: "'", lsquo: "'", euro: '€', ndash: '–', '#8217': "'", '#8216': "'" };
const decode = text => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name) => entities[name.toLowerCase()]
  ?? (/^#x/i.test(name) ? String.fromCodePoint(parseInt(name.slice(2), 16) || 32) : name[0] === '#' ? String.fromCodePoint(Math.min(Number(name.slice(1)), 0x10ffff) || 32) : all));
const plain = html => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const linkIn = html => safeUniversityUrl(decode(/href\s*=\s*["']([^"']+)["']/i.exec(html)?.[1] ?? '')) || '';
export const nameKey = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]/g, '');

const CALL_WORDS = [[/\b(first|1st)\b/i, '1er appel'], [/\b(second|2nd)\b/i, '2e appel'], [/\b(third|3rd)\b/i, '3e appel'], [/\b(fourth|4th)\b/i, '4e appel'],
  [/\blimited\b/i, 'Places limitées'], [/\bengineering\b/i, 'Ingénierie'], [/\barchitecture and design\b/i, 'architecture et design']];
/** "University of Padua (First Call) *" → name, call in French, and the star of CIMEA/DOV. */
export function readName(text) {
  const cimea = text.includes('*');
  const clean = text.replace(/\*/g, ' ');
  const details = [...clean.matchAll(/\(([^)]*)\)/g)].map(match => match[1]);
  let name = clean.replace(/\([^)]*\)/g, ' ');
  name = name.replace(/\b(first|second|third|fourth|1st|2nd|3rd|4th)\s+call\b/i, match => { details.unshift(match); return ' '; });
  const calls = details.map(detail => CALL_WORDS.filter(([word]) => word.test(detail)).map(([, label]) => label).join(', ') || detail.trim()).filter(Boolean);
  return { name: name.replace(/\s+/g, ' ').trim(), call: calls.join(', '), cimea };
}

export function parseSource(html) {
  const table = [...String(html).matchAll(/<table[\s\S]*?<\/table>/gi)].map(match => match[0]).find(text => /universities/i.test(text) && /deadline/i.test(text));
  if (!table) throw new Error('Le tableau des universités est introuvable sur la page source.');
  const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map(row => [...row[0].matchAll(/<t[dh][\s\S]*?<\/t[dh]>/gi)].map(cell => cell[0]));
  return rows.slice(1).flatMap(cells => {
    if (cells.length !== COLUMNS) return [];
    const [number, title, method, , fees, english, opening, deadline, published, cgpa] = cells.map(plain);
    const { name, call, cimea } = readName(title);
    // Advertising rows: "WhatsApp Channel", "Facebook"…
    if (!nameKey(name) || /whatsapp|facebook|telegram/i.test(title)) return [];
    return [{ number, name, call, cimea, method, link: linkIn(cells[2]), guide: linkIn(cells[3]), fees, english, opening, deadline, published, cgpa }];
  });
}

// ---- Source wording → the fields shown on screen ----
export function feesValue(text) {
  if (/^no fee$/i.test(text.trim())) return 0;
  const single = /^€?\s*(\d+(?:[.,]\d+)?)\s*€?$/.exec(text.trim());
  return single ? Number(single[1].replace(',', '.')) : null;
}
export function englishCategory(text) {
  if (/different/i.test(text)) return 'Selon le cursus';
  if (/proficiency/i.test(text)) return /ielts/i.test(text) ? 'Attestation ou IELTS' : 'Attestation (MOI) acceptée';
  return /ielts/i.test(text) ? 'IELTS obligatoire' : null;
}
export function averageLabel(text) {
  const comma = value => value.replace('.', ',');
  if (/no cgpa/i.test(text)) return null;
  if (/different/i.test(text)) return 'Variable';
  const both = /(\d+)\s*%\s*for bachelor and\s*([\d.]+)\s*cgpa/i.exec(text);
  if (both) return `${both[1]} % licence, ${comma(both[2].includes('.') ? both[2] : `${both[2]}.0`)} master`;
  const range = /(\d+)\s*%\s*to\s*(\d+)\s*%/i.exec(text);
  if (range) return `${range[1]} à ${range[2]} %`;
  const percent = /(\d+)\s*%/.exec(text);
  if (percent) return `${percent[1]} % min.`;
  const cgpa = /(\d(?:\.\d+)?)/.exec(text);
  return cgpa && /cgpa/i.test(text) ? `${comma(cgpa[1])} min.` : 'Non précisé';
}
export function linkType(link, method) {
  if (/youtu\.?be/i.test(link)) return 'Tutoriel vidéo';
  if (/docs\.google\.com\/forms|forms\.gle/i.test(link) || /fill out the form/i.test(method)) return 'Formulaire';
  if (link) return 'Portail';
  if (/e-?mail/i.test(method)) return 'E-mail ou Universitaly';
  return /universitaly/i.test(method) ? 'Universitaly' : 'Aucun lien';
}
function procedure({ link, method, published }) {
  if (published) return `Statut publié : ${published}`;
  return { 'E-mail ou Universitaly': 'E-mail au coordinateur du programme ou préinscription sur Universitaly', Universitaly: 'Préinscription directe sur Universitaly',
    Formulaire: link ? null : 'Formulaire à remplir (lien non publié)', 'Aucun lien': 'Pas de lien publié' }[linkType(link, method)] ?? null;
}

const iso = time => new Date(time).toISOString().slice(0, 10);
const nextYear = date => { const [year, rest] = [Number(date.slice(0, 4)), date.slice(4)]; return `${year + 1}${rest === '-02-29' ? '-02-28' : rest}`; };
const frenchMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' });
/** Published dates → real dates. Whatever had to be guessed is marked "estimated", with a note. */
export function readDates(opening, deadline, today) {
  const start = cycleStart(today), notes = [];
  const read = (text, isOpening) => {
    const exact = parseAdmissionDate(text);
    if (exact !== null) return iso(exact);
    const match = /^(?:(\d{1,2})\s+)?([a-z]+)(?:\s+(\d{1,2}))?[.,]?$/i.exec(text.trim());
    const month = match ? monthNumber(match[2]) : 0;
    if (!month) return null;
    const day = match[1] || match[3];
    const time = parseAdmissionDate(`${start + (month < 8 ? 1 : 0)}-${String(month).padStart(2, '0')}-${String(day || 1).padStart(2, '0')}`);
    if (time === null) return null;
    notes.push(isOpening && !day ? `Ouverture annoncée en ${frenchMonth.format(time)}` : `Année ou jour déduit (publié : « ${text.trim()} »)`);
    return iso(time);
  };
  const from = read(opening, true);
  let to = read(deadline, false);
  if (from && to && to < from) {
    to = nextYear(to);
    if (to < from) to = null;
    notes.push(to ? 'Année de la date limite corrigée (coquille de la source)' : `Date limite illisible (publié : « ${deadline} »)`);
  }
  if ((from && from >= `${start + 1}-08-01`) || (from && to && daysBetween(from, to) > 300)) notes.push('Date lointaine telle que publiée, à vérifier');
  return { opening: from, deadline: to, estimated: notes.length > 0, note: notes.join(' ; ') || null };
}

// ---- Comparison ----
// Airtable may hold "[Contact Us](https://…)" where the page shows "Contact Us".
const same = (a, b) => { const key = value => String(value ?? '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim().toLowerCase(); return key(a) === key(b); };

/** Pairs the calls of one university: same call first, then the unnamed ones in date order. */
function pair(rows, calls) {
  const pairs = new Map(), left = [...calls].sort((a, b) => (a.opening || '9999').localeCompare(b.opening || '9999'));
  const take = (row, test) => { const index = left.findIndex(test); if (index >= 0) pairs.set(row, left.splice(index, 1)[0]); };
  for (const row of rows) take(row, call => same(call.call, row.call));
  for (const row of rows) if (!pairs.has(row)) take(row, call => !row.call || !call.call);
  return { pairs, left };
}

/**
 * What a synchronisation would do. Only what changed on the page is written, so the corrections
 * made by hand in Airtable stay. `values` holds the names used by the API, not Airtable field IDs.
 */
export function buildPlan(rows, calls, today) {
  if (rows.length < MIN_CALLS || rows.length < calls.length * MIN_SHARE) throw new Error(`Lecture partielle de la source : ${rows.length} appels lus, ${calls.length} dans Airtable. Rien n’a été changé.`);
  const groups = new Map();
  const group = name => { const key = nameKey(name); if (!groups.has(key)) groups.set(key, { rows: [], calls: [] }); return groups.get(key); };
  for (const row of rows) group(row.name).rows.push(row);
  for (const call of calls) group(call.sourceName).calls.push(call);
  const plan = { read: rows.length, added: [], changed: [], removed: [], unchanged: [] };
  for (const { rows: sourceRows, calls: known } of groups.values()) {
    const { pairs, left } = pair(sourceRows, known);
    plan.removed.push(...left.map(call => ({ id: call.id, name: call.name, call: call.call })));
    for (const row of sourceRows) {
      const call = pairs.get(row);
      const dates = { openingText: row.opening, deadlineText: row.deadline, ...readDates(row.opening, row.deadline, today) };
      if (!call) {
        plan.added.push({ name: row.name, call: row.call, values: { number: row.number, sourceName: row.name, call: row.call, ...dates, feesText: row.fees, fees: feesValue(row.fees), englishText: row.english,
          english: englishCategory(row.english), cgpaText: row.cgpa, cgpa: averageLabel(row.cgpa), method: row.method, link: row.link, linkType: linkType(row.link, row.method), guide: row.guide, cimea: row.cimea, notes: procedure(row) } });
        continue;
      }
      const values = {}, changes = [];
      const change = (label, from, to, fields) => { changes.push({ label, from: String(from || '').trim() || '—', to: String(to || '').trim() || '—' }); Object.assign(values, fields); };
      if (row.call && !same(row.call, call.call)) change('Appel', call.call, row.call, { call: row.call });
      if (!same(row.opening, call.openingText)) change('Ouverture', call.openingText, row.opening, dates);
      if (!same(row.deadline, call.deadlineText)) change('Date limite', call.deadlineText, row.deadline, dates);
      if (!same(row.fees, call.feesText)) change('Frais', call.feesText, row.fees, { feesText: row.fees, fees: feesValue(row.fees) });
      if (!same(row.english, call.englishText)) change('Anglais', call.englishText, row.english, { englishText: row.english, english: englishCategory(row.english) });
      if (!same(row.cgpa, call.cgpaText)) change('Moyenne', call.cgpaText, row.cgpa, { cgpaText: row.cgpa, cgpa: averageLabel(row.cgpa) });
      // A link missing on the page never erases the one kept in Airtable.
      const newLink = row.link && row.link !== safeUniversityUrl(call.link), newMethod = !!row.method && !same(row.method, call.method);
      if (newLink) change('Lien', call.link, row.link, { link: row.link });
      if (newMethod) change('Procédure', call.method, row.method, { method: row.method });
      if (newLink || newMethod) values.linkType = linkType(row.link || call.link || '', row.method);
      if (row.guide && ![safeUniversityUrl(call.guide), safeUniversityUrl(call.link)].includes(row.guide)) change('Guide', call.guide, row.guide, { guide: row.guide });
      if (row.cimea !== !!call.cimea) change('CIMEA/DOV demandé', call.cimea ? 'Oui' : 'Non', row.cimea ? 'Oui' : 'Non', { cimea: row.cimea });
      const published = /^Statut publié : (.+)$/.exec((call.notes || '').trim())?.[1];
      if (row.published && !same(row.published, published) && (published || !call.notes)) change('Statut publié', published, row.published, { notes: `Statut publié : ${row.published}` });
      if (changes.length) plan.changed.push({ id: call.id, name: call.name, call: call.call, changes, values });
      else plan.unchanged.push(call.id);
    }
  }
  return plan;
}
