import { COURSE_LINK_FIELD, courseLink } from './preCandidatures.js';
export const APPLICATION_TABLE = 'tblGP4mMaQs1XeVME';
export const APPLICATION_LINK = 'fldNNUfBOKjPpP18l';
export const APPLICATION_FIELDS = {
  university: 'fldQxBB0hjUhnRZyJ', student: 'fldjZwpov9XRo3fRX',
  course: 'fldSQQ2PO9CInBxFG', language: 'fldSZUUcWnWspMgz0',
  degree: 'fldsK9b7mzUUCqFwX', city: 'fldQyeEk9hMymvJoo',
  portalUrl: 'fldRKSZdBmJalH3SE', passwordHint: 'fldE3veJSfBFSlUXu',
  status: 'fldIVAzFqAqdtrTmN', candidacyDate: 'fldFDzhe6oIWNsMAR',
  answerDate: 'fld7l1TnimwCwH47T', comment: 'fldYSRpaYJdx1Ikuc',
  submittedBy: 'fldkwYmUtIwKezkty', modifiedAt: 'fldZpCB5yeKbPrBs6',
};
export const APPLICATION_STATUSES = ['Proposal', 'Submitted', 'Admitted', 'Rejected'];
export const APPLICATION_LANGUAGES = ['IT', 'EN'];
export const newApplication = () => ({ university: '', course: '', language: '', degree: '', city: '', portalUrl: '', passwordHint: '', status: 'Submitted', candidacyDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()), answerDate: '', comment: '' });
export function normalizeApplication(record) {
  const f = record.fields || {};
  return { id: record.id, ...Object.fromEntries(Object.entries(APPLICATION_FIELDS).filter(([key]) => key !== 'student').map(([key, field]) => [key, f[field] || ''])) };
}
const fold = value => String(value || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function sameApplication(a, b) {
  return ['university', 'course', 'degree', 'language'].every(key => fold(a[key]) === fold(b[key]));
}
export async function applicationsApi(studentId, input, confirmDuplicate = false, application = null) {
  const response = await fetch('/api/applications' + (studentId ? '?studentId=' + encodeURIComponent(studentId) : ''), input ? {
    method: application ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ studentId, input, confirmDuplicate, ...(application ? { applicationId: application.id, expected: application } : {}) }),
  } : { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Unable to load applications.'), { status: response.status });
  return data;
}

// --- The Application page, in French ---
export const STATUS_LABELS = { Proposal: 'À préparer', Submitted: 'Envoyée', Admitted: 'Admis', Rejected: 'Refusée' };
export const LANGUAGE_LABELS = { IT: 'Italien', EN: 'Anglais' };
export const DEGREE_SHORT = { 'Laurea Triennale': 'Bachelor', 'Laurea Magistrale': 'Master' };
const COURSE_DEGREES = { Triennale: 'Laurea Triennale', Magistrale: 'Laurea Magistrale' };

/** Moving to a stage keeps only the dates that make sense there: none before sending, no answer while waiting. */
export function withStatus(form, status) {
  if (status === 'Proposal') return { status, candidacyDate: '', answerDate: '' };
  return { status, candidacyDate: form.candidacyDate || newApplication().candidacyDate, answerDate: status === 'Submitted' ? '' : form.answerDate };
}
/** What the catalogue knows about a course, as application fields. Unknown values stay empty, to be chosen. */
export function applicationFromCourse(course, choices) {
  const known = (key, value) => choices[key].includes(value) ? value : '';
  return {
    university: course.university || '', course: course.title || '', city: course.campus || '',
    language: known('language', course.language), degree: known('degree', COURSE_DEGREES[course.degree] || course.degree),
  };
}
/** Courses matching the filters and holding every word of the search, in any order and without accents. */
export function filterCourses(courses, { query = '', degree, language, university, city }) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return courses.filter(course => {
    if ((degree && course.degree !== degree) || (language && course.language !== language) || (university && course.university !== university) || (city && course.campus !== city)) return false;
    if (!words.length) return true;
    const text = fold([course.title, course.italian, course.university, course.campus].filter(Boolean).join(' '));
    return words.every(word => text.includes(word));
  });
}
/** What the candidate chose: pre-applications, the confirmed ones first, then the favourites of the student portal. */
export function candidateChoices(favorites, planned) {
  const text = value => String(value ?? '').trim();
  const rows = planned.map(({ id, fields, confirmed }) => ({
    id, title: text(fields.fldSdohn2HEytpvr5), university: text(fields.flduEvJ2GJeEs85TP), deadline: text(fields.fld6KiXJEfkVTcJA4),
    url: courseLink(fields[COURSE_LINK_FIELD]), confirmed, origin: confirmed ? 'Choix confirmé' : 'Pré-candidature',
  })).filter(row => row.title || row.university).sort((a, b) => b.confirmed - a.confirmed);
  // A favourite that left the catalogue has no university: nothing to apply to.
  return [...rows, ...favorites.filter(course => course.university).map(course => ({ ...course, origin: 'Favori' }))];
}
export const sameCourse = (application, course) => fold(application.course) === fold(course.title) && fold(application.university) === fold(course.university);
const COMMON = new Set(['universita', 'university', 'degli', 'studi', 'di', 'del', 'della', 'dell', 'delle', 'de', 'la', 'e', 'of', 'the', 'per']);
/** "Università degli Studi di PAVIA" gives "P", "Politecnico di MILANO" gives "PM". */
export const universityInitials = name => fold(name).split(/[^a-z]+/).filter(word => word.length > 1 && !COMMON.has(word)).slice(0, 2).map(word => word[0].toUpperCase()).join('') || '?';
/** The server answers in English: the same thing in French, by situation. */
export function applicationErrorText({ status, message }, saving) {
  if (status === 409) return /similar/i.test(message) ? 'Une candidature identique existe déjà pour cet étudiant.' : 'Cette candidature a été modifiée entre-temps. Actualisez la liste et rouvrez-la.';
  if (status === 401) return 'Votre session a expiré. Reconnectez-vous.';
  if (status === 403) return 'Votre compte ne permet pas de modifier les candidatures.';
  if (status === 400) return `Vérifiez les informations saisies. (${message})`;
  return saving ? 'L’enregistrement n’est pas confirmé. Actualisez la liste pour vérifier avant de réessayer, afin d’éviter un doublon.' : 'Impossible de charger les candidatures.';
}
