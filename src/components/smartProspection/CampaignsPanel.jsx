import { useEffect, useMemo, useState } from 'react';
import Modal from '../Modal.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';
import ClientPicker, { sendGroups } from './ClientPicker.jsx';
import { campaignError, buildQueue, isOpenLead, tunisDay, tunisNow, agentGoal, leadBuckets } from '../../lib/smartProspection.js';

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

const Help = ({ children }) => <p className="text-xs text-text-muted">{children}</p>;


const STEPS = ['Nom', 'Agents', 'Dates', 'Source', 'Clients', 'Objectifs'];
// Suggested goals for n clients to call: about 30 % interested, 10 % booked (at least 1 each).
const suggested = { interested: n => (n ? Math.min(n, Math.max(1, Math.round(n * 0.3))) : 0), booked: n => (n ? Math.min(n, Math.max(1, Math.round(n * 0.1))) : 0) };

// Five-step campaign set-up: name, agents, dates, source, clients. Status, auto-add and recalls keep their defaults.
function CampaignForm({ initial, campaigns, sources, users, leads, booked, onClose, onSaved }) {
  const [form, setForm] = useState(initial);
  const [groups, setGroups] = useState([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const creating = !initial.id;
  const [step, setStep] = useState(0), [reached, setReached] = useState(creating ? 0 : STEPS.length - 1);
  const set = key => event => setForm(previous => ({ ...previous, [key]: event.target.value }));
  const toggleAgent = user => setForm(previous => ({ ...previous, agents: previous.agents.some(agent => agent.id === user.id)
    ? previous.agents.filter(agent => agent.id !== user.id)
    : [...previous.agents, { id: user.id, name: user.displayName }] }));
  // When editing, leave out the clients an agent of this campaign already holds.
  const agentIds = useMemo(() => new Set(form.agents.map(agent => agent.id)), [form.agents]);
  const buckets = useMemo(() => (!form.source ? [] : creating ? leadBuckets(leads, form.source)
    : leadBuckets(leads.filter(lead => !(lead.campaignId === initial.id && agentIds.has(lead.assignedToId))), form.source)), [creating, form.source, leads, initial.id, agentIds]);
  const current = useMemo(() => new Map(form.agents.map(agent => [agent.id,
    creating ? 0 : leads.filter(lead => isOpenLead(lead) && lead.campaignId === initial.id && lead.assignedToId === agent.id).length])), [creating, form.agents, leads, initial.id]);
  const picked = groups.reduce((sum, group) => sum + group.leadIds.length, 0);
  const activeOn = source => campaigns.find(other => other.id !== initial.id && other.status === 'Active' && other.source === source);

  // Daily goal = the clients the agent holds after this save (already held + picked now).
  // Clients each agent will call: already held + picked at step 5. That is their daily call goal.
  const clientsOf = id => (current.get(id) || 0) + groups.filter(group => group.agentId === id).reduce((sum, group) => sum + group.leadIds.length, 0);
  const [targets, setTargets] = useState(() => Object.fromEntries(initial.agents.map(agent => [agent.id, { interested: agent.goalInterested, booked: agent.goalBooked }])));
  const target = (id, key) => { const n = clientsOf(id), value = targets[id]?.[key]; return value === undefined || value === '' ? suggested[key](n) : Math.min(n, Number(value)); };
  const setTarget = (id, key, value) => setTargets(previous => ({ ...previous, [id]: { ...previous[id], [key]: value === '' ? '' : Math.max(0, Math.floor(Number(value) || 0)) } }));
  const toCampaign = () => {
    const goals = form.agents.map(agent => clientsOf(agent.id)), top = Math.max(1, ...goals);
    return {
      ...form, goalCalls: top, goalInterested: Math.min(Number(form.goalInterested || 0), top),
      agents: form.agents.map((agent, index) => ({ id: agent.id, name: agent.name, goalCalls: goals[index] || undefined,
        goalInterested: goals[index] ? target(agent.id, 'interested') : undefined, goalBooked: goals[index] ? target(agent.id, 'booked') : undefined })),
    };
  };
  // What blocks leaving a step, or ''.
  function stepError(index) {
    if (index === 0) return form.name.trim() ? '' : 'Donnez un nom à la campagne.';
    if (index === 1) {
      return form.agents.length ? '' : 'Choisissez au moins un agent.';
    }
    if (index === 2) {
      if (!form.start) return 'Choisissez la date de début.';
      return form.end && form.end < form.start ? 'La date de fin doit suivre la date de début.' : '';
    }
    if (index === 3) {
      if (!form.source) return 'Choisissez une source.';
      return form.status === 'Active' && activeOn(form.source) ? `« ${activeOn(form.source).name} » est déjà active sur ${form.source}.` : '';
    }
    return '';
  }
  function goTo(index) {
    if (busy) return;
    if (index > step) for (let i = step; i < index; i += 1) { const problem = stepError(i); if (problem) { setStep(i); setError(problem); return; } }
    setError(''); setStep(index); setReached(previous => Math.max(previous, index));
  }
  async function save() {
    if (busy) return;
    for (let i = 0; i < STEPS.length; i += 1) { const problem = stepError(i); if (problem) { setStep(i); setError(problem); return; } }
    const campaign = toCampaign();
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
  const last = step === STEPS.length - 1;
  const summary = [form.name, form.agents.length && `${form.agents.length} agent(s)`, form.start && `du ${frDate(form.start)}${form.end ? ` au ${frDate(form.end)}` : ''}`, form.source].filter(Boolean).join(' · ');

  return <Modal title={creating ? 'Nouvelle campagne' : 'Modifier la campagne'} subtitle={summary || undefined} size="xl" onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); if (last) save(); else goTo(step + 1); }} className="space-y-5" noValidate>
      <ol className="flex items-start" aria-label="Étapes">
        {STEPS.map((label, index) => { const done = index < step, on = index === step, open = index <= reached;
          return <li key={label} className="flex flex-1 items-start last:flex-none">
            <button type="button" disabled={!open || busy} onClick={() => goTo(index)} aria-current={on ? 'step' : undefined}
              className="flex min-w-14 flex-col items-center gap-1 disabled:cursor-not-allowed">
              <span className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-sm font-semibold ${on ? 'border-brand bg-brand text-white' : done ? 'border-brand bg-brand/10 text-brand' : 'border-border bg-surface text-text-muted'}`}>{done ? '✓' : index + 1}</span>
              <span className={`text-xs ${on ? 'font-semibold text-text-strong' : 'text-text-muted'}`}>{label}</span>
            </button>
            {index < STEPS.length - 1 && <span className={`mt-[18px] h-0.5 flex-1 ${index < step ? 'bg-brand' : 'bg-border'}`} />}
          </li>; })}
      </ol>

      <section className="min-h-56 space-y-3">
        {step === 0 && <>
          <h3 className="text-lg font-semibold text-text-strong">Comment s’appelle la campagne ?</h3>
          <input className={inputClass} value={form.name} onChange={set('name')} placeholder="FB01 – Janvier" autoFocus maxLength={120} aria-label="Nom de la campagne" />
        </>}

        {step === 1 && <>
          <h3 className="text-lg font-semibold text-text-strong">Qui appelle ?</h3>
          {!users.length && <p className="text-sm text-text-muted">Chargement des utilisateurs…</p>}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {users.map(user => { const on = form.agents.some(agent => agent.id === user.id); return <label key={user.id}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? 'border-brand bg-brand/5 font-medium text-brand' : 'border-border'}`}>
              <input type="checkbox" checked={on} onChange={() => toggleAgent(user)} />{user.displayName}
            </label>; })}
          </div>
          <Help>Chaque agent devra appeler les clients que vous lui attribuez à la dernière étape.</Help>
        </>}

        {step === 2 && <>
          <h3 className="text-lg font-semibold text-text-strong">Quand ?</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Date de début"><input className={inputClass} type="date" value={form.start} onChange={set('start')} /></Field>
            <Field label="Date de fin (facultatif)"><input className={inputClass} type="date" value={form.end} min={form.start || undefined} onChange={set('end')} /></Field>
          </div>
          <Help>Les agents ne voient la campagne qu’entre ces dates.</Help>
        </>}

        {step === 3 && <>
          <h3 className="text-lg font-semibold text-text-strong">Quelle source de leads ?</h3>
          {!creating && <Help>La source ne change pas après la création.</Help>}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {sources.map(([id, count]) => { const on = form.source === id, busyBy = activeOn(id); return <label key={id}
              className={`flex min-h-14 items-center gap-3 rounded-lg border px-3 py-2 text-sm ${on ? 'border-brand bg-brand/5' : 'border-border'} ${creating ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'}`}>
              <input type="radio" name="source" value={id} checked={on} disabled={!creating} onChange={() => { setForm(previous => ({ ...previous, source: id })); setGroups([]); }} />
              <span><span className="block font-semibold text-text-strong">{id}</span>
                <span className="block text-xs text-text-muted">{count} leads{busyBy ? ` · déjà dans « ${busyBy.name} »` : ''}</span></span>
            </label>; })}
          </div>
        </>}

        <div hidden={step !== 4} className="space-y-3">
          <h3 className="text-lg font-semibold text-text-strong">Quels clients appeler ?</h3>
          <Help>{creating ? 'Cochez les statuts à inclure et répartissez-les entre les agents.' : 'Clients de la source pas encore tenus par un agent de cette campagne. Les clients déjà attribués restent où ils sont.'}</Help>
          <ClientPicker key={form.source} buckets={buckets} agents={form.agents} current={creating ? undefined : current} booked={booked} onChange={setGroups} />
        </div>

        {step === 5 && <>
          <h3 className="text-lg font-semibold text-text-strong">Quels objectifs ?</h3>
          <Help>Chaque agent appelle ses clients. Fixez combien d’intéressés et de bookings vous attendez sur ce total.</Help>
          {form.agents.some(agent => clientsOf(agent.id)) ? <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-canvas text-xs uppercase text-text-muted"><tr>
                <th className="px-3 py-2 text-left">Agent</th><th className="px-3 py-2 text-right">Clients à appeler</th><th className="px-3 py-2 text-right">Intéressés visés</th><th className="px-3 py-2 text-right">Bookings visés</th>
              </tr></thead>
              <tbody>{form.agents.map(agent => { const n = clientsOf(agent.id);
                return <tr key={agent.id} className="border-t border-border">
                  <td className="px-3 py-2 font-medium text-text-strong">{agent.name}</td>
                  <td className="px-3 py-2 text-right font-semibold">{n}</td>
                  {['interested', 'booked'].map(key => <td key={key} className="px-3 py-2 text-right">
                    {n ? <input type="number" min="0" max={n} aria-label={`${key === 'interested' ? 'Intéressés' : 'Bookings'} visés pour ${agent.name}`} className={`${inputClass} !ml-auto !w-24 !py-1 text-right`}
                      value={targets[agent.id]?.[key] === '' ? '' : target(agent.id, key)} onChange={event => setTarget(agent.id, key, event.target.value)} /> : <span className="text-text-muted">—</span>}
                  </td>)}
                </tr>; })}
              </tbody>
              <tfoot><tr className="border-t border-border bg-canvas/50 font-semibold">
                <td className="px-3 py-2">Total</td>
                <td className="px-3 py-2 text-right">{form.agents.reduce((sum, agent) => sum + clientsOf(agent.id), 0)}</td>
                <td className="px-3 py-2 text-right">{form.agents.reduce((sum, agent) => sum + (clientsOf(agent.id) ? target(agent.id, 'interested') : 0), 0)}</td>
                <td className="px-3 py-2 text-right">{form.agents.reduce((sum, agent) => sum + (clientsOf(agent.id) ? target(agent.id, 'booked') : 0), 0)}</td>
              </tr></tfoot>
            </table>
          </div> : <p className="text-sm text-text-muted">Aucun client attribué à un agent : revenez à l’étape 5 pour en choisir.</p>}
        </>}
      </section>

      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex items-center gap-2 border-t border-border pt-4">
        {last && picked > 0 && <span className="text-sm text-text-muted">{picked} client(s) entreront dans la campagne.</span>}
        <span className="ml-auto" />
        {step > 0 ? <button type="button" className={buttonClass} disabled={busy} onClick={() => goTo(step - 1)}>← Retour</button>
          : <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button>}
        {!creating && !last && <button type="button" className={buttonClass} disabled={busy} onClick={save}>Enregistrer</button>}
        <button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : !last ? 'Suivant →' : creating ? 'Créer la campagne' : 'Enregistrer'}</button>
      </div>
    </form>
  </Modal>;
}

// Add leads of the campaign's source, or give its waiting leads to agents.
function AttachModal({ campaign, leads, counts, booked, onClose, onDone }) {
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
      <ClientPicker buckets={buckets} agents={campaign.agents} current={counts} booked={booked} onChange={setGroups} />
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
  // Per campaign: clients per agent, unassigned clients, today's counters and queue size per agent.
  const summary = useMemo(() => {
    const result = new Map(), now = tunisNow(), nowMs = Date.now();
    for (const campaign of campaigns) {
      const open = leads.filter(lead => lead.source === campaign.source && isOpenLead(lead));
      const agentIds = new Set(campaign.agents.map(agent => agent.id));
      const agentNames = new Set(campaign.agents.map(agent => agent.name));
      const counts = new Map(campaign.agents.map(agent => [agent.id, open.filter(lead => lead.campaignId === campaign.id && lead.assignedToId === agent.id).length]));
      // Progress over the whole campaign: of the clients given to the agent, how many were called, are interested, are booked.
      const since = campaign.start || '';
      const agents = campaign.agents.map(agent => {
        const mine = leads.filter(lead => lead.campaignId === campaign.id && lead.assignedToId === agent.id);
        const goal = agentGoal(campaign, agent.id);
        const progress = {
          called: mine.filter(lead => (lead.history || []).some(call => call.at && tunisDay(call.at) >= since)).length,
          interested: mine.filter(lead => lead.status === 'Intéressé' || lead.convertedStudentId).length,
          booked: mine.filter(lead => booked.has(lead.id)).length,
        };
        const targets = { called: mine.length, interested: goal.interested || 0, booked: goal.booked || 0 };
        const reached = mine.length > 0 && Object.keys(targets).every(key => progress[key] >= targets[key]);
        return { ...agent, clients: counts.get(agent.id), total: mine.length, progress, targets, reached,
          remaining: buildQueue(open, { agent, now, nowMs, booked, agentNames, includeRecalls: campaign.includeRecalls }).length };
      });
      result.set(campaign.id, {
        counts, agents, reached: agents.length > 0 && agents.every(agent => agent.reached),
        called: agents.reduce((sum, agent) => sum + agent.progress.called, 0), total: agents.reduce((sum, agent) => sum + agent.total, 0),
        waiting: open.filter(lead => lead.campaignId === campaign.id && !agentIds.has(lead.assignedToId)).length,
        outside: open.filter(lead => lead.campaignId !== campaign.id).length,
        clients: leads.filter(lead => lead.campaignId === campaign.id).length,
      });
    }
    return result;
  }, [campaigns, leads, booked]);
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
      <button type="button" className={primaryClass} onClick={() => { setNotice(''); setEditing(emptyForm()); }}>+ Nouvelle campagne</button>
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
        <span className={`ml-auto rounded-full border px-2.5 py-0.5 text-xs font-semibold ${info.reached ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>{info.reached ? '✓ Objectifs atteints' : 'Objectifs en cours'}</span>
      </div>
      {info.total > 0 && <div className="flex items-center gap-3 text-sm">
        <span className="h-2 flex-1 rounded-full bg-canvas"><span className="block h-2 rounded-full bg-brand" style={{ width: `${Math.round((info.called / info.total) * 100)}%` }} /></span>
        <span className="whitespace-nowrap text-text-muted"><strong className="text-text-strong">{info.called}/{info.total}</strong> clients appelés ({Math.round((info.called / info.total) * 100)} %)</span>
      </div>}
      {(campaign.start || campaign.end) && <p className="text-sm text-text-muted">{campaign.start ? `Du ${frDate(campaign.start)}` : ''}{campaign.end ? ` au ${frDate(campaign.end)}` : ''}</p>}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {info.agents.map(agent => <li key={agent.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2.5 text-sm">
          <span className="w-32"><span className="block font-medium text-text-strong">{agent.name}</span><span className="block text-xs text-text-muted">{agent.total} client(s) · {agent.remaining} à appeler</span></span>
          {[['called', 'Appelés'], ['interested', 'Intéressés'], ['booked', 'Bookings']].map(([key, label]) => { const value = agent.progress[key], goal = agent.targets[key], ok = goal > 0 && value >= goal;
            return <span key={key} className="w-36">
              <span className="flex justify-between text-xs"><span className="text-text-muted">{label}</span><span className={ok ? 'font-semibold text-emerald-700' : 'font-semibold text-text-strong'}>{value}/{goal || '—'}{ok ? ' ✓' : ''}</span></span>
              <span className="mt-1 block h-1.5 rounded-full bg-canvas"><span className={`block h-1.5 rounded-full ${ok ? 'bg-emerald-600' : 'bg-brand'}`} style={{ width: `${goal ? Math.min(100, (value / goal) * 100) : 0}%` }} /></span>
            </span>; })}
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${agent.reached ? 'bg-emerald-50 text-emerald-800' : agent.total ? 'bg-amber-50 text-amber-800' : 'bg-canvas text-text-muted'}`}>{agent.reached ? 'Objectif atteint' : agent.total ? 'En cours' : 'Aucun client'}</span>
          <button type="button" className="ml-auto text-xs font-medium text-brand hover:underline disabled:text-text-muted disabled:no-underline" disabled={campaign.agents.length < 2}
            title={campaign.agents.length < 2 ? 'Ajoutez un autre agent pour réattribuer' : 'En cas d’absence : donner ses clients aux autres'}
            onClick={() => { setNotice(''); setReassigning({ campaign, agent }); }}>Absent ?</button>
        </li>)}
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
    {editing && <CampaignForm initial={editing} campaigns={campaigns} sources={sources} users={users} leads={leads} booked={booked} onClose={() => setEditing(null)}
      onSaved={({ campaign, attached, assigned, warning }) => { done(`Campagne « ${campaign.name} » enregistrée${attached ? ` · ${attached} client(s) ajoutés (${assigned} attribués, ${attached - assigned} en attente)` : ''}.`); if (warning) setError(warning); }} />}
    {assigning && <AttachModal campaign={assigning} leads={leads} booked={booked} counts={summary.get(assigning.id)?.counts || new Map()} onClose={() => setAssigning(null)} onDone={done} />}
    {reassigning && <ReassignModal {...reassigning} onClose={() => setReassigning(null)} onDone={done} />}
    {deleting && <DeleteModal campaign={deleting} clients={summary.get(deleting.id)?.clients || 0} onClose={() => setDeleting(null)} onDone={done} />}
  </section>;
}
