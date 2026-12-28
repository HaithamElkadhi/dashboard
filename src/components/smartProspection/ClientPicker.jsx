import { useEffect, useMemo, useRef, useState } from 'react';
import { choiceGroups, spreadEvenly, bookedReason } from '../../lib/smartProspection.js';

const leadName = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
const selectClass = 'min-h-9 rounded-md border border-border bg-surface px-2 py-1 text-sm focus:border-brand focus:outline-none';
const dayFr = value => value ? new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: 'Africa/Tunis' }) : '';

/** Sends the chosen leads to the campaign in requests of at most 200 leads. */
export async function sendGroups(api, campaignId, groups) {
  const items = groups.flatMap(group => group.leadIds.map(id => [group.agentId, id]));
  let attached = 0, assigned = 0;
  for (let index = 0; index < items.length; index += 200) {
    const parts = new Map();
    for (const [agentId, id] of items.slice(index, index + 200)) {
      if (!parts.has(agentId)) parts.set(agentId, []);
      parts.get(agentId).push(id);
    }
    const result = await api({ action: 'attach', id: campaignId, groups: [...parts].map(([agentId, leadIds]) => ({ agentId, leadIds })) });
    attached += result.attached; assigned += result.assigned;
  }
  return { attached, assigned };
}

// Status tabs; each tab lists its prospects: tick who joins the campaign and pick who calls them.
export default function ClientPicker({ buckets, agents, current = new Map(), booked = new Map(), showSource = false, onChange }) {
  const [choice, setChoice] = useState(() => new Map());
  const [tab, setTab] = useState(buckets[0]?.key || ''), [query, setQuery] = useState('');
  const groups = useMemo(() => choiceGroups(choice), [choice]);
  const report = useRef(onChange); report.current = onChange;
  useEffect(() => { report.current(groups); }, [groups]);
  useEffect(() => { if (!buckets.some(bucket => bucket.key === tab)) setTab(buckets[0]?.key || ''); }, [buckets, tab]);

  const agentIds = agents.map(agent => agent.id);
  // Who has how many (already held + chosen here), to keep the split even.
  const load = () => { const counts = new Map(agentIds.map(id => [id, current.get(id) || 0])); for (const agentId of choice.values()) if (counts.has(agentId)) counts.set(agentId, counts.get(agentId) + 1); return counts; };
  const pick = ids => setChoice(previous => { const next = new Map(previous); for (const [id, agentId] of spreadEvenly(ids.filter(id => !next.has(id)), agentIds, load())) next.set(id, agentId); return next; });
  const drop = ids => setChoice(previous => { const next = new Map(previous); for (const id of ids) next.delete(id); return next; });
  const assign = (id, agentId) => setChoice(previous => new Map(previous).set(id, agentId));
  const resplit = ids => setChoice(previous => { const next = new Map(previous); for (const id of ids) next.delete(id);
    const counts = new Map(agentIds.map(agentId => [agentId, current.get(agentId) || 0])); for (const agentId of next.values()) if (counts.has(agentId)) counts.set(agentId, counts.get(agentId) + 1);
    for (const [id, agentId] of spreadEvenly(ids, agentIds, counts)) next.set(id, agentId); return next; });

  const total = buckets.reduce((sum, bucket) => sum + bucket.leads.length, 0);
  if (!total) return <p className="text-sm text-text-muted">Aucun client ouvert à ajouter pour cette source.</p>;
  const bucket = buckets.find(item => item.key === tab) || buckets[0];
  const words = query.trim().toLowerCase();
  const shown = bucket.leads.filter(lead => !words || [leadName(lead), lead.phone, lead.city].join(' ').toLowerCase().includes(words));
  const shownIds = shown.map(lead => lead.id), chosenHere = shownIds.filter(id => choice.has(id));
  const allShown = shownIds.length > 0 && chosenHere.length === shownIds.length;
  const countOf = agentId => groups.find(group => group.agentId === agentId)?.leadIds.length || 0;

  return <div className="space-y-3">
    <div role="tablist" aria-label="Statuts" className="flex flex-wrap gap-2">
      {buckets.map(item => { const on = item.key === bucket.key, picked = item.leads.filter(lead => choice.has(lead.id)).length;
        return <button key={item.key} type="button" role="tab" aria-selected={on} onClick={() => { setTab(item.key); setQuery(''); }}
          className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm ${on ? 'border-brand bg-brand text-white' : 'border-border bg-surface text-text-strong hover:bg-canvas'}`}>
          {item.label}<span className={`rounded-full px-2 text-xs font-semibold ${on ? 'bg-white/20' : 'bg-canvas text-text-muted'}`}>{picked ? `${picked}/` : ''}{item.leads.length}</span>
        </button>; })}
    </div>

    <div className="rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-canvas px-3 py-2">
        <label className="flex items-center gap-2 text-sm font-medium text-text-strong">
          <input type="checkbox" checked={allShown} onChange={() => (allShown ? drop(shownIds) : pick(shownIds))} />
          Tout cocher ({shownIds.length})
        </label>
        {agents.length > 1 && chosenHere.length > 0 && <button type="button" className="text-sm font-medium text-brand hover:underline" onClick={() => resplit(chosenHere)}>Répartir équitablement</button>}
        {bucket.leads.length > 8 && <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Rechercher nom, téléphone, ville" aria-label="Rechercher un prospect" className={`${selectClass} ml-auto w-56`} />}
      </div>
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {shown.map(lead => { const on = choice.has(lead.id), last = lead.history?.[0];
          return <li key={lead.id} className={`flex flex-wrap items-center gap-3 px-3 py-2 ${on ? 'bg-brand/5' : ''}`}>
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input type="checkbox" checked={on} onChange={() => (on ? drop([lead.id]) : pick([lead.id]))} />
              <span className="min-w-0">
                <span className="flex items-center gap-2"><span className="truncate text-sm font-medium text-text-strong">{leadName(lead)}</span>
                  {booked.has(lead.id) && <span title="Ce client ne sera pas dans la file d’appels : il a déjà un booking." className="flex-none rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{bookedReason(booked.get(lead.id))}</span>}</span>
                <span className="block truncate text-xs text-text-muted">{[showSource && lead.source, lead.phone, lead.city, last && `dernier appel ${dayFr(last.at)} : ${last.label || [last.reachable, last.detail].filter(Boolean).join(' – ')}`, lead.assignedTo && `→ ${lead.assignedTo}`].filter(Boolean).join(' · ')}</span>
              </span>
            </label>
            {on && (agents.length
              ? <select aria-label={`Qui appelle ${leadName(lead)}`} className={selectClass} value={choice.get(lead.id) ?? ''} onChange={event => assign(lead.id, event.target.value || null)}>
                {agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                <option value="">En attente</option>
              </select>
              : <span className="text-xs text-text-muted">En attente</span>)}
          </li>; })}
        {!shown.length && <li className="px-3 py-4 text-sm text-text-muted">Aucun prospect ne correspond.</li>}
      </ul>
    </div>

    <p className="text-sm text-text-muted">
      <strong className="text-text-strong">{choice.size} client(s) choisis</strong>
      {agents.map(agent => <span key={agent.id} className="ml-4"><strong className="text-text-strong">{agent.name}</strong> : {current.get(agent.id) ? `${current.get(agent.id)} + ` : ''}{countOf(agent.id)}</span>)}
      {countOf(null) > 0 && <span className="ml-4"><strong className="text-text-strong">En attente</strong> : {countOf(null)}</span>}
    </p>
  </div>;
}
