import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { usePageRefreshRegistration } from '../../contexts/PageRefreshContext.jsx';
import { fetchProspectsForSearch } from '../../lib/airtable.js';
import { downloadDocumentFile, downloadDocumentZip } from '../../lib/documentDownload.js';
import Modal from '../../components/Modal.jsx';
import StudentPicker from '../../components/documents/StudentPicker.jsx';
import DocumentPreviewDialog from '../../components/documents/DocumentPreviewDialog.jsx';
import FolderStatus from '../../components/documents/FolderStatus.jsx';
import AdmissionRequirements from '../../components/documents/AdmissionRequirements.jsx';
import { availableRequiredDocuments } from '../../lib/documentSuggestions.js';
import { DownloadIcon, MailIcon, PlusIcon, SearchIcon, TrashIcon, XIcon } from '../../components/icons.jsx';
import { Breadcrumb, DropArea, FileList, FolderGrid } from '../../components/documents/FileExplorer.jsx';
import { DOCUMENT_FOLDERS as groups, FOLDER_ORIGINS, UPLOAD_ACCEPT, filesIn, uploadProblem, uploadType } from '../../lib/documentFolders.js';
import { nameFromFile } from '../../lib/information.js';
import { documentActions } from '../../components/documents/documentActionStyles.js';
import { buttonClass, primaryClass, inputClass, Field, ErrorMessage } from '../../components/prospection/controls.jsx';

const VIEW_KEY = 'jeexpert:documents:view';
const savedView = () => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } };
const readFile = file => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Impossible de lire le fichier.')); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(file); });
const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;
export async function workspaceApi(studentId, body, signal) {
  const response = await fetch(`/api/documents-workspace?studentId=${encodeURIComponent(studentId)}`, { signal, cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Impossible de charger les documents.');
  return data;
}

/** Puts one file in a document: a new one, or one already listed that has no file yet. */
async function uploadFile(studentId, file, { source, doc }) {
  const target = doc ? { key: doc.key, updatedAt: doc.updatedAt } : await workspaceApi(studentId, { action: 'request', source, name: nameFromFile(file.name) || file.name.slice(0, 200), note: '', requirement: 'Required' })
    .then(({ record }) => ({ key: record.fields['Document Key'], updatedAt: record.fields['Updated At'] }));
  try { await workspaceApi(studentId, { action: 'upload', key: target.key, expectedUpdatedAt: target.updatedAt, filename: file.name, contentType: uploadType(file.name), file: await readFile(file) }); }
  catch (err) { throw new Error(doc ? err.message : `${err.message} Son nom est dans le dossier : utilisez « Déposer » pour réessayer.`); }
}

function EmailDocuments({ student, documents, onClose, onSent }) {
  const [subject, setSubject] = useState(''), [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const eventId = useRef(crypto.randomUUID());
  const close = () => { if (!busy && (sent || !subject && !message || window.confirm('Abandonner cet email non envoyé ?'))) onClose(); };
  const send = async event => {
    event.preventDefault(); if (busy || sent) return;
    setBusy(true); setError('');
    try {
      const result = await workspaceApi(student.id, { action: 'email', recipient: student.email, subject, message, keys: documents.map(doc => doc.key), eventId: eventId.current });
      setSent(true); setNotice(result.warning || ''); onSent();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return <Modal title="Envoyer les documents par email" onClose={close}>
    {sent ? <div className="space-y-4"><p role="status">Email envoyé à {student.email}.</p>{notice && <p role="status">{notice}</p>}<button className={buttonClass} onClick={onClose}>Fermer</button></div> : <form onSubmit={send} className="space-y-4">
      <p className="break-words text-sm">Destinataire : <strong>{student.email || 'Adresse email manquante'}</strong></p>
      <div className="rounded-lg bg-canvas p-3 text-sm"><p className="font-medium">Pièces jointes ({documents.length})</p><ul className="max-h-40 overflow-y-auto list-disc pl-5">{documents.map(doc => <li key={doc.key} className="break-words">{doc.files[0]?.filename || doc.name}</li>)}</ul><p className="mt-2 text-xs">La version actuelle de chaque document sera jointe.</p></div>
      <fieldset disabled={busy} className="space-y-4">
        <Field label="Objet"><input required maxLength={200} className={inputClass} value={subject} onChange={event => { setSubject(event.target.value); eventId.current = crypto.randomUUID(); }} /></Field>
        <Field label="Corps du message"><textarea required rows={7} maxLength={20000} className={inputClass} value={message} onChange={event => { setMessage(event.target.value); eventId.current = crypto.randomUUID(); }} /></Field>
      </fieldset><ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" disabled={busy} className={buttonClass} onClick={close}>Annuler</button><button className={primaryClass} disabled={busy || !student.email}>{busy ? 'Envoi…' : 'Envoyer'}</button></div>
    </form>}
  </Modal>;
}

function DocumentDialog({ studentId, source, doc, documents, onClose, onSaved }) {
  const [comment, setComment] = useState(''), [name, setName] = useState(doc?.name || '');
  const [file, setFile] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const created = useRef(null);
  const [requirements, setRequirements] = useState(null), [requirementsError, setRequirementsError] = useState(''), [requirementsLoading, setRequirementsLoading] = useState(false);
  const [requirementsRetry, setRequirementsRetry] = useState(0);
  useEffect(() => {
    if (doc || source !== 'Academic') return;
    const controller = new AbortController();
    setRequirementsLoading(true); setRequirementsError('');
    fetch(`/api/admission-documents?studentId=${encodeURIComponent(studentId)}&checklist=1`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => { const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Impossible de charger les documents requis.'); return result; })
      .then(result => { if (!controller.signal.aborted) setRequirements(result); })
      .catch(err => { if (!controller.signal.aborted) setRequirementsError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setRequirementsLoading(false); });
    return () => controller.abort();
  }, [studentId, source, doc, requirementsRetry]);
  const suggestions = availableRequiredDocuments(requirements?.documents || [], documents);
  const close = () => { if (!busy && (!comment && !file && (doc || !name) || window.confirm('Abandonner les modifications ?'))) onClose(); };
  const submit = async event => {
    event.preventDefault(); if (busy) return;
    if (file && file.size > 3 * 1024 * 1024) { setError('3 Mo maximum par fichier.'); return; }
    setBusy(true); setError('');
    try {
      if (doc && comment.trim()) await workspaceApi(studentId, { action: 'comment', key: doc.key, comment, expectedUpdatedAt: doc.updatedAt });
      if (!doc && !created.current) {
        const result = await workspaceApi(studentId, { action: 'request', source, name, note: comment, requirement: 'Required' });
        created.current = result.record;
      }
      if (file) {
        const content = await readFile(file);
        const current = created.current;
        await workspaceApi(studentId, { action: 'upload', key: doc?.key || current.fields['Document Key'], expectedUpdatedAt: doc?.updatedAt || current.fields['Updated At'], filename: file.name, contentType: uploadType(file.name) || file.type, file: content });
      }
      await onSaved(); onClose();
    } catch (err) { setError(err.message + (created.current ? ' Le document a été créé ; vous pouvez réessayer le dépôt.' : '')); } finally { setBusy(false); }
  };
  return <Modal title={doc ? doc.name : `Ajouter un document ${groups[source]}`} onClose={close}>
    <form onSubmit={submit} className="space-y-4">
      {doc?.note && <div className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-canvas p-3 text-sm">{doc.note}</div>}
      <fieldset disabled={busy} className="space-y-4">
        {!doc && source === 'Academic' && <div className="space-y-2">
          <Field label="Choisir parmi les documents requis"><select className={inputClass} disabled={requirementsLoading || !suggestions.length || !!created.current} value={suggestions.find(item => item.name === name)?.id || ''} onChange={event => { const chosen = suggestions.find(item => item.id === event.target.value); if (chosen) setName(chosen.name); }}><option value="">{requirementsLoading ? 'Chargement…' : 'Choisir un document ou saisir un nom ci-dessous'}</option>{suggestions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          {requirementsLoading ? <p role="status" className="text-xs text-text-muted">Chargement de la liste des documents requis…</p> : requirementsError ? <div><ErrorMessage>{requirementsError}</ErrorMessage><button type="button" className={`${buttonClass} mt-2`} onClick={() => setRequirementsRetry(value => value + 1)}>Réessayer</button></div> : requirements && <p className="text-xs text-text-muted">{!requirements.configured ? 'Cochez d’abord les pièces dans « Documents requis » pour obtenir des suggestions. La saisie manuelle reste disponible.' : !suggestions.length ? 'Tous les documents requis sont déjà ajoutés. Vous pouvez saisir un autre nom ci-dessous.' : 'Les documents déjà déposés ne sont plus proposés. Le nom reste modifiable ci-dessous.'}</p>}
        </div>}
        {!doc && <Field label="Nom du document"><input required maxLength={200} className={inputClass} value={name} onChange={event => setName(event.target.value)} disabled={!!created.current} /></Field>}
        <Field label="Commentaire interne"><textarea required={!!doc} rows={4} maxLength={5000} className={inputClass} value={comment} onChange={event => setComment(event.target.value)} /></Field>
        {!doc && <Field label="Fichier"><input required type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onChange={event => setFile(event.target.files?.[0] || null)} /><small className="block text-text-muted">PDF, image ou Word — 3 Mo maximum.</small></Field>}
      </fieldset><ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" disabled={busy} className={buttonClass} onClick={close}>Annuler</button><button className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
    </form>
  </Modal>;
}

export default function DocumentsPage() {
  const { canWrite, user } = useAuth();
  const commercial = !!user?.isCommercial; // only the candidates given to them, and no deleting
  const [searchParams, setSearchParams] = useSearchParams(), location = useLocation();
  // Back to the page that opened the folder, with its filters.
  const origin = searchParams.get('from') || '';
  const [backPath, backLabel] = Object.hasOwn(FOLDER_ORIGINS, origin) ? FOLDER_ORIGINS[origin] : ['/operations', 'Operations'];
  const selectedStudentId = searchParams.get('studentId') || '';
  const studentId = /^rec[A-Za-z0-9]+$/.test(selectedStudentId) ? selectedStudentId : '';
  // The open folder is in the address: the browser's Back button leaves it.
  const folder = Object.hasOwn(groups, searchParams.get('folder') || '') ? searchParams.get('folder') : '';
  const go = (id, open = '') => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set('studentId', id); else next.delete('studentId');
    if (open) next.set('folder', open); else next.delete('folder');
    setSearchParams(next, { state: location.state });
  };
  const [students, setStudents] = useState([]), [changing, setChanging] = useState(false);
  const [query, setQuery] = useState(''), [view, setView] = useState(savedView);
  const chooseView = next => { setView(next); try { localStorage.setItem(VIEW_KEY, next); } catch { /* Kept for this visit only. */ } };
  const picker = useRef(null), depositFor = useRef(null);
  const [data, setData] = useState(null), [selected, setSelected] = useState([]), [loading, setLoading] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [progress, setProgress] = useState(''), [lastUpdated, setLastUpdated] = useState(null);
  const [dialog, setDialog] = useState(null), [email, setEmail] = useState(null), [deleting, setDeleting] = useState(false), [searchError, setSearchError] = useState('');
  const [previewKey, setPreviewKey] = useState(null);
  const [requirementsOpen, setRequirementsOpen] = useState(false);
  const generation = useRef(0);
  const loadStudents = useCallback(async () => { try { setSearchError(''); setStudents(await fetchProspectsForSearch({ admission: commercial })); } catch (err) { setSearchError(err.message); } }, [commercial]);
  useEffect(() => { loadStudents(); }, [loadStudents]);
  const load = useCallback(async () => {
    if (!studentId) return;
    const current = ++generation.current; setLoading(true); setError('');
    try { const result = await workspaceApi(studentId); if (current === generation.current) { setData(result); setLastUpdated(new Date()); setSelected([]); } }
    catch (err) { if (current === generation.current) setError(err.message); }
    finally { if (current === generation.current) setLoading(false); }
  }, [studentId]);
  useEffect(() => { setSelected([]); setQuery(''); setNotice(''); setError(''); }, [folder]);
  useEffect(() => { setData(null); setSelected([]); setQuery(''); setNotice(''); setPreviewKey(null); setChanging(false); load(); return () => { generation.current++; }; }, [load]);
  usePageRefreshRegistration({ lastUpdated, refresh: dialog || email || deleting || busy || previewKey || requirementsOpen ? null : load, loading });
  const everything = data?.documents || [];
  const documents = filesIn(everything, folder, query);
  const showFiles = !!folder || !!query.trim(); // else the folders
  const files = documents.filter(doc => doc.files[0]?.url);
  const chosen = everything.filter(doc => selected.includes(doc.key));
  const blocked = busy || loading || requirementsOpen;
  const allSelected = files.length > 0 && files.every(doc => selected.includes(doc.key));
  const download = async keys => {
    setBusy(true); setError(''); setNotice('');
    try { const result = await downloadDocumentZip(everything, keys, data.student.name, setProgress); setNotice(`${plural(result.count, 'fichier')} dans le ZIP.`); }
    catch (err) { setError(err.message); } finally { setBusy(false); setProgress(''); }
  };
  const downloadOne = async file => {
    setBusy(true); setError('');
    try { await downloadDocumentFile(file); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  // Files dropped in a folder, or chosen with a button. `doc`: a listed document without its file.
  const upload = async (source, list, doc) => {
    if (blocked || !canWrite || !list.length) return;
    setBusy(true); setError(''); setNotice('');
    const problems = []; let done = 0;
    for (const [index, file] of (doc ? list.slice(0, 1) : list).entries()) {
      const problem = uploadProblem(file);
      if (problem) { problems.push(problem); continue; }
      setProgress(`Ajout de ${file.name} (${index + 1}/${list.length})…`);
      try { await uploadFile(studentId, file, { source, doc }); done += 1; } catch (err) { problems.push(`${file.name} : ${err.message}`); }
    }
    setProgress(''); await load(); setBusy(false);
    if (done) setNotice(`${plural(done, 'fichier')} ajouté${done > 1 ? 's' : ''} dans ${groups[source]}.`);
    if (problems.length) setError(problems.join('\n'));
  };
  const deposit = doc => { depositFor.current = doc; picker.current?.click(); };
  const remove = async () => {
    setBusy(true); setError('');
    try {
      const result = await workspaceApi(studentId, { action: 'delete', keys: selected, expected: chosen.map(doc => ({ key: doc.key, updatedAt: doc.updatedAt, fileIds: doc.files.map(file => file.id) })) });
      setDeleting(false); await load(); setNotice(result.warning || 'Documents supprimés.');
    } catch (err) { setDeleting(false); await load(); setError(`${err.message} Vérifiez la liste actualisée avant de réessayer.`); }
    finally { setBusy(false); }
  };
  const preview = data?.documents.find(doc => doc.key === previewKey);
  const saveComment = async comment => {
    const result = await workspaceApi(studentId, { action: 'comment', key: preview.key, comment, expectedUpdatedAt: preview.updatedAt });
    await load(); if (result.warning) setNotice(result.warning);
  };
  const iconButton = 'inline-flex h-11 items-center justify-center rounded-lg px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';
  return <div className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-8">
    <Link to={backPath} state={location.state} className="text-sm text-brand hover:underline">← {backLabel}</Link>
    {(!studentId || changing) && <section className="rounded-xl border border-border bg-surface p-5">
      <StudentPicker students={students} value={studentId} disabled={blocked} onChange={id => { setChanging(false); if (id !== studentId) go(id); }} />
      {searchError && <div className="mt-3 space-y-2"><ErrorMessage>{searchError}</ErrorMessage><button className={buttonClass} onClick={loadStudents}>Réessayer</button></div>}
    </section>}
    {!studentId ? <p className="rounded-xl border border-dashed border-border p-8 text-center text-text-muted">Choisissez un étudiant pour ouvrir son dossier.</p>
    : !data ? loading || !error ? <p role="status" className="rounded-xl border border-border bg-surface p-8 text-center text-text-muted">Ouverture du dossier…</p> : <div className="space-y-3"><ErrorMessage>{error}</ErrorMessage><button className={buttonClass} onClick={load}>Réessayer</button></div>
    : <section className="rounded-2xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <Breadcrumb student={data.student.name || 'Étudiant'} folder={folder} disabled={blocked} onRoot={() => go(studentId)} />
        <div className="flex flex-wrap items-center gap-2">
          {!changing && <button type="button" className={`${iconButton} text-brand hover:underline`} disabled={blocked} onClick={() => setChanging(true)}>Changer d’étudiant</button>}
          <button type="button" className={buttonClass} disabled={blocked} onClick={load}>{loading ? 'Actualisation…' : 'Actualiser'}</button>
          {folder === 'Academic' && <button type="button" className={buttonClass} disabled={blocked} onClick={() => setRequirementsOpen(true)}>Documents requis</button>}
          {folder && canWrite && <button type="button" className={`${primaryClass} gap-2`} disabled={blocked} onClick={() => setDialog({})}><PlusIcon size={16} />Ajouter</button>}
        </div>
      </div>
      {folder === 'Academic' && <FolderStatus key={`status-${studentId}`} studentId={studentId} canWrite={canWrite} version={`${requirementsOpen}-${lastUpdated?.getTime()}`} />}
      {folder === 'Academic' && <AdmissionRequirements key={studentId} studentId={studentId} open={requirementsOpen} onClose={() => setRequirementsOpen(false)} canWrite={canWrite} />}
      <div className="space-y-4 p-4 sm:p-5">
        {chosen.length ? <div role="toolbar" aria-label="Fichiers sélectionnés" className="flex flex-wrap items-center gap-2 rounded-xl bg-[#E4F4FC] p-2">
          <button type="button" className={`${iconButton} text-text-strong hover:bg-white`} aria-label="Annuler la sélection" onClick={() => setSelected([])}><XIcon size={16} /></button>
          <span role="status" className="mr-2 text-sm font-semibold text-text-strong">{plural(chosen.length, 'fichier')} sélectionné{chosen.length > 1 ? 's' : ''}</span>
          <button type="button" className={documentActions.download} disabled={blocked} onClick={() => chosen.length === 1 ? downloadOne(chosen[0].files[0]) : download(selected)}><DownloadIcon size={16} />Télécharger</button>
          {canWrite && <><button type="button" className={documentActions.email} title={chosen.length > 30 ? '30 fichiers maximum par email' : undefined} disabled={blocked || chosen.length > 30} onClick={() => setEmail(chosen)}><MailIcon size={16} />Envoyer par email</button>
          {!commercial && <button type="button" className={documentActions.remove} title={chosen.length > 50 ? '50 fichiers maximum à la fois' : undefined} disabled={blocked || chosen.length > 50} onClick={() => setDeleting(true)}><TrashIcon size={16} />Supprimer</button>}</>}
          {!allSelected && <button type="button" className={`${iconButton} text-brand hover:underline`} disabled={blocked} onClick={() => setSelected(files.map(doc => doc.key))}>Tout sélectionner</button>}
        </div> : <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 grow basis-full sm:max-w-sm sm:basis-60"><SearchIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input type="search" aria-label="Rechercher un fichier" placeholder={folder ? `Rechercher dans ${groups[folder]}` : 'Rechercher dans tout le dossier'} className={`${inputClass} min-h-11 !pl-9`} value={query} onChange={event => setQuery(event.target.value)} /></label>
          {files.length > 0 && <button type="button" className={`${buttonClass} gap-2 sm:ml-auto`} disabled={blocked} onClick={() => download(files.map(doc => doc.key))}><DownloadIcon size={16} />Tout télécharger</button>}
          {showFiles && <div role="group" aria-label="Affichage" className="inline-flex rounded-lg border border-border p-0.5">{[['grid', 'Vignettes'], ['list', 'Liste']].map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => chooseView(id)} className={`min-h-10 rounded-md px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${view === id ? 'bg-navy text-white' : 'text-text-muted hover:text-text-strong'}`}>{label}</button>)}</div>}
        </div>}
        <div className="whitespace-pre-line empty:hidden"><ErrorMessage>{error}</ErrorMessage></div>
        {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}{progress && <p role="status" className="rounded-lg bg-canvas p-3 text-sm text-text-strong">{progress}</p>}
        {!showFiles ? <><FolderGrid documents={everything} disabled={blocked} onOpen={key => go(studentId, key)} onFiles={canWrite && !blocked ? upload : undefined} />
          {canWrite && <p className="text-center text-sm text-text-muted">Ouvrez un dossier, ou glissez des fichiers dessus pour les ajouter.</p>}</>
        : <DropArea label={groups[folder]} onFiles={folder && canWrite && !blocked ? list => upload(folder, list) : undefined}>
          {documents.length ? <FileList documents={documents} view={view} selected={selected} disabled={blocked} showFolder={!folder} onOpen={doc => setPreviewKey(doc.key)} onDownload={downloadOne} onDeposit={canWrite ? deposit : undefined}
            onSelect={(key, on) => setSelected(old => on ? [...old, key] : old.filter(item => item !== key))} />
          : <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border p-6 text-center">
            <p className="font-semibold text-text-strong">{query.trim() ? `Aucun fichier ne correspond à « ${query.trim()} »` : 'Ce dossier est vide'}</p>
            {!query.trim() && canWrite && <><p className="text-sm text-text-muted">Glissez vos fichiers ici. PDF, image ou Word, 3 Mo maximum par fichier.</p><button type="button" className={buttonClass} disabled={blocked} onClick={() => deposit(null)}>Choisir des fichiers</button></>}
          </div>}
          {folder && canWrite && documents.length > 0 && <p className="mt-4 text-center text-sm text-text-muted">Glissez des fichiers ici pour les ajouter à {groups[folder]}.</p>}
        </DropArea>}
      </div>
      {canWrite && <input ref={picker} type="file" multiple hidden accept={UPLOAD_ACCEPT} onChange={event => { const list = [...event.target.files], doc = depositFor.current; event.target.value = ''; upload(doc?.source || folder, list, doc || undefined); }} />}
    </section>}
    {preview && <DocumentPreviewDialog key={preview.key} doc={preview} canWrite={canWrite} onClose={() => setPreviewKey(null)} onComment={saveComment} onDownload={downloadDocumentFile} />}
    {dialog && data && folder && <DocumentDialog studentId={studentId} source={folder} doc={dialog.doc} documents={data.documents} onClose={() => setDialog(null)} onSaved={load} />}
    {email && data && <EmailDocuments student={data.student} documents={email} onClose={() => setEmail(null)} onSent={load} />}
    {deleting && <Modal title="Supprimer les documents sélectionnés ?" onClose={() => { if (!busy) setDeleting(false); }}><div className="space-y-4"><p>Les {chosen.length} documents sélectionnés, leurs versions et commentaires seront supprimés d’Airtable. Cette action est définitive.</p><ul className="max-h-48 overflow-auto list-disc pl-5">{chosen.map(doc => <li key={doc.key}>{doc.name}</li>)}</ul><div className="flex justify-end gap-2"><button className={buttonClass} disabled={busy} onClick={() => setDeleting(false)}>Annuler</button><button className={documentActions.confirmRemove} disabled={busy} onClick={remove}>{busy ? 'Suppression…' : 'Supprimer'}</button></div></div></Modal>}
  </div>;
}
