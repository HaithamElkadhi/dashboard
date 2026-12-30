// The five steps of the student file (Orientation Italy and Proposal).
// `needs` holds the labels returned by missingForReport().
export const NEED_SCORE = 'Diploma average';

export const STEPS = [
  { label: 'Étudiant', needs: ['Full name', 'Birthday or declared age', 'Nationality', 'Current status'] },
  { label: 'Parcours', needs: ['Academic level', 'At least one diploma', NEED_SCORE] },
  { label: 'Projet', needs: ['Degree level', 'Primary field'] },
  { label: 'Langues', needs: ['Language profile'] },
  { label: 'Rapport', needs: [] },
];
export const REPORT_STEP = STEPS.length - 1;

export const NEED_LABELS = {
  'Full name': 'Nom complet',
  'Birthday or declared age': 'Date de naissance ou âge',
  Nationality: 'Nationalité',
  'Current status': 'Situation actuelle',
  'Academic level': 'Niveau d’études',
  'At least one diploma': 'Un diplôme',
  [NEED_SCORE]: 'Une moyenne',
  'Degree level': 'Niveau visé',
  'Primary field': 'Domaine principal',
  'Language profile': 'Une langue parlée',
};

/** What each step still lacks, in the order of STEPS. */
export function missingBySteps({ missing, hasScore }) {
  const all = hasScore || missing.includes('At least one diploma') ? missing : [...missing, NEED_SCORE];
  return STEPS.map((s) => s.needs.filter((n) => all.includes(n)));
}

/** Where to open a loaded file: the first step to complete, else the report. */
export function firstOpenStep(completion) {
  const i = missingBySteps(completion).findIndex((m) => m.length);
  return i < 0 ? REPORT_STEP : i;
}
