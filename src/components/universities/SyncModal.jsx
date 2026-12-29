import { useEffect, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import { universitiesApi } from './universitiesApi.js';
import { primary, secondary } from './styles.js';

const s = count => (count > 1 ? 's' : '');
const plural = (count, word) => `${count} ${word}${s(count)}`;
const title = item => `${item.name}${item.call ? ` · ${item.call}` : ''}`;

/** Compares with the source site, shows the differences, then writes them in Airtable once confirmed. */
export default function SyncModal({ onClose, onDone }) {
  const [plan, setPlan] = useState(null);
  const [report, setReport] = useState(null);
  const [remove, setRemove] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  async function compare() {
    setPlan(null); setError('');
    try { const result = await universitiesApi({ action: 'compare' }); if (alive.current) setPlan(result); }
    catch (err) { if (alive.current) setError(err.message); }
  }
  useEffect(() => { alive.current = true; compare(); return () => { alive.current = false; }; }, []);
  async function save() {
    setSaving(true); setError('');
    try { const result = await universitiesApi({ action: 'sync', version: plan.version, remove }); onDone(); if (alive.current) setReport(result); }
    catch (err) { onDone(); if (alive.current) { setPlan(null); setError(err.message); } }
    finally { if (alive.current) setSaving(false); }
  }
  const differences = plan ? plan.added.length + plan.changed.length + plan.removed.length : 0;

  return <Modal title="Synchroniser avec la source" subtitle="hussainsilat.com → Airtable" size="lg" onClose={() => { if (!saving) onClose(); }}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      <button type="button" className={secondary} disabled={saving} onClick={onClose}>{report ? 'Fermer' : 'Annuler'}</button>
      {error && <button type="button" className={primary} onClick={compare}>Relancer</button>}
      {plan && !report && <button type="button" className={primary} disabled={saving} onClick={save}>{saving ? 'Synchronisation…' : 'Enregistrer dans Airtable'}</button>}
    </div>}>
    <div className="space-y-4 text-sm" aria-live="polite">
      {!plan && !report && !error && <p role="status" className="text-text-muted">Lecture de la source et comparaison…</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-[#B83232]">{error}</p>}
      {report && <div role="status" className="space-y-1 rounded-lg bg-emerald-50 p-4 text-emerald-900"><p className="font-semibold">Synchronisation terminée.</p>
        <p>{[`${report.changed} modifié${s(report.changed)}`, `${report.added} ajouté${s(report.added)}`, `${report.unchanged} sans changement`, report.removed > 0 && `${report.removed} supprimé${s(report.removed)}`, report.universities > 0 && `${report.universities} université${s(report.universities)} créée${s(report.universities)}`].filter(Boolean).join(' · ')}</p>
        {report.kept > 0 && <p>{plural(report.kept, 'appel')} absent{report.kept > 1 ? 's' : ''} de la source, gardé{report.kept > 1 ? 's' : ''} dans Airtable.</p>}</div>}
      {plan && !report && <>
        <p className="font-semibold text-text-strong">{plural(plan.read, 'appel')} lu{plan.read > 1 ? 's' : ''} : {plan.changed.length} modifié{plan.changed.length > 1 ? 's' : ''}, {plan.added.length} nouveau{plan.added.length > 1 ? 'x' : ''}, {plan.removed.length} retiré{plan.removed.length > 1 ? 's' : ''}.</p>
        {!differences && <p className="text-text-muted">Rien n’a changé. Enregistrer mettra seulement la date de vérification à jour.</p>}
        {plan.added.length > 0 && <section><h3 className="mb-1 font-semibold text-[#217A50]">Nouveaux</h3><ul className="space-y-1">{plan.added.map((item, index) => <li key={index}>{title(item)}</li>)}</ul></section>}
        {plan.changed.length > 0 && <section><h3 className="mb-1 font-semibold text-[#966000]">Modifiés</h3><ul className="divide-y divide-border rounded-xl border border-border">{plan.changed.map(item => <li key={item.id} className="px-3 py-2"><p className="font-medium text-text-strong">{title(item)}</p>
          {item.changes.map(change => <p key={change.label} className="break-words text-text-muted">{change.label} : {change.from} <span aria-label="devient">→</span> <span className="font-medium text-text-strong">{change.to}</span></p>)}</li>)}</ul></section>}
        {plan.removed.length > 0 && <section className="space-y-2"><h3 className="font-semibold text-[#B83232]">Retirés de la source</h3><ul className="space-y-1">{plan.removed.map(item => <li key={item.id}>{title(item)}</li>)}</ul>
          <label className="flex min-h-[44px] items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#06284A]" checked={remove} disabled={saving} onChange={event => setRemove(event.target.checked)} />Les supprimer aussi d’Airtable (définitif)</label></section>}
        <p className="text-text-muted">Les formations et vos corrections dans Airtable ne sont pas touchées, sauf si la source change le même champ.</p>
      </>}
    </div>
  </Modal>;
}
