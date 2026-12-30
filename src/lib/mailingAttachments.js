// Metadata only: the PDFs remain private in the Operations server bundle.
export const MAX_SYSTEM_ATTACHMENT_BYTES = 6 * 1024 * 1024;
export const ONBOARDING_DEFAULT_ATTACHMENTS = Object.freeze([
  Object.freeze({ systemFile: 'onboarding-terms', filename: 'Conditions_generales_JEEXPERT_FR_AR.pdf', size: 266793 }),
  Object.freeze({ systemFile: 'onboarding-manual', filename: 'Manuel_Portal.pdf', size: 1433132 }),
  Object.freeze({ systemFile: 'onboarding-brochure', filename: 'JEEXPERT_Nos_services.pdf', size: 1903985 }),
]);
export const ADMISSION_DEFAULT_ATTACHMENTS = Object.freeze([
  Object.freeze({ systemFile: 'admission-authentication-guide', filename: 'Guide_authentification_diplomes_Tunisie.pdf', size: 78315 }),
  Object.freeze({ systemFile: 'admission-translators', filename: 'Traducteurs_assermentes_italien.pdf', size: 216406 }),
]);
// The statuses and dates of the universities table are those of 21 December 2026: replace the PDF (and its size here) when they change.
const PRICE_ATTACHMENTS = Object.freeze([
  Object.freeze({ systemFile: 'service-fees', filename: 'JEEXPERT_Frais_de_service.pdf', size: 49346 }),
  Object.freeze({ systemFile: 'universities-table', filename: 'JEEXPERT_Tableau_Universites_Italie_2027-28.pdf', size: 182911 }),
]);
export const ORIENTATION_DEFAULT_ATTACHMENTS = Object.freeze([...ONBOARDING_DEFAULT_ATTACHMENTS.filter(file => file.systemFile === 'onboarding-brochure'), ...PRICE_ATTACHMENTS]);
export const SYSTEM_ATTACHMENTS = Object.freeze([...ONBOARDING_DEFAULT_ATTACHMENTS, ...ADMISSION_DEFAULT_ATTACHMENTS, ...PRICE_ATTACHMENTS]);
