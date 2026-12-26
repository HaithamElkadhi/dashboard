export const ADMISSION_REQUIREMENTS_FIELD = 'fldsMJ7gvO2Qz9UzT';

// Catalog of the JEEXPERT "Documents Admission" PDF. Ids are stored in Airtable:
// never reuse or rename one. `aliases` are former names of the same document, so
// files deposited under them are still recognised.
const doc = (id, name, extra = {}) => ({ id, name, ...extra });
const years = (prefix, label, count) => Array.from({ length: count }, (_, index) => doc(`${prefix}${index + 1}`, `Relevé de notes ${label} - année ${index + 1}`));
export const ADMISSION_SECTIONS = [
  { id: 'urgent', title: 'Documents généraux', note: 'À envoyer en priorité', urgent: true, documents: [
    doc('photo', 'Photo d’identité'), doc('passport', 'Passeport', { hint: 'vérifiez la date d’expiration' }), doc('cv', 'CV'),
  ] },
  { id: 'general', title: 'Documents généraux', note: 'À préparer ensuite', documents: [
    doc('language', 'Certificat de langue (anglais ou italien)'),
    doc('ddv', 'Déclaration de valeur ou attestation CIMEA', { aliases: ['Déclaration de valeur ou CIMEA'] }),
    doc('rec1', 'Lettre de recommandation 1'), doc('rec2', 'Lettre de recommandation 2'),
  ] },
  { id: 'terminale', title: 'Bac en cours', note: 'Élève de terminale', documents: [
    doc('bac_year3', 'Relevé de notes de 3e année secondaire'),
    doc('bac_enrolment', 'Attestation d’inscription en année du bac', { hint: 'signée et cachetée par le lycée' }),
    doc('bac_term1', 'Relevé de notes du 1er trimestre de l’année du bac', { hint: 's’il est disponible' }),
  ] },
  { id: 'bac', title: 'Baccalauréat', documents: [
    doc('bac_dip', 'Diplôme du Baccalauréat'),
    doc('bac_tr_secondary', 'Relevé de notes du Bac (3ème année secondaire)', { aliases: ['Relevé de notes Bac - 3ème année secondaire'] }),
    doc('bac_tr', 'Relevé de notes du Bac', { aliases: ['Relevé de notes Bac'] }),
  ] },
  { id: 'licence', title: 'Licence', note: 'Bac +3', documents: [
    doc('lic_dip', 'Diplôme de Licence'), ...years('lic_tr', 'Licence', 3), doc('plan_licence', 'Plan d’études de la Licence', { aliases: ['Plan d’études - Licence'] }),
    doc('lic_enrolment3', 'Attestation d’inscription en 3ème année de Licence'), doc('lic_pass2', 'Attestation de réussite de la 2ème année de Licence'),
  ] },
  { id: 'master', title: 'Master', note: 'Bac +5', documents: [
    doc('mas_dip', 'Diplôme de Master', { aliases: ['Diplôme de Master / Ingénieur'] }), ...years('mas_tr', 'Master', 2), doc('plan_master', 'Plan d’études du Master', { aliases: ['Plan d’études - Master'] }),
    doc('mas_enrolment2', 'Attestation d’inscription en 2ème année de Master'), doc('mas_pass1', 'Attestation de réussite de la 1ère année de Master'),
  ] },
  { id: 'phd', title: 'Doctorat / PhD', note: 'Bac +8', documents: [
    doc('phd_dip', 'Diplôme de Doctorat / PhD'), doc('plan_doctorat', 'Plan d’études du Doctorat', { aliases: ['Plan d’études - Doctorat'] }),
  ] },
  { id: 'engineer', title: 'Diplôme d’ingénieur', documents: [
    ...years('prepa_tr', 'Prépa', 2), ...years('eng_tr', 'Cycle ingénieur', 3), doc('eng_dip', 'Diplôme d’Ingénieur'),
    doc('plan_engineer', 'Plan d’études du cycle ingénieur', { aliases: ['Plan d’études - Ingénieur'] }),
  ] },
  { id: 'situation', title: 'Selon la situation', note: 'Établissement privé ou année sans études', documents: [
    doc('equivalence', 'Attestation d’équivalence', { hint: 'pour chaque diplôme d’un établissement privé' }),
    doc('gap:stage', 'Attestation de stage'), doc('gap:work', 'Attestation de travail'), doc('gap:training', 'Attestation de formation'),
    doc('gap:other', 'Autre document justificatif', { aliases: ['Document justificatif'] }),
  ] },
];
const ALL = ADMISSION_SECTIONS.flatMap(section => section.documents);
const KNOWN = new Set(ALL.map(item => item.id));
const SITUATION = new Set(ADMISSION_SECTIONS.at(-1).documents.map(item => item.id));

// One-click lists: the academic documents the PDF gives for each level. For a degree
// in progress, attestations replace the diploma and the final-year transcript.
const LICENCE = ['bac_dip', 'bac_tr', 'lic_dip', 'lic_tr1', 'lic_tr2', 'lic_tr3', 'plan_licence'];
const MASTER = [...LICENCE, 'mas_dip', 'mas_tr1', 'mas_tr2', 'plan_master'];
export const ADMISSION_LEVELS = [
  { id: 'terminale', label: 'Bac en cours', documents: ['bac_year3', 'bac_enrolment', 'bac_term1'] },
  { id: 'bac', label: 'Bac', documents: ['bac_dip', 'bac_tr_secondary'] },
  { id: 'licence-current', label: 'Licence en cours', documents: ['bac_dip', 'bac_tr', 'lic_tr1', 'lic_tr2', 'plan_licence', 'lic_enrolment3', 'lic_pass2'] },
  { id: 'licence', label: 'Licence', documents: LICENCE },
  { id: 'master-current', label: 'Master en cours', documents: [...LICENCE, 'mas_tr1', 'plan_master', 'mas_enrolment2', 'mas_pass1'] },
  { id: 'master', label: 'Master', documents: MASTER },
  { id: 'phd', label: 'Doctorat', documents: [...MASTER, 'phd_dip', 'plan_doctorat'] },
  { id: 'engineer-prepa', label: 'Ingénieur (Prépa)', documents: ['bac_dip', 'bac_tr', 'prepa_tr1', 'prepa_tr2', 'eng_tr1', 'eng_tr2', 'eng_tr3', 'eng_dip', 'plan_engineer'] },
  { id: 'engineer-licence', label: 'Ingénieur (Licence)', documents: [...LICENCE, 'eng_dip', 'eng_tr1', 'eng_tr2', 'plan_engineer'] },
];
const GENERAL = ADMISSION_SECTIONS.slice(0, 2).flatMap(section => section.documents.map(item => item.id));

/** Catalog order, without duplicates or unknown ids. */
export const orderSelection = ids => ALL.filter(item => ids.includes(item.id)).map(item => item.id);
/** General documents plus the level's list; ticks made under "Selon la situation" are kept. */
export const selectLevel = (levelId, current = []) => orderSelection([
  ...GENERAL, ...ADMISSION_LEVELS.find(level => level.id === levelId).documents, ...current.filter(id => SITUATION.has(id)),
]);
/** Sections holding at least one selected document. */
export const selectedSections = ids => ADMISSION_SECTIONS
  .map(section => ({ ...section, documents: section.documents.filter(item => ids.includes(item.id)) }))
  .filter(section => section.documents.length);
export const selectedDocuments = ids => ALL.filter(item => ids.includes(item.id));

export function validateSelection(value) {
  if (!Array.isArray(value) || !value.length) throw new Error('Cochez au moins un document.');
  if (value.length > ALL.length || new Set(value).size !== value.length || value.some(id => !KNOWN.has(id))) throw new Error('Liste de documents invalide.');
  return orderSelection(value);
}

/** Ids saved in Airtable, including lists made with the former questionnaire (version 1). */
export function readSavedSelection(saved) {
  if (saved?.version === 2 && Array.isArray(saved.selected)) return orderSelection(saved.selected);
  if (saved?.version === 1 && saved.profile && Array.isArray(saved.documents)) {
    return orderSelection(saved.documents.map(item => String(item?.id || '').startsWith('equivalence:') ? 'equivalence' : item?.id));
  }
  throw new Error('Unsupported checklist');
}
