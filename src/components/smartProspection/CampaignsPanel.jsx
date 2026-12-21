import { useEffect, useMemo, useState } from 'react';
import Modal from '../Modal.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';
import { CAMPAIGN_STATUSES, campaignError, buildQueue, dayStats, tunisDay, tunisNow } from '../../lib/smartProspection.js';

export async function smartProspectionApi(body) {
  const response = await fetch('/api/smart-prospection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Impossible d’enregistrer.');
  return result;
}

const statusClass = status => status === 'Active' ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
  : status === 'En pause' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-border bg-canvas text-text-muted';
const emptyForm = source => ({ name: '', source: source || '', agents: [], goalCalls: 40, goalInterested: 5, start: new Date().toLocaleDateString('sv-SE'), end: '', status: 'Active', mode: 'auto', includeRecalls: true });

function CampaignForm({ initial, campaigns, sources, users, onClose, onSaved }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const set = key => event => setForm(previous => ({ ...previous, [key]: event.target.value }));
  const toggleAgent = user => setForm(previous => ({ ...previous, agents: previous.agents.some(agent => agent.id === user.id)
    ? previous.agents.filter(agent => agent.id !== user.id) : [...previous.agents, { id: user.id, name: user.displayName }] }));
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const campaign = { ...form, goalCalls: Number(form.goalCalls), goalInterested: Number(form.goalInterested || 0) };
    const invalid = campaignError({ ...campaign, id: initial.id }, { campaigns });
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError('');
    try {
      const result = await smartProspectionApi(initial.id ? { action: 'update', id: initial.id, campaign } : { action: 'create', campaign });
      onSaved(result);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={initial.id ? 'Modifier la campagne' : 'Nouvelle campagne'} size="lg" onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Nom *"><input className={inputClass} value={form.name} onChange={set('name')} placeholder="FB01 – Janvier" /></Field>
        <Field label="Source *"><select className={inputClass} value={form.source} onChange={set('source')}>
          <option value="">Choisir…</option>
          {sources.map(([id, count]) => <option key={id} value={id}>{id} ({count} leads)</option>)}
        </select></Field>
        <Field label="Objectif d’appels / jour / agent *"><input className={inputClass} type="number" min="1" value={form.goalCalls} onChange={set('goalCalls')} /></Field>
        <Field label="Objectif d’intéressés / jour / agent"><input className={inputClass} type="number" min="0" value={form.goalInterested} onChange={set('goalInterested')} /></Field>
        <Field label="Début"><input className={inputClass} type="date" value={form.start} onChange={set('start')} /></Field>
        <Field label="Fin"><input className={inputClass} type="date" value={form.end} onChange={set('end')} /></Field>
        <Field label="Statut"><select className={inputClass} value={form.status} onChange={set('status')}>
          {CAMPAIGN_STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
        </select></Field>
        <Field label="Répartition"><select className={inputClass} value={form.mode} onChange={set('mode')}>
          <option value="auto">Automatique (leads répartis entre les agents)</option>
          <option value="manual">Manuelle (j’assigne les clients moi-même)</option>
        </select></Field>
        <label className="flex items-center gap-2 self-end pb-2.5 text-sm"><input type="checkbox" checked={form.includeRecalls} onChange={event => setForm(previous => ({ ...previous, includeRecalls: event.target.checked }))} />Inclure les rappels dans la file</label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-text-strong">Agents *</legend>
        {!users.length && <p className="text-sm text-text-muted">Chargement des utilisateurs…</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {users.map(user => <label key={user.id} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <input type="checkbox" checked={form.agents.some(agent => agent.id === user.id)} onChange={() => toggleAgent(user)} />{user.displayName}
          </label>)}
        </div>
      </fieldset>
      <p className="text-xs text-text-muted">{form.mode === 'manual'
        ? 'Répartition manuelle : rien n’est réparti automatiquement. Assignez les clients depuis la liste du CRM (cases à cocher, filtre sur la source). Un agent retiré voit ses leads désassignés.'
        : 'Quand la campagne est active, les leads ouverts de la source sont répartis équitablement entre les agents. Un agent retiré voit ses leads ouverts confiés aux autres.'}</p>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button><button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
    </form>
  </Modal>;
}

function ReassignModal({ campaign, agent, onClose, onDone }) {
  const [onlyNew, setOnlyNew] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    setBusy(true); setError('');
    try { onDone(await smartProspectionApi({ action: 'reassign', id: campaign.id, fromAgentId: agent.id, onlyNew })); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={`Réattribuer les leads de ${agent.name}`} onClose={() => { if (!busy) onClose(); }}>
    <div className="space-y-4">
      <p className="text-sm">Les leads ouverts de {agent.name} dans « {campaign.name} » seront répartis entre les autres agents de la campagne.</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyNew} onChange={event => setOnlyNew(event.target.checked)} />Seulement les leads jamais appelés</label>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button><button type="button" className={primaryClass} disabled={busy} onClick={confirm}>{busy ? 'Réattribution…' : 'Réattribuer'}</button></div>
    </div>
  </Modal>;
}

export default function CampaignsPanel({ campaigns, leads, sources, booked, bookedTodayByAgent, onChanged }) {
  const [users, setUsers] = useState([]), [editing, setEditing] = useState(null), [reassigning, setReassigning] = useState(null);
  const [notice, setNotice] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/facebook-ads?users').then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de charger les utilisateurs.');
      setUsers(result.users);
    }).catch(err => setError(err.message));
  }, []);
  const calls = useMemo(() => leads.flatMap(lead => lead.history || []), [leads]);
  const today = tunisDay(new Date().toISOString());
  // Per agent of each active campaign: today's counters and what is left in their queue.
  const progressMap = useMemo(() => {
    const result = new Map(), now = tunisNow(), nowMs = Date.now();
    for (const campaign of campaigns.filter(item => item.status === 'Active')) {
      const sourceLeads = leads.filter(lead => lead.source === campaign.source);
      const agentNames = new Set(campaign.agents.map(agent => agent.name));
      for (const agent of campaign.agents) {
        const stats = dayStats(calls, { agentId: agent.id, day: today, bookedToday: bookedTodayByAgent.get(agent.id) || 0 });
        result.set(`${campaign.id}|${agent.id}`, { ...stats, remaining: buildQueue(sourceLeads, { agent, now, nowMs, booked, agentNames, includeRecalls: campaign.includeRecalls }).length });
      }
    }
    return result;
  }, [campaigns, leads, calls, today, bookedTodayByAgent, booked]);
  const progress = (campaign, agent) => progressMap.get(`${campaign.id}|${agent.id}`);
  const saved = message => { setNotice(message); setEditing(null); setReassigning(null); onChanged(); };

  return <section id="sp-campaigns" className="space-y-4 rounded-xl border border-border bg-surface p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-lg font-semibold text-text-strong">Campagnes Smart Prospection</h2>
        <p className="text-sm text-text-muted">Une source, des agents et un objectif par jour. Les leads sont répartis entre les agents.</p></div>
      <button type="button" className={primaryClass} onClick={() => { setNotice(''); setEditing(emptyForm(sources[0]?.[0])); }}>Nouvelle campagne</button>
    </div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <ErrorMessage>{error}</ErrorMessage>
    {!campaigns.length && <p className="text-sm text-text-muted">Aucune campagne pour l’instant.</p>}
    {campaigns.map(campaign => <article key={campaign.id} className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-text-strong">{campaign.name}</h3>
        <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-800">{campaign.source}</span>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass(campaign.status)}`}>{campaign.status}</span>
        {campaign.mode === 'manual' && <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">Manuelle</span>}
        {!campaign.includeRecalls && <span className="rounded-full border border-border bg-canvas px-2 py-0.5 text-xs font-semibold text-text-muted">Sans rappels</span>}
        <span className="text-xs text-text-muted">Objectif : {campaign.goalCalls} appels{campaign.goalInterested ? ` · ${campaign.goalInterested} intéressés` : ''} / jour / agent</span>
        <button type="button" className={`${buttonClass} ml-auto !min-h-8 !py-1 text-xs`} onClick={() => { setNotice(''); setEditing({ ...campaign }); }}>Modifier</button>
      </div>
      {campaign.status === 'Active' && <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs uppercase text-text-muted"><tr>{['Agent', 'Appels aujourd’hui', 'Joints', 'Intéressés', 'Bookés', 'Restants', ''].map(label => <th key={label} className="px-2 py-1.5 font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {campaign.agents.map(agent => { const p = progress(campaign, agent); return <tr key={agent.id}>
              <td className="px-2 py-2 font-medium text-text-strong">{agent.name}</td>
              <td className="px-2 py-2"><span className={p.calls >= campaign.goalCalls ? 'font-semibold text-emerald-700' : ''}>{p.calls} / {campaign.goalCalls}</span>
                <div className="mt-1 h-1.5 w-28 rounded-full bg-canvas"><div className="h-1.5 rounded-full bg-brand" style={{ width: `${campaign.goalCalls ? Math.min(100, (p.calls / campaign.goalCalls) * 100) : 0}%` }} /></div></td>
              <td className="px-2 py-2">{p.reached}</td>
              <td className="px-2 py-2">{p.interested}{campaign.goalInterested ? ` / ${campaign.goalInterested}` : ''}</td>
              <td className="px-2 py-2">{p.booked}</td>
              <td className="px-2 py-2">{p.remaining}</td>
              <td className="px-2 py-2 text-right"><button type="button" className={`${buttonClass} !min-h-8 !py-1 text-xs`} disabled={campaign.agents.length < 2} title={campaign.agents.length < 2 ? 'Ajoutez un autre agent pour réattribuer' : undefined}
                onClick={() => { setNotice(''); setReassigning({ campaign, agent }); }}>Réattribuer</button></td>
            </tr>; })}
          </tbody>
        </table>
      </div>}
    </article>)}
    {editing && <CampaignForm initial={editing} campaigns={campaigns} sources={sources} users={users} onClose={() => setEditing(null)}
      onSaved={({ campaign, assigned }) => saved(`Campagne « ${campaign.name} » enregistrée${assigned ? ` · ${assigned} lead(s) répartis` : ''}.`)} />}
    {reassigning && <ReassignModal {...reassigning} onClose={() => setReassigning(null)} onDone={({ moved }) => saved(`${moved} lead(s) réattribués.`)} />}
  </section>;
}
