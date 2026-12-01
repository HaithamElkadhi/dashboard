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

export function candidatePayment(prospect) {
  if (prospect.admissionStatus.some(value => value.trim().toLowerCase() === 'start for free')) {
    return ['Start for free', 'bg-emerald-500'];
  }
  if (prospect.pay.overdue) return ['Overdue', 'bg-red-500'];
  if (prospect.pay.tracked && !prospect.pay.undated) return ['Up to date', 'bg-sky-500'];
  return null;
}
