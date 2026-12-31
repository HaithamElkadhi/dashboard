import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_ADMISSION, admissionStatusCounts, counsellorOptions, matchesAdmissionStatus, matchesCounsellor } from '../src/lib/candidateStatuses.js';

test('admission buttons count each status, and students without one', () => {
  const students = [['Admitted'], ['applied '], ['Ready', 'Applied'], ['Start for free'], []].map(admissionStatus => ({ admissionStatus }));
  assert.deepEqual(admissionStatusCounts(students), { all: 5, Admitted: 1, Ready: 1, Applied: 2, [NO_ADMISSION]: 2 });
  assert.equal(matchesAdmissionStatus(['Applied'], 'Admitted'), false);
  assert.equal(matchesAdmissionStatus([], 'all'), true);
});

test('counsellor filter lists who follows the files, "Non assignés" last', () => {
  const students = [{}, { counsellorId: 'recB', counsellor: 'Nada' }, { counsellorId: 'recA', counsellor: 'Eya' }, { counsellorId: 'recB', counsellor: 'Nada' }];
  assert.deepEqual(counsellorOptions(students).map(option => [option.label, option.count]), [['Eya', 1], ['Nada', 2], ['Non assignés', 1]]);
  assert.equal(students.filter(student => matchesCounsellor(student, 'recB')).length, 2);
  assert.equal(students.filter(student => matchesCounsellor(student, '__none__')).length, 1);
});
