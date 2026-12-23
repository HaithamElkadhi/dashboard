import { useEffect, useMemo, useState } from 'react';
import ContactModal from '../facebookAds/ContactModal.jsx';
import { StatusBadge, QualificationBadge } from '../facebookAds/badges.jsx';
import { buttonClass, primaryClass, actionClasses } from '../prospection/controls.jsx';
import { PhoneIcon, CalendarIcon, WhatsAppIcon } from '../icons.jsx';
import { buildQueue, dayStats, tunisDay, tunisNow, agentGoal } from '../../lib/smartProspection.js';

const BADGES = {
  recall: ['RAPPEL', 'border-amber-300 bg-amber-50 text-amber-900'],
  followup: ['À SUIVRE', 'border-blue-200 bg-blue-50 text-blue-800'],
  retry: ['RELANCE', 'border-red-200 bg-red-50 text-red-800'],
  new: ['NOUVEAU', 'border-emerald-200 bg-emerald-50 text-emerald-800'],
};
const when = value => value ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const badgeText = item => item.kind === 'recall' ? `RAPPEL ${item.recallAt.slice(11)}` : item.kind === 'retry' ? `RELANCE n°${item.attempt}` : BADGES[item.kind][0];

function Counter({ label, value, goal }) {
  return <div className="rounded-lg border border-border bg-surface px-3 py-2">
    <p className="text-xs text-text-muted">{label}</p>
    <p className="text-lg font-semibold text-text-strong">{value}{goal ? <span className="text-sm font-normal text-text-muted"> / {goal}</span> : null}</p>
  </div>;
}

export default function SmartSession({ campaign, leads, booked, bookedToday, currentUser, notice: pageNotice, onRefresh, onLeadSaved, onBook, onWhatsApp, onClose }) {
  const agent = useMemo(() => ({ id: currentUser.id, name: currentUser.displayName }), [currentUser]);
  const [tick, setTick] = useState(0);
  // Recalls become due as time passes: recompute the queue every minute.
  useEffect(() => { const timer = setInterval(() => setTick(value => value + 1), 60000); return () => clearInterval(timer); }, []);
  // Other people's writes (recalls for me, imports, reassignments): reload every 3 minutes.
  useEffect(() => { const timer = setInterval(() => onRefresh(), 180000); return () => clearInterval(timer); }, [onRefresh]);
  const agentNames = useMemo(() => new Set(campaign.agents.map(item => item.name)), [campaign.agents]);
  const [skipped, setSkipped] = useState([]), [contacting, setContacting] = useState(null), [finished, setFinished] = useState(false), [notice, setNotice] = useState('');
  const queue = useMemo(() => buildQueue(leads.filter(lead => lead.source === campaign.source), { agent, now: tunisNow(), nowMs: Date.now(), booked, agentNames, includeRecalls: campaign.includeRecalls }),
    [leads, campaign.source, campaign.includeRecalls, agent, booked, agentNames, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Skipped leads go to the end of this session's queue.
  const ordered = useMemo(() => [...queue.filter(item => !skipped.includes(item.lead.id)), ...skipped.map(id => queue.find(item => item.lead.id === id)).filter(Boolean)], [queue, skipped]);
  const current = ordered[0];
  const stats = useMemo(() => dayStats(leads.flatMap(lead => lead.history || []), { agentId: agent.id, day: tunisDay(new Date().toISOString()), bookedToday }),
    [leads, agent.id, bookedToday, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const goal = agentGoal(campaign, agent.id);
  const percent = goal.calls ? Math.min(100, Math.round((stats.calls / goal.calls) * 100)) : 0;

  const bar = <div className="space-y-2 rounded-xl border border-border bg-canvas p-3">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold text-text-strong">Smart Prospection · {campaign.name}</h2>
      <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-800">{campaign.source}</span>
      <div className="ml-auto flex gap-2">
        <button type="button" className={buttonClass} onClick={onRefresh}>Actualiser</button>
        {!finished && <button type="button" className={buttonClass} onClick={() => setFinished(true)}>Terminer</button>}
        <button type="button" className={buttonClass} onClick={onClose}>Retour au CRM</button>
      </div>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      <Counter label="Appels" value={stats.calls} goal={goal.calls} />
      <Counter label="Joints" value={stats.reached} />
      <Counter label="Intéressés" value={stats.interested} goal={goal.interested || null} />
      <Counter label="Bookés" value={stats.booked} />
      <Counter label="Restants" value={queue.length} />
    </div>
    <div className="h-2 rounded-full bg-surface" role="progressbar" aria-valuenow={stats.calls} aria-valuemin={0} aria-valuemax={goal.calls} aria-label="Appels du jour">
      <div className={`h-2 rounded-full ${percent >= 100 ? 'bg-emerald-600' : 'bg-brand'}`} style={{ width: `${percent}%` }} />
    </div>
    {pageNotice}
  </div>;

  if (finished || !current) return <div className="space-y-4">
    {bar}
    <div className="rounded-xl border border-border bg-surface p-6 text-center">
      <p className="text-lg font-semibold text-text-strong">{current ? 'Session terminée' : 'Plus personne à appeler pour l’instant 🎉'}</p>
      <p className="mt-2 text-sm text-text-muted">Aujourd’hui : {stats.calls} appel(s) sur {goal.calls}, {stats.reached} joint(s), {stats.interested} intéressé(s), {stats.booked} booké(s).</p>
      {!current && <p className="mt-1 text-sm text-text-muted">Les rappels à venir et les relances apparaîtront ici à leur heure.</p>}
      {finished && current && <button type="button" className={`${primaryClass} mt-4`} onClick={() => setFinished(false)}>Reprendre</button>}
    </div>
  </div>;

  const { lead } = current;
  const [, badgeClass] = BADGES[current.kind];
  const name = [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
  return <div className="space-y-4">
    {bar}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <article className="space-y-4 rounded-xl border border-border bg-surface p-5" aria-label={`Lead à appeler : ${name}`}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={`rounded-md border px-2.5 py-1 text-xs font-bold tracking-wide ${badgeClass}`}>{badgeText(current)}</span>
        <div className="min-w-0 flex-1">
          <p className="text-xl font-semibold text-text-strong">{name}</p>
          <p className="text-sm text-text-muted">{[lead.age != null && `${lead.age} ans`, lead.city, ...(lead.diplomas || [])].filter(Boolean).join(' · ') || '—'}</p>
          <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge status={lead.status} /><QualificationBadge lead={lead} /></div>
        </div>
        <a href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`} className={`${primaryClass} gap-2 text-base`}><PhoneIcon size={18} />{lead.phone}</a>
      </div>
      {lead.note && <p className="whitespace-pre-line rounded-lg bg-canvas p-3 text-sm text-text-strong">{lead.note}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${primaryClass} gap-2`} onClick={() => { setNotice(''); setContacting(lead); }}><PhoneIcon size={16} />Résultat de l’appel</button>
        <button type="button" className={`${actionClasses.whatsapp} gap-2`} onClick={() => onWhatsApp(lead)}><WhatsAppIcon size={16} />WhatsApp</button>
        <button type="button" className={`${actionClasses.import} gap-2`} onClick={() => onBook(lead)}><CalendarIcon size={16} />Booker</button>
        <button type="button" className={`${buttonClass} ml-auto`} onClick={() => setSkipped(previous => [...previous.filter(id => id !== lead.id), lead.id])}>Passer</button>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-text-strong">Historique ({lead.history?.length || 0})</h3>
        {!lead.history?.length ? <p className="text-sm text-text-muted">Jamais appelé.</p> :
          <ol className="space-y-2">{lead.history.map(call => <li key={call.id} className="rounded-lg border border-border px-3 py-2 text-sm">
            <p className="font-medium text-text-strong">{call.label || `${call.reachable} – ${call.detail}`}{call.status ? ` · ${call.status}` : ''}</p>
            <p className="text-xs text-text-muted">{when(call.at)}{call.calledBy ? ` · ${call.calledBy}` : ''}{call.recallDate ? ` · Rappel ${call.recallDate} ${call.recallTime || ''}` : ''}</p>
            {call.note && <p className="mt-1 whitespace-pre-line text-text-strong">{call.note}</p>}
          </li>)}</ol>}
      </div>
    </article>
    {ordered.length > 1 && <p className="text-sm text-text-muted">Ensuite : {ordered.slice(1, 4).map(item => [item.lead.firstName, item.lead.lastName].filter(Boolean).join(' ') || item.lead.phone).join(', ')}{ordered.length > 4 ? '…' : ''}</p>}
    {contacting && <ContactModal lead={contacting} currentUser={currentUser} defaultAssigneeId={currentUser.id} onClose={() => setContacting(null)} onSaved={result => {
      onLeadSaved(result);
      setSkipped(previous => previous.filter(id => id !== result.lead.id));
      setContacting(null);
      setNotice(result.task ? `Enregistré. Rappel ajouté pour ${result.task.assignee}. Lead suivant ↓` : `Enregistré : ${result.lead.lastContact}. Lead suivant ↓`);
    }} />}
  </div>;
}
