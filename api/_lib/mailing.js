import { invoiceSelectionVariables } from '../../src/lib/mailingInvoiceTotals.js';
import { readInformationFile } from './information.js';
import { requireUser, checkOrigin, authError, sendAuthError } from './auth.js';
import { refuseOthersEmails, requireOwnStudent } from './commercial.js';
import { BASE_ID, TABLES, PF, FIN, DUE_STATUS } from '../../src/lib/config.js';
import { SYSTEM_MAIL_TEMPLATES, findSystemTemplate, normalizeMailingStudent, renderOnboarding, validateOnboardingVariables } from '../../src/lib/mailingSystemTemplates.js';
import { CONTACT_TEMPLATE } from '../../src/lib/mailingContact.js';
import { MAILING_LOGO_BASE64 } from './mailingLogo.js';
import { readDefaultMailingAttachment } from './mailingDefaultAttachments.js';
import { MAX_SYSTEM_ATTACHMENT_BYTES } from '../../src/lib/mailingAttachments.js';
import { orientationDataFromRecord } from '../../src/lib/airtable.js';
import { toOrientationProfile } from '../../src/lib/orientationItaly/orientationMapping.js';
import { recommend, reportCode, reportStale } from '../../src/lib/orientationItaly/recommend.js';
import { describeAdmissionList, describeOrientation, describeProposal, describeInvoices, isInvoicePdf } from '../../src/lib/mailingStudentAttachments.js';
import { buildMailingAdmissionList, buildMailingProposal, buildMailingInvoice } from './mailingPdfDocuments.js';
import { EMAIL_HISTORY_TABLE } from '../../src/lib/contactActivity.js';
import { MAX_ATTACHMENT_BYTES, isMailEmail, parseMailCc, validateMailInput, renderMailText, normalizeMailTemplate } from '../../src/lib/mailing.js';
const DEFAULT_ATTACHMENTS_FIELD = 'fldMh2yYS25eewHIM';
/** Same check as the Orientation page. Only a warning: an unreadable file must not close Mailing. */
const orientationStale = record => latest => {
  try { const data = orientationDataFromRecord(record); return reportStale({ latest, made: null, code: reportCode(toOrientationProfile(data), recommend(data)) }); } catch { return false; }
};
const validId = value => /^rec[A-Za-z0-9]+$/.test(value || '');
export function mailingSenders(env) {
  return [['default', 'Principal', env.RESEND_FROM], ['contact', 'Contact', env.RESEND_FROM_CONTACT], ['ecole', 'École', env.RESEND_FROM_ECOLE || env.RESEND_FROM_CONTACT_Ecole]].filter(([, , address]) => address?.trim()).map(([key, label, address]) => ({ key, label, email: address.trim() }));
}
export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const { user } = await requireUser(req, env, { allowCommercial: true });
    if (req.method === 'POST') checkOrigin(req, env);
    const attachmentField = env.MAILING_ATTACHMENTS_FIELD || DEFAULT_ATTACHMENTS_FIELD;
    const senders = mailingSenders(env), table = encodeURIComponent(env.MAILING_TEMPLATES_TABLE || 'Mailing Templates');
    const request = async (path, method = 'GET', fields) => {
      const response = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${path}`, { method, headers: { Authorization: `Bearer ${env.AIRTABLE_API_KEY}`, 'Content-Type': 'application/json' }, ...(fields ? { body: JSON.stringify({ fields }) } : {}), signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw authError(response.status === 404 || response.status === 403 ? 503 : response.status, 'Stockage Mailing indisponible. Vérifiez la table Airtable et ses accès.');
      return response.json();
    };
    const list = async path => { const records = []; let offset; do { const page = await request(path + (path.includes('?') ? '&' : '?') + new URLSearchParams({ pageSize: '100', ...(offset ? { offset } : {}) })); records.push(...(page.records || [])); offset = page.offset; } while (offset); return records; };
    const studentRecords = new Map();
    const selectedInvoices = new Map();
    const readStoredPdf = async (stored, room, name) => {
      const url=new URL(stored.url);
      if (url.protocol!=='https:' || url.username || url.password || !/^(?:[a-z0-9-]+\.)*(?:airtableusercontent\.com|dl\.airtable\.com)$/.test(url.hostname)) throw authError(400,`Adresse invalide : ${name}.`);
      const download=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
      if (!download.ok) throw authError(503,`Téléchargement impossible : ${name}.`);
      if (stored.size>room || Number(download.headers.get('content-length'))>room) throw authError(400,'Pièces jointes trop volumineuses.');
      let size=0;const chunks=[];
      for await (const chunk of download.body) {size+=chunk.length;if(size>room)throw authError(400,'Pièces jointes trop volumineuses.');chunks.push(Buffer.from(chunk));}
      return Buffer.concat(chunks).toString('base64');
    };
    const resolveAttachments = async (files, maxBytes = MAX_ATTACHMENT_BYTES, studentId = '') => {
      const cache = new Map(); let total = 0; const resolved = [];
      for (const file of files) {
        if (file.infoDocument) {
          const loaded = await readInformationFile(file.infoDocument, env).catch(error => { throw authError(error.status === 404 ? 400 : error.status || 503, error.status === 404 ? 'Un document de la page Information n’existe plus. Retirez-le.' : 'Un document de la page Information n’a pas pu être lu. Réessayez.'); });
          total += loaded.buffer.length;
          if (total > maxBytes) throw authError(400, 'Pièces jointes trop volumineuses.');
          resolved.push({ filename: loaded.filename, content: loaded.buffer.toString('base64') });
          continue;
        }
        if (file.studentDocument) {
          if (file.studentId !== studentId || !studentRecords.has(studentId)) throw authError(400,'Document lié à un autre étudiant.');
          const studentRecord=studentRecords.get(studentId); let loaded;
          if (file.studentDocument==='proposal') {
            const descriptor=describeProposal(studentRecord);
            if (!descriptor || descriptor.filename!==file.filename) throw authError(400,'Proposal enregistrée introuvable.');
            loaded=await buildMailingProposal(studentRecord);
            loaded.filename=descriptor.filename;
          } else if (file.studentDocument==='admission') {
            const descriptor=describeAdmissionList(studentRecord);
            if (!descriptor || descriptor.filename!==file.filename) throw authError(400,'Liste des documents d’admission introuvable. Enregistrez-la dans Documents requis.');
            loaded=await buildMailingAdmissionList(studentRecord,descriptor.filename);
          } else if (file.studentDocument==='orientation') {
            const descriptor=describeOrientation(studentRecord);
            if (!descriptor || descriptor.reportId!==file.reportId || descriptor.filename!==file.filename) throw authError(400,'Le PDF d’orientation a changé ou n’existe plus. Rechargez la page.');
            loaded={filename:descriptor.filename,content:await readStoredPdf(studentRecord.fields[PF.orientationReport].find(item=>item.id===file.reportId),maxBytes-total,'Proposal')};
          } else {
            const payment=await request(`${TABLES.paiements}/${file.paymentId}?returnFieldsByFieldId=true`);
            if (!payment.fields?.[FIN.prospects]?.includes(studentId)) throw authError(400,'Facture liée à un autre étudiant.');
            const descriptor=describeInvoices([payment],studentRecord).find(item=>(item.invoiceAttachmentId || '')===(file.invoiceAttachmentId || '') && item.filename===file.filename);
            if (!descriptor) throw authError(400,'Facture enregistrée introuvable.');
            selectedInvoices.set(file.paymentId,descriptor);
            if (file.invoiceAttachmentId) {
              const stored=payment.fields[FIN.invoice].find(item=>item.id===file.invoiceAttachmentId && isInvoicePdf(item));
              loaded={filename:descriptor.filename,content:await readStoredPdf(stored,maxBytes-total,'facture')};
            } else { loaded=await buildMailingInvoice(payment,studentRecord); loaded.filename=descriptor.filename; }
          }
          total+=Buffer.from(loaded.content,'base64').length;
          if(total>maxBytes)throw authError(400,'Pièces jointes trop volumineuses.');
          resolved.push(loaded);continue;
        }
        if (file.systemFile) {
          const loaded = await readDefaultMailingAttachment(file);
          total += Buffer.from(loaded.content, 'base64').length;
          if (total > maxBytes) throw authError(400, 'Pièces jointes trop volumineuses.');
          resolved.push(loaded);
          continue;
        }
        let content = file.content;
        if (file.id) {
          if (!cache.has(file.templateId)) cache.set(file.templateId, await request(`${table}/${file.templateId}`));
          const stored = cache.get(file.templateId).fields?.Attachments?.find(item => item.id === file.id);
          if (!stored || stored.filename !== file.filename || stored.size > MAX_ATTACHMENT_BYTES) throw authError(400, 'Pièce jointe du modèle introuvable ou trop volumineuse.');
          const url = new URL(stored.url);
          if (url.protocol !== 'https:' || url.username || url.password || !/^(?:[a-z0-9-]+\.)*(?:airtableusercontent\.com|dl\.airtable\.com)$/.test(url.hostname)) throw authError(400, 'Adresse de pièce jointe invalide.');
          const download = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
          if (!download.ok || Number(download.headers.get('content-length')) > MAX_ATTACHMENT_BYTES) throw authError(503, 'Téléchargement de pièce jointe impossible.');
          const chunks = []; let size = 0;
          for await (const chunk of download.body) { size += chunk.length; if (size + total > maxBytes) throw authError(400, 'Pièces jointes trop volumineuses.'); chunks.push(Buffer.from(chunk)); }
          content = Buffer.concat(chunks).toString('base64');
        }
        total += Buffer.from(content, 'base64').length;
        if (total > maxBytes) throw authError(400, 'Pièces jointes trop volumineuses.');
        resolved.push({ filename: file.filename, content });
      }
      return resolved;
    };
    let scope = null; // the leads of a Commercial, once a student is chosen
    const getStudent = async id => {
      if (!validId(id)) throw authError(400, 'Choisissez un client.');
      if (user.isCommercial) scope = await requireOwnStudent(user, env, id);
      const record = await request(`${TABLES.prospects}/${id}?returnFieldsByFieldId=true`);
      if(record.id!==id)throw authError(400,'Client introuvable.');
      studentRecords.set(id,record);
      const student = normalizeMailingStudent(record);
      if (!isMailEmail(student.email)) throw authError(400, 'Ce client ne possède pas une adresse email valide.');
      return student;
    };
    /** Somebody who has no file: only an email, and a first name if known. */
    const getOutsider = ({ email, firstName = '' }) => {
      const address = typeof email === 'string' ? email.trim() : '';
      if (!isMailEmail(address) || address.length > 254) throw authError(400, 'Adresse email du destinataire invalide.');
      if (typeof firstName !== 'string' || firstName.length > 100 || /[\r\n]/.test(firstName)) throw authError(400, 'Prénom du destinataire invalide.');
      return { email: address, firstName: firstName.trim(), fullName: firstName.trim() };
    };
    if (req.method === 'GET') {
      const result = { senders, templates: SYSTEM_MAIL_TEMPLATES.map(template => ({ ...template, reservedAttachmentBytes: template.plainText ? 0 : Buffer.from(MAILING_LOGO_BASE64, 'base64').length })).concat(CONTACT_TEMPLATE), history: [] };
      try { result.templates.push(...(await list(table)).map(normalizeMailTemplate)); } catch (error) { result.warning = error.message; }
      const studentId = new URL(req.url, 'http://internal').searchParams.get('studentId');
      if (studentId) {
        const student = await getStudent(studentId);
        result.student = student;
        result.proposalAttachment = describeProposal(studentRecords.get(studentId));
        result.admissionAttachment = describeAdmissionList(studentRecords.get(studentId));
        result.orientationAttachment = describeOrientation(studentRecords.get(studentId), orientationStale(studentRecords.get(studentId)));
        result.invoices = [];
        result.payments = [];
        try {
          const ids = [...new Set(student.paymentIds || [])];
          if (ids.some(id=>!validId(id))) throw new Error('Invalid payment links');
          const records = [];
          for (let start=0;start<ids.length;start+=50) {
            const batch = ids.slice(start,start+50);
            const params = new URLSearchParams({ returnFieldsByFieldId:'true',filterByFormula:`OR(${batch.map(id=>`RECORD_ID()='${id}'`).join(',')})` });
            records.push(...await list(`${TABLES.paiements}?${params}`));
          }
          if (records.length !== ids.length || new Set(records.map(record=>record.id)).size !== ids.length || records.some(record=>!ids.includes(record.id) || !record.fields?.[FIN.prospects]?.includes(student.id))) throw new Error('Payment ownership mismatch');
          result.invoices = describeInvoices(records,studentRecords.get(studentId));
          result.payments = records.filter(record=>record.fields[FIN.currency]==='TND' && [DUE_STATUS, 'En retard'].includes(record.fields[FIN.status])).map(record=>({ id:record.id,amount:record.fields[FIN.amount] ?? '',currency:'TND',status:record.fields[FIN.status],dueDate:record.fields[FIN.dueDate] || '' })).sort((a,b)=>(a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
        } catch { result.contextWarning = 'Informations de paiement indisponibles. Renseignez et vérifiez les valeurs manuellement.'; }
        // The history is found by email: an address that also belongs to somebody else's student stays closed.
        const shared = scope?.students.some(record => !scope.mine.has(record.id) && String(record.fields?.[PF.email] || '').trim().toLowerCase() === student.email.trim().toLowerCase());
        const safeEmail = student.email.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const params = new URLSearchParams({ filterByFormula: `LOWER({Recipient})=LOWER('${safeEmail}')` });
        if (shared) result.warning = [result.warning, 'Historique indisponible : cet email est aussi celui d’un autre client.'].filter(Boolean).join(' ');
        else try { result.history = (await list(`${EMAIL_HISTORY_TABLE}?${params}`)).map(r => ({ id: r.id, subject: r.fields.Subject || '', recipient: r.fields.Recipient || '', sentAt: r.fields['Sent At'] || r.createdTime, actor: r.fields.Actor || '' })).sort((a,b) => b.sentAt.localeCompare(a.sentAt)); } catch { result.warning = [result.warning, 'Historique indisponible.'].filter(Boolean).join(' '); }
      }
      return res.json(result);
    }
    const body = req.body || {};
    if (user.isCommercial && body.action === 'save-template') throw authError(403, 'Les modèles sont partagés avec l’équipe. Demandez à un admin de les modifier.');
    const systemTemplate = findSystemTemplate(body.systemTemplateId);
    if (body.systemTemplateId && !systemTemplate) throw authError(400,'Modèle système inconnu.');
    if (body.action === 'save-template' && (findSystemTemplate(body.id) || body.systemTemplateId)) throw authError(400,'Le modèle système ne peut pas être modifié.');
    let input; try { input = validateMailInput(body.action === 'save-template' ? body.input : systemTemplate ? {...body,body:systemTemplate.body,attachments:body.attachments ?? systemTemplate.attachments} : body, { template: body.action === 'save-template', system: !!systemTemplate }); } catch (error) { throw authError(400, error.message); }
    const sender = senders.find(item => item.key === input.fromKey);
    if (!sender) throw authError(400, 'Cet expéditeur n’est pas configuré.');
    if (body.action === 'save-template') {
      if (body.id && !validId(body.id)) throw authError(400, 'Modèle invalide.');
      if (input.attachments.length && !/^fld[A-Za-z0-9]+$/.test(attachmentField)) throw authError(503, 'Configurez MAILING_ATTACHMENTS_FIELD pour enregistrer les pièces jointes.');
      const retained = input.attachments.filter(file => body.id && file.templateId === body.id);
      let retainedBytes = 0;
      if (retained.length) {
        const original = await request(`${table}/${body.id}`);
        if (retained.some(file => !original.fields?.Attachments?.some(stored => stored.id === file.id && stored.filename === file.filename))) throw authError(400, 'Pièce jointe du modèle introuvable.');
        retainedBytes = retained.reduce((size,file)=>size + (original.fields.Attachments.find(stored=>stored.id===file.id).size || 0),0);
      }
      const files = await resolveAttachments(input.attachments.filter(file => !retained.includes(file)));
      if (retainedBytes + files.reduce((size,file)=>size + Buffer.from(file.content,'base64').length,0) > MAX_ATTACHMENT_BYTES) throw authError(400,'Les pièces jointes dépassent 3 Mo au total.');
      const fields = { Name: input.name, Subject: input.subject, Body: input.body, CC: input.cc, 'From Key': input.fromKey, Attachments: retained.map(file => ({ id: file.id })) };
      let saved = await request(table + (body.id ? `/${body.id}` : ''), body.id ? 'PATCH' : 'POST', fields);
      for (const file of files) {
        try {
          const uploaded = await fetch(`https://content.airtable.com/v0/${BASE_ID}/${saved.id}/${attachmentField}/uploadAttachment`, { method:'POST', headers:{ Authorization:`Bearer ${env.AIRTABLE_API_KEY}`, 'Content-Type':'application/json' }, body:JSON.stringify({ filename:file.filename, contentType:'application/octet-stream', file:file.content }), signal:AbortSignal.timeout(20000) });
          if (!uploaded.ok) throw new Error('Upload failed');
        } catch { return res.status(503).json({ error:'Modèle enregistré, mais une pièce jointe n’a pas été confirmée. Rechargez avant de réessayer.', templateId:saved.id, partial:true }); }
      }
      if (files.length) try { saved = await request(`${table}/${saved.id}`); } catch { return res.status(503).json({ error:'Modèle enregistré, mais relecture non confirmée. Rechargez avant de réessayer.', templateId:saved.id, partial:true }); }
      return res.json({ template: normalizeMailTemplate(saved) });
    }
    if (body.action !== 'send') throw authError(400, 'Action inconnue.');
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(body.idempotencyKey || '')) throw authError(400, 'Identifiant d’envoi invalide.');
    if (!env.RESEND_API_KEY) throw authError(503, 'Envoi email non configuré.');
    if (systemTemplate?.admissionList && !input.attachments.some(file => file.studentDocument === 'admission')) throw authError(400, 'Joignez la liste des documents d’admission de l’étudiant.');
    if (systemTemplate?.orientationReport && !input.attachments.some(file => file.studentDocument === 'orientation')) throw authError(400, 'Joignez le Proposal (PDF d’orientation) du client.');
    const outside = body.recipient !== undefined;
    if (outside && (!body.recipient || typeof body.recipient !== 'object' || body.studentId)) throw authError(400, 'Choisissez un client ou une autre personne.');
    if (outside && systemTemplate) throw authError(400, 'Ce modèle demande un client de la base.');
    const student = outside ? getOutsider(body.recipient) : await getStudent(body.studentId);
    const typed = [...(outside ? [student.email] : []), ...parseMailCc(input.cc)];
    if (user.isCommercial && typed.length) await refuseOthersEmails(user, env, typed);
    const attachments = await resolveAttachments(input.attachments, systemTemplate ? MAX_SYSTEM_ATTACHMENT_BYTES : MAX_ATTACHMENT_BYTES,body.studentId);
    let message = { text: renderMailText(input.body, student) };
    if (systemTemplate) {
      try {
        const inputVariables = {...body.variables};
        if (selectedInvoices.size) {
          const {montant_a_payer,devise,totaux} = invoiceSelectionVariables([...selectedInvoices.values()]);
          Object.assign(inputVariables,{montant_a_payer,devise,totaux});
        }
        const variables = systemTemplate.admissionList || systemTemplate.orientationReport ? {} : validateOnboardingVariables(inputVariables);
        const rendered = renderOnboarding({student,variables,attachments,templateId:systemTemplate.id});
        message = systemTemplate.plainText ? {text:rendered.text} : {html:rendered.html,text:rendered.text};
      } catch (error) { throw authError(400,error.message); }
      if (!systemTemplate.plainText) attachments.push({ filename:'jeexpert-logo.png',content:MAILING_LOGO_BASE64,content_id:'jeexpert-logo',content_type:'image/png' });
      if (attachments.reduce((sum,file)=>sum+Buffer.from(file.content,'base64').length,0)>MAX_SYSTEM_ATTACHMENT_BYTES) throw authError(400,'Les pièces jointes et le logo dépassent 6 Mo au total.');
    }
    const subject = renderMailText(input.subject, student);
    if (/[\r\n]/.test(subject) || subject.length > 300) throw authError(400, 'Objet personnalisé invalide.');
    let response;
    try { response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `mailing-${user.id}-${body.idempotencyKey}` }, body: JSON.stringify({ from: sender.email, to: [student.email], cc: parseMailCc(input.cc), subject, ...message, attachments }), signal: AbortSignal.timeout(20000) }); } catch { throw authError(503, 'Envoi non confirmé. Réessayez sans modifier le message pour éviter un doublon.'); }
    const sent = await response.json();
    if (!response.ok) throw authError(response.status === 409 ? 409 : 400, sent.message || 'Envoi refusé par le fournisseur.');
    const result = { success: true, id: sent.id };
    try {
      const params = new URLSearchParams({ filterByFormula: `{Provider ID}='${String(sent.id).replace(/'/g, "\\'")}'`, maxRecords: '1' });
      const existing = await request(`${EMAIL_HISTORY_TABLE}?${params}`);
      if (!existing.records?.length) await request(EMAIL_HISTORY_TABLE, 'POST', { 'Provider ID': sent.id || '', Recipient: student.email, Subject: subject, 'Sent At': new Date().toISOString(), Actor: `${user.displayName || user.username} (${user.username})` });
    } catch { result.warning = 'Email envoyé, mais historique non enregistré. Ne renvoyez pas le message.'; }
    return res.json(result);
  } catch (error) { return sendAuthError(res, error); }
}
