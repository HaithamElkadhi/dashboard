import { useEffect, useMemo, useRef, useState } from 'react';
import { allocate, evenSplit } from '../../lib/smartProspection.js';

const leadName = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
const numberClass = 'w-16 rounded-md border border-border bg-surface px-2 py-1 text-right text-sm focus:border-brand focus:outline-none';

/** Leads chosen in each sub-list, then shared: first N to each agent, the rest waits. */
export function pickedGroups(buckets, state, agents) {
  const byAgent = new Map([...agents.map(agent => [agent.id, []]), [null, []]]);
  for (const bucket of buckets) {
    const row = state[bucket.key];
    if (!row?.on) continue;
    const ids = bucket.leads.filter(lead => !row.excluded.has(lead.id)).map(lead => lead.id);
    for (const [id, agentId] of allocate(ids, agents.map(agent => [agent.id, row.counts[agent.id] || 0]))) byAgent.get(agentId).push(id);
  }
  return [...byAgent].filter(([, leadIds]) => leadIds.length).map(([agentId, leadIds]) => ({ agentId, leadIds }));
}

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

// Sub-lists by status: tick the ones that join the campaign, then say how many go to each agent.
export default function ClientPicker({ buckets, agents, current = new Map(), onChange }) {
  const [state, setState] = useState({});
  const [open, setOpen] = useState(null);
  const row = key => state[key] || { on: false, excluded: new Set(), counts: {} };
  const chosen = bucket => bucket.leads.filter(lead => !row(bucket.key).excluded.has(lead.id)).length;
  const update = (key, change) => setState(previous => ({ ...previous, [key]: { ...row(key), ...change(row(key)) } }));
  const groups = useMemo(() => pickedGroups(buckets, state, agents), [buckets, state, agents]);
  const report = useRef(onChange); report.current = onChange;
  useEffect(() => { report.current(groups); }, [groups]);

  const total = buckets.reduce((sum, bucket) => sum + bucket.leads.length, 0);
  const allOn = buckets.length > 0 && buckets.every(bucket => row(bucket.key).on);
  const setCount = (bucket, agentId, value) => update(bucket.key, current => {
    const others = agents.filter(agent => agent.id !== agentId).reduce((sum, agent) => sum + (current.counts[agent.id] || 0), 0);
    const n = Math.max(0, Math.min(chosen(bucket) - others, Math.floor(Number(value) || 0)));
    return { counts: { ...current.counts, [agentId]: n } };
  });
  const even = bucket => update(bucket.key, () => ({ on: true, counts: evenSplit(chosen(bucket), agents.map(agent => agent.id)) }));
  const shareAll = () => setState(previous => Object.fromEntries(buckets.map(bucket => {
    const current = previous[bucket.key] || { excluded: new Set() };
    const count = bucket.leads.filter(lead => !current.excluded.has(lead.id)).length;
    return [bucket.key, { ...current, on: true, counts: evenSplit(count, agents.map(agent => agent.id)) }];
  })));
  const waiting = groups.find(group => group.agentId === null)?.leadIds.length || 0;

  if (!total) return <p className="text-sm text-text-muted">Aucun client ouvert à ajouter pour cette source.</p>;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm font-medium text-text-strong">
        <input type="checkbox" checked={allOn} onChange={() => setState(previous => Object.fromEntries(buckets.map(bucket => [bucket.key, { ...(previous[bucket.key] || { excluded: new Set(), counts: {} }), on: !allOn }])))} />
        Tout sélectionner ({total} clients)
      </label>
      {agents.length > 0 && <button type="button" className="text-sm font-medium text-brand hover:underline" onClick={shareAll}>Tout répartir équitablement</button>}
    </div>
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-canvas text-xs uppercase text-text-muted"><tr>
          <th className="px-3 py-2 text-left">Sous-liste</th><th className="px-2 py-2 text-right">Clients</th>
          {agents.map(agent => <th key={agent.id} className="px-2 py-2 text-right">{agent.name}</th>)}
          <th className="px-2 py-2 text-right">En attente</th><th />
        </tr></thead>
        <tbody>{buckets.map(bucket => { const r = row(bucket.key), n = chosen(bucket);
          const given = agents.reduce((sum, agent) => sum + (r.counts[agent.id] || 0), 0);
          return [<tr key={bucket.key} className={`border-t border-border ${r.on ? '' : 'text-text-muted'}`}>
            <td className="px-3 py-2"><label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={r.on} onChange={() => update(bucket.key, current => ({ on: !current.on }))} />{bucket.label}</label></td>
            <td className="px-2 py-2 text-right">{n < bucket.leads.length ? `${n}/${bucket.leads.length}` : n}</td>
            {agents.map(agent => <td key={agent.id} className="px-2 py-2 text-right">
              <input type="number" min="0" aria-label={`${bucket.label} pour ${agent.name}`} className={numberClass} disabled={!r.on} value={r.counts[agent.id] || 0} onChange={event => setCount(bucket, agent.id, event.target.value)} />
            </td>)}
            <td className="px-2 py-2 text-right">{r.on ? n - given : '—'}</td>
            <td className="whitespace-nowrap px-2 py-2 text-right">
              {agents.length > 0 && <button type="button" className="mr-3 text-xs font-medium text-brand hover:underline" onClick={() => even(bucket)}>Égal</button>}
              <button type="button" aria-expanded={open === bucket.key} className="text-xs font-medium text-brand hover:underline" onClick={() => setOpen(open === bucket.key ? null : bucket.key)}>{open === bucket.key ? 'Masquer' : 'Voir'}</button>
            </td>
          </tr>,
          open === bucket.key && <tr key={`${bucket.key}-list`} className="border-t border-border bg-canvas/50"><td colSpan={agents.length + 4} className="px-3 py-2">
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {bucket.leads.map(lead => <label key={lead.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!r.excluded.has(lead.id)} onChange={() => update(bucket.key, current => {
                  const excluded = new Set(current.excluded);
                  if (excluded.has(lead.id)) excluded.delete(lead.id); else excluded.add(lead.id);
                  return { excluded, counts: {} };
                })} />
                <span className="font-medium text-text-strong">{leadName(lead)}</span>
                <span className="text-xs text-text-muted">{[lead.phone, lead.city, lead.assignedTo && `→ ${lead.assignedTo}`].filter(Boolean).join(' · ')}</span>
              </label>)}
            </div>
            <p className="mt-1 text-xs text-text-muted">Décocher un client remet les nombres de cette sous-liste à zéro.</p>
          </td></tr>];
        })}</tbody>
      </table>
    </div>
    <p className="text-sm text-text-muted">
      {agents.map(agent => { const added = groups.find(group => group.agentId === agent.id)?.leadIds.length || 0;
        return <span key={agent.id} className="mr-4"><strong className="text-text-strong">{agent.name}</strong> : {current.has(agent.id) ? `${current.get(agent.id)} + ` : ''}{added}</span>; })}
      <span><strong className="text-text-strong">En attente</strong> : {waiting}</span>
    </p>
    <p className="text-xs text-text-muted">Les premiers clients de chaque sous-liste (les plus récents) vont aux agents ; les autres entrent dans la campagne en attente et pourront être attribués plus tard.</p>
  </div>;
}
