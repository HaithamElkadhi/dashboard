import { PF } from './config.js';
import { normalizeIntake } from './schoolYears.js';
import { readPreparationTest } from './preparationTest.js';
import { readPreparationDv } from './preparationDv.js';
import { readPreparationDeposit } from './preparationDeposit.js';
import { candidatureEmail } from './preparationIdentity.js';

export const INTAKE_FIELD = 'fldWgAo9MCS0PQ0Qb';
export const MOUSAD9A_FIELD = 'fld2YHuug3Idlz1zb';
export const TRANSLATION_FIELD = 'fldc3wGaASfUESuQP';
export const NO_YEAR = '__none__';
export const preparationStages = [
  { key: 'identity', label: 'Identifiants' },
  { key: 'mousad9a', label: 'Mousad9a' },
  { key: 'translation', label: 'Traduction' },
  { key: 'test', label: 'Test de langue ou d’admission' },
  { key: 'dv', label: 'Déclaration de valeur ou CIMEA' },
  { key: 'deposit', label: 'Dépôt du dossier' },
];

export function schoolYears(fields) {
  const value = fields[INTAKE_FIELD];
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.map(normalizeIntake).filter(Boolean))];
}

export function isCandidate(fields) {
  return Array.isArray(fields[PF.situation]) && fields[PF.situation].includes('Candidate');
}

export function matchesSchoolYear(fields, year) {
  const years = schoolYears(fields);
  return year === 'all' || (year === NO_YEAR ? years.length === 0 : years.includes(year));
}

/** Steps one student still has to do. A hidden test is not to do. */
export const missingSteps = stages => stages.filter(stage => stage.total && !stage.done).map(stage => stage.key);

/** Students who still have at least one of the chosen steps to do. No choice: everyone. */
export const matchesMissingSteps = (missing, chosen) => !chosen.length || chosen.some(key => !!missing?.includes(key));

export function preparationStats(records, accountsById) {
  const stats = preparationStages.map(stage => ({ ...stage, done: 0, total: records.length, hidden: 0 }));
  for (const record of records) {
    const { fields } = record;
    if (candidatureEmail(record, accountsById)) stats[0].done++;
    if (fields[MOUSAD9A_FIELD] === true) stats[1].done++;
    if (fields[TRANSLATION_FIELD] === true) stats[2].done++;
    const test = readPreparationTest(fields);
    if (test.type === 'Cacher') { stats[3].hidden++; stats[3].total--; }
    else if (test.done && ['IELTS ou équivalent', 'CISIA ou équivalent', 'EF Test'].includes(test.type)) stats[3].done++;
    if (['Rendez-vous pris', 'Fait'].includes(readPreparationDv(fields).status)) stats[4].done++;
    if (readPreparationDeposit(fields).done) stats[5].done++;
  }
  return stats.map(stat => ({ ...stat, percent: stat.total ? Math.round(stat.done * 100 / stat.total) : 0 }));
}
