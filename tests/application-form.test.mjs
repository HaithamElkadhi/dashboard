import test from 'node:test';
import assert from 'node:assert/strict';
import { applicationErrorText, applicationFromCourse, candidateChoices, filterCourses, universityInitials, withStatus } from '../src/lib/applications.js';

const choices = { language: ['IT', 'EN'], degree: ['Laurea Triennale', 'Laurea Magistrale'], status: [] };
const course = { title: 'Data Science', english: 'Data Science', italian: 'Scienza dei dati', university: 'Università di Pavia', campus: 'Pavia', degree: 'Magistrale', language: 'EN' };

test('a course of the catalogue fills the application', () => {
  assert.deepEqual(applicationFromCourse(course, choices), { university: 'Università di Pavia', course: 'Data Science', city: 'Pavia', language: 'EN', degree: 'Laurea Magistrale' });
});
test('a level or language the applications do not know is left to choose', () => {
  const values = applicationFromCourse({ ...course, degree: 'Ciclo unico', language: 'mu', campus: undefined }, choices);
  assert.deepEqual([values.degree, values.language, values.city], ['', '', '']);
});
test('courses are found by any words, without accents', () => {
  const other = { ...course, english: 'Economics', italian: 'Economia', university: 'Roma', campus: 'Roma' };
  assert.deepEqual(filterCourses([course, other], { query: 'universita data' }), [course]);
  assert.deepEqual(filterCourses([course, { ...other, title: 'Economics' }], { query: 'ROMA econom' }).length, 1);
  assert.deepEqual(filterCourses([course, other], { query: '  ' }).length, 2);
  assert.deepEqual(filterCourses([course, { ...other, degree: 'Triennale' }], { degree: 'Magistrale', city: 'Pavia' }), [course]);
});
test('the choices of the candidate: confirmed pre-applications, others, then favourites', () => {
  const row = (id, confirmed) => ({ id, confirmed, fields: { fldSdohn2HEytpvr5: id, flduEvJ2GJeEs85TP: 'Pavia', fldf6geRdPQmu3zoT: 'javascript:alert(1)' } });
  const list = candidateChoices([{ id: 'f', ...course }, { id: 'gone', title: 'Course no longer in the catalog' }], [row('a', false), row('b', true)]);
  assert.deepEqual(list.map(item => [item.id, item.origin]), [['b', 'Choix confirmé'], ['a', 'Pré-candidature'], ['f', 'Favori']]);
  assert.equal(list[0].url, null);
});
test('the initials of a university skip the common words', () => {
  assert.equal(universityInitials('Università degli Studi di PAVIA'), 'P');
  assert.equal(universityInitials('Politecnico di MILANO'), 'PM');
});
test('an unconfirmed save asks to check the list before trying again', () => {
  assert.match(applicationErrorText({ status: 503, message: 'x' }, true), /doublon/);
  assert.match(applicationErrorText({ status: 409, message: 'A similar application already exists.' }, true), /identique/);
  assert.match(applicationErrorText({ status: 409, message: 'This application changed.' }, true), /modifiée/);
});
test('each stage keeps only the dates that make sense', () => {
  const form = { status: 'Admitted', candidacyDate: '2026-12-01', answerDate: '2026-12-20' };
  assert.deepEqual(withStatus(form, 'Proposal'), { status: 'Proposal', candidacyDate: '', answerDate: '' });
  assert.deepEqual(withStatus(form, 'Submitted'), { status: 'Submitted', candidacyDate: '2026-12-01', answerDate: '' });
  assert.deepEqual(withStatus(form, 'Rejected'), { status: 'Rejected', candidacyDate: '2026-12-01', answerDate: '2026-12-20' });
  assert.match(withStatus({ ...form, candidacyDate: '' }, 'Submitted').candidacyDate, /^\d{4}-\d{2}-\d{2}$/);
});
