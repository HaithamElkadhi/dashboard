import { isMailEmail, parseMailCc } from './mailing.js';

/** The file models (welcome, invoice, admission) read a client's file: nobody else can receive them. */
export const modelsFor = (templates, type) => templates.filter(model => type === 'client' || !model.system);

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
