// JEEXPERT Orientation Italy: recommends Italian degrees from the student file, with fixed rules.
// Same answers, same result. The table of degrees is fieldRules.js.
import { DOMAINS, DOMAIN_EN, FIELDS, NO_DOMAIN, SYNONYMS, TITLE_JOBS } from './fieldRules.js';
import { readCourse } from '../courses.js';
import { computeScore, dipTitle } from './orientationEngine.js';

/** Lowercase words only: no accents, no punctuation, one space between words. */
export const plain = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();

const byLength = (a, b) => b.phrase.length - a.phrase.length;
// Longest phrases first, so that "génie informatique" is not also read as "informatique".
const DOMAIN_PHRASES = [...DOMAINS.flatMap((domain) => [domain, DOMAIN_EN[domain], ...SYNONYMS[domain]].map((x) => ({ value: domain, phrase: ` ${plain(x)} ` }))),
  ...NO_DOMAIN.map((x) => ({ value: null, phrase: ` ${x} ` }))].sort(byLength);
const JOB_PHRASES = [...new Set(FIELDS.flatMap((f) => f.jobs))].map((job) => ({ value: job, phrase: ` ${plain(job)} ` })).sort(byLength);
const TASK_PHRASES = JOB_PHRASES.filter((x) => !TITLE_JOBS.includes(x.value));

/** Values of the phrases found in a text, in its order. A word is read once, in the longest phrase; a phrase without a value only hides its words. */
function findPhrases(text, phrases) {
  let rest = ` ${plain(text)} `;
  const found = [];
  for (const { value, phrase } of phrases) {
    for (let at = rest.indexOf(phrase); at >= 0; at = rest.indexOf(phrase)) {
      const same = found.find((x) => x.value === value);
      if (same) same.at = Math.min(same.at, at); else if (value) found.push({ value, at });
      // Blanked, not removed: positions stay right and the words around keep their spaces.
      rest = `${rest.slice(0, at)} ${'#'.repeat(phrase.length - 2)} ${rest.slice(at + phrase.length)}`;
    }
  }
  return found.sort((a, b) => a.at - b.at).map((x) => x.value);
}

/** The domains named in a text, in its order, two at most. Empty when nothing is recognised. */
export const recognizeDomains = (text) => findPhrases(text, DOMAIN_PHRASES).slice(0, 2);

const MIN_FIT = 40, MAX_FIELDS = 6, MAX_CAREER = 2;
const filled = (v) => String(v ?? '').trim() !== '';

const ALERTS = {
  wish: { level: 'high', title: { fr: 'Choix sans lien avec les études', en: 'Choice not linked to the studies' },
    detail: { fr: 'Le domaine souhaité n’a pas de lien avec les diplômes. Vérifier les prérequis avant de candidater.', en: 'The preferred field has no link with the diplomas. Check the prerequisites before applying.' } },
  contradiction: { level: 'medium', title: { fr: 'Statut du diplôme contradictoire', en: 'Contradictory diploma status' },
    detail: { fr: 'Le niveau d’études indique un diplôme obtenu, mais ce diplôme est marqué « En cours ». Vérifier avec l’étudiant.', en: 'The academic level says the diploma is completed, but the diploma is marked as ongoing. Check with the student.' } },
  experience: { level: 'low', title: { fr: 'Expérience incomplète', en: 'Incomplete work experience' },
    detail: { fr: 'Une expérience n’a ni entreprise, ni dates, ni description. Elle n’est pas comptée.', en: 'One experience has no organisation, dates or description. It is not counted.' } },
};

/** "Bac +3 accompli (Licence)" with a Licence that is only ongoing. */
function contradictory(level, diplomas) {
  if (!/accompli/i.test(level || '')) return false;
  const types = /master/i.test(level) ? ['Master', 'Engineering Degree'] : /licence/i.test(level) ? ['Licence'] : ['Bac'];
  const rows = diplomas.filter((d) => types.includes(d.diploma));
  return rows.length > 0 && rows.every((d) => d.graduation === 'ongoing');
}

/** Page state -> recommended degrees. Points: studies 70/50/30, wish 20/14/10, related job 10. */
export function recommend(data) {
  const o = data.orientation || {}, prefs = data.studyPreferences || {};
  const level = prefs.targetDegreeLevel;
  const supported = level === 'bachelor' || level === 'master';
  const rows = o.diplomas || [];
  // For a Master the Bac says little about the prerequisites, unless it is the only diploma.
  const skipBac = level === 'master' && rows.some((d) => d.diploma && d.diploma !== 'Bac');
  const diplomas = rows.map((d, index) => {
    const saved = Array.isArray(d.domains) ? d.domains.filter((x) => DOMAINS.includes(x)).slice(0, 2) : [];
    const read = recognizeDomains(d.name);
    return { index, type: d.diploma, named: read.length > 0, title: dipTitle({ type: d.diploma, name: d.name }), domains: saved.length ? saved : read };
  }).filter((d) => !(skipBac && d.type === 'Bac'));
  const wish = recognizeDomains(prefs.fieldOfStudyPrimary), second = recognizeDomains(prefs.alternativeField);

  const alerts = [];
  if (contradictory(data.studentProfile?.academicLevel, rows)) alerts.push(ALERTS.contradiction);
  const experiences = (o.experiences || []).filter((x) => ['role', 'org', 'from', 'to', 'desc'].some((k) => filled(x[k])));
  const counted = experiences.filter((x) => filled(x.org) || filled(x.from) || filled(x.desc));
  if (counted.length < experiences.length) alerts.push(ALERTS.experience);
  const result = { supported, diplomas, wish, second, needs: [], fields: [], career: [], alerts };
  if (!supported) return result;
  if (!diplomas.some((d) => d.domains.length)) result.needs.push('diploma');
  if (!wish.length) result.needs.push('wish');
  if (result.needs.includes('diploma')) return result;

  const jobs = new Set(counted.flatMap((x) => [...findPhrases(x.role, JOB_PHRASES), ...findPhrases(x.desc, TASK_PHRASES)]));
  const linked = (list, domains) => domains.some((d) => list.includes(d));
  const items = FIELDS.filter((f) => f.level === level).map((f) => {
    let study = 0, domain = null, diploma = null;
    for (const d of diplomas) for (const x of d.domains) {
      const points = f.direct.includes(x) ? 70 : f.close.includes(x) ? 50 : f.partial.includes(x) ? 30 : 0;
      if (points > study) { study = points; domain = x; diploma = d.named ? d.title : { type: dipTitle({ type: d.type }), domain: x }; }
    }
    const wishPoints = linked(f.direct, wish) ? 20 : linked(f.direct, second) ? 14 : linked([...f.close, ...f.partial], [...wish, ...second]) ? 10 : 0;
    const job = f.jobs.some((x) => jobs.has(x)) ? 10 : 0;
    const fit = study + wishPoints + job;
    return { field: f, fit, study, wishPoints, job, domain, diploma, weak: fit < MIN_FIT };
  }).sort((a, b) => b.fit - a.fit || b.study - a.study || a.field.name.fr.localeCompare(b.field.name.fr, 'fr'));

  // What the student asked for is always shown. A domain without its own degree shows the closest ones.
  const chosen = (domains) => domains.flatMap((d) => {
    const direct = items.filter((x) => x.field.direct.includes(d));
    return direct.length ? direct : items.filter((x) => x.field.close.includes(d));
  });
  const top = items.filter((x) => !x.weak).slice(0, MAX_FIELDS);
  const asked = new Set(chosen([...wish, ...second]));
  result.fields = [...top, ...items.filter((x) => asked.has(x) && !top.includes(x))];
  if (o.openToCareerChange !== 'No') result.career = items.filter((x) => x.job && !x.study && !result.fields.includes(x)).slice(0, MAX_CAREER);
  if (wish.length && chosen(wish).every((x) => !x.study)) alerts.unshift(ALERTS.wish);
  return result;
}

/** The degrees kept for the report. */
export const selectedFields = (rec, excluded = new Set()) => [...rec.fields, ...rec.career].filter((x) => !excluded.has(x.field.id));

const STUDY_REASON = {
  70: { fr: (d) => `Lien direct avec : ${d}.`, en: (d) => `Direct link with ${d}.` },
  50: { fr: (d) => `Domaine proche de : ${d}.`, en: (d) => `Close to ${d}.` },
  30: { fr: (d) => `Lien partiel avec : ${d}. Prérequis à vérifier.`, en: (d) => `Partial link with ${d}: check the prerequisites.` },
  0: { fr: () => 'Pas de lien direct avec les études.', en: () => 'No direct link with the studies.' },
};
const diplomaText = (d, lang) => (typeof d === 'string' || !d ? d : [d.type, lang === 'en' ? DOMAIN_EN[d.domain] : d.domain].filter(Boolean).join(', '));
/** Why a degree is recommended, from the rule that matched. */
export const fieldReason = (x, lang = 'fr') => [STUDY_REASON[x.study][lang](diplomaText(x.diploma, lang)),
  x.job ? { fr: 'En lien avec l’expérience professionnelle.', en: 'Linked to the work experience.' }[lang] : ''].filter(Boolean).join(' ');
/** Label of a degree below 40, empty for the others. */
export const weakLabel = (x, lang = 'fr') => (!x.weak ? '' : x.field.level === 'master'
  ? { fr: 'Prérequis insuffisants', en: 'Insufficient prerequisites' }[lang]
  : { fr: 'Lien faible avec les études précédentes', en: 'Weak link with the previous studies' }[lang]);
/** "24 cours dans le catalogue JEEXPERT, dont 11 en anglais". Empty when the catalogue is not available. */
export function countLabel(counts, code, lang = 'fr') {
  if (!counts) return '';
  const { total, english } = counts.get(code) || { total: 0, english: 0 };
  if (lang === 'fr') return total ? `${total} cours dans le catalogue JEEXPERT, ${english ? `dont ${english}` : 'aucun'} en anglais` : 'Aucun cours dans le catalogue JEEXPERT';
  return total ? `${total} course${total > 1 ? 's' : ''} in the JEEXPERT catalogue, ${english || 'none'} in English` : 'No course in the JEEXPERT catalogue';
}

/** The score of the file, with the best kept degree as "Cohérence du projet" and the alerts of the rules. */
export function scoreWith(profile, rec, excluded = new Set(), now = new Date()) {
  const lang = profile.form?.rlang === 'fr' ? 'fr' : 'en';
  const kept = selectedFields(rec, excluded);
  const alerts = rec.alerts.map((a) => ({ level: a.level, title: a.title[lang], detail: a.detail[lang] }));
  const tests = kept.filter((x) => x.field.note === 'test').map((x) => `${x.field.name[lang]} (${x.field.code})`).join(', ');
  if (tests) alerts.push(lang === 'fr'
    ? { level: 'medium', title: 'Test d’entrée', detail: `Un test d’entrée est habituel pour : ${tests}. Vérifier la date et l’inscription.` }
    : { level: 'medium', title: 'Entrance test', detail: `An entrance test is usual for: ${tests}. Check the date and the registration.` });
  const fieldFit = kept.length ? Math.max(...kept.map((x) => x.fit)) : undefined;
  return computeScore(profile, { rules: { fieldFit, alerts }, now });
}

/** Catalogue rows -> Map of degree class to { total, english }. "mu" (multilingual) is not counted as English. */
export function courseCounts(rows) {
  const counts = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const { code, language } = Array.isArray(row) ? readCourse(row) : {};
    if (!code) continue;
    const count = counts.get(code) || { total: 0, english: 0 };
    count.total += 1;
    if (language === 'EN') count.english += 1;
    counts.set(code, count);
  }
  return counts;
}

/** Codes of the recommended degrees without any English course, for a student who wants English only. */
export function englishWarning(rec, counts, tlang) {
  if (!counts || tlang !== 'en') return [];
  return [...new Set([...rec.fields, ...rec.career].map((x) => x.field.code))].filter((code) => !counts.get(code)?.english);
}

/** Counts from the dashboard's catalogue. Null when it is slow, refused or empty: the report works without it. */
export async function loadCourseCounts(request = fetch, timeout = 12000) {
  try {
    const response = await request('/api/courses', { signal: AbortSignal.timeout(timeout) });
    if (!response.ok) return null;
    const counts = courseCounts((await response.json()).courses);
    return counts.size ? counts : null;
  } catch {
    return null;
  }
}

/** Ids of the degrees kept for the report. */
export const keptIds = (rec, excluded) => selectedFields(rec, excluded).map((x) => x.field.id);

/** Short code of the answers a report is made from. It goes in the name of the PDF, so an old PDF is recognised on a later visit. */
export function reportCode(profile, rec) {
  // Left out: what the PDF does not say, and the age, which changes by itself.
  const { form: { age, fieldDesc, ...form }, diplomas, experiences, languages, openToCareerChange } = profile;
  const text = JSON.stringify([form, diplomas, experiences, languages.map((l) => ({ ...l, cert: l.cert === 'None' ? '' : l.cert })), openToCareerChange, rec.diplomas.map((d) => d.domains)],
    (key, v) => (typeof v === 'string' ? v.trim() : v));
  let a = 5381, b = 52711; // two small hashes: enough to see a change, not a security code
  for (let i = 0; i < text.length; i += 1) { const c = text.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) + c | 0; }
  return ((a >>> 0) * 4096 + ((b >>> 0) & 4095)).toString(36).slice(-7).padStart(7, '0');
}

/**
 * True when the newest PDF no longer matches the file. `made` = { id, code, kept }: what this visit knows about that PDF.
 * A PDF made here carries its code in its name; an imported one is compared with the answers seen with it.
 */
export function reportStale({ latest, made, code, kept }) {
  if (!latest) return false;
  const seen = made?.id === latest.id ? made : null;
  const from = /-([0-9a-z]{7})\.pdf$/.exec(latest.filename || '')?.[1] ?? seen?.code;
  return Boolean((from && from !== code) || (seen?.kept && seen.kept.join() !== kept.join()));
}
