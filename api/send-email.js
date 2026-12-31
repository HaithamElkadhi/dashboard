// Vercel serverless function for sending proposal emails (Operations tools).
// Requires RESEND_API_KEY (and optionally RESEND_FROM) in the Vercel project
// env variables — see README.md. The same logic runs locally under
// `npm run dev` via the Vite middleware in vite.config.js.

import { sendProposalEmail } from './_lib/sendEmail.js';
import { requireUser, checkOrigin, sendAuthError } from './_lib/auth.js';
import { requireFollowedStudent } from './_lib/commercial.js';
import { BASE_ID, PF, TABLES } from '../src/lib/config.js';
import { EMAIL_HISTORY_TABLE } from '../src/lib/contactActivity.js';

// The PDF made with Claude, read from the student's Airtable record.
async function storedReport({ studentId, attachmentId } = {}, env) {
  if (!/^rec[A-Za-z0-9]{14}$/.test(studentId) || !attachmentId) return null;
  const response = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${TABLES.prospects}/${studentId}?returnFieldsByFieldId=true`, { headers: { Authorization: `Bearer ${env.AIRTABLE_API_KEY}` }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) return null;
  const file = ((await response.json()).fields?.[PF.orientationReport] || []).find((x) => x.id === attachmentId);
  return file ? [{ filename: file.filename || 'Proposal.pdf', path: file.url }] : null;
}

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  let user;
  try { checkOrigin(req, env); ({ user } = await requireUser(req, env, { allowCommercial: true })); }
  catch (error) { return sendAuthError(res, error); }
  let options = req.body?.plainText === true ? { plainText: true } : undefined;
  if (req.body?.orientationReport) {
    if (user.isCommercial) {
      try { await requireFollowedStudent(user, env, req.body.orientationReport.studentId); } catch (error) { return sendAuthError(res, error); }
    }
    const storedFiles = await storedReport(req.body.orientationReport, env).catch(() => null);
    if (!storedFiles) return res.status(404).json({ error: 'Le PDF est introuvable dans Airtable. L’email n’est pas parti.' });
    options = { storedFiles, plainText: true };
  }
  const { status, body } = await sendProposalEmail(req.body || {}, env, options);
  if (body.success) {
    try {
      const response = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${EMAIL_HISTORY_TABLE}`, { method: 'POST', headers: { Authorization: `Bearer ${env.AIRTABLE_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { 'Provider ID': body.id || '', Recipient: req.body.toEmail.trim(), Subject: req.body.subject?.trim() || '(No subject)', 'Sent At': new Date().toISOString(), Actor: `${user.displayName || user.username} (${user.username})` } }), signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error('History failed');
    } catch { body.warning = 'Email sent, but contact history could not be recorded. Do not resend the email.'; }
  }
  res.status(status).json(body);
}
