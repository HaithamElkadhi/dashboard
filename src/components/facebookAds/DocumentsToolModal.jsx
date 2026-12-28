import { useEffect, useMemo, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import { Field, ErrorMessage, buttonClass, inputClass, primaryClass } from '../prospection/controls.jsx';
import { ADMISSION_LEVELS, ADMISSION_SECTIONS, orderSelection, selectedDocuments, selectLevel } from '../../lib/admissionRequirements.js';
import { DOCUMENTS_GUIDES, DOCUMENTS_SUBJECT, documentsFilename, documentsMessage, levelOf } from '../../lib/documentsTool.js';

const nameOf = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ');
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const digits = value => String(value || '').replace(/\D/g, '');

/** Tool of the CRM: pick a level, get its document list as a PDF, or email it with the two guides. */
export default function DocumentsToolModal({ leads, canWrite, onClose }) {
  const [selected, setSelected] = useState([]), [adjusting, setAdjusting] = useState(false);
  const [person, setPerson] = useState({ name: '', firstName: '', email: '' }), [query, setQuery] = useState('');
  const [senders, setSenders] = useState([]), [fromKey, setFromKey] = useState('');
  const [subject, setSubject] = useState(DOCUMENTS_SUBJECT), [typed, setTyped] = useState(null); // null: the ready-made message
  const [writing, setWriting] = useState(false); // subject and message shown
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [sent, setSent] = useState(null);
  const key = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!canWrite) return undefined;
    const controller = new AbortController();
    fetch('/api/facebook-ads?senders=1', { signal: controller.signal, cache: 'no-store' })
      .then(async response => { const result = await response.json(); if (!response.ok) throw new Error(result.error); return result.senders || []; })
      .then(list => { setSenders(list); setFromKey((list.find(item => item.key === 'contact') || list[0])?.key || ''); })
      .catch(() => { if (!controller.signal.aborted) setError('Impossible de charger les expéditeurs. Fermez et rouvrez l’outil pour envoyer un mail.'); });
    return () => controller.abort();
  }, [canWrite]);

  // Anything changed makes it another mail; an unchanged retry keeps its key and is never sent twice.
  const changed = setter => value => { setter(value); setSent(null); setError(''); key.current = crypto.randomUUID(); };
  const choose = changed(setSelected), setWho = changed(setPerson);
  const level = levelOf(selected);
  const message = typed ?? documentsMessage(person.firstName);
  const found = useMemo(() => {
    const words = fold(query).trim(), number = digits(query);
    if (words.length < 2) return [];
    return leads.filter(lead => fold(`${nameOf(lead)} ${lead.lastName} ${lead.firstName} ${lead.email}`).includes(words) || (number.length >= 3 && digits(lead.phone).includes(number))).slice(0, 6);
  }, [leads, query]);
  const pick = lead => { setWho({ name: nameOf(lead), firstName: lead.firstName || '', email: lead.email || '' }); setQuery(''); };
  const emailOk = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(person.email.trim());

  async function download() {
    setBusy('pdf'); setError('');
    try {
      const { buildAdmissionDocumentsPdf } = await import('../../lib/admissionDocumentsPdf.js');
      (await buildAdmissionDocumentsPdf({ fullName: person.name }, selected)).save(documentsFilename(person.name, selected));
    } catch (err) { setError(`Le PDF n’a pas pu être créé. ${err.message}`); } finally { setBusy(''); }
  }
  async function send() {
    if (busy || sent) return;
    setBusy('mail'); setError('');
    try {
      const response = await fetch('/api/facebook-ads', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'documents', key: key.current, selected, name: person.name.trim(), email: person.email.trim(), fromKey, subject, message }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Envoi impossible.');
      setSent({ email: person.email.trim(), warning: result.warning });
    } catch (err) { setError(err.message); } finally { setBusy(''); }
  }
  const missing = !selected.length ? 'Choisissez un diplôme.' : !emailOk ? 'Indiquez une adresse email.' : !fromKey ? 'Aucun expéditeur disponible.' : !subject.trim() || !message.trim() ? 'Le mail est vide.' : '';

  return <Modal title="Documents requis" subtitle="Choisissez le diplôme, puis téléchargez la liste ou envoyez-la par mail." size="lg" onClose={() => { if (!busy) onClose(); }}
    footer={<div className="space-y-2">
      <ErrorMessage>{error}</ErrorMessage>
      {sent && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Mail envoyé à {sent.email}.{sent.warning && ` ${sent.warning}`}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {canWrite && missing && !sent && <p className="mr-auto text-xs text-text-muted">Pour envoyer : {missing}</p>}
        <button type="button" className={buttonClass} disabled={!!busy || !selected.length} onClick={download}>{busy === 'pdf' ? 'Création…' : 'Télécharger le PDF'}</button>
        {canWrite && <button type="button" className={primaryClass} disabled={!!busy || !!missing || !!sent} onClick={send}>{busy === 'mail' ? 'Envoi…' : 'Envoyer le mail'}</button>}
      </div>
    </div>}>
    <fieldset disabled={!!busy} className="min-w-0 space-y-5">
      <section aria-labelledby="doc-level" className="space-y-2">
        <h3 id="doc-level" className="text-sm font-semibold text-text-strong">1. Diplôme</h3>
        <div className="flex flex-wrap gap-2">{ADMISSION_LEVELS.map(item => <button key={item.id} type="button" aria-pressed={level === item.id} className={level === item.id ? primaryClass : buttonClass} onClick={() => choose(selectLevel(item.id, selected))}>{item.label}</button>)}</div>
        {selected.length > 0 && <div className="rounded-xl bg-canvas p-3">
          <div className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-text-strong">{selected.length} document{selected.length > 1 ? 's' : ''} dans la liste</p>
            <button type="button" aria-expanded={adjusting} className="text-sm font-medium text-brand hover:underline" onClick={() => setAdjusting(value => !value)}>{adjusting ? 'Terminer' : 'Ajuster la liste'}</button></div>
          {adjusting ? <div className="mt-3 gap-4 sm:columns-2">{ADMISSION_SECTIONS.map(section => <fieldset key={section.id} className="mb-3 break-inside-avoid">
            <legend className="text-xs font-semibold text-text-muted">{section.title}{section.note && ` · ${section.note}`}</legend>
            {section.documents.map(item => <label key={item.id} className="flex cursor-pointer items-start gap-2 py-1 text-sm text-text-strong"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-navy" checked={selected.includes(item.id)}
              onChange={() => choose(orderSelection(selected.includes(item.id) ? selected.filter(id => id !== item.id) : [...selected, item.id]))} />{item.name}</label>)}
          </fieldset>)}</div>
            : <p className="mt-1 text-sm text-text-muted">{selectedDocuments(selected).map(item => item.name).join(' · ')}</p>}
        </div>}
      </section>
      <section aria-labelledby="doc-who" className="space-y-3">
        <h3 id="doc-who" className="text-sm font-semibold text-text-strong">2. Pour qui ? <span className="font-normal text-text-muted">Facultatif pour le PDF</span></h3>
        <div><input type="search" aria-label="Chercher un lead du CRM" placeholder="Chercher un lead du CRM : nom, téléphone, email" className={inputClass} value={query} onChange={event => setQuery(event.target.value)} />
          {found.length > 0 && <ul className="mt-1 divide-y divide-border rounded-lg border border-border">{found.map(lead => <li key={lead.id}><button type="button" className="flex w-full flex-wrap justify-between gap-x-3 px-3 py-2 text-left text-sm hover:bg-canvas" onClick={() => pick(lead)}>
            <span className="font-medium text-text-strong">{nameOf(lead) || lead.phone}</span><span className="text-text-muted">{lead.email || 'Pas d’email'}</span></button></li>)}</ul>}
          {query.trim().length > 1 && !found.length && <p className="mt-1 text-sm text-text-muted">Aucun lead trouvé.</p>}</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nom"><input className={inputClass} maxLength={200} autoComplete="off" value={person.name} onChange={event => setWho({ ...person, name: event.target.value, firstName: event.target.value.trim().split(/\s+/)[0] || '' })} /></Field>
          <Field label="Email"><input className={inputClass} type="email" autoComplete="off" value={person.email} onChange={event => setWho({ ...person, email: event.target.value })} /></Field>
        </div>
      </section>
      {canWrite && <section aria-labelledby="doc-mail" className="space-y-3">
        <div className="flex items-center justify-between gap-3"><h3 id="doc-mail" className="text-sm font-semibold text-text-strong">3. Mail</h3>
          <button type="button" aria-expanded={writing} className="text-sm font-medium text-brand hover:underline" onClick={() => setWriting(value => !value)}>{writing ? 'Masquer le message' : 'Lire ou modifier le message'}</button></div>
        <p className="text-sm text-text-muted">Pièces jointes : la liste des documents · {DOCUMENTS_GUIDES.map(file => file.filename).join(' · ')}</p>
        {writing && <><Field label="Expéditeur"><select className={inputClass} value={fromKey} onChange={event => changed(setFromKey)(event.target.value)}>{senders.map(item => <option key={item.key} value={item.key}>{item.address}</option>)}</select></Field>
          <Field label="Objet"><input className={inputClass} maxLength={200} value={subject} onChange={event => changed(setSubject)(event.target.value)} /></Field>
          <Field label="Message"><textarea rows={12} maxLength={20000} className={inputClass} value={message} onChange={event => changed(setTyped)(event.target.value)} /></Field></>}
      </section>}
    </fieldset>
  </Modal>;
}
