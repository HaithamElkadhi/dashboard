export const candidateAdmissionColors = {
  Admitted: 'greenBright',
  Ready: 'blueBright',
  Applied: 'yellowBright',
};

export function candidateAdmission(values) {
  return Object.keys(candidateAdmissionColors).filter(status =>
    values.some(value => value.trim().toLowerCase() === status.toLowerCase())
  );
}

export const NO_ADMISSION = '__none__';

export function matchesAdmissionStatus(values, filter) {
  if (filter === 'all') return true;
  const statuses = candidateAdmission(values);
  return filter === NO_ADMISSION ? !statuses.length : statuses.includes(filter);
}

/** Students per admission status. One with several statuses counts in each. */
export function admissionStatusCounts(students) {
  return Object.fromEntries(['all', ...Object.keys(candidateAdmissionColors), NO_ADMISSION]
    .map(id => [id, students.filter(student => matchesAdmissionStatus(student.admissionStatus, id)).length]));
}

export const NO_COUNSELLOR = '__none__';
export const matchesCounsellor = (student, filter) => filter === 'all' || (student.counsellorId || NO_COUNSELLOR) === filter;

/** Counsellors who follow these students, with their number of files. "Non assignés" comes last. */
export function counsellorOptions(students) {
  const options = new Map();
  for (const { counsellorId, counsellor } of students) {
    const id = counsellorId || NO_COUNSELLOR;
    const option = options.get(id) || { id, label: counsellorId ? counsellor || 'Conseiller' : 'Non assignés', count: 0 };
    option.count += 1;
    options.set(id, option);
  }
  return [...options.values()].sort((a, b) => (a.id === NO_COUNSELLOR) - (b.id === NO_COUNSELLOR) || a.label.localeCompare(b.label, 'fr'));
}

export function candidatePayment(prospect) {
  if (prospect.admissionStatus.some(value => value.trim().toLowerCase() === 'start for free')) {
    return ['Start for free', 'bg-emerald-500'];
  }
  if (prospect.pay.overdue) return ['Overdue', 'bg-red-500'];
  if (prospect.pay.tracked && !prospect.pay.undated) return ['Up to date', 'bg-sky-500'];
  return null;
}
