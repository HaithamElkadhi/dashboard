import { useEffect, useState } from 'react';
import Modal from '../Modal.jsx';

/** Chooses who follows the admission file of a candidate, among the active users of the dashboard. */
export default function AssignCounsellorModal({ prospect, onClose, onSubmit }) {
  const [users, setUsers] = useState(null); // null = loading
  const [chosen, setChosen] = useState(prospect.counsellorId || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/facebook-ads?users', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Impossible de charger les conseillers.');
        setUsers(data.users);
      })
      .catch((err) => { if (!controller.signal.aborted) { setUsers([]); setError(err.message); } });
    return () => controller.abort();
  }, []);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true); setError('');
    try { await onSubmit(chosen); onClose(); }
    catch (err) { setError(err.message || 'Impossible d’enregistrer.'); setSaving(false); }
  };
  // Kept in the list even if the account is no longer active.
  const former = users && prospect.counsellorId && !users.some((user) => user.id === prospect.counsellorId);

  return <Modal size="sm" title="Assigner un conseiller" subtitle={prospect.fullName} onClose={onClose} footer={
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onClose} className="rounded-lg border border-border px-3.5 py-2 text-sm font-medium text-text-strong">Annuler</button>
      <button data-write="" type="submit" form="assign-counsellor-form" disabled={saving || !users || chosen === (prospect.counsellorId || '')}
        className="rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-60">{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
    </div>}>
    <form id="assign-counsellor-form" onSubmit={save} className="space-y-3">
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-text-strong">Conseiller du dossier d’admission</span>
        <select data-write="" value={chosen} disabled={!users || saving} onChange={(event) => setChosen(event.target.value)}
          className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-text-strong outline-none focus:border-border-strong">
          <option value="">{users ? 'Non assigné' : 'Chargement…'}</option>
          {former && <option value={prospect.counsellorId}>{prospect.counsellor || 'Conseiller'} (inactif)</option>}
          {(users || []).map((user) => <option key={user.id} value={user.id}>{user.displayName}{user.commercial ? ' (Commercial)' : ''}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  </Modal>;
}
