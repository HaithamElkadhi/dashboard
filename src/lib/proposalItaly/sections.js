import { formatDocDate } from '../financeDocs/constants.js';
import { ageFromBirthday, emptyOrientationData } from '../orientationItaly/orientationMapping.js';

const DEGREE_LABELS = {
  bachelor: 'Bachelor',
  master: 'Master',
  researcher: 'Searcher',
  phd: 'PHD',
  'formation-prof': 'Formation Prof',
};
const CITY_LABELS = {
  large_international: 'Large international city',
  student_city: 'Student city',
  affordable_south: 'Affordable southern region',
  no_preference: 'No preference (best admission chance)',
};
const STATUS_LABELS = { Student: 'Studying', Employed: 'Employed', Freelancer: 'Freelance', Unemployed: 'Looking for work' };
const TEACHING_LABELS = { EN: 'English', IT: 'Italian' };

function toGpa(score, maxScore) {
  const s = Number(score);
  const m = Number(maxScore);
  if (score === '' || score == null || !Number.isFinite(s) || !Number.isFinite(m) || m <= 0) return '';
  return (Math.round((s / m) * 4 * 100) / 100).toFixed(2);
}

const text = (value) => String(value ?? '').trim();
const join = (values, separator) => values.map(text).filter(Boolean).join(separator);

function diplomaRow(d) {
  const gpa = toGpa(d.score, d.maxScore);
  const years = join([d.start, d.graduation === 'ongoing' ? 'ongoing' : d.graduation], ' - ');
  return [d.diploma === 'Engineering Degree' ? 'Engineering' : d.diploma || 'Diploma', join([
    d.name,
    d.institute,
    years,
    text(d.score) && `Average: ${d.score} / ${d.maxScore || 20}${gpa ? ` (GPA ${gpa})` : ''}`,
    text(d.desc) && `Subjects: ${text(d.desc)}`,
  ], '\n')];
}

function experienceRow(x, index) {
  const years = text(x.from) ? `${x.from} - ${text(x.to) || 'ongoing'}` : text(x.to);
  return [`Experience ${index + 1}`, join([join([x.role, x.org], ', '), years, x.desc], '\n')];
}

/**
 * The Proposal content, same student file as Orientation — Italy, in the form's order.
 * Used by the Proposal view, its PDF and its email. Empty values are ''.
 * @returns {{ title: string, rows: [string, string][] }[]}
 */
export function proposalSections(data) {
  const sp = data.studentProfile || {}, pr = data.studyPreferences || {}, o = data.orientation || emptyOrientationData();
  const experiences = (o.experiences || []).filter((x) => x.role || x.org);
  const sections = [
    { title: 'Student information', rows: [
      ['Full name', data.studentName],
      ['Email', data.email],
      ['Phone', data.phone],
      ['Birthday', formatDocDate(o.birthday)],
      ['Age', ageFromBirthday(o.birthday) || o.declaredAge],
      ['Nationality', data.nationality],
      ['Country of residence', o.countryOfResidence],
    ] },
    { title: 'Current status', rows: [
      ['Current status', STATUS_LABELS[sp.currentStatus] || sp.currentStatus],
      ['Academic level', sp.academicLevel],
      ['Field of previous studies', sp.fieldOfPreviousStudies],
      ['Year of graduation', sp.yearOfGraduation],
      ...(sp.currentOccupation ? [['Current occupation', sp.currentOccupation]] : []),
    ] },
    { title: 'Diplomas', rows: o.diplomas?.length ? o.diplomas.map(diplomaRow) : [['Diplomas', '']] },
    ...(experiences.length ? [{ title: 'Professional experience', rows: experiences.map(experienceRow) }] : []),
    { title: 'Study project in Italy', rows: [
      ['Target degree level', DEGREE_LABELS[pr.targetDegreeLevel] || pr.targetDegreeLevel],
      ['Target intake', pr.intendedIntake],
      ['Primary field', pr.fieldOfStudyPrimary],
      ['Alternative field', pr.alternativeField],
      ['What the student wants to study', o.studyGoal],
      ['Open to a career change', o.openToCareerChange],
      ['Other interests', o.otherInterests],
      ['Preferred city type', CITY_LABELS[pr.cityPreferenceType] || pr.cityPreferenceType],
      ['Preferred city / university', pr.preferredCityUniversity],
    ] },
    { title: 'Languages', rows: [
      ['Teaching language wanted', (pr.programLanguages || []).map((l) => TEACHING_LABELS[l] || l).join(' or ')],
      ...(sp.languageRecords || []).map((r) => [r.language, join([r.level, r.certificate], ' - ')]),
    ] },
    ...(text(sp.note) ? [{ title: 'Note', rows: [['Note', sp.note]] }] : []),
  ];
  return sections.map((section) => ({ ...section, rows: section.rows.map(([label, value]) => [label, text(value)]) }));
}
