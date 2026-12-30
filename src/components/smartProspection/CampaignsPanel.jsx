import { useEffect, useMemo, useState } from 'react';
import Modal from '../Modal.jsx';
import ActionsMenu from '../ActionsMenu.jsx';
import { CheckCircleIcon, ClockIcon, PencilIcon, PhoneIcon, TrashIcon } from '../icons.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';
import LeadPicker from './LeadPicker.jsx';
import { NO_FILTERS } from '../../lib/crmFilters.js';
import { campaignError, buildQueue, isOpenLead, tunisNow, agentProgress, campaignSources, deal, evenSplit, taskName, taskStatus, statusChange, taskLeads, TASK_STATUSES } from '../../lib/smartProspection.js';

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
const emptyForm = () => ({ name: '', source: '', agents: [], goalCalls: 40, goalInterested: 5, start: new Date().toLocaleDateString('sv-SE'), end: '', status: 'Active', includeRecalls: true });
const frDate = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR', { dateStyle: 'medium' }) : '';

const Help = ({ children }) => <p className="text-xs text-text-muted">{children}</p>;


const STEPS = ['Leads', 'Agents', 'Objectifs'];
// Suggested goals for n clients to call: about 30 % interested, 10 % booked (at least 1 each).
const suggested = { interested: n => (n ? Math.min(n, Math.max(1, Math.round(n * 0.3))) : 0), booked: n => (n ? Math.min(n, Math.max(1, Math.round(n * 0.1))) : 0) };
const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

/** Sends the chosen leads to the task, in requests of at most 200 leads. */
async function sendLeads(campaignId, dealt) {
  const items = [...dealt], total = { attached: 0, skipped: 0 };
  for (let index = 0; index < items.length; index += 200) {
    const groups = new Map();
    for (const [id, agentId] of items.slice(index, index + 200)) groups.set(agentId, [...(groups.get(agentId) || []), id]);
    const result = await smartProspectionApi({ action: 'attach', id: campaignId, groups: [...groups].map(([agentId, leadIds]) => ({ agentId, leadIds })) });
    total.attached += result.attached; total.skipped += result.skipped || 0;
  }
  return total;
}

// Three steps: which leads (free ones only), who calls them, the goals. The name is written by itself.
function CampaignForm({ initial, campaigns, users, leads, flags, booked, onClose, onSaved }) {
  const creating = !initial.id;
  const [form, setForm] = useState(initial);
  const [name, setName] = useState(creating ? null : initial.name); // null: the automatic one
  const [filters, setFilters] = useState({ ...NO_FILTERS, booked: 'no' }), [selected, setSelected] = useState(() => new Set());
  const [shares, setShares] = useState(null); // agent id → number of leads; null: split evenly
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [step, setStep] = useState(0), [reached, setReached] = useState(creating ? 0 : STEPS.length - 1);
  const set = key => event => setForm(previous => ({ ...previous, [key]: event.target.value }));
  const toggleAgent = user => { setShares(null); setForm(previous => ({ ...previous, agents: previous.agents.some(agent => agent.id === user.id)
    ? previous.agents.filter(agent => agent.id !== user.id)
    : [...previous.agents, { id: user.id, name: user.displayName }] })); };
  const select = next => { setShares(null); setSelected(next); };

  const free = useMemo(() => leads.filter(lead => !lead.assignedToId), [leads]);
  const available = useMemo(() => free.filter(isOpenLead).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')), [free]);
  // Somebody may have taken a ticked lead since.
  const chosen = useMemo(() => available.filter(lead => selected.has(lead.id)), [available, selected]);
  const ticked = useMemo(() => new Set(chosen.map(lead => lead.id)), [chosen]);
  // Leads each agent already has in this task.
  const current = useMemo(() => new Map(form.agents.map(agent => [agent.id, creating ? 0 : leads.filter(lead => isOpenLead(lead) && lead.campaignId === initial.id && lead.assignedToId === agent.id).length])), [creating, form.agents, leads, initial.id]);
  const inTask = creating ? 0 : leads.filter(lead => lead.campaignId === initial.id && lead.assignedToId).length;
  const split = shares || evenSplit(chosen.length, form.agents.map(agent => agent.id));
  const setShare = (id, value) => setShares({ ...split, [id]: Math.max(0, Math.floor(Number(value) || 0)) });
  const left = chosen.length - form.agents.reduce((sum, agent) => sum + (split[agent.id] || 0), 0);
  const automatic = taskName({ leads: chosen, statusOf: lead => flags.get(lead.id)?.status || '', agents: form.agents, start: form.start, taken: campaigns.filter(item => item.id !== initial.id).map(item => item.name) });
  const finalName = name === null ? automatic : name;

  // Leads each agent will call: already held + chosen now. That is their call goal.
  const clientsOf = id => (current.get(id) || 0) + (split[id] || 0);
  const [targets, setTargets] = useState(() => Object.fromEntries(initial.agents.map(agent => [agent.id, { interested: agent.goalInterested, booked: agent.goalBooked }])));
  const target = (id, key) => { const n = clientsOf(id), value = targets[id]?.[key]; return value === undefined || value === '' ? suggested[key](n) : Math.min(n, Number(value)); };
  const setTarget = (id, key, value) => setTargets(previous => ({ ...previous, [id]: { ...previous[id], [key]: value === '' ? '' : Math.max(0, Math.floor(Number(value) || 0)) } }));
  const toCampaign = () => {
    const goals = form.agents.map(agent => clientsOf(agent.id)), top = Math.max(1, ...goals);
    return {
      ...form, name: finalName, goalCalls: top, goalInterested: Math.min(Number(form.goalInterested || 0), top),
      agents: form.agents.map((agent, index) => ({ id: agent.id, name: agent.name, goalCalls: goals[index] || undefined,
        goalInterested: goals[index] ? target(agent.id, 'interested') : undefined, goalBooked: goals[index] ? target(agent.id, 'booked') : undefined })),
    };
  };
  // What blocks leaving a step, or ''.
  function stepError(index) {
    if (index === 0) return creating && !chosen.length ? 'Cochez au moins un lead.' : '';
    if (index === 1) {
      if (!form.agents.length) return 'Choisissez au moins un agent.';
      return left > 0 ? `Il reste ${plural(left, 'lead')} à répartir.` : left < 0 ? `${plural(-left, 'lead')} en trop : vous en avez choisi ${chosen.length}.` : '';
    }
    if (!form.start) return 'Choisissez la date de début.';
    if (form.end && form.end < form.start) return 'La date de fin doit suivre la date de début.';
    return finalName.trim() ? '' : 'Donnez un nom à la task.';
  }
  function goTo(index) {
    if (busy) return;
    if (index > step) for (let i = step; i < index; i += 1) { const problem = stepError(i); if (problem) { setStep(i); setError(problem); return; } }
    setError(''); setStep(index); setReached(previous => Math.max(previous, index));
  }
  async function save() {
    if (busy) return;
    for (let i = 0; i < STEPS.length; i += 1) { const problem = stepError(i); if (problem) { setStep(i); setError(problem); return; } }
    const campaign = toCampaign(), invalid = campaignError(campaign);
    if (invalid) { setError(invalid); return; }
    const dealt = deal(chosen.map(lead => lead.id), form.agents.map(agent => [agent.id, split[agent.id] || 0]));
    setBusy(true); setError('');
    let saved;
    try {
      saved = await smartProspectionApi(creating ? { action: 'create', campaign } : { action: 'update', id: initial.id, campaign });
    } catch (err) { setError(err.message); setBusy(false); return; }
    let added = { attached: 0, skipped: 0 }, warning = '';
    if (dealt.size) {
      try { added = await sendLeads(saved.campaign.id, dealt); }
      catch (err) { warning = `Task ${creating ? 'créée' : 'enregistrée'}, mais l’ajout des leads s’est arrêté : ${err.message} Ouvrez la task avec Modifier et cochez les leads restants.`; }
      if (added.skipped) warning = `${plural(added.skipped, 'lead')} non ajouté${added.skipped > 1 ? 's' : ''} : quelqu’un vient de les recevoir.`;
    }
    setBusy(false);
    onSaved({ campaign: saved.campaign, attached: added.attached, warning });
  }
  const last = step === STEPS.length - 1;

  return <Modal title={creating ? 'Nouvelle task' : 'Modifier la task'} subtitle={chosen.length || !creating ? finalName : 'Son nom s’écrit tout seul.'} size="xl" onClose={() => { if (!busy) onClose(); }}>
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
          <h3 className="text-lg font-semibold text-text-strong">{creating ? 'Quels leads appeler ?' : 'Ajouter des leads ?'}</h3>
          <Help>Seulement les leads qui ne sont assignés à personne.{inTask > 0 && ` Les ${inTask} leads déjà dans la task y restent.`}</Help>
          <LeadPicker leads={available} hidden={free.length - available.length} flags={flags} booked={booked} filters={filters} onFilters={setFilters} selected={ticked} onSelect={select} />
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
          {form.agents.length > 0 && chosen.length > 0 && <div className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-text-strong">{plural(chosen.length, 'lead')} à répartir</p>
              {shares && <button type="button" className="text-sm font-medium text-brand hover:underline" onClick={() => setShares(null)}>Répartir équitablement</button>}</div>
            {form.agents.map(agent => <label key={agent.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-text-strong">{agent.name}{current.get(agent.id) > 0 && <span className="text-text-muted"> · {current.get(agent.id)} déjà</span>}</span>
              <input type="number" min="0" max={chosen.length} aria-label={`Leads pour ${agent.name}`} disabled={form.agents.length === 1} value={split[agent.id] ?? 0} onChange={event => setShare(agent.id, event.target.value)} className={`${inputClass} !w-24 text-right`} />
            </label>)}
            {left !== 0 && <p className="text-sm font-medium text-amber-800">{stepError(1)}</p>}
          </div>}
        </>}

        {step === 2 && <>
          <h3 className="text-lg font-semibold text-text-strong">Quand, et quels objectifs ?</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Date de début"><input className={inputClass} type="date" value={form.start} onChange={set('start')} /></Field>
            <Field label="Date de fin (facultatif)"><input className={inputClass} type="date" value={form.end} min={form.start || undefined} onChange={set('end')} /></Field>
          </div>
          {form.agents.some(agent => clientsOf(agent.id)) && <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-canvas text-xs uppercase text-text-muted"><tr>
                <th className="px-3 py-2 text-left">Agent</th><th className="px-3 py-2 text-right">Leads à appeler</th><th className="px-3 py-2 text-right">Intéressés visés</th><th className="px-3 py-2 text-right">Bookings visés</th>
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
            </table>
          </div>}
          <Field label="Nom de la task"><input className={inputClass} value={finalName} maxLength={100} onChange={event => setName(event.target.value)} /></Field>
          {creating && name !== null && name !== automatic && <button type="button" className="text-sm font-medium text-brand hover:underline" onClick={() => setName(null)}>Remettre le nom automatique</button>}
        </>}
      </section>

      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex items-center gap-2 border-t border-border pt-4">
        {chosen.length > 0 && <span className="text-sm text-text-muted">{plural(chosen.length, 'lead')} choisi{chosen.length > 1 ? 's' : ''}</span>}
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

export default function CampaignsPanel({ campaigns, leads, flags, booked, onChanged }) {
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
      const open = leads.filter(lead => lead.campaignId === campaign.id && isOpenLead(lead));
      const agentIds = new Set(campaign.agents.map(agent => agent.id));
      const agentNames = new Set(campaign.agents.map(agent => agent.name));
      const agents = campaign.agents.map(agent => {
        return { ...agent, ...agentProgress(campaign, agent.id, leads, booked),
          remaining: buildQueue(taskLeads(campaign, open), { agent, now, nowMs, booked, agentNames, includeRecalls: campaign.includeRecalls }).length };
      });
      result.set(campaign.id, {
        agents, reached: agents.length > 0 && agents.every(agent => agent.reached),
        waiting: open.filter(lead => !agentIds.has(lead.assignedToId)).length,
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
      const invalid = campaignError(next);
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
        <p className="text-sm text-text-muted">Une task = les leads que vous choisissez, les agents qui les appellent et leurs objectifs.</p></div>
      <button type="button" className={primaryClass} onClick={() => { setNotice(''); setEditing(emptyForm()); }}>+ Nouvelle task</button>
    </div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <ErrorMessage>{error}</ErrorMessage>
    {!campaigns.length && <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center">
      <p className="font-medium text-text-strong">Aucune task pour l’instant.</p>
      <p className="mt-1 text-sm text-text-muted">Créez-en une : cochez des leads, puis choisissez vos agents.</p>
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
    {editing && <CampaignForm initial={editing} campaigns={campaigns} users={users} leads={leads} flags={flags} booked={booked} onClose={() => setEditing(null)}
      onSaved={({ campaign, attached, warning }) => { done(`Task « ${campaign.name} » enregistrée${attached ? ` · ${plural(attached, 'lead')} ajouté${attached > 1 ? 's' : ''}` : ''}.`); if (warning) setError(warning); }} />}
    {deleting && <DeleteModal campaign={deleting} clients={summary.get(deleting.id)?.clients || 0} onClose={() => setDeleting(null)} onDone={done} />}
  </section>;
}
