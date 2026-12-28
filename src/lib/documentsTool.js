// CRM tool "Documents requis": the document list of a level, as a PDF or by email with the two guides.
import { ADMISSION_LEVELS, orderSelection, selectLevel, validateSelection } from './admissionRequirements.js';
import { ADMISSION_DEFAULT_ATTACHMENTS } from './mailingAttachments.js';
import { ADMISSION_TEMPLATE_ID, SYSTEM_MAIL_TEMPLATES } from './mailingSystemTemplates.js';

const template = SYSTEM_MAIL_TEMPLATES.find(item => item.id === ADMISSION_TEMPLATE_ID);
export const DOCUMENTS_SUBJECT = template.subject;
export const DOCUMENTS_GUIDES = ADMISSION_DEFAULT_ATTACHMENTS;

/** The "Documents d’admission" mail of the Mailing page, for this first name (or nobody in particular). */
export const documentsMessage = firstName => template.body.replace(' {{prenom_etudiant}}', () => (String(firstName || '').trim() ? ` ${firstName.trim()}` : ''));

/** Level whose list is exactly what is ticked, '' once the list was adjusted. */
export const levelOf = selected => ADMISSION_LEVELS.find(level => selectLevel(level.id, selected).join() === orderSelection(selected).join())?.id || '';

/** JEEXPERT_Documents_Admission_<name, or level when nobody is chosen>.pdf */
export function documentsFilename(name, selected) {
  const label = String(name || '').trim() || ADMISSION_LEVELS.find(level => level.id === levelOf(selected))?.label || '';
  const safe = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '');
  return `JEEXPERT_Documents_Admission${safe ? `_${safe}` : ''}.pdf`;
}

/** Checks what the browser sends. @returns {[input, '']|[null, error]} */
export function documentsMailInput(body = {}) {
  const text = key => (typeof body[key] === 'string' ? body[key].trim() : '');
  const input = { name: text('name'), email: text('email'), subject: text('subject'), message: text('message'), fromKey: text('fromKey'), key: text('key') };
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(input.email) || input.email.length > 254) return [null, 'Indiquez une adresse email valide.'];
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(input.key) || !input.subject || input.subject.length > 200 || /[\r\n]/.test(input.subject)
    || !input.message || input.message.length > 20000 || input.name.length > 200 || /[\r\n]/.test(input.name)) return [null, 'Email invalide.'];
  try { input.selected = validateSelection(body.selected); } catch (error) { return [null, error.message]; }
  return [input, ''];
}
