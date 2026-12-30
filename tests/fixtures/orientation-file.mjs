import { emptyOrientationData } from '../../src/lib/orientationItaly/orientationMapping.js';
import { emptyProposalData } from '../../src/lib/proposalItaly/initialData.js';

export const NOW = new Date('2026-12-30T10:00:00');
export const licence = (over = {}) => ({ diploma: 'Licence', name: 'Économie finance', institute: '', start: '2022', graduation: '2025', score: '11', maxScore: '20', desc: '', ...over });

/** Page state of an invented student with an economics Licence who wants a Master in finance. */
export function file({ level = 'master', wish = 'Finance et comptabilité', second = '', acLevel = '', student = {}, ...orientation } = {}) {
  const base = emptyProposalData();
  return {
    ...base, studentName: 'Test Étudiant',
    studentProfile: { ...base.studentProfile, academicLevel: acLevel, ...student },
    studyPreferences: { ...base.studyPreferences, targetDegreeLevel: level, fieldOfStudyPrimary: wish, alternativeField: second },
    orientation: { ...emptyOrientationData(), diplomas: [licence()], ...orientation },
  };
}
