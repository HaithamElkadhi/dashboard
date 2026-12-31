import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.jsx';
import Modal from '../components/Modal.jsx';
import Toast from '../components/Toast.jsx';
import { DownloadIcon, EyeIcon, FileTextIcon, MailIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon } from '../components/icons.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../components/prospection/controls.jsx';
import { MAX_DESCRIPTION, MAX_DOCUMENT_BYTES, MAX_NAME, documentUrl, filterDocuments, formatSize, informationApi, nameFromFile } from '../lib/information.js';

const when = value => new Date(value).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ');
const readFile = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('Ce fichier n’a pas pu être lu.'));
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
  reader.readAsDataURL(file);
});

/** Add a PDF, or change the name and the description of one already there. */
function DocumentForm({ document, onClose, onSaved }) {
  const [file, setFile] = useState(null), [name, setName] = useState(document?.name || ''), [description, setDescription] = useState(document?.description || '');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [over, setOver] = useState(false);
  const formId = useId(), fileId = useId(), nameRef = useRef(null);
  const choose = next => {
    setOver(false); if (!next || busy) return;
    if (!/\.pdf$/i.test(next.name)) { setError('Choisissez un fichier PDF.'); return; }
    if (next.size > MAX_DOCUMENT_BYTES) { setError(`Ce PDF fait ${formatSize(next.size)}. Le maximum est 3 Mo : réduisez-le puis réessayez.`); return; }
    setError(''); setFile(next); setName(old => old.trim() ? old : nameFromFile(next.name)); nameRef.current?.focus();
  };
  const close = () => { if (!busy) onClose(); };
  const save = async event => {
    event.preventDefault();
    if (busy) return;
    if (!document && !file) { setError('Choisissez un fichier PDF.'); return; }
    if (!name.trim()) { setError('Donnez un nom au document.'); return; }
    setBusy(true); setError('');
    try {
      const { document: saved } = await informationApi(document ? { action: 'update', id: document.id, name, description } : { action: 'add', name, description, filename: file.name, content: await readFile(file) });
      onSaved(saved);
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return <Modal title={document ? 'Modifier le document' : 'Ajouter un PDF'} subtitle={document?.filename} onClose={close} footer={<div className="flex justify-end gap-2">
    <button type="button" className={buttonClass} disabled={busy} onClick={close}>Annuler</button>
    <button type="submit" form={formId} className={primaryClass} disabled={busy}>{busy ? (document ? 'Enregistrement…' : 'Ajout en cours…') : document ? 'Enregistrer' : 'Ajouter'}</button>
  </div>}>
    <form id={formId} noValidate className="space-y-4" onSubmit={save}>
      {!document && <div className="relative">
        <input id={fileId} type="file" accept="application/pdf,.pdf" disabled={busy} className="peer sr-only" onChange={event => { choose(event.target.files?.[0]); event.target.value = ''; }} />
        <label htmlFor={fileId} onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={event => { event.preventDefault(); choose(event.dataTransfer.files?.[0]); }}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-7 text-center transition peer-focus-visible:ring-2 peer-focus-visible:ring-brand ${over || file ? 'border-brand bg-canvas' : 'border-border hover:border-brand'}`}>
          <FileTextIcon size={26} className={file ? 'text-brand' : 'text-text-muted'} />
          <span className="max-w-full break-words text-sm font-medium text-text-strong">{file ? file.name : 'Glissez le PDF ici ou cliquez pour le choisir'}</span>
          <span className="text-xs text-text-muted">{file ? `${formatSize(file.size)} · Cliquez pour changer` : 'PDF, 3 Mo maximum'}</span>
        </label>
      </div>}
      <Field label="Nom"><input ref={nameRef} maxLength={MAX_NAME} disabled={busy} className={inputClass} value={name} placeholder="Ex. Brochure 2027" onChange={event => setName(event.target.value)} /></Field>
      <Field label="Description (facultatif)"><textarea rows={3} maxLength={MAX_DESCRIPTION} disabled={busy} className={inputClass} value={description} placeholder="À quoi sert ce document ?" onChange={event => setDescription(event.target.value)} /></Field>
      {!document && <p className="text-xs text-text-muted">Toute l’équipe verra ce document. N’ajoutez pas de passeport ni de dossier client.</p>}
      <ErrorMessage>{error}</ErrorMessage>
    </form>
  </Modal>;
}

function DeleteDialog({ document, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const close = () => { if (!busy) onClose(); };
  const remove = async () => {
    setBusy(true); setError('');
    try { await informationApi({ action: 'delete', id: document.id }); onDeleted(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return <Modal size="sm" title="Supprimer ce document ?" onClose={close} footer={<div className="flex justify-end gap-2">
    <button type="button" className={buttonClass} disabled={busy} onClick={close}>Annuler</button>
    <button type="button" className={`${buttonClass} !border-red-700 !bg-red-700 !text-white hover:!bg-red-800`} disabled={busy} onClick={remove}>{busy ? 'Suppression…' : 'Supprimer'}</button>
  </div>}>
    <p className="break-words text-sm text-text-strong"><strong>{document.name}</strong> ne sera plus disponible pour l’équipe. Les emails déjà envoyés gardent leur copie.</p>
    <div className="mt-3 empty:hidden"><ErrorMessage>{error}</ErrorMessage></div>
  </Modal>;
}

function DocumentRow({ item, canSend, onEdit, onDelete }) {
  const icon = 'inline-flex h-11 w-11 items-center justify-center rounded-lg text-text-muted transition hover:bg-canvas hover:text-text-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';
  return <li className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center">
    <div className="flex min-w-0 flex-1 gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700"><FileTextIcon size={22} /></span>
      <div className="min-w-0">
        <h3 className="break-words font-semibold text-text-strong">{item.name}</h3>
        {item.description && <p className="mt-0.5 whitespace-pre-line break-words text-sm text-text-strong">{item.description}</p>}
        <p className="mt-1 text-xs text-text-muted">{item.addedBy ? `Ajouté par ${item.addedBy}` : 'Ajouté'} le {when(item.addedAt)} · PDF · {formatSize(item.size)}</p>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <a className={`${buttonClass} gap-2`} href={documentUrl(item.id)} target="_blank" rel="noreferrer" aria-label={`Ouvrir ${item.name}`}><EyeIcon size={16} />Ouvrir</a>
      <a className={`${buttonClass} gap-2`} href={documentUrl(item.id, true)} download={item.filename} aria-label={`Télécharger ${item.name}`}><DownloadIcon size={16} />Télécharger</a>
      {canSend && <Link className={`${buttonClass} gap-2`} to={`/operations/mailing?document=${item.id}`} aria-label={`Envoyer ${item.name} par email`}><MailIcon size={16} />Envoyer</Link>}
      {item.canEdit && <span className="flex">
        <button type="button" className={icon} title="Modifier" aria-label={`Modifier ${item.name}`} onClick={() => onEdit(item)}><PencilIcon size={16} /></button>
        <button type="button" className={icon} title="Supprimer" aria-label={`Supprimer ${item.name}`} onClick={() => onDelete(item)}><TrashIcon size={16} /></button>
      </span>}
    </div>
  </li>;
}

function DocumentsTab() {
  const { canWrite } = useAuth();
  const [data, setData] = useState(null), [error, setError] = useState(''), [query, setQuery] = useState(''), [dialog, setDialog] = useState(null), [toast, setToast] = useState('');
  const load = async signal => {
    setError('');
    try { setData(await informationApi(null, signal)); } catch (err) { if (err.name !== 'AbortError') setError(err.message); }
  };
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, []);
  useEffect(() => { if (!toast) return undefined; const timer = setTimeout(() => setToast(''), 4000); return () => clearTimeout(timer); }, [toast]);
  const change = (update, message) => { setData(old => ({ ...old, documents: update(old.documents) })); setDialog(null); setToast(message); };
  if (error) return <div className="space-y-3"><ErrorMessage>{error}</ErrorMessage><button type="button" className={buttonClass} onClick={() => load()}>Réessayer</button></div>;
  if (!data) return <p role="status" className="text-sm text-text-muted">Chargement des documents…</p>;
  const shown = filterDocuments(data.documents, query);
  const addButton = data.canAdd && <button type="button" className={`${primaryClass} shrink-0 gap-2`} onClick={() => setDialog({ type: 'form' })}><PlusIcon size={16} />Ajouter un PDF</button>;
  return <div className="space-y-4">
    {!data.documents.length ? <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface px-6 py-14 text-center">
      <FileTextIcon size={30} className="text-text-muted" />
      <p className="font-semibold text-text-strong">Aucun document pour l’instant</p>
      <p className="max-w-sm text-sm text-text-muted">{data.canAdd ? 'Ajoutez vos brochures, tarifs ou guides. Toute l’équipe pourra les télécharger et les envoyer.' : 'Les documents ajoutés par l’équipe apparaîtront ici.'}</p>
      {addButton}
    </div> : <>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1"><SearchIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" /><input type="search" aria-label="Rechercher un document" placeholder="Rechercher un document…" className={`${inputClass} min-h-11 !pl-9`} value={query} onChange={event => setQuery(event.target.value)} /></div>
        {addButton}
      </div>
      <p role="status" className="text-xs text-text-muted">{shown.length} document{shown.length > 1 ? 's' : ''}</p>
      {shown.length ? <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">{shown.map(item => <DocumentRow key={item.id} item={item} canSend={canWrite} onEdit={document => setDialog({ type: 'form', document })} onDelete={document => setDialog({ type: 'delete', document })} />)}</ul>
        : <p className="rounded-2xl border border-border bg-surface px-6 py-10 text-center text-sm text-text-muted">Aucun document ne correspond à « {query.trim()} ».</p>}
    </>}
    {dialog?.type === 'form' && <DocumentForm document={dialog.document} onClose={() => setDialog(null)} onSaved={saved => change(list => dialog.document ? list.map(item => item.id === saved.id ? saved : item) : [saved, ...list], dialog.document ? 'Document modifié.' : 'Document ajouté. Toute l’équipe peut le voir.')} />}
    {dialog?.type === 'delete' && <DeleteDialog document={dialog.document} onClose={() => setDialog(null)} onDeleted={() => change(list => list.filter(item => item.id !== dialog.document.id), 'Document supprimé.')} />}
    <Toast message={toast} onClose={() => setToast('')} />
  </div>;
}

// Two more tabs are planned: add them here.
const TABS = [{ id: 'documents', label: 'Documents', Content: DocumentsTab }];

export default function InformationPage() {
  const [active, setActive] = useState(TABS[0].id);
  const { Content } = TABS.find(tab => tab.id === active);
  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
    <div><h1 className="text-2xl font-semibold text-text-strong">Information</h1><p className="mt-1 text-sm text-text-muted">Les documents JEEXPERT, au même endroit pour toute l’équipe.</p></div>
    <div role="tablist" aria-label="Information" className="flex gap-6 border-b border-border">{TABS.map(tab => <button key={tab.id} id={`tab-${tab.id}`} type="button" role="tab" aria-selected={tab.id === active} aria-controls="information-panel" onClick={() => setActive(tab.id)} className={`-mb-px min-h-11 border-b-2 text-sm font-medium ${tab.id === active ? 'border-brand text-brand' : 'border-transparent text-text-muted hover:text-text-strong'}`}>{tab.label}</button>)}</div>
    <div role="tabpanel" id="information-panel" aria-labelledby={`tab-${active}`}><Content /></div>
  </div>;
}
