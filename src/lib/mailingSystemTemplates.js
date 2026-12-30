import { formatInvoiceTotals } from './mailingInvoiceTotals.js';
import { PF } from './config.js';
import { ONBOARDING_HTML } from './mailingTemplates/onboardingHtml.js';
import { ADMISSION_DEFAULT_ATTACHMENTS, ONBOARDING_DEFAULT_ATTACHMENTS, ORIENTATION_DEFAULT_ATTACHMENTS } from './mailingAttachments.js';

export const ONBOARDING_TEMPLATE_ID = 'system-onboarding';
export const ONBOARDING_TEXT_TEMPLATE_ID = 'system-onboarding-text';
const ONBOARDING_TEXT = `Bonjour {{prenom_etudiant}} {{nom_etudiant}},

Bienvenue chez JEEXPERT ! Nous sommes heureux de vous accompagner dans votre projet d’études en Italie.
Selon votre formule, notre équipe vous guide pour l’admission universitaire, la bourse, le visa et l’intégration.

VOTRE PREMIER PAIEMENT
Formule : {{formule}}
Échéance : {{date_echeance}}
Montant à payer : {{montant_avec_devise}}

Votre dossier sera activé après confirmation du premier paiement. Un manager dédié assurera ensuite le suivi de vos démarches.

DOCUMENTS JOINTS
- Brochure JEEXPERT
- Fiche étudiant
- Règlement intérieur
- Facture du premier paiement
- Guide de la plateforme

Merci de consulter ces documents, vérifier vos informations et effectuer votre paiement selon les instructions de la facture.

Votre espace étudiant : https://student.jeexpert.com
Connectez-vous avec votre adresse e-mail : {{email_etudiant}}
WhatsApp Tunisie : https://wa.me/21650511915
Prendre rendez-vous : https://book.jeexpert.com/

Merci pour votre confiance.
L’équipe JEEXPERT
contact@jeexpert-study.com · https://www.jeexpert-study.com
WhatsApp Italie : +39 352 088 0880
Bureau Tunisie : Bureau 3/4, 11 Avenue Habib Thameur, 1000 Tunis
Jeexpert Team - +393520880880`;
// Welcome email written like a personal message: sent as text only (no HTML
// part, no logo) so it doesn't look like marketing.
// The steps repeat the attached general conditions (articles 2, 4, 6 and 10): update both together.
const ONBOARDING_PLAIN_TEXT = `Bonjour {{prenom_etudiant}},

Bienvenue chez JEEXPERT ! Votre projet d’études en Italie nous tient à cœur, et nous sommes ravis de vous accompagner : orientation, admission dans une université publique, bourse, visa et installation sur place.

Pour démarrer, deux étapes suffisent :

1. Lisez les conditions générales jointes. Elles expliquent nos services, le tarif et les engagements de chacun. Ce document est à consulter : vous n’avez rien à signer dessus.
2. Effectuez votre premier paiement en suivant les instructions de la facture :
   - Motif : {{formule}}
   - Montant : {{montant_avec_devise}}
   - Échéance : {{date_echeance}}

Dès que votre paiement est confirmé, nous lançons votre accompagnement. Un manager dédié suit votre dossier et vous propose des formations adaptées à votre profil. Aucune candidature n’est déposée sans votre accord écrit.

Nous préparons chaque dossier avec soin, mais les décisions d’admission, de bourse et de visa appartiennent aux universités, aux organismes de bourse et au consulat.

Vos documents en pièces jointes

- Conditions générales (français et arabe)
- Facture du premier paiement
- Présentation de nos services

Une question ? Nous sommes là pour vous aider.

- E-mail : contact@jeexpert-study.com
- WhatsApp Tunisie : +216 50 511 915
- WhatsApp Italie : +39 352 088 0880
- Rendez-vous : https://book.jeexpert.com/

Merci pour votre confiance et à très bientôt,

L’équipe JEEXPERT
www.jeexpert-study.com
Bureau 3/4, 11 Avenue Habib Thameur, 1000 Tunis`;
// Only the documents this email lists; the invoice is ticked for each student.
const ONBOARDING_TEXT_ATTACHMENTS = Object.freeze(ONBOARDING_DEFAULT_ATTACHMENTS.filter(file => file.systemFile !== 'onboarding-manual'));
export const ADMISSION_TEMPLATE_ID = 'system-admission-documents';
// Always sent with the student's own list, saved in "Documents requis". The 40 DT
// price repeats article 9 of the general conditions: update both together.
const ADMISSION_TEXT = `Bonjour {{prenom_etudiant}},

Voici comment préparer vos documents pour votre admission en Italie, en 4 étapes.

1. Réunissez vos documents

Votre liste personnelle est en pièce jointe. Commencez par les documents marqués « Urgent ».

2. Faites la moussadaka de vos diplômes et relevés de notes

La moussadaka est l’authentification de vos documents par l’organisme qui les a délivrés. Le guide joint vous indique où aller et quoi apporter. Faites ensuite des copies conformes à la municipalité.

3. Apostille et traduction en italien : choisissez votre option

Option A : vous le faites vous-même
Faites l’apostille chez un notaire, puis la traduction chez un traducteur assermenté. La liste des traducteurs est jointe.

Option B : nous le faisons pour vous
Après la moussadaka, déposez vos copies conformes à notre bureau. Nous nous occupons de l’apostille et de la traduction.
Prix : 40 DT par document.

4. Remettez-nous tous vos documents

Quand tout est prêt, envoyez-nous tous vos documents en une seule fois par WhatsApp, ou apportez-les à notre bureau.

- WhatsApp Tunisie : +216 50 511 915
- WhatsApp Italie : +39 352 088 0880
- Notre adresse : Bureau 3/4, 11 Avenue Habib Thameur, 1000 Tunis
- Rendez-vous : https://book.jeexpert.com/

Une question ? Écrivez-nous par WhatsApp ou à contact@jeexpert-study.com.

Vos documents en pièces jointes

- Votre liste de documents pour l’admission
- Guide de la moussadaka
- Liste des traducteurs assermentés en italien

À très bientôt,

L’équipe JEEXPERT
www.jeexpert-study.com`;
export const ORIENTATION_TEMPLATE_ID = 'system-orientation-proposal';
// Always sent with the student's latest orientation PDF, called "Proposal" with clients. Prices stay in the PDF only.
const ORIENTATION_TEXT = `Bonjour {{prenom_etudiant}},

Nous avons étudié votre profil et préparé votre Proposal pour vos études en Italie. Tout est en pièces jointes.

Voici dans quel ordre lire vos documents

1. Votre Proposal : votre orientation, avec les domaines d’études adaptés à votre profil.
2. Nos services : ce que nous faisons pour vous, de l’orientation à votre installation en Italie.
3. Nos tarifs : le prix de l’accompagnement, les étapes de paiement et ce qui est inclus.
4. Le tableau des universités : les universités publiques italiennes, leur niveau de sélection, leurs frais de dossier et leurs dates de candidature pour 2027/28.

Les dates de candidature peuvent changer : le site officiel de chaque université fait foi.

Et maintenant ?

Lisez votre Proposal tranquillement, puis écrivez-nous ou prenez rendez-vous. Nous répondrons à vos questions et nous choisirons ensemble la suite.

- Rendez-vous : https://book.jeexpert.com/
- WhatsApp Tunisie : +216 50 511 915
- WhatsApp Italie : +39 352 088 0880
- E-mail : contact@jeexpert-study.com
- Notre bureau : Bureau 3/4, 11 Avenue Habib Thameur, 1000 Tunis

À très bientôt,

L’équipe JEEXPERT
www.jeexpert-study.com`;
export const SYSTEM_MAIL_TEMPLATES = Object.freeze([Object.freeze({
  id: ONBOARDING_TEMPLATE_ID, system: true, name: 'Bienvenue / Onboarding JEEXPERT',
  subject: 'Bienvenue chez JEEXPERT — {{fullName}}', body: ONBOARDING_TEXT, cc: '', fromKey: 'contact', attachments: ONBOARDING_DEFAULT_ATTACHMENTS,
}), Object.freeze({
  id: ONBOARDING_TEXT_TEMPLATE_ID, system: true, plainText: true, name: 'Facture et Contrat',
  subject: 'Votre dossier Italie : conditions et facture', body: ONBOARDING_PLAIN_TEXT, cc: '', fromKey: 'contact', attachments: ONBOARDING_TEXT_ATTACHMENTS,
}), Object.freeze({
  id: ADMISSION_TEMPLATE_ID, system: true, plainText: true, admissionList: true, name: 'Documents d’admission',
  subject: 'Votre dossier Italie : documents d’admission', body: ADMISSION_TEXT, cc: '', fromKey: 'contact', attachments: ADMISSION_DEFAULT_ATTACHMENTS,
}), Object.freeze({
  id: ORIENTATION_TEMPLATE_ID, system: true, plainText: true, orientationReport: true, name: 'Onboarding : Proposal et Tarifs',
  subject: 'Votre Proposal pour vos études en Italie', body: ORIENTATION_TEXT, cc: '', fromKey: 'contact', attachments: ORIENTATION_DEFAULT_ATTACHMENTS,
})]);
export const findSystemTemplate = id => SYSTEM_MAIL_TEMPLATES.find(template => template.id === id) || null;

export function normalizeMailingStudent(record) {
  const fields = record.fields || {};
  const fullName = String(fields[PF.fullName] || [fields[PF.name], fields[PF.surname]].filter(Boolean).join(' ')).trim();
  const firstName = String(fields[PF.name] || fullName.split(/\s+/)[0] || '').trim();
  return {
    id: record.id, fullName,
    firstName,
    lastName: String(fields[PF.surname] || (fullName.startsWith(`${firstName} `) ? fullName.slice(firstName.length).trim() : '')).trim(),
    email: String(fields[PF.email] || '').trim(),
    formula: Array.isArray(fields[PF.selectedServices]) ? fields[PF.selectedServices].join(', ') : String(fields[PF.selectedServices] || ''),
    paymentIds: Array.isArray(fields[PF.paiementsLink]) ? fields[PF.paiementsLink].filter(id => /^rec[A-Za-z0-9]+$/.test(id)) : [],
  };
}

export function getOnboardingDefaults(student, payments = []) {
  const payment = payments.length === 1 ? payments[0] : null;
  return { formule: student?.formula || '', date_echeance: payment?.dueDate || '', montant_a_payer: payment ? String(payment.amount) : '' };
}

export function getInvoiceMailingVariables(invoice) {
  return { formule: invoice?.description || '', date_echeance: invoice?.dueDate || '', montant_a_payer: invoice?.amount == null ? '' : String(invoice.amount) };
}

export function validateOnboardingVariables(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['formule', 'date_echeance', 'montant_a_payer', 'devise', 'totaux'].includes(key))) throw new Error('Variables du mail de bienvenue invalides.');
  if (typeof value.formule !== 'string' || !value.formule.trim() || value.formule.length > 1000) throw new Error('Complétez la formule de l’étudiant.');
  if (typeof value.date_echeance !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.date_echeance) || !Number.isFinite(Date.parse(value.date_echeance)) || new Date(value.date_echeance).toISOString().slice(0,10) !== value.date_echeance) throw new Error('Complétez une date d’échéance valide.');
  const validateTotal = item => item && typeof item.currency==='string' && /^[A-Z]{3}$/.test(item.currency) && typeof item.amount==='string' && /^\d{1,9}(?:\.\d{1,3})?$/.test(item.amount) && Number(item.amount)>0;
  if(value.totaux!==undefined && (!Array.isArray(value.totaux)||!value.totaux.length||value.totaux.length>20||value.totaux.some(item=>!validateTotal(item))||new Set(value.totaux.map(item=>item.currency)).size!==value.totaux.length))throw new Error('Vérifiez les montants et devises des factures sélectionnées.');
  if(value.devise!==undefined && !(value.totaux?.length>1 && value.devise==='') && !/^[A-Z]{3}$/.test(value.devise))throw new Error('Choisissez une devise valide.');
  const amount = typeof value.montant_a_payer === 'string' ? value.montant_a_payer.trim().replace(/\s/g, '').replace(',', '.') : '';
  if (!/^\d{1,9}(?:\.\d{1,3})?$/.test(amount) || Number(amount) <= 0) throw new Error('Complétez un montant à payer positif (3 décimales maximum).');
  return { formule: value.formule.trim(), date_echeance: value.date_echeance, montant_a_payer: amount, ...(value.devise!==undefined?{devise:value.devise}:{}),...(value.totaux?{totaux:value.totaux.map(({currency,amount})=>({currency,amount}))}:{}) };
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
// `html` is null for a plain-text template.
export function renderOnboarding({ student = {}, variables = {}, logoSrc = 'cid:jeexpert-logo', templateId = ONBOARDING_TEMPLATE_ID }) {
  const template = findSystemTemplate(templateId);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(variables.date_echeance || '') ? variables.date_echeance.split('-').reverse().join('/') : 'À compléter';
  const amount = String(variables.montant_a_payer || '').replace(/\s/g, '').replace(',', '.');
  const values = {
    prenom_etudiant: student.firstName || student.fullName || 'Étudiant', nom_etudiant: student.lastName || '',
    montant_avec_devise: formatInvoiceTotals(variables.totaux || [{currency:variables.devise || 'TND',amount}]),
    email_etudiant: student.email || 'À compléter', formule: variables.formule || 'À compléter', date_echeance: date,
    montant_a_payer: amount && Number.isFinite(Number(amount)) ? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 }).format(Number(amount)) : 'À compléter',
  };
  const replace = (source, html) => source.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => html ? escapeHtml(values[key] ?? '') : values[key] ?? '');
  return {
    html: template.plainText ? null : replace(ONBOARDING_HTML, true).replace('cid:jeexpert-logo', escapeHtml(logoSrc)),
    text: replace(template.body, false), variables: values,
  };
}
