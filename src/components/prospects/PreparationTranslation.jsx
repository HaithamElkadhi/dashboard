import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { TRANSLATION_STATUSES, translationInput, translationStatus } from '../../lib/preparationTranslation.js';

export default function PreparationTranslation({ number, studentId, onUpdated }) {
  const { canWrite } = useAuth();
  const [saved, setSaved] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setSaved(null); setError('');
    fetch('/api/admission-documents?' + new URLSearchParams({ studentId, preparation: '1' }), { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Chargement impossible.');
        if (!controller.signal.aborted) setSaved(result.translation);
      }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [studentId, revision]);
  const current = saved && translationStatus(saved);
  async function choose(status) {
    if (!canWrite || busy || status === current) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/admission-documents', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-translation', studentId, input: translationInput(status), expected: saved }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Enregistrement non confirmé.');
      setSaved(result.translation); onUpdated?.();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const tone = current === 'Fait' ? 'bg-emerald-600 text-white' : saved?.progress ? 'bg-amber-500 text-white' : 'bg-[#E8F4FB] text-[#173B65]';
  return <div className="relative flex items-start gap-3 before:absolute before:bottom-[-12px] before:left-[15px] before:top-4 before:w-0.5 before:bg-[#80C4EA]">
    <span aria-hidden="true" className={`relative flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${tone}`}>{number}</span>
    <div className="min-w-0 flex-1 rounded-xl border border-border p-3">
      <h3 className="text-sm font-semibold text-text-strong">Traduction</h3>
      {!saved && !error && <p role="status" className="mt-2 text-sm text-text-muted">Chargement du suivi…</p>}
      {saved && (canWrite ? <div role="group" aria-label="Statut de la traduction" className="mt-2 flex flex-wrap gap-2">
        {TRANSLATION_STATUSES.map(status => <button key={status} type="button" data-write="" aria-pressed={status === current} disabled={busy} onClick={() => choose(status)}
          className={`min-h-11 rounded-lg border px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60 ${status === current ? 'border-navy bg-navy text-white' : 'border-border text-text-strong hover:bg-canvas'}`}>{status}</button>)}
      </div> : <p className="mt-2 text-sm text-text-strong">{current}</p>)}
      {busy && <p role="status" className="mt-2 text-sm text-text-muted">Enregistrement…</p>}
      {error && <div className="mt-2 text-sm text-red-700"><p role="alert">{error}</p><button type="button" disabled={busy} className="min-h-11 rounded underline" onClick={() => setRevision(value => value + 1)}>Actualiser</button></div>}
    </div>
  </div>;
}
