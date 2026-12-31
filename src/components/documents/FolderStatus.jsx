import { useCallback, useEffect, useRef, useState } from 'react';
import { FOLDER_STATUSES, FOLDER_STATUS_COLORS } from '../../lib/admissionFolder.js';

async function api(url, options) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Statut du dossier indisponible.');
  return result.folder;
}

/** Status of the Admission folder: worked out from the file, or chosen by hand. `version`: read it again. */
export default function FolderStatus({ studentId, canWrite, version }) {
  const [folder, setFolder] = useState(null), [error, setError] = useState(''), [saving, setSaving] = useState(false);
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current; setError('');
    try { const result = await api('/api/admission-documents?' + new URLSearchParams({ studentId, preparation: '1' })); if (current === request.current) setFolder(result); }
    catch (err) { if (current === request.current) setError(err.message); }
  }, [studentId]);
  useEffect(() => { load(); return () => { request.current++; }; }, [load, version]);
  const choose = async forced => {
    const current = ++request.current; setSaving(true); setError('');
    try {
      const result = await api('/api/admission-documents', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-folder-status', studentId, input: { forced }, expected: { forced: folder.forced } }) });
      if (current === request.current) setFolder(result);
    } catch (err) { if (current === request.current) setError(err.message); }
    finally { setSaving(false); }
  };
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2 text-sm">
    <span className="text-text-muted">Statut du dossier</span>
    {folder ? <>
      <span aria-hidden="true" className={`size-2.5 rounded-full ${FOLDER_STATUS_COLORS[folder.status]}`} />
      {canWrite ? <select aria-label="Statut du dossier" data-write="" disabled={saving} value={folder.forced} onChange={event => choose(event.target.value)}
        className="min-h-11 rounded-lg border border-border bg-surface px-2 font-medium text-text-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60">
        <option value="">Automatique : {folder.automatic}</option>
        {FOLDER_STATUSES.map(status => <option key={status}>{status}</option>)}
      </select> : <span className="font-medium text-text-strong">{folder.status}</span>}
      {saving ? <span role="status" className="text-text-muted">Enregistrement…</span> : folder.forced && <span className="text-text-muted">Choisi à la main</span>}
    </> : !error && <span role="status" className="text-text-muted">Chargement…</span>}
    {error && <span className="text-red-700"><span role="alert">{error}</span> <button type="button" className="min-h-11 rounded underline" onClick={load}>Actualiser</button></span>}
  </div>;
}
