/** CRM source per converted student: { [studentId]: 'FB01' }. */
export async function fetchCrmSources() {
  const response = await fetch('/api/facebook-ads?sources', { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Sources CRM indisponibles.');
  return data.sources || {};
}

/** The student's own "Source", then the CRM code, then the answer to "How did you hear about us". */
export function studentSource(student, crmSources) {
  return student.source || crmSources?.[student.id] || student.heardAbout || '';
}
