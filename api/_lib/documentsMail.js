// CRM tool "Documents requis": sends the document list with the moussadaka guide and the translators.
import { createHash } from 'node:crypto';
import { authError } from './auth.js';
import { buildDocumentsList } from './mailingPdfDocuments.js';
import { readDefaultMailingAttachment } from './mailingDefaultAttachments.js';
import { BASE_ID } from '../../src/lib/config.js';
import { EMAIL_HISTORY_TABLE } from '../../src/lib/contactActivity.js';
import { DOCUMENTS_GUIDES, documentsFilename, documentsMailInput } from '../../src/lib/documentsTool.js';

export async function sendDocumentsMail(body, { user, senders, env }) {
  const [input, invalid] = documentsMailInput(body);
  if (invalid) throw authError(400, invalid);
  const from = Object.hasOwn(senders, input.fromKey) && senders[input.fromKey];
  if (!from) throw authError(400, 'Choisissez un expéditeur configuré.');
  if (!env.RESEND_API_KEY) throw authError(503, 'Envoi email non configuré.');
  // Same key, same file: a retry is recognised by Resend and never sent twice.
  const fileId = createHash('md5').update(input.key).digest('hex').toUpperCase();
  const attachments = [
    await buildDocumentsList(input.name, input.selected, documentsFilename(input.name, input.selected), fileId),
    ...await Promise.all(DOCUMENTS_GUIDES.map(readDefaultMailingAttachment)),
  ];
  const unsure = 'Envoi non confirmé. Réessayez sans rien modifier pour éviter un doublon.';
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `crm-documents-${user.id}-${input.key}` },
      body: JSON.stringify({ from, to: [input.email], subject: input.subject, text: input.message, attachments }), signal: AbortSignal.timeout(20000) });
  } catch { throw authError(503, unsure); }
  if (!response.ok) throw authError(503, unsure);
  const sent = await response.json().catch(() => ({}));
  try {
    const saved = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${EMAIL_HISTORY_TABLE}`, { method: 'POST', headers: { Authorization: `Bearer ${env.AIRTABLE_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { 'Provider ID': sent.id || '', Recipient: input.email, Subject: input.subject, 'Sent At': new Date().toISOString(), Actor: `${user.displayName || user.username} (${user.username})` } }), signal: AbortSignal.timeout(20000) });
    if (!saved.ok) throw new Error('History failed');
  } catch { return { success: true, warning: 'Le mail est parti, mais il n’apparaît pas dans l’historique. Ne le renvoyez pas.' }; }
  return { success: true };
}
