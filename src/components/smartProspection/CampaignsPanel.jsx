import { useEffect, useMemo, useState } from 'react';
import Modal from '../Modal.jsx';
import ActionsMenu from '../ActionsMenu.jsx';
import { CheckCircleIcon, ClockIcon, PencilIcon, PhoneIcon, TrashIcon } from '../icons.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';
import ClientPicker, { sendGroups } from './ClientPicker.jsx';
import { campaignError, buildQueue, isOpenLead, tunisNow, agentProgress, leadBuckets, campaignSources, hasSource, sourceConflict, taskStatus, statusChange, taskLeads, TASK_STATUSES } from '../../lib/smartProspection.js';

export async function smartProspectionApi(body) {
  const response = await fetch('/api/smart-prospection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Impossible d’enregistrer.');
  return result;
}

const STATUS_LOOK = {
  planned: { icon: ClockIcon, tone: 'text-sky-700', badge: 'border-sky-200 bg-sky-50 text-sky-800' },
  running: { icon: PhoneIcon, tone: 'text-emerald-700', badge: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  done: { icon: CheckCircleIcon, tone: 'text-text-muted', badge: 'border-border bg-canvas text-text-muted' },
};
const dangerClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-red-700 bg-red-700 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50';
const emptyForm = source => ({ name: '', source: source || '', agents: [], goalCalls: 40, goalInterested: 5, start: new Date().toLocaleDateString('sv-SE'), end: '', status: 'Active', includeRecalls: true });
const frDate = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR', { dateStyle: 'medium' }) : '';

const Help = ({ children }) => <p className="text-xs text-text-muted">{children}</p>;


const STEPS = ['Nom', 'Agents', 'Dates', 'Sources', 'Clients', 'Objectifs'];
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
  const chosen = campaignSources(form);
  const usedBy = source => sourceConflict({ id: initial.id, source }, campaigns)?.name;
  // A source stays while the task holds clients of it: without it they would leave their agent's list.
  const heldFrom = useMemo(() => { const held = new Map(); if (initial.id) for (const lead of leads) if (lead.campaignId === initial.id) held.set(lead.source, (held.get(lead.source) || 0) + 1); return held; }, [leads, initial.id]);
  const sourceChoices = [...sources, ...chosen.filter(id => !sources.some(([source]) => source === id)).map(id => [id, 0])];
  const toggleSource = id => {
    const next = chosen.includes(id) ? chosen.filter(source => source !== id) : [...chosen, id];
    setForm(previous => ({ ...previous, source: next.join(', ') })); setGroups([]); setError('');
  };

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
    if (index === 0) return form.name.trim() ? '' : 'Donnez un nom à la task.';
    if (index === 1) {
      return form.agents.length ? '' : 'Choisissez au moins un agent.';
    }
    if (index === 2) {
      if (!form.start) return 'Choisissez la date de début.';
      return form.end && form.end < form.start ? 'La date de fin doit suivre la date de début.' : '';
    }
    if (index === 3) {
      if (!form.source) return 'Choisissez au moins une source.';
      const conflict = form.status === 'Active' && sourceConflict({ id: initial.id, source: form.source }, campaigns);
      return conflict ? `La source ${conflict.source} est déjà utilisée par « ${conflict.name} ».` : '';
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
      catch (err) { warning = `Task ${creating ? 'créée' : 'enregistrée'}, mais l’ajout des clients s’est arrêté : ${err.message} Reprenez avec Actions → Modifier, étape Clients.`; }
    }
    setBusy(false);
    onSaved({ campaign: saved.campaign, ...added, warning });
  }
  const last = step === STEPS.length - 1;
  const summary = [form.name, form.agents.length && `${form.agents.length} agent(s)`, form.start && `du ${frDate(form.start)}${form.end ? ` au ${frDate(form.end)}` : ''}`, form.source].filter(Boolean).join(' · ');

  return <Modal title={creating ? 'Nouvelle task' : 'Modifier la task'} subtitle={summary || undefined} size="xl" onClose={() => { if (!busy) onClose(); }}>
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
          <h3 className="text-lg font-semibold text-text-strong">Comment s’appelle la task ?</h3>
          <input className={inputClass} value={form.name} onChange={set('name')} placeholder="FB01 – Janvier" autoFocus maxLength={120} aria-label="Nom de la task" />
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
          <Help>Les agents ne voient la task qu’entre ces dates.</Help>
        </>}

        {step === 3 && <>
          <h3 className="text-lg font-semibold text-text-strong">Quelles sources de leads ?</h3>
          <Help>Vous pouvez en cocher plusieurs.</Help>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {sourceChoices.map(([id, count]) => { const on = chosen.includes(id), other = usedBy(id), held = heldFrom.get(id), locked = on && held > 0; return <label key={id}
              className={`flex min-h-14 items-center gap-3 rounded-lg border px-3 py-2 text-sm ${on ? 'border-brand bg-brand/5' : 'border-border'} ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
              <input type="checkbox" value={id} checked={on} disabled={locked} onChange={() => toggleSource(id)} />
              <span><span className="block font-semibold text-text-strong">{id}</span>
                <span className="block text-xs text-text-muted">{count} leads{locked ? ` · ${held} déjà dans cette task` : other ? ` · déjà dans « ${other} »` : ''}</span></span>
            </label>; })}
          </div>
        </>}

        <div hidden={step !== 4} className="space-y-3">
          <h3 className="text-lg font-semibold text-text-strong">Quels clients appeler ?</h3>
          <Help>{creating ? 'Cochez les statuts à inclure et répartissez-les entre les agents.' : 'Clients de ces sources pas encore tenus par un agent de cette task. Les clients déjà attribués restent où ils sont.'}</Help>
          <ClientPicker key={form.source} buckets={buckets} agents={form.agents} current={creating ? undefined : current} booked={booked} showSource={chosen.length > 1} onChange={setGroups} />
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
        {last && picked > 0 && <span className="text-sm text-text-muted">{picked} client(s) entreront dans la task.</span>}
        <span className="ml-auto" />
        {step > 0 ? <button type="button" className={buttonClass} disabled={busy} onClick={() => goTo(step - 1)}>← Retour</button>
          : <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button>}
        {!creating && !last && <button type="button" className={buttonClass} disabled={busy} onClick={save}>Enregistrer</button>}
        <button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : !last ? 'Suivant →' : creating ? 'Créer la task' : 'Enregistrer'}</button>
      </div>
    </form>
  </Modal>;
}

function DeleteModal({ campaign, clients, onClose, onDone }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    setBusy(true); setError('');
    try { const { unassigned } = await smartProspectionApi({ action: 'delete', id: campaign.id }); onDone(`Task « ${campaign.name} » supprimée. ${unassigned} client(s) non assignés.`); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={`Supprimer la task « ${campaign.name} » ?`} onClose={() => { if (!busy) onClose(); }}>
    <div className="space-y-4">
      <p className="text-sm">Ses {clients} client(s) redeviennent non assignés. L’historique des appels est conservé.</p>
      <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">Action définitive : la task ne pourra pas être récupérée.</p>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button><button type="button" className={dangerClass} disabled={busy} onClick={confirm}>{busy ? 'Suppression…' : 'Supprimer'}</button></div>
    </div>
  </Modal>;
}

export default function CampaignsPanel({ campaigns, leads, sources, booked, onChanged }) {
  const [users, setUsers] = useState([]);
  const [editing, setEditing] = useState(null), [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState(''), [error, setError] = useState(''), [savingId, setSavingId] = useState(null);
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
      const open = leads.filter(lead => hasSource(campaign, lead.source) && isOpenLead(lead));
      const agentIds = new Set(campaign.agents.map(agent => agent.id));
      const agentNames = new Set(campaign.agents.map(agent => agent.name));
      const agents = campaign.agents.map(agent => {
        return { ...agent, ...agentProgress(campaign, agent.id, leads, booked),
          remaining: buildQueue(taskLeads(campaign, agent.id, open), { agent, now, nowMs, booked, agentNames, includeRecalls: campaign.includeRecalls }).length };
      });
      result.set(campaign.id, {
        agents, reached: agents.length > 0 && agents.every(agent => agent.reached),
        waiting: open.filter(lead => lead.campaignId === campaign.id && !agentIds.has(lead.assignedToId)).length,
        clients: leads.filter(lead => lead.campaignId === campaign.id).length,
      });
    }
    return result;
  }, [campaigns, leads, booked]);
  const done = message => { setNotice(message); setError(''); setEditing(null); setDeleting(null); onChanged(); };
  async function changeStatus(campaign, status) {
    if (savingId || status === taskStatus(campaign)) return;
    setSavingId(campaign.id); setError(''); setNotice('');
    try {
      const change = statusChange(campaign, status), next = { ...campaign, ...change };
      const invalid = campaignError(next, { campaigns });
      if (invalid) throw new Error(invalid);
      await smartProspectionApi({ action: 'update', id: campaign.id, campaign: next });
      const dates = [next.start !== campaign.start && 'elle commence aujourd’hui', next.end !== campaign.end && 'sa date de fin est retirée'].filter(Boolean).join(' et ');
      done(`Task « ${campaign.name} » : ${TASK_STATUSES[status]}${dates ? `, ${dates}` : ''}.`);
    } catch (err) { setNotice(''); setError(err.message); } finally { setSavingId(null); }
  }

  const openWith = (open, value) => { setNotice(''); setError(''); open(value); };
  const actions = campaign => [
    [{ key: 'edit', label: 'Modifier', icon: PencilIcon, tone: 'text-sky-700', onSelect: () => openWith(setEditing, { ...campaign }) }],
    [{ key: 'delete', label: 'Supprimer', icon: TrashIcon, tone: 'text-red-700', danger: true, onSelect: () => openWith(setDeleting, campaign) }],
  ];
  const statusActions = campaign => [Object.entries(TASK_STATUSES).map(([key, text]) => ({ key, label: text, icon: STATUS_LOOK[key].icon, tone: STATUS_LOOK[key].tone, current: taskStatus(campaign) === key, onSelect: () => changeStatus(campaign, key) }))];

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-lg font-semibold text-text-strong">Tasks</h2>
        <p className="text-sm text-text-muted">Une task = des clients d’une ou plusieurs sources, des agents et leurs objectifs.</p></div>
      <button type="button" className={primaryClass} onClick={() => { setNotice(''); setEditing(emptyForm()); }}>+ Nouvelle task</button>
    </div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <ErrorMessage>{error}</ErrorMessage>
    {!campaigns.length && <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center">
      <p className="font-medium text-text-strong">Aucune task pour l’instant.</p>
      <p className="mt-1 text-sm text-text-muted">Créez-en une : choisissez les sources, vos agents et l’objectif d’appels par jour.</p>
    </div>}
    {campaigns.length > 0 && <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full min-w-[960px] text-left text-sm">
        <thead className="text-text-strong"><tr>
          {['Task', 'Sources', 'Statut', 'Agents', 'Appelés', 'Intéressés', 'Bookings'].map(text => <th key={text} className="whitespace-nowrap px-3 py-3 font-semibold">{text}</th>)}
          <th className="bg-surface px-3 py-3 font-semibold md:sticky md:-right-1 md:shadow-[inset_1px_0_0_#D9E3EC]">Actions</th>
        </tr></thead>
        <tbody className="divide-y divide-border">
          {campaigns.map(campaign => { const info = summary.get(campaign.id), saving = savingId === campaign.id, status = taskStatus(campaign); return <tr key={campaign.id} aria-busy={saving} className={`align-top ${saving ? 'opacity-60' : ''}`}>
            <td className="max-w-64 px-3 py-3">
              <button type="button" className="break-words text-left font-semibold text-text-strong hover:text-brand hover:underline" onClick={() => openWith(setEditing, { ...campaign })}>{campaign.name}</button>
              {(campaign.start || campaign.end) && <p className="mt-0.5 text-xs text-text-muted">{[campaign.start && `Du ${frDate(campaign.start)}`, campaign.end && `au ${frDate(campaign.end)}`].filter(Boolean).join(' ')}</p>}
              {info.waiting > 0 && <p className="mt-0.5 text-xs font-medium text-amber-800">{info.waiting} client(s) sans agent</p>}
            </td>
            <td className="px-3 py-3"><div className="flex max-w-44 flex-wrap gap-1">{campaignSources(campaign).map(source => <span key={source} className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-800">{source}</span>)}</div></td>
            <td className="px-3 py-3"><ActionsMenu label={`Changer le statut de ${campaign.name}`} groups={statusActions(campaign)}
              triggerClass="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg transition hover:opacity-75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              text={<span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_LOOK[status].badge}`}>{TASK_STATUSES[status]}</span>} />
              {info.reached && <p className="mt-1.5 whitespace-nowrap text-xs font-semibold text-emerald-700">✓ Objectifs atteints</p>}</td>
            {/* One line per agent, at the same height in the four columns. */}
            <td className="px-3 py-3">{info.agents.map(agent => <div key={agent.id} className="h-10"><p className="max-w-40 truncate font-medium text-text-strong" title={agent.name}>{agent.name}</p>
              <p className="whitespace-nowrap text-xs text-text-muted">{agent.remaining} à appeler</p></div>)}</td>
            {[['called', 'Appelés'], ['interested', 'Intéressés'], ['booked', 'Bookings']].map(([key, text]) => <td key={key} className="px-3 py-3">
              {info.agents.map(agent => { const value = agent.progress[key], goal = agent.targets[key], ok = goal > 0 && value >= goal;
                return <div key={agent.id} className="h-10 w-28" aria-label={`${text}, ${agent.name} : ${value} sur ${goal || 'aucun objectif'}`}>
                  <p className={`font-semibold ${ok ? 'text-emerald-700' : 'text-text-strong'}`}>{value} / {goal || '—'}{ok ? ' ✓' : ''}</p>
                  <span className="mt-1 block h-1.5 rounded-full bg-[#DCE5ED]"><span className={`block h-1.5 rounded-full ${ok ? 'bg-emerald-600' : 'bg-brand'}`} style={{ width: `${goal ? Math.min(100, (value / goal) * 100) : 0}%` }} /></span>
                </div>; })}
            </td>)}
            <td className="bg-surface px-3 py-3 md:sticky md:-right-1 md:shadow-[inset_1px_0_0_#D9E3EC]"><ActionsMenu label={`Actions pour ${campaign.name}`} groups={actions(campaign)} /></td>
          </tr>; })}
        </tbody>
      </table>
    </div>}
    {editing && <CampaignForm initial={editing} campaigns={campaigns} sources={sources} users={users} leads={leads} booked={booked} onClose={() => setEditing(null)}
      onSaved={({ campaign, attached, assigned, warning }) => { done(`Task « ${campaign.name} » enregistrée${attached ? ` · ${attached} client(s) ajoutés (${assigned} attribués, ${attached - assigned} en attente)` : ''}.`); if (warning) setError(warning); }} />}
    {deleting && <DeleteModal campaign={deleting} clients={summary.get(deleting.id)?.clients || 0} onClose={() => setDeleting(null)} onDone={done} />}
  </section>;
}
