import { useEffect, useMemo, useState } from 'react';
import Modal from '../Modal.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';
import ClientPicker, { sendGroups } from './ClientPicker.jsx';
import { CAMPAIGN_STATUSES, campaignError, buildQueue, dayStats, isOpenLead, tunisDay, tunisNow, agentGoal, leadBuckets } from '../../lib/smartProspection.js';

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
const frDate = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR', { dateStyle: 'medium' }) : '';

function Block({ title, children }) {
  return <fieldset className="space-y-3 rounded-xl border border-border p-4">
    <legend className="px-1 text-sm font-semibold text-text-strong">{title}</legend>
    {children}
  </fieldset>;
}
const Help = ({ children }) => <p className="text-xs text-text-muted">{children}</p>;

const goalNumber = value => (value === '' || value === undefined ? undefined : Number(value));

function CampaignForm({ initial, campaigns, sources, users, leads, onClose, onSaved }) {
  const [form, setForm] = useState(initial);
  const [groups, setGroups] = useState([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const creating = !initial.id;
  const set = key => event => setForm(previous => ({ ...previous, [key]: event.target.value }));
  const toggleAgent = user => setForm(previous => ({ ...previous, agents: previous.agents.some(agent => agent.id === user.id)
    ? previous.agents.filter(agent => agent.id !== user.id)
    : [...previous.agents, { id: user.id, name: user.displayName, goalCalls: previous.goalCalls, goalInterested: previous.goalInterested }] }));
  const setAgentGoal = (id, key, value) => setForm(previous => ({ ...previous, agents: previous.agents.map(agent => agent.id === id ? { ...agent, [key]: value } : agent) }));
  const applyToAll = () => setForm(previous => ({ ...previous, agents: previous.agents.map(agent => ({ ...agent, goalCalls: previous.goalCalls, goalInterested: previous.goalInterested })) }));
  // When editing, leave out the clients an agent of this campaign already holds.
  const agentIds = useMemo(() => new Set(form.agents.map(agent => agent.id)), [form.agents]);
  const buckets = useMemo(() => (!form.source ? [] : creating ? leadBuckets(leads, form.source)
    : leadBuckets(leads.filter(lead => !(lead.campaignId === initial.id && agentIds.has(lead.assignedToId))), form.source)), [creating, form.source, leads, initial.id, agentIds]);
  const current = useMemo(() => new Map(form.agents.map(agent => [agent.id,
    creating ? 0 : leads.filter(lead => isOpenLead(lead) && lead.campaignId === initial.id && lead.assignedToId === agent.id).length])), [creating, form.agents, leads, initial.id]);
  const picked = groups.reduce((sum, group) => sum + group.leadIds.length, 0);
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const campaign = {
      ...form, goalCalls: Number(form.goalCalls), goalInterested: Number(form.goalInterested || 0),
      agents: form.agents.map(agent => ({ id: agent.id, name: agent.name, goalCalls: goalNumber(agent.goalCalls), goalInterested: goalNumber(agent.goalInterested) })),
    };
    const invalid = campaignError({ ...campaign, id: initial.id }, { campaigns });
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError('');
    let saved;
    try {
      saved = await smartProspectionApi(creating ? { action: 'create', campaign } : { action: 'update', id: initial.id, campaign });
    } catch (err) { setError(err.message); setBusy(false); return; }
    let added = { attached: 0, assigned: 0 }, warning = '';
    if (picked) {
      try { added = await sendGroups(smartProspectionApi, saved.campaign.id, groups); }
      catch (err) { warning = `Campagne ${creating ? 'créée' : 'enregistrée'}, mais l’ajout des clients s’est arrêté : ${err.message} Reprenez avec « Ajouter / attribuer des clients ».`; }
    }
    setBusy(false);
    onSaved({ campaign: saved.campaign, ...added, warning });
  }
  return <Modal title={creating ? 'Nouvelle campagne' : 'Modifier la campagne'} size="xl" onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className="space-y-4" noValidate>
      <Block title="1. Quoi">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nom *"><input className={inputClass} value={form.name} onChange={set('name')} placeholder="FB01 – Janvier" /></Field>
          <Field label="Source des clients *"><select className={inputClass} value={form.source} onChange={set('source')} disabled={!creating}>
            <option value="">Choisir…</option>
            {sources.map(([id, count]) => <option key={id} value={id}>{id} ({count} leads)</option>)}
          </select></Field>
          <Field label="Début"><input className={inputClass} type="date" value={form.start} onChange={set('start')} /></Field>
          <Field label="Fin (facultatif)"><input className={inputClass} type="date" value={form.end} onChange={set('end')} /></Field>
        </div>
        <Help>La campagne ne fonctionne qu’entre ces dates. Une seule campagne active à la fois par source.</Help>
      </Block>
      <Block title="2. Qui et quel objectif">
        {!users.length && <p className="text-sm text-text-muted">Chargement des utilisateurs…</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {users.map(user => { const on = form.agents.some(agent => agent.id === user.id); return <label key={user.id}
            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? 'border-brand bg-brand/5 font-medium text-brand' : 'border-border'}`}>
            <input type="checkbox" checked={on} onChange={() => toggleAgent(user)} />{user.displayName}
          </label>; })}
        </div>
        {form.agents.length > 0 && <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-xs uppercase text-text-muted"><tr><th className="px-3 py-2 text-left">Par jour</th><th className="px-3 py-2 text-left">Appels</th><th className="px-3 py-2 text-left">Intéressés</th><th /></tr></thead>
            <tbody>
              <tr className="border-t border-border bg-canvas/50">
                <td className="px-3 py-2 font-medium">Valeur par défaut</td>
                <td className="px-3 py-2"><input type="number" min="1" aria-label="Appels par défaut" className={`${inputClass} !w-24 !py-1`} value={form.goalCalls} onChange={set('goalCalls')} /></td>
                <td className="px-3 py-2"><input type="number" min="0" aria-label="Intéressés par défaut" className={`${inputClass} !w-24 !py-1`} value={form.goalInterested} onChange={set('goalInterested')} /></td>
                <td className="px-3 py-2 text-right"><button type="button" className="text-xs font-medium text-brand hover:underline" onClick={applyToAll}>Appliquer à tous</button></td>
              </tr>
              {form.agents.map(agent => <tr key={agent.id} className="border-t border-border">
                <td className="px-3 py-2 font-medium text-text-strong">{agent.name}</td>
                <td className="px-3 py-2"><input type="number" min="1" aria-label={`Appels de ${agent.name}`} className={`${inputClass} !w-24 !py-1`} value={agent.goalCalls ?? ''} placeholder={String(form.goalCalls)} onChange={event => setAgentGoal(agent.id, 'goalCalls', event.target.value)} /></td>
                <td className="px-3 py-2"><input type="number" min="0" aria-label={`Intéressés de ${agent.name}`} className={`${inputClass} !w-24 !py-1`} value={agent.goalInterested ?? ''} placeholder={String(form.goalInterested)} onChange={event => setAgentGoal(agent.id, 'goalInterested', event.target.value)} /></td>
                <td />
              </tr>)}
            </tbody>
          </table>
        </div>}
        <Help>Chaque agent coché voit l’onglet « Ma prospection » et suit son propre objectif. Une case vide = valeur par défaut.</Help>
      </Block>
      <Block title="3. Quels clients">
        {!form.source ? <p className="text-sm text-text-muted">Choisissez d’abord une source.</p>
          : <>{!creating && <Help>Clients de la source pas encore tenus par un agent de cette campagne. Les clients déjà attribués restent où ils sont.</Help>}
            <ClientPicker key={form.source} buckets={buckets} agents={form.agents} current={creating ? undefined : current} onChange={setGroups} /></>}
      </Block>
      <Block title="4. Comment">
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={form.mode !== 'manual'} onChange={event => setForm(previous => ({ ...previous, mode: event.target.checked ? 'auto' : 'manual' }))} />
          <span><span className="font-medium text-text-strong">Ajouter automatiquement les nouveaux leads de la source</span><span className="block text-xs text-text-muted">Chaque lead importé plus tard dans {form.source || 'cette source'} entre dans la campagne et va à l’agent qui a le moins de clients.</span></span></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={form.includeRecalls} onChange={event => setForm(previous => ({ ...previous, includeRecalls: event.target.checked }))} />
          <span><span className="font-medium text-text-strong">Inclure les rappels dans la file</span><span className="block text-xs text-text-muted">Décoché : les clients avec un rappel prévu restent seulement dans la to-do Rappel.</span></span></label>
        <Field label="Statut"><select className={`${inputClass} sm:w-48`} value={form.status} onChange={set('status')}>
          {CAMPAIGN_STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
        </select></Field>
      </Block>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex items-center justify-end gap-2">
        {creating && picked > 0 && <span className="mr-auto text-sm text-text-muted">{picked} client(s) entreront dans la campagne.</span>}
        <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button>
        <button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : creating ? 'Créer la campagne' : 'Enregistrer'}</button>
      </div>
    </form>
  </Modal>;
}

// Add leads of the campaign's source, or give its waiting leads to agents.
function AttachModal({ campaign, leads, counts, onClose, onDone }) {
  const [groups, setGroups] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const agentIds = useMemo(() => new Set(campaign.agents.map(agent => agent.id)), [campaign.agents]);
  const buckets = useMemo(() => leadBuckets(leads.filter(lead => !(lead.campaignId === campaign.id && agentIds.has(lead.assignedToId))), campaign.source), [leads, campaign, agentIds]);
  const picked = groups.reduce((sum, group) => sum + group.leadIds.length, 0);
  async function confirm() {
    if (busy || !picked) return;
    setBusy(true); setError('');
    try {
      const { attached, assigned } = await sendGroups(smartProspectionApi, campaign.id, groups);
      onDone(`${attached} client(s) dans « ${campaign.name} » : ${assigned} attribué(s), ${attached - assigned} en attente.`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={`Ajouter / attribuer des clients · ${campaign.name}`} subtitle={`Source ${campaign.source} · clients ouverts sans agent de cette campagne`} size="xl" onClose={() => { if (!busy) onClose(); }}>
    <div className="space-y-4">
      <ClientPicker buckets={buckets} agents={campaign.agents} current={counts} onChange={setGroups} />
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button>
        <button type="button" className={primaryClass} disabled={busy || !picked} onClick={confirm}>{busy ? 'Enregistrement…' : `Valider (${picked})`}</button></div>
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
        ...agent, clients: counts.get(agent.id), goal: agentGoal(campaign, agent.id),
        ...dayStats(calls, { agentId: agent.id, day: today, bookedToday: bookedTodayByAgent.get(agent.id) || 0 }),
        remaining: buildQueue(open, { agent, now, nowMs, booked, agentNames, includeRecalls: campaign.includeRecalls }).length,
      }));
      result.set(campaign.id, {
        counts, agents,
        waiting: open.filter(lead => lead.campaignId === campaign.id && !agentIds.has(lead.assignedToId)).length,
        outside: open.filter(lead => lead.campaignId !== campaign.id).length,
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
      await smartProspectionApi({ action: 'update', id: campaign.id, campaign: { ...campaign, status } });
      done(status === 'Active' ? `Campagne « ${campaign.name} » reprise.` : `Campagne « ${campaign.name} » en pause.`);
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
        <span className="rounded-full border border-border bg-canvas px-2 py-0.5 text-xs font-semibold text-text-muted">{campaign.mode === 'manual' ? 'Nouveaux leads : non ajoutés' : 'Nouveaux leads : ajout auto'}</span>
        {!campaign.includeRecalls && <span className="rounded-full border border-border bg-canvas px-2 py-0.5 text-xs font-semibold text-text-muted">Sans rappels</span>}
      </div>
      {(campaign.start || campaign.end) && <p className="text-sm text-text-muted">{campaign.start ? `Du ${frDate(campaign.start)}` : ''}{campaign.end ? ` au ${frDate(campaign.end)}` : ''}</p>}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {info.agents.map(agent => { const pct = agent.goal.calls ? Math.min(100, (agent.calls / agent.goal.calls) * 100) : 0; return <li key={agent.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
          <span className="w-32 font-medium text-text-strong">{agent.name}</span>
          <span className="w-24 text-text-muted"><strong className="text-text-strong">{agent.clients}</strong> clients</span>
          <span className="flex items-center gap-2"><span className={agent.calls >= agent.goal.calls ? 'font-semibold text-emerald-700' : 'text-text-strong'}>{agent.calls}/{agent.goal.calls} appels</span>
            <span className="h-1.5 w-24 rounded-full bg-canvas"><span className="block h-1.5 rounded-full bg-brand" style={{ width: `${pct}%` }} /></span></span>
          <span className="text-xs text-text-muted">{agent.reached} joints · {agent.interested}{agent.goal.interested ? `/${agent.goal.interested}` : ''} intéressés · {agent.booked} bookés · {agent.remaining} à appeler</span>
          <button type="button" className="ml-auto text-xs font-medium text-brand hover:underline disabled:text-text-muted disabled:no-underline" disabled={campaign.agents.length < 2}
            title={campaign.agents.length < 2 ? 'Ajoutez un autre agent pour réattribuer' : 'En cas d’absence : donner ses clients aux autres'}
            onClick={() => { setNotice(''); setReassigning({ campaign, agent }); }}>Absent ?</button>
        </li>; })}
      </ul>
      {(info.waiting > 0 || info.outside > 0) && <p className="text-sm text-text-muted">
        {info.waiting > 0 && <span className="mr-4 font-medium text-amber-800">{info.waiting} client(s) en attente d’un agent</span>}
        {info.outside > 0 && <span>{info.outside} client(s) ouverts de {campaign.source} pas encore dans la campagne</span>}
      </p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${primaryClass} !min-h-9 !py-1.5`} onClick={() => { setNotice(''); setAssigning(campaign); }}>Ajouter / attribuer des clients</button>
        {campaign.status !== 'Terminée' && <button type="button" className={smallButton} disabled={toggling === campaign.id} onClick={() => togglePause(campaign)}>
          {toggling === campaign.id ? '…' : campaign.status === 'Active' ? '⏸ Mettre en pause' : '▶ Reprendre'}</button>}
        <button type="button" className={smallButton} onClick={() => { setNotice(''); setEditing({ ...campaign }); }}>Modifier</button>
        <button type="button" className={`${smallButton} ml-auto !text-red-700`} onClick={() => { setNotice(''); setDeleting(campaign); }}>Supprimer</button>
      </div>
    </article>; })}
    {editing && <CampaignForm initial={editing} campaigns={campaigns} sources={sources} users={users} leads={leads} onClose={() => setEditing(null)}
      onSaved={({ campaign, attached, assigned, warning }) => { done(`Campagne « ${campaign.name} » enregistrée${attached ? ` · ${attached} client(s) ajoutés (${assigned} attribués, ${attached - assigned} en attente)` : ''}.`); if (warning) setError(warning); }} />}
    {assigning && <AttachModal campaign={assigning} leads={leads} counts={summary.get(assigning.id)?.counts || new Map()} onClose={() => setAssigning(null)} onDone={done} />}
    {reassigning && <ReassignModal {...reassigning} onClose={() => setReassigning(null)} onDone={done} />}
    {deleting && <DeleteModal campaign={deleting} clients={summary.get(deleting.id)?.clients || 0} onClose={() => setDeleting(null)} onDone={done} />}
  </section>;
}
