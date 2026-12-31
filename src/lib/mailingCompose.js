import { isMailEmail, parseMailCc } from './mailing.js';
import { ONBOARDING_TEMPLATE_ID } from './mailingSystemTemplates.js';

// Masked on request, not deleted: remove a line here to show the model again.
const HIDDEN_IDS = [ONBOARDING_TEMPLATE_ID];
const HIDDEN_NAMES = ['onboarding mail']; // saved in Airtable, known by its name
const hidden = model => HIDDEN_IDS.includes(model.id) || HIDDEN_NAMES.includes(String(model.name || '').trim().toLowerCase());

/** The file models (welcome, invoice, admission) read a client's file: nobody else can receive them. */
export const modelsFor = (templates, type) => templates.filter(model => !hidden(model) && (type === 'client' || !model.system));

/** An email that starts from a document of the Information page. */
export const composeWithDocument = ({ id, name, filename, size }) => ({ subject: name, body: `Bonjour {{firstName}},\n\nVous trouverez en pièce jointe : ${name}.\n\nCordialement,\nL’équipe JEEXPERT`, attachments: [{ infoDocument: id, filename, size }] });

/** What is still missing before sending, in the order of the page; '' when the email is ready. */
export function composeProblem({ type, client, recipient, subject, body, cc, fromKey, system = false }) {
  if (type === 'client' && !client) return 'Choisissez un client.';
  if (type === 'client' && !isMailEmail(client.email?.trim())) return 'Ce client n’a pas d’adresse email valide dans sa fiche.';
  if (type === 'other' && !isMailEmail(recipient?.email?.trim())) return 'Écrivez une adresse email valide.';
  if (!fromKey) return 'Choisissez un expéditeur.';
  try { parseMailCc(cc); } catch (error) { return error.message; }
  if (!subject.trim()) return 'Ajoutez un objet.';
  if (!system && !body.trim()) return 'Écrivez votre message.';
  return '';
}
