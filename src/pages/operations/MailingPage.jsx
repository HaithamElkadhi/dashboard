import { invoiceSelectionVariables, formatInvoiceTotals } from '../../lib/mailingInvoiceTotals.js';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { fetchProspectsForSearch } from '../../lib/airtable.js';
import { composeProblem, composeWithDocument, modelsFor } from '../../lib/mailingCompose.js';
import { informationApi } from '../../lib/information.js';
import { renderMailText, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_COUNT } from '../../lib/mailing.js';
import { MAX_SYSTEM_ATTACHMENT_BYTES } from '../../lib/mailingAttachments.js';
import { getOnboardingDefaults, getInvoiceMailingVariables, renderOnboarding, validateOnboardingVariables, findSystemTemplate } from '../../lib/mailingSystemTemplates.js';
import StudentPicker from '../../components/documents/StudentPicker.jsx';
import Modal from '../../components/Modal.jsx';
import { ChoiceCard, MailPreview, Step, fileCount } from '../../components/mailing/ComposeParts.jsx';
import { CheckCircleIcon, FileTextIcon, GraduationCapIcon, LayersIcon, MailIcon, PencilIcon, PlusIcon, UserIcon } from '../../components/icons.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../../components/prospection/controls.jsx';

async function api(body, signal, studentId = '') {
  const response = await fetch(`/api/mailing${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`, { signal, cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Service Mailing indisponible.'), { partial: result.partial, templateId: result.templateId });
  return result;
}
const empty = () => ({ name: '', subject: '', body: '', cc: '', fromKey: '', attachments: [] });
const bytes = files => files.reduce((sum, file) => sum + (file.size ?? Math.floor(file.content.length * 3 / 4)), 0);
const emptyVariables = () => ({ formule: '', date_echeance: '', montant_a_payer: '' });
const documentKey = file => `${file.studentDocument}:${file.studentId}:${file.paymentId || ''}:${file.invoiceAttachmentId || ''}:${file.reportId || ''}`;

// The student document a system email attaches on its own.
const automaticDocument = (template, context) => (!template?.system ? null : template.admissionList ? context?.admissionAttachment : template.orientationReport ? context?.orientationAttachment : template.plainText ? null : context?.proposalAttachment) || null;

export default function MailingPage() {
  const { canWrite, user } = useAuth();
  const [params, setParams] = useSearchParams(), documentId = params.get('document'); // from the Information page
  const commercial = !!user?.isCommercial; // their own leads only; the shared templates are changed by the team
  const [students, setStudents] = useState([]), [clientId, setClientId] = useState('');
  const [type, setType] = useState('client'), [recipient, setRecipient] = useState({ email: '', firstName: '' });
  const [start, setStart] = useState(''), [edited, setEdited] = useState(false), [search, setSearch] = useState(''), [showCc, setShowCc] = useState(false);
  const studentId = type === 'client' ? clientId : '';
  const [senders, setSenders] = useState([]), [templates, setTemplates] = useState([]), [history, setHistory] = useState([]);
  const [draft, setDraft] = useState(empty), [templateId, setTemplateId] = useState('');
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [warning, setWarning] = useState('');
  const [preview, setPreview] = useState(false), [sent, setSent] = useState(false);
  const [historyStatus, setHistoryStatus] = useState('');
  const [context, setContext] = useState(null), [contextLoading, setContextLoading] = useState(false), [contextWarning, setContextWarning] = useState('');
  const [variables, setVariables] = useState(emptyVariables), [paymentId, setPaymentId] = useState('');
  const key = useRef(crypto.randomUUID()), message = useRef(null), writeStep = useRef(null), top = useRef(null), fileId = useId();
  const student = students.find(item => item.id === studentId);
  const systemTemplate = findSystemTemplate(templateId), isSystem = !!systemTemplate, isPlainText = !!systemTemplate?.plainText, isAdmission = !!systemTemplate?.admissionList, isOrientation = !!systemTemplate?.orientationReport;
  const checkSystemMail = () => {
    if (isOrientation) {
      if (!draft.attachments.some(file => file.studentDocument === 'orientation')) throw new Error(context?.orientationAttachment ? 'Cochez le Proposal du client à joindre.' : 'Ce client n’a pas encore de Proposal. Créez son PDF dans son orientation.');
      return;
    }
    if (!isAdmission) return validateOnboardingVariables(emailVariables);
    if (!draft.attachments.some(file => file.studentDocument === 'admission')) throw new Error(context?.admissionAttachment ? 'Cochez la liste des documents d’admission à joindre.' : 'Ce client n’a pas encore de liste. Préparez-la dans Documents requis.');
  };
  const selectedInvoices = (context?.invoices || []).filter(invoice => draft.attachments.some(file => file.studentDocument==='invoice' && documentKey(file)===documentKey(invoice)));
  const selectedTotals = selectedInvoices.length ? invoiceSelectionVariables(selectedInvoices) : null;
  const emailVariables = selectedTotals ? {...variables,montant_a_payer:selectedTotals.montant_a_payer,devise:selectedTotals.devise,totaux:selectedTotals.totaux} : variables;
  const onboarding = renderOnboarding({ student: context?.student || {}, variables: emailVariables, attachments: draft.attachments, logoSrc: '/images/jeexpert-content/logo-pdf.png', templateId: systemTemplate?.id });
  const change = (field, value) => {
    if (field === 'attachments') {
      const invoices = (context?.invoices || []).filter(invoice => value.some(file => file.studentDocument === 'invoice' && documentKey(file) === documentKey(invoice)));
      if (invoices.length) {
        const derived = invoiceSelectionVariables(invoices);
        setVariables(old => ({...old,...derived,formule:derived.formule || old.formule,date_echeance:derived.date_echeance || old.date_echeance}));
        setPaymentId('');
      } else if (draft.attachments.some(file => file.studentDocument === 'invoice')) {
        setVariables({...getOnboardingDefaults(context?.student,context?.payments || []),devise:'TND'});
        setPaymentId('');
      }
    }
    if (field !== 'name') setEdited(true);
    setDraft(old => ({...old,[field]:value})); key.current = crypto.randomUUID(); setSent(false); setNotice('');
  };
  const changeVariable = (field, value) => { setEdited(true); setVariables(old => ({ ...old, [field]: value })); key.current = crypto.randomUUID(); setSent(false); setNotice(''); };
  const load = async () => {
    setLoading(true); setError('');
    try {
      const [data, people, shared] = await Promise.all([api(), fetchProspectsForSearch(), documentId ? informationApi().catch(() => null) : null]);
      setSenders(data.senders); setTemplates(data.templates); setStudents(people); setWarning(data.warning || '');
      const document = shared?.documents.find(item => item.id === documentId);
      if (documentId && !document) setWarning([data.warning, 'Le document choisi n’a pas pu être joint. Retournez dans Information et réessayez.'].filter(Boolean).join(' '));
      if (document) setStart('blank');
      setDraft(old => ({ ...old, ...(document ? composeWithDocument(document) : {}), fromKey: old.fromKey || data.senders[0]?.key || '' }));
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    setHistory([]); setHistoryStatus(''); setContext(null); setContextWarning(''); setVariables(emptyVariables()); setPaymentId(''); setContextLoading(false); if (!studentId) return;
    setContextLoading(true);
    setHistoryStatus('Chargement de l’historique…');
    const controller = new AbortController();
    api(null, controller.signal, studentId).then(data => {
      if (controller.signal.aborted) return;
      setHistory(data.history || []); setHistoryStatus(data.warning || '');
      setContext({ student: data.student, payments: data.payments || [], proposalAttachment: data.proposalAttachment || null, admissionAttachment: data.admissionAttachment || null, orientationAttachment: data.orientationAttachment || null, invoices: data.invoices || [] }); setContextWarning(data.contextWarning || '');
      setVariables(getOnboardingDefaults(data.student, data.payments || []));
      setPaymentId(data.payments?.length === 1 ? data.payments[0].id : ''); key.current = crypto.randomUUID();
    }).catch(err => { if (err.name !== 'AbortError') { setHistoryStatus(err.message); setContextWarning(err.message); } }).finally(() => { if (!controller.signal.aborted) setContextLoading(false); });
    return () => controller.abort();
  }, [studentId]);
  useEffect(() => {
    const automatic = context?.student?.id === studentId ? automaticDocument(systemTemplate, context) : null;
    if (!automatic) return;
    setDraft(old => old.attachments.some(file => file.studentDocument && documentKey(file) === documentKey(automatic)) ? old : { ...old, attachments: [...old.attachments, automatic] });
    key.current = crypto.randomUUID(); setSent(false);
  }, [systemTemplate, studentId, context?.student?.id, context?.proposalAttachment, context?.admissionAttachment, context?.orientationAttachment]);
  const canReplace = () => !edited || window.confirm('Remplacer le message que vous avez modifié ?');
  const goTo = place => requestAnimationFrame(() => place.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  const chooseTemplate = (id, keep = draft.attachments.filter(file => file.infoDocument)) => {
    const model = templates.find(item => item.id === id);
    const automatic = context?.student?.id === studentId ? automaticDocument(model, context) : null;
    setTemplateId(id); setDraft(model ? { ...model, fromKey: senders.some(sender => sender.key === model.fromKey) ? model.fromKey : senders[0]?.key || '', attachments: [...model.attachments, ...(automatic ? [automatic] : []), ...keep] } : { ...empty(), fromKey: senders[0]?.key || '', attachments: keep });
    setShowCc(!!model?.cc); setEdited(false); key.current = crypto.randomUUID(); setSent(false); setNotice(''); setError('');
  };
  const chooseStart = next => {
    if (next === start || !canReplace()) return;
    chooseTemplate(''); setStart(next); if (next === 'blank') goTo(writeStep);
  };
  const chooseModel = id => { if (id === templateId || !canReplace()) return; chooseTemplate(id); goTo(writeStep); };
  const newRecipient = () => { setPreview(false); key.current = crypto.randomUUID(); setSent(false); setNotice(''); setError(''); };
  const dropDocuments = () => setDraft(old => ({ ...old, attachments: old.attachments.filter(file => !file.studentDocument) }));
  const chooseType = next => {
    if (next === type) return;
    if (next === 'other' && isSystem) { if (!canReplace()) return; chooseTemplate(''); }
    dropDocuments(); setType(next); newRecipient();
  };
  const chooseClient = id => { if (id === clientId) return; dropDocuments(); setClientId(id); setContext(null); newRecipient(); };
  const changeRecipient = (field, value) => { setRecipient(old => ({ ...old, [field]: value })); newRecipient(); };
  const insert = tag => {
    const area = message.current, from = area?.selectionStart ?? draft.body.length, to = area?.selectionEnd ?? from;
    change('body', draft.body.slice(0, from) + tag + draft.body.slice(to));
    requestAnimationFrame(() => { area?.focus(); area?.setSelectionRange(from + tag.length, from + tag.length); });
  };
  const startAgain = () => { setParams({}, { replace: true }); chooseTemplate('', []); setStart(''); setRecipient({ email: '', firstName: '' }); goTo(top); };
  const toggleDocument = (document, checked) => {
    const remaining = draft.attachments.filter(file => !file.studentDocument || documentKey(file) !== documentKey(document));
    const next = checked ? [...remaining, document] : remaining;
    if (next.length > MAX_ATTACHMENT_COUNT || bytes(next) + (draft.reservedAttachmentBytes || 0) > MAX_SYSTEM_ATTACHMENT_BYTES) { setError('Maximum 20 pièces jointes et 6 Mo au total. Retirez un fichier avant de continuer.'); return; }
    change('attachments', next); setError('');

  };
  const addFiles = async event => {
    const files = Array.from(event.target.files || []); event.target.value = ''; setBusy(true); setError('');
    try {
      const addedBytes = files.reduce((sum, file) => sum + file.size, 0);
      if (draft.attachments.length + files.length > MAX_ATTACHMENT_COUNT) throw new Error('20 pièces jointes maximum.');
      if (bytes(draft.attachments.filter(file => file.content)) + addedBytes > MAX_ATTACHMENT_BYTES) throw new Error('Les fichiers ajoutés manuellement sont limités à 3 Mo au total.');
      if (bytes(draft.attachments) + (draft.reservedAttachmentBytes || 0) + addedBytes > (isSystem ? MAX_SYSTEM_ATTACHMENT_BYTES : MAX_ATTACHMENT_BYTES)) throw new Error(isSystem ? `6 Mo maximum, documents par défaut${isPlainText ? '' : ' et logo'} inclus.` : '3 Mo au total maximum.');
      const added = await Promise.all(files.map(file => new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onerror = () => reject(new Error(`Lecture impossible : ${file.name}`));
        reader.onload = () => resolve({ filename: file.name, content: String(reader.result).split(',')[1] }); reader.readAsDataURL(file);
      })));
      change('attachments', [...draft.attachments, ...added]);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const saveTemplate = async update => {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api({ action: 'save-template', ...(update ? { id: templateId } : {}), input: { name: draft.name, subject: draft.subject, body: draft.body, cc: draft.cc, fromKey: draft.fromKey, attachments: draft.attachments } });
      setTemplates(old => [...old.filter(item => item.id !== result.template.id), result.template]); setTemplateId(result.template.id); setDraft(result.template); setStart('model'); setEdited(false); setNotice('Modèle enregistré avec ses pièces jointes.');
    } catch (err) {
      setError(err.message);
      if (err.partial) {
        setTemplateId(err.templateId);
        try {
          const data = await api(); setTemplates(data.templates);
          const saved = data.templates.find(item => item.id === err.templateId);
          if (saved) { setDraft(saved); setNotice('Le modèle a été rechargé : vérifiez la liste des pièces jointes et ajoutez les fichiers manquants.'); }
        } catch { setNotice('Rechargez les données et ouvrez le modèle enregistré avant toute nouvelle sauvegarde.'); }
      }
    } finally { setBusy(false); }
  };
  const send = async () => {
    if (busy || sent) return; setBusy(true); setError('');
    try {
      if (isSystem) checkSystemMail();
      const result = await api({ action: 'send', ...(type === 'other' ? { recipient } : { studentId }), subject: draft.subject, body: draft.body, cc: draft.cc, fromKey: draft.fromKey, attachments: draft.attachments, idempotencyKey: key.current, ...(isSystem ? { systemTemplateId: templateId, variables: emailVariables } : {}) });
      setSent(true); setPreview(false); setNotice(`Email accepté par le service d’envoi pour ${person.email}.${result.warning ? ` ${result.warning}` : ''}`);
      if (studentId) try { const data = await api(null, undefined, studentId); setHistory(data.history || []); } catch { /* Sending succeeded; preserve the confirmation. */ }
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const person = type === 'client' ? { ...student, ...context?.student } : { email: recipient.email.trim(), firstName: recipient.firstName.trim(), fullName: recipient.firstName.trim() };
  const models = modelsFor(templates, type), shownModels = models.filter(model => model.name.toLowerCase().includes(search.trim().toLowerCase()));
  const sender = senders.find(item => item.key === draft.fromKey);
  const writing = start === 'blank' || !!templateId;
  const subject = renderMailText(draft.subject, person), text = isPlainText ? onboarding.text : renderMailText(draft.body, person);
  const review = event => {
    event.preventDefault(); setError('');
    try {
      const problem = composeProblem({ type, client: student, recipient, ...draft, system: isSystem });
      if (problem) throw new Error(problem);
      if (type === 'client' && contextLoading) throw new Error('La fiche du client se charge. Réessayez dans un instant.');
      if (type === 'client' && !context?.student) throw new Error(contextWarning || 'La fiche du client n’a pas pu être chargée.');
      if (isSystem) checkSystemMail();
      setPreview(true);
    } catch (err) { setError(err.message); }
  };
  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
    <div ref={top}><Link to="/operations" className="text-sm text-brand">← Operations</Link><h1 className="mt-3 text-2xl font-semibold text-text-strong">Nouvel email</h1><p className="mt-1 text-sm text-text-muted">Choisissez la personne, partez d’un modèle ou d’une page blanche, puis envoyez.</p></div>
    {warning && <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{warning}</p>}
    {!sent && draft.attachments.some(file => file.infoDocument) && <p role="status" className="flex items-start gap-2 rounded-xl border border-border bg-surface p-4 text-sm text-text-strong"><FileTextIcon size={18} className="shrink-0 text-brand" /><span className="min-w-0 break-words">Document joint : <strong>{draft.attachments.filter(file => file.infoDocument).map(file => file.filename).join(', ')}</strong>. Choisissez à qui l’envoyer.</span></p>}
    {!canWrite && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Votre rôle permet la consultation uniquement.</p>}
    {loading ? <p role="status">Chargement de Mailing…</p> : !templates.length ? <div className="space-y-3"><ErrorMessage>{error || 'Mailing n’a pas pu être chargé.'}</ErrorMessage><button type="button" className={buttonClass} onClick={load}>Recharger les données</button></div> : <form noValidate className="space-y-5" onSubmit={review}>
      <Step number={1} title="À qui écrivez-vous ?">
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceCard icon={UserIcon} title="Un client" text="Choisi dans la base" selected={type === 'client'} disabled={busy} onClick={() => chooseType('client')} />
          <ChoiceCard icon={MailIcon} title="Une autre personne" text="Pas dans la base : tapez son email" selected={type === 'other'} disabled={busy} onClick={() => chooseType('other')} />
        </div>
        <div className="mt-4">{type === 'client' ? <>
          <StudentPicker noun="client" students={students} value={clientId} disabled={busy} onChange={chooseClient} />
          {student && !student.email && <p className="mt-2 text-sm text-amber-800">Adresse email manquante dans la fiche de ce client.</p>}
          {studentId && <details className="mt-3 rounded-xl bg-canvas px-4 py-3 text-sm"><summary className="cursor-pointer font-medium text-text-strong">Derniers envois à ce client{historyStatus ? '' : ` (${history.length})`}</summary>
            {historyStatus ? <p role="status" className="mt-2 text-text-muted">{historyStatus}</p> : !history.length ? <p className="mt-2 text-text-muted">Aucun envoi enregistré.</p> : <ul className="mt-3 max-h-64 space-y-3 overflow-auto">{history.map(item => <li key={item.id} className="border-b border-border pb-3"><p className="break-words font-medium">{item.subject}</p><p className="break-words text-xs text-text-muted">{[item.sentAt && new Date(item.sentAt).toLocaleString('fr-FR'), item.actor].filter(Boolean).join(' · ')}</p></li>)}</ul>}
          </details>}
        </> : <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email"><input type="email" autoComplete="off" maxLength={254} disabled={busy} className={inputClass} value={recipient.email} placeholder="nom@exemple.com" onChange={event => changeRecipient('email', event.target.value)} /></Field>
          <Field label="Prénom (facultatif)"><input autoComplete="off" maxLength={100} disabled={busy} className={inputClass} value={recipient.firstName} placeholder="Pour « Bonjour … »" onChange={event => changeRecipient('firstName', event.target.value)} /></Field>
        </div>}</div>
      </Step>
      <Step number={2} title="Comment voulez-vous commencer ?">
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceCard icon={LayersIcon} title="Utiliser un modèle" text="Texte et fichiers déjà prêts" selected={start === 'model'} disabled={busy} onClick={() => chooseStart('model')} />
          <ChoiceCard icon={PencilIcon} title="Écrire moi-même" text="Une page blanche" selected={start === 'blank'} disabled={busy} onClick={() => chooseStart('blank')} />
        </div>
        {start === 'model' && <div className="mt-5 space-y-3 border-t border-border pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold text-text-strong">Choisissez un modèle</h3>{models.length > 6 && <input type="search" aria-label="Rechercher un modèle" placeholder="Rechercher un modèle…" className={`${inputClass} sm:max-w-xs`} value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />}</div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{shownModels.map(model => <ChoiceCard key={model.id} icon={model.system ? GraduationCapIcon : FileTextIcon} title={model.name} text={fileCount(model.attachments.length)} badge={model.system ? 'Dossier client' : ''} selected={templateId === model.id} disabled={busy} onClick={() => chooseModel(model.id)} />)}</div>
          {!shownModels.length && <p className="text-sm text-text-muted">{models.length ? 'Aucun modèle ne correspond à cette recherche.' : 'Aucun modèle enregistré pour l’instant. Choisissez « Écrire moi-même ».'}</p>}
          {type === 'other' && <p className="text-xs text-text-muted">Les modèles de dossier (facture, admission) demandent un client de la base.</p>}
        </div>}
      </Step>
      <Step number={3} title="Vérifiez et envoyez" sectionRef={writeStep}>
        {!writing ? <p className="text-sm text-text-muted">{start === 'model' ? 'Choisissez un modèle ci-dessus pour voir votre email ici.' : 'Choisissez d’abord un modèle ou une page blanche.'}</p> : <div className="grid gap-6 lg:grid-cols-2">
          <fieldset disabled={busy || !canWrite} className="min-w-0 space-y-4">
            <Field label="Objet"><input maxLength={300} className={inputClass} value={draft.subject} placeholder="De quoi parle votre email ?" onChange={event => change('subject', event.target.value)} /></Field>
            {isAdmission || isOrientation ? <p className="rounded-xl bg-canvas p-3 text-sm text-text-muted">Le texte de ce modèle est fixe. Vérifiez {isAdmission ? 'la liste' : 'le Proposal'} du client ci-dessous.</p> : isSystem ? <div className="space-y-4">
              <h3 className="font-semibold text-text-strong">Informations à vérifier</h3>
              {contextLoading && <p role="status" className="text-sm text-text-muted">Chargement de la fiche et des paiements…</p>}
              {contextWarning && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{contextWarning}</p>}
              {context?.student && <p className="break-words text-sm text-text-muted">Prénom : {context.student.firstName || '—'} · Nom : {context.student.lastName || '—'} · Email : {context.student.email}</p>}
              <Field label="Formule"><input required disabled={contextLoading} maxLength={1000} className={inputClass} value={variables.formule} onChange={event => changeVariable('formule', event.target.value)} placeholder="Reprise des services sélectionnés dans Proposal" /></Field>
              {!!context?.payments.length && <Field label="Préremplir depuis un paiement à régler en DT"><select disabled={contextLoading || !!selectedTotals} className={inputClass} value={paymentId} onChange={event => {
                const id = event.target.value, payment = context.payments.find(item => item.id === id);
                const invoice = context.invoices.find(item => item.paymentId === id);
                setPaymentId(id); setVariables(old => invoice ? getInvoiceMailingVariables(invoice) : ({ ...old, date_echeance: payment?.dueDate || '', montant_a_payer: payment ? String(payment.amount) : '' })); key.current = crypto.randomUUID(); setSent(false); setNotice('');
              }}><option value="">Saisie manuelle / choisir un paiement</option>{context.payments.map(payment => <option key={payment.id} value={payment.id}>{payment.amount} DT · {payment.dueDate || 'Sans échéance'}</option>)}</select></Field>}
              <div className="grid gap-4 sm:grid-cols-2"><Field label="Échéance"><input required disabled={contextLoading} type="date" className={inputClass} value={variables.date_echeance} onChange={event => changeVariable('date_echeance', event.target.value)} /></Field>{selectedTotals ? <Field label="Total des factures sélectionnées"><input readOnly className={inputClass} value={formatInvoiceTotals(selectedTotals.totaux)} /></Field> : <><Field label="Montant à payer"><input required disabled={contextLoading} type="number" min="0.001" step="0.001" className={inputClass} value={variables.montant_a_payer} onChange={event => changeVariable('montant_a_payer', event.target.value)} /></Field><Field label="Devise"><select className={inputClass} value={variables.devise || 'TND'} onChange={event=>changeVariable('devise',event.target.value)}>{['TND','EUR','USD','GBP','CAD'].map(code=><option key={code}>{code}</option>)}</select></Field></>}</div>
              <p className="text-xs text-text-muted">Les données sont préremplies quand elles existent. Vérifiez-les avant envoi. Ces ajustements concernent uniquement cet email.</p>
            </div> : <div className="space-y-2">
              <Field label="Message"><textarea ref={message} rows={12} maxLength={20000} className={inputClass} value={draft.body} placeholder="Bonjour," onChange={event => change('body', event.target.value)} /></Field>
              <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted"><span>Insérer :</span>{[['Prénom', '{{firstName}}'], ['Nom complet', '{{fullName}}'], ['Email', '{{email}}']].map(([label, tag]) => <button key={tag} type="button" className={buttonClass} onClick={() => insert(tag)}>{label}</button>)}</div>
              {/\{\{/.test(draft.subject + draft.body) && <p className="text-xs text-text-muted">Les mots entre accolades sont remplacés pour chaque personne : regardez l’aperçu.</p>}
            </div>}
            {isSystem && <section className="space-y-3 rounded-xl border border-border bg-canvas p-4">
              <h3 className="text-sm font-semibold text-text-strong">Documents du client</h3>
              {!studentId ? <p className="text-sm text-text-muted">{isAdmission ? 'Choisissez un client pour charger sa liste de documents.' : isOrientation ? 'Choisissez un client pour charger son Proposal.' : 'Choisissez un client pour charger son Proposal et ses factures.'}</p> : contextLoading ? <p role="status" className="text-sm text-text-muted">Chargement des documents disponibles…</p> : context?.student?.id === studentId ? isOrientation ? <>
                {context.orientationAttachment ? <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-current" checked={draft.attachments.some(file => file.studentDocument && documentKey(file) === documentKey(context.orientationAttachment))} onChange={event => toggleDocument(context.orientationAttachment, event.target.checked)} /><span className="min-w-0"><strong className="block">Proposal de {context.student.fullName}</strong><span className="block break-words text-xs text-text-muted">Dernier PDF d’orientation · {context.orientationAttachment.filename}</span></span></label> : <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Ce client n’a pas encore de Proposal (PDF d’orientation).</p>}
                {context.orientationAttachment?.stale && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Le dossier a changé depuis ce PDF. Créez un nouveau PDF avant l’envoi.</p>}
                {/* The page a Commercial can open too, for their own students. */}
                <Link className="inline-flex min-h-11 items-center text-sm text-brand underline underline-offset-4" to={`/operations/proposal-italy?prospect=${studentId}`}>{context.orientationAttachment ? 'Ouvrir son orientation' : 'Créer son PDF dans son orientation'}</Link>
              </> : isAdmission ? <>
                {context.admissionAttachment ? <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-current" checked={draft.attachments.some(file => file.studentDocument && documentKey(file) === documentKey(context.admissionAttachment))} onChange={event => toggleDocument(context.admissionAttachment, event.target.checked)} /><span><strong className="block">Liste de {context.student.fullName}</strong><span className="text-xs text-text-muted">{context.admissionAttachment.count} documents cochés dans « Documents requis ». Le PDF est préparé avec la liste enregistrée au moment de l’envoi.</span></span></label> : <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Ce client n’a pas encore de liste enregistrée.</p>}
                {commercial ? <p className="text-sm text-text-muted">Demandez à un admin de préparer ou de modifier cette liste.</p> : <Link className="inline-flex min-h-11 items-center text-sm text-brand underline underline-offset-4" to={`/operations/documents?studentId=${studentId}`}>{context.admissionAttachment ? 'Modifier la liste dans Documents' : 'Préparer la liste dans Documents → Documents requis'}</Link>}
              </> : <>
                {context.proposalAttachment ? <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-current" checked={draft.attachments.some(file => file.studentDocument && documentKey(file) === documentKey(context.proposalAttachment))} onChange={event => toggleDocument(context.proposalAttachment, event.target.checked)} /><span><strong className="block">Proposal de {context.student.fullName}</strong><span className="text-xs text-text-muted">PDF personnalisé, préparé avec les données enregistrées au moment de l’envoi.</span></span></label> : <p className="text-sm text-text-muted">Aucun Proposal enregistré pour ce client. Complétez son Proposal {commercial ? 'depuis le CRM' : 'dans Operations'} pour pouvoir le joindre.</p>}
                <h4 className="pt-2 text-sm font-medium text-text-strong">Factures disponibles ({context.invoices.length})</h4>
                {!context.invoices.length ? <p className="text-sm text-text-muted">Aucune facture disponible dans les paiements liés à ce client.</p> : <ul className="max-h-72 space-y-2 overflow-y-auto">{context.invoices.map(invoice => <li key={documentKey(invoice)}><label className="flex min-h-11 items-start gap-3 rounded-lg border border-border bg-surface p-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-current" checked={draft.attachments.some(file => file.studentDocument && documentKey(file) === documentKey(invoice))} onChange={event => toggleDocument(invoice, event.target.checked)} /><span className="min-w-0"><strong className="block break-words">{invoice.reference || invoice.filename}</strong><span className="block text-xs text-text-muted">{invoice.amount} {invoice.currency} · {invoice.status || 'Sans statut'}</span><span className="block break-words text-xs text-text-muted">{invoice.invoiceAttachmentId ? 'PDF enregistré' : 'PDF généré depuis le paiement'} · {invoice.filename}</span></span></label></li>)}</ul>}
              </> : <p className="text-sm text-text-muted">Les documents de ce client n’ont pas pu être chargés.</p>}
            </section>}
            <div className="space-y-2">
              <div className="relative flex flex-wrap gap-2">
                <input id={fileId} type="file" multiple onChange={addFiles} className="peer sr-only" />
                <label htmlFor={fileId} className={`${buttonClass} cursor-pointer gap-2 peer-focus-visible:ring-2 peer-focus-visible:ring-brand ${busy || !canWrite ? 'pointer-events-none opacity-50' : ''}`}><PlusIcon size={16} />Ajouter un fichier</label>
                {!showCc && <button type="button" className={buttonClass} onClick={() => setShowCc(true)}>Ajouter un CC</button>}
              </div>
              <ul className="space-y-2">{draft.attachments.map((file, index) => <li key={`${index}-${file.filename}`} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-sm"><span className="break-all">{file.filename}</span><button type="button" className={buttonClass} aria-label={`Retirer ${file.filename}`} onClick={() => change('attachments', draft.attachments.filter((_, i) => i !== index))}>Retirer</button></li>)}</ul>
              <p className="text-xs text-text-muted">{isSystem ? `20 fichiers et 6 Mo au total, dont 3 Mo ajoutés par vous.` : '20 fichiers et 3 Mo au total.'}</p>
            </div>
            {showCc && <Field label="CC"><input className={inputClass} value={draft.cc} placeholder="nom@exemple.com, autre@exemple.com" onChange={event => change('cc', event.target.value)} /></Field>}
            <Field label="Envoyer depuis"><select className={inputClass} value={draft.fromKey} onChange={event => change('fromKey', event.target.value)}><option value="">Choisir une adresse</option>{senders.map(item => <option key={item.key} value={item.key}>{item.label} · {item.email}</option>)}</select></Field>
            {!senders.length && <p className="text-sm text-amber-800">Aucune adresse d’expédition configurée.</p>}
            {!isSystem && !commercial && <details className="rounded-xl border border-border px-4 py-3"><summary className="cursor-pointer text-sm font-medium text-text-strong">{templateId && !draft.builtin ? 'Modifier ou copier ce modèle' : 'Garder cet email comme modèle'}</summary><div className="mt-3 space-y-3">
              <Field label="Nom du modèle"><input maxLength={100} className={inputClass} value={draft.name} onChange={event => change('name', event.target.value)} placeholder="Ex. Documents à fournir pour le visa" /></Field>
              <p className="text-xs text-text-muted">Sans enregistrement, vos changements concernent seulement cet email.</p>
              <div className="flex flex-wrap gap-2"><button type="button" className={buttonClass} disabled={!draft.name.trim() || !draft.subject.trim() || !draft.body.trim()} onClick={() => saveTemplate(false)}>Enregistrer comme nouveau modèle</button>{templateId && !draft.builtin && <button type="button" className={buttonClass} disabled={!draft.name.trim()} onClick={() => saveTemplate(true)}>Mettre à jour le modèle</button>}</div>
            </div></details>}
          </fieldset>
          <div className="min-w-0"><div className="space-y-2 lg:sticky lg:top-4"><h3 className="text-sm font-semibold text-text-strong">Aperçu en direct</h3>
            <MailPreview from={sender?.email} to={[person.fullName, person.email].filter(Boolean).join(' · ')} cc={draft.cc} subject={subject} text={text} html={isSystem && !isPlainText ? onboarding.html : ''} files={draft.attachments} />
          </div></div>
        </div>}
        <div className="mt-5 space-y-3 empty:hidden">
          <ErrorMessage>{!preview && error}</ErrorMessage>
          {notice && <p role="status" className="flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"><CheckCircleIcon size={20} className="shrink-0" /><span className="min-w-0 break-words">{notice}</span></p>}
          {writing && <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
            {sent ? <button type="button" className={primaryClass} onClick={startAgain}>Écrire un autre email</button> : <button className={`${primaryClass} gap-2 px-6`} disabled={busy || !canWrite}><MailIcon size={18} />Envoyer</button>}
          </div>}
        </div>
      </Step>
    </form>}
    {preview && <Modal title="Envoyer cet email ?" onClose={() => { if (!busy) setPreview(false); }}><div className="space-y-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">{[['À', [person.fullName, person.email].filter(Boolean).join(' · ')], ['CC', draft.cc], ['De', sender?.email], ['Objet', subject], ['Fichiers', draft.attachments.map(file => file.filename).join(', ') || 'Aucun']].filter(([, value]) => value).map(([label, value]) => <div key={label} className="contents"><dt className="text-text-muted">{label}</dt><dd className="min-w-0 break-words font-medium text-text-strong">{value}</dd></div>)}</dl>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" disabled={busy} className={buttonClass} onClick={() => setPreview(false)}>Modifier</button><button type="button" disabled={busy || sent} className={primaryClass} onClick={send}>{busy ? 'Envoi…' : 'Envoyer l’email'}</button></div>
    </div></Modal>}
  </div>;
}
