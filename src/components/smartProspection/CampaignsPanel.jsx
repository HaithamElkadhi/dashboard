import { useEffect, useMemo, useState } from 'react';
import Modal from '../Modal.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';
import { STATUSES } from '../../lib/facebookAds.js';
import { CAMPAIGN_STATUSES, campaignError, buildQueue, dayStats, isOpenLead, tunisDay, tunisNow } from '../../lib/smartProspection.js';

export async function smartProspectionApi(body) {
  const response = await fetch('/api/smart-prospection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Impossible d’enregistrer.');
  return result;
}

const statusClass = status => status === 'Active' ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
  : status === 'En pause' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-border bg-canvas text-text-muted';
const dangerClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-red-700 bg-red-700 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50';
const smallButton = `${buttonClass} !min-h-9 !py-1.5 text-sm`;
const emptyForm = source => ({ name: '', source: source || '', agents: [], goalCalls: 40, goalInterested: 5, start: new Date().toLocaleDateString('sv-SE'), end: '', status: 'Active', mode: 'auto', includeRecalls: true });
const leadName = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
const frDate = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR', { dateStyle: 'medium' }) : '';

function Block({ title, children }) {
  return <fieldset className="space-y-3 rounded-xl border border-border p-4">
    <legend className="px-1 text-sm font-semibold text-text-strong">{title}</legend>
    {children}
  </fieldset>;
}
const Help = ({ children }) => <p className="text-xs text-text-muted">{children}</p>;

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
      onSaved(await smartProspectionApi(initial.id ? { action: 'update', id: initial.id, campaign } : { action: 'create', campaign }));
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={initial.id ? 'Modifier la campagne' : 'Nouvelle campagne'} size="lg" onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className="space-y-4" noValidate>
      <Block title="1. Quoi">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nom *"><input className={inputClass} value={form.name} onChange={set('name')} placeholder="FB01 – Janvier" /></Field>
          <Field label="Source des clients *"><select className={inputClass} value={form.source} onChange={set('source')}>
            <option value="">Choisir…</option>
            {sources.map(([id, count]) => <option key={id} value={id}>{id} ({count} leads)</option>)}
          </select></Field>
          <Field label="Début"><input className={inputClass} type="date" value={form.start} onChange={set('start')} /></Field>
          <Field label="Fin (facultatif)"><input className={inputClass} type="date" value={form.end} onChange={set('end')} /></Field>
        </div>
        <Help>La campagne ne fonctionne qu’entre ces dates. Une seule campagne active à la fois par source.</Help>
      </Block>
      <Block title="2. Qui">
        {!users.length && <p className="text-sm text-text-muted">Chargement des utilisateurs…</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {users.map(user => { const on = form.agents.some(agent => agent.id === user.id); return <label key={user.id}
            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? 'border-brand bg-brand/5 font-medium text-brand' : 'border-border'}`}>
            <input type="checkbox" checked={on} onChange={() => toggleAgent(user)} />{user.displayName}
          </label>; })}
        </div>
        <Help>Les agents cochés voient l’onglet « Ma prospection » avec leurs clients à appeler.</Help>
      </Block>
      <Block title="3. Comment">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Appels par agent et par jour *"><input className={inputClass} type="number" min="1" value={form.goalCalls} onChange={set('goalCalls')} /></Field>
          <Field label="Intéressés par agent et par jour"><input className={inputClass} type="number" min="0" value={form.goalInterested} onChange={set('goalInterested')} /></Field>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Répartition">
          {[['auto', 'Répartition automatique', 'Les clients de la source sont partagés équitablement entre les agents, et les nouveaux imports aussi.'],
            ['manual', 'Je choisis moi-même', 'Rien n’est réparti tout seul : vous assignez les clients avec « Assigner des clients ».']].map(([value, title, help]) =>
            <label key={value} className={`cursor-pointer rounded-lg border p-3 text-sm ${form.mode === value ? 'border-brand bg-brand/5' : 'border-border'}`}>
              <span className="flex items-center gap-2 font-medium text-text-strong"><input type="radio" name="mode" checked={form.mode === value} onChange={() => setForm(previous => ({ ...previous, mode: value }))} />{title}</span>
              <span className="mt-1 block text-xs text-text-muted">{help}</span>
            </label>)}
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={form.includeRecalls} onChange={event => setForm(previous => ({ ...previous, includeRecalls: event.target.checked }))} />
          <span><span className="font-medium text-text-strong">Inclure les rappels dans la file</span><span className="block text-xs text-text-muted">Décoché : les clients avec un rappel prévu restent seulement dans la to-do Rappel.</span></span></label>
        <Field label="Statut"><select className={`${inputClass} sm:w-48`} value={form.status} onChange={set('status')}>
          {CAMPAIGN_STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
        </select></Field>
      </Block>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button><button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
    </form>
  </Modal>;
}

// Pick clients of the campaign's source and give them to an agent (or spread them, or unassign).
function AssignModal({ campaign, leads, counts, onClose, onDone }) {
  const [onlyFree, setOnlyFree] = useState(true), [onlyNew, setOnlyNew] = useState(false), [status, setStatus] = useState('all'), [query, setQuery] = useState('');
  const [picked, setPicked] = useState(() => new Set()), [agentId, setAgentId] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const agentIds = useMemo(() => new Set(campaign.agents.map(agent => agent.id)), [campaign.agents]);
  const pool = useMemo(() => leads.filter(lead => lead.source === campaign.source && isOpenLead(lead)), [leads, campaign.source]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pool.filter(lead => (!onlyFree || !(lead.campaignId === campaign.id && agentIds.has(lead.assignedToId)))
      && (!onlyNew || !lead.history?.length)
      && (status === 'all' || (status === 'none' ? !lead.status : lead.status === status))
      && (!q || `${lead.phone} ${lead.firstName} ${lead.lastName} ${lead.city}`.toLowerCase().includes(q)));
  }, [pool, onlyFree, onlyNew, status, query, campaign.id, agentIds]);
  const allPicked = visible.length > 0 && visible.every(lead => picked.has(lead.id));
  const toggle = id => setPicked(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  async function run(target) {
    if (busy || !picked.size) return;
    setBusy(true); setError('');
    try {
      const { assigned } = await smartProspectionApi({ action: 'assign', leadIds: [...picked], agentId: target });
      const agent = campaign.agents.find(item => item.id === target);
      onDone(target === '*' ? `${assigned} client(s) répartis équitablement.` : agent ? `${assigned} client(s) assigné(s) à ${agent.name}.` : `${assigned} client(s) désassigné(s).`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  const chip = (on, text, onClick) => <button type="button" aria-pressed={on} onClick={onClick}
    className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? 'border-brand bg-brand text-white' : 'border-border bg-surface text-text-strong hover:bg-canvas'}`}>{text}</button>;
  return <Modal title={`Assigner des clients · ${campaign.name}`} subtitle={`Source ${campaign.source} · ${pool.length} clients ouverts`} size="lg" onClose={() => { if (!busy) onClose(); }}>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {chip(onlyFree, 'Non assignés', () => setOnlyFree(value => !value))}
        {chip(onlyNew, 'Jamais appelés', () => setOnlyNew(value => !value))}
        <select aria-label="Statut" value={status} onChange={event => setStatus(event.target.value)} className={`${inputClass} !w-40 !py-1.5`}>
          <option value="all">Tous statuts</option>{STATUSES.map(item => <option key={item} value={item}>{item}</option>)}<option value="none">Sans statut</option>
        </select>
        <input aria-label="Rechercher" placeholder="Rechercher…" value={query} onChange={event => setQuery(event.target.value)} className={`${inputClass} !w-44 !py-1.5`} />
      </div>
      <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
        <label className="sticky top-0 flex items-center gap-2 border-b border-border bg-canvas px-3 py-2 text-xs font-semibold uppercase text-text-muted">
          <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(visible.map(lead => lead.id)))} />Tout cocher ({visible.length})
        </label>
        {!visible.length && <p className="p-4 text-center text-sm text-text-muted">Aucun client ne correspond.</p>}
        {visible.map(lead => <label key={lead.id} className={`flex cursor-pointer items-center gap-3 border-b border-border px-3 py-2 text-sm last:border-0 ${picked.has(lead.id) ? 'bg-brand/5' : ''}`}>
          <input type="checkbox" checked={picked.has(lead.id)} onChange={() => toggle(lead.id)} />
          <span className="min-w-0 flex-1"><span className="font-medium text-text-strong">{leadName(lead)}</span>
            <span className="block text-xs text-text-muted">{[lead.phone, lead.city, lead.status, lead.history?.length ? `${lead.history.length} appel(s)` : 'jamais appelé'].filter(Boolean).join(' · ')}</span></span>
          {lead.assignedTo && lead.campaignId === campaign.id && <span className="text-xs font-medium text-violet-700">→ {lead.assignedTo}</span>}
        </label>)}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-canvas p-3">
        <span className="text-sm font-semibold text-text-strong">{picked.size} coché(s)</span>
        <select aria-label="Agent" value={agentId} onChange={event => setAgentId(event.target.value)} className={`${inputClass} sm:w-52`}>
          <option value="">Choisir un agent…</option>
          {campaign.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name} — {counts.get(agent.id) || 0} clients</option>)}
        </select>
        <button type="button" className={primaryClass} disabled={!picked.size || !agentId || busy} onClick={() => run(agentId)}>Assigner</button>
        <button type="button" className={buttonClass} disabled={!picked.size || busy} onClick={() => run('*')}>Répartir équitablement</button>
        <button type="button" className={`${buttonClass} ml-auto`} disabled={!picked.size || busy} onClick={() => run(null)}>Retirer l’assignation</button>
      </div>
      <ErrorMessage>{error}</ErrorMessage>
    </div>
  </Modal>;
}

function ReassignModal({ campaign, agent, onClose, onDone }) {
  const [onlyNew, setOnlyNew] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    setBusy(true); setError('');
    try { const { moved } = await smartProspectionApi({ action: 'reassign', id: campaign.id, fromAgentId: agent.id, onlyNew }); onDone(`${moved} client(s) de ${agent.name} réattribués.`); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={`Donner les clients de ${agent.name} aux autres`} onClose={() => { if (!busy) onClose(); }}>
    <div className="space-y-4">
      <p className="text-sm">Les clients ouverts de {agent.name} dans « {campaign.name} » seront partagés entre les autres agents (utile en cas d’absence).</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyNew} onChange={event => setOnlyNew(event.target.checked)} />Seulement les clients jamais appelés</label>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button><button type="button" className={primaryClass} disabled={busy} onClick={confirm}>{busy ? 'En cours…' : 'Réattribuer'}</button></div>
    </div>
  </Modal>;
}

function DeleteModal({ campaign, clients, onClose, onDone }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    setBusy(true); setError('');
    try { const { unassigned } = await smartProspectionApi({ action: 'delete', id: campaign.id }); onDone(`Campagne « ${campaign.name} » supprimée. ${unassigned} client(s) non assignés.`); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={`Supprimer la campagne « ${campaign.name} » ?`} onClose={() => { if (!busy) onClose(); }}>
    <div className="space-y-4">
      <p className="text-sm">Ses {clients} client(s) redeviennent non assignés. L’historique des appels est conservé.</p>
      <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">Action définitive : la campagne ne pourra pas être récupérée.</p>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button><button type="button" className={dangerClass} disabled={busy} onClick={confirm}>{busy ? 'Suppression…' : 'Supprimer'}</button></div>
    </div>
  </Modal>;
}

export default function CampaignsPanel({ campaigns, leads, sources, booked, bookedTodayByAgent, onChanged }) {
  const [users, setUsers] = useState([]);
  const [editing, setEditing] = useState(null), [assigning, setAssigning] = useState(null), [reassigning, setReassigning] = useState(null), [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState(''), [error, setError] = useState(''), [toggling, setToggling] = useState(null);
  useEffect(() => {
    fetch('/api/facebook-ads?users').then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de charger les utilisateurs.');
      setUsers(result.users);
    }).catch(err => setError(err.message));
  }, []);
  const calls = useMemo(() => leads.flatMap(lead => lead.history || []), [leads]);
  const today = tunisDay(new Date().toISOString());
  // Per campaign: clients per agent, unassigned clients, today's counters and queue size per agent.
  const summary = useMemo(() => {
    const result = new Map(), now = tunisNow(), nowMs = Date.now();
    for (const campaign of campaigns) {
      const open = leads.filter(lead => lead.source === campaign.source && isOpenLead(lead));
      const agentIds = new Set(campaign.agents.map(agent => agent.id));
      const agentNames = new Set(campaign.agents.map(agent => agent.name));
      const counts = new Map(campaign.agents.map(agent => [agent.id, open.filter(lead => lead.campaignId === campaign.id && lead.assignedToId === agent.id).length]));
      const agents = campaign.agents.map(agent => ({
        ...agent, clients: counts.get(agent.id),
        ...dayStats(calls, { agentId: agent.id, day: today, bookedToday: bookedTodayByAgent.get(agent.id) || 0 }),
        remaining: buildQueue(open, { agent, now, nowMs, booked, agentNames, includeRecalls: campaign.includeRecalls }).length,
      }));
      result.set(campaign.id, {
        counts, agents,
        unassigned: open.filter(lead => !(lead.campaignId === campaign.id && agentIds.has(lead.assignedToId))).length,
        clients: leads.filter(lead => lead.campaignId === campaign.id).length,
      });
    }
    return result;
  }, [campaigns, leads, calls, today, bookedTodayByAgent, booked]);
  const done = message => { setNotice(message); setError(''); setEditing(null); setAssigning(null); setReassigning(null); setDeleting(null); onChanged(); };
  async function togglePause(campaign) {
    setToggling(campaign.id); setError(''); setNotice('');
    try {
      const status = campaign.status === 'Active' ? 'En pause' : 'Active';
      const { assigned } = await smartProspectionApi({ action: 'update', id: campaign.id, campaign: { ...campaign, status } });
      done(status === 'Active' ? `Campagne « ${campaign.name} » reprise${assigned ? ` · ${assigned} client(s) répartis` : ''}.` : `Campagne « ${campaign.name} » en pause.`);
    } catch (err) { setError(err.message); } finally { setToggling(null); }
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-lg font-semibold text-text-strong">Campagnes</h2>
        <p className="text-sm text-text-muted">Une campagne = une source de clients, des agents et un objectif par jour.</p></div>
      <button type="button" className={primaryClass} onClick={() => { setNotice(''); setEditing(emptyForm(sources[0]?.[0])); }}>+ Nouvelle campagne</button>
    </div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <ErrorMessage>{error}</ErrorMessage>
    {!campaigns.length && <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center">
      <p className="font-medium text-text-strong">Aucune campagne pour l’instant.</p>
      <p className="mt-1 text-sm text-text-muted">Créez-en une : choisissez une source, vos agents et l’objectif d’appels par jour.</p>
    </div>}
    {campaigns.map(campaign => { const info = summary.get(campaign.id); return <article key={campaign.id} className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-text-strong">{campaign.name}</h3>
        <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-800">{campaign.source}</span>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass(campaign.status)}`}>● {campaign.status}</span>
        <span className="rounded-full border border-border bg-canvas px-2 py-0.5 text-xs font-semibold text-text-muted">{campaign.mode === 'manual' ? 'Assignation manuelle' : 'Répartition automatique'}</span>
        {!campaign.includeRecalls && <span className="rounded-full border border-border bg-canvas px-2 py-0.5 text-xs font-semibold text-text-muted">Sans rappels</span>}
      </div>
      <p className="text-sm text-text-muted">Objectif : <strong className="text-text-strong">{campaign.goalCalls} appels</strong>{campaign.goalInterested ? <> et <strong className="text-text-strong">{campaign.goalInterested} intéressés</strong></> : null} par agent et par jour
        {(campaign.start || campaign.end) && <> · {campaign.start ? `du ${frDate(campaign.start)}` : ''}{campaign.end ? ` au ${frDate(campaign.end)}` : ''}</>}</p>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {info.agents.map(agent => { const pct = campaign.goalCalls ? Math.min(100, (agent.calls / campaign.goalCalls) * 100) : 0; return <li key={agent.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
          <span className="w-32 font-medium text-text-strong">{agent.name}</span>
          <span className="w-24 text-text-muted"><strong className="text-text-strong">{agent.clients}</strong> clients</span>
          <span className="flex items-center gap-2"><span className={agent.calls >= campaign.goalCalls ? 'font-semibold text-emerald-700' : 'text-text-strong'}>{agent.calls}/{campaign.goalCalls}</span>
            <span className="h-1.5 w-24 rounded-full bg-canvas"><span className="block h-1.5 rounded-full bg-brand" style={{ width: `${pct}%` }} /></span></span>
          <span className="text-xs text-text-muted">{agent.reached} joints · {agent.interested} intéressés · {agent.booked} bookés · {agent.remaining} à appeler</span>
          <button type="button" className="ml-auto text-xs font-medium text-brand hover:underline disabled:text-text-muted disabled:no-underline" disabled={campaign.agents.length < 2}
            title={campaign.agents.length < 2 ? 'Ajoutez un autre agent pour réattribuer' : 'En cas d’absence : donner ses clients aux autres'}
            onClick={() => { setNotice(''); setReassigning({ campaign, agent }); }}>Absent ?</button>
        </li>; })}
      </ul>
      {info.unassigned > 0 && <p className="text-sm text-amber-800">{info.unassigned} client(s) ouverts de {campaign.source} non assignés.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${primaryClass} !min-h-9 !py-1.5`} onClick={() => { setNotice(''); setAssigning(campaign); }}>Assigner des clients</button>
        {campaign.status !== 'Terminée' && <button type="button" className={smallButton} disabled={toggling === campaign.id} onClick={() => togglePause(campaign)}>
          {toggling === campaign.id ? '…' : campaign.status === 'Active' ? '⏸ Mettre en pause' : '▶ Reprendre'}</button>}
        <button type="button" className={smallButton} onClick={() => { setNotice(''); setEditing({ ...campaign }); }}>Modifier</button>
        <button type="button" className={`${smallButton} ml-auto !text-red-700`} onClick={() => { setNotice(''); setDeleting(campaign); }}>Supprimer</button>
      </div>
    </article>; })}
    {editing && <CampaignForm initial={editing} campaigns={campaigns} sources={sources} users={users} onClose={() => setEditing(null)}
      onSaved={({ campaign, assigned }) => done(`Campagne « ${campaign.name} » enregistrée${assigned ? ` · ${assigned} client(s) répartis` : ''}.`)} />}
    {assigning && <AssignModal campaign={assigning} leads={leads} counts={summary.get(assigning.id)?.counts || new Map()} onClose={() => setAssigning(null)} onDone={done} />}
    {reassigning && <ReassignModal {...reassigning} onClose={() => setReassigning(null)} onDone={done} />}
    {deleting && <DeleteModal campaign={deleting} clients={summary.get(deleting.id)?.clients || 0} onClose={() => setDeleting(null)} onDone={done} />}
  </section>;
}
