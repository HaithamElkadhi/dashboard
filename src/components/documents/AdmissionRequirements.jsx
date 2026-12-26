import { useCallback, useEffect, useState } from 'react';
import Modal from '../Modal.jsx';
import { buttonClass, primaryClass, ErrorMessage } from '../prospection/controls.jsx';
import { ADMISSION_LEVELS, ADMISSION_SECTIONS, orderSelection, selectLevel } from '../../lib/admissionRequirements.js';

async function api(studentId, body, signal) {
  const response = await fetch(`/api/admission-documents?studentId=${encodeURIComponent(studentId)}&checklist=1`, {
    signal, cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ studentId, ...body }) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Impossible de charger les documents requis.');
  return result;
}
const same = (a, b) => a.length === b.length && a.every((id, index) => id === b[index]);

function RequirementsEditor({ studentId, data, canWrite, onClose, onSaved }) {
  const [selected, setSelected] = useState(data.selected);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const dirty = !same(selected, data.selected);
  const locked = busy || !canWrite;
  const choose = ids => { setSelected(orderSelection(ids)); setNotice(''); setError(''); };
  const toggle = id => choose(selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id]);
  const close = () => { if (!busy && (!dirty || window.confirm('Abandonner les modifications non enregistrées ?'))) onClose(); };
  const run = async withPdf => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    let saved = false;
    try {
      let current = data;
      if (dirty) { current = await api(studentId, { action: 'save-checklist', selected, expected: data.expected }); saved = true; setSelected(current.selected); onSaved(current); }
      if (withPdf) {
        const { downloadAdmissionDocumentsPdf } = await import('../../lib/admissionDocumentsPdf.js');
        await downloadAdmissionDocumentsPdf(current.student, current.selected);
      }
      setNotice(`${saved ? 'Liste enregistrée.' : ''}${withPdf ? ' PDF téléchargé.' : ''}`.trim());
    } catch (err) { setError(saved ? `La liste est enregistrée, mais le PDF n’a pas pu être créé. ${err.message}` : err.message); }
    finally { setBusy(false); }
  };
  const footer = <div className="flex flex-wrap items-center justify-between gap-3">
    <p role="status" className={`text-xs ${notice ? 'font-medium text-emerald-800' : 'text-text-muted'}`}>{notice || (dirty ? 'Modifications non enregistrées' : data.configured ? `Enregistrée${data.updatedAt ? ` le ${new Date(data.updatedAt).toLocaleDateString('fr-FR')}` : ''}` : 'Aucune liste enregistrée')}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} className={buttonClass} onClick={close}>Fermer</button>
      {canWrite && <button type="button" data-write="" disabled={busy || !dirty || !selected.length} className={buttonClass} onClick={() => run(false)}>Enregistrer</button>}
      <button type="button" disabled={busy || !selected.length} className={primaryClass} onClick={() => run(true)}>{busy ? 'En cours…' : dirty ? 'Enregistrer et télécharger le PDF' : 'Télécharger le PDF'}</button>
    </div>
  </div>;
  return <Modal title="Documents requis" subtitle={`${data.student.fullName || 'Étudiant'} · ${selected.length} document${selected.length > 1 ? 's' : ''} coché${selected.length > 1 ? 's' : ''}`} size="xl" onClose={close} footer={footer}>
    <div className="space-y-5">
      <ErrorMessage>{error}</ErrorMessage>
      {canWrite && <div role="group" aria-labelledby="admission-levels" className="space-y-2">
        <p id="admission-levels" className="text-sm font-medium text-text-strong">Cocher la liste d’un niveau</p>
        <div className="flex flex-wrap gap-2">
          {ADMISSION_LEVELS.map(level => <button key={level.id} type="button" disabled={locked} aria-pressed={same(selected, selectLevel(level.id, selected))} className={same(selected, selectLevel(level.id, selected)) ? primaryClass : buttonClass} onClick={() => choose(selectLevel(level.id, selected))}>{level.label}</button>)}
          <button type="button" disabled={locked || !selected.length} className="min-h-11 rounded-lg px-3 text-sm text-text-muted underline underline-offset-4 disabled:opacity-50" onClick={() => choose([])}>Tout décocher</button>
        </div>
      </div>}
      <div className="gap-4 md:columns-2">
        {ADMISSION_SECTIONS.map(section => <fieldset key={section.id} disabled={locked} className="mb-4 break-inside-avoid rounded-xl border border-border px-2 pb-2">
          <legend className="ml-1 px-1 text-sm font-semibold text-navy">{section.title}{section.note && <span className={`ml-2 text-xs font-normal ${section.urgent ? 'rounded-full bg-amber-50 px-2 py-0.5 text-amber-900' : 'text-text-muted'}`}>{section.note}</span>}</legend>
          {section.documents.map(item => <label key={item.id} className={`flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-text-strong ${locked ? '' : 'cursor-pointer hover:bg-canvas'}`}>
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-navy" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} />
            <span>{item.name}{item.hint && <span className="text-text-muted"> ({item.hint})</span>}</span>
          </label>)}
        </fieldset>)}
      </div>
    </div>
  </Modal>;
}

export default function AdmissionRequirements({ studentId, open, onClose, canWrite }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(previous => previous + 1), []);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    api(studentId, null, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); }).catch(err => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [studentId, revision, open]);
  if (!open) return null;
  return !data || loading || error
    ? <Modal title="Documents requis" onClose={onClose}>{loading && <p role="status" className="text-sm text-text-muted">Chargement des documents requis…</p>}<ErrorMessage>{error}</ErrorMessage>{error && <button type="button" className={`${buttonClass} mt-3`} onClick={retry}>Réessayer</button>}</Modal>
    : <RequirementsEditor studentId={studentId} data={data} canWrite={canWrite} onClose={onClose} onSaved={setData} />;
}
