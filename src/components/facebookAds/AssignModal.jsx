import { useEffect, useState } from 'react';
import Modal from '../Modal.jsx';
import { CheckIcon, SearchIcon } from '../icons.jsx';
import { ErrorMessage, buttonClass, inputClass } from '../prospection/controls.jsx';

/** Gives a lead to one person. `counts`: user id → leads already given; `task`: the running task the lead is in, if any. */
export default function AssignModal({ lead, name, task, counts, currentUserId, api, onClose, onSaved }) {
  const [users, setUsers] = useState(null), [query, setQuery] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/facebook-ads?users', { signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de charger l’équipe.');
      setUsers(result.users);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);
  async function choose(user) {
    if (busy) return;
    setBusy(user?.id || 'none'); setError('');
    try { await api({ action: 'give', leadIds: [lead.id], userId: user?.id || null }); }
    catch (err) { setError(err.message); setBusy(''); return; }
    const kept = user && task?.agents.some(agent => agent.id === user.id);
    onSaved({ assignedToId: user?.id || '', assignedTo: user?.displayName || '', campaignId: kept ? lead.campaignId : '' }, user);
  }
  const shown = (users || []).filter(user => user.displayName.toLowerCase().includes(query.trim().toLowerCase()));
  const leaves = task && users?.some(user => !task.agents.some(agent => agent.id === user.id));
  return <Modal title="Assigner" subtitle={`${name} · ${lead.assignedTo ? `actuellement à ${lead.assignedTo}` : 'à personne pour l’instant'}`} size="sm" onClose={onClose}>
    <div className="space-y-3">
      {users?.length > 8 && <div className="relative"><SearchIcon size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
        <input className={`${inputClass} !pl-9`} aria-label="Chercher une personne" placeholder="Chercher une personne" value={query} onChange={event => setQuery(event.target.value)} /></div>}
      {!users && !error && <p className="text-sm text-text-muted">Chargement de l’équipe…</p>}
      <ul className="max-h-80 space-y-1.5 overflow-y-auto scroll-thin">{shown.map(user => {
        const current = user.id === lead.assignedToId;
        return <li key={user.id}><button type="button" disabled={!!busy || current} aria-current={current || undefined} onClick={() => choose(user)}
          className={`flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 text-left text-sm transition ${current ? 'border-brand bg-brand/5' : 'border-border enabled:hover:border-brand disabled:opacity-50'}`}>
          <span className="min-w-0 flex-1 truncate font-medium text-text-strong">{user.displayName}{user.id === currentUserId && ' (moi)'}</span>
          <span className="shrink-0 text-xs text-text-muted">{busy === user.id ? 'Enregistrement…' : `${counts.get(user.id) || 0} lead${counts.get(user.id) > 1 ? 's' : ''}`}</span>
          {current && <CheckIcon size={16} className="shrink-0 text-brand" aria-label="Choix actuel" />}</button></li>;
      })}</ul>
      {leaves && <p className="text-xs text-text-muted">Ce lead est dans la task « {task.name} ». Il en sortira si vous choisissez quelqu’un qui n’en fait pas partie.</p>}
      <ErrorMessage>{error}</ErrorMessage>
      {lead.assignedToId && <button type="button" className={`${buttonClass} w-full`} disabled={!!busy} onClick={() => choose(null)}>{busy === 'none' ? 'Enregistrement…' : 'Ne plus assigner'}</button>}
    </div>
  </Modal>;
}
