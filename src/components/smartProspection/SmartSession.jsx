import { useEffect, useMemo, useRef, useState } from 'react';
import ContactModal from '../facebookAds/ContactModal.jsx';
import { StatusBadge, QualificationBadge } from '../facebookAds/badges.jsx';
import { buttonClass, primaryClass } from '../prospection/controls.jsx';
import { PhoneIcon, CalendarIcon, WhatsAppIcon } from '../icons.jsx';
import { whatsappChatLink } from '../../lib/facebookAds.js';
import { buildQueue, dayStats, tunisDay, tunisNow, agentGoal, sessionPace, milestoneCrossed } from '../../lib/smartProspection.js';

const BADGES = {
  recall: ['RAPPEL', 'border-amber-300 bg-amber-50 text-amber-900', 'Rappel prévu'],
  followup: ['À SUIVRE', 'border-blue-200 bg-blue-50 text-blue-800', 'Lead chaud à relancer'],
  retry: ['RELANCE', 'border-red-200 bg-red-50 text-red-800', 'N’a pas répondu la dernière fois'],
  new: ['NOUVEAU', 'border-emerald-200 bg-emerald-50 text-emerald-800', 'Premier appel'],
};
const MILESTONES = { 25: '🚀 25 % de l’objectif, bon départ !', 50: '🔥 La moitié de l’objectif !', 75: '💪 75 %, plus que quelques appels !', 100: '🎯 Objectif du jour atteint, bravo !' };
const when = value => value ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const badgeText = item => item.kind === 'recall' ? `RAPPEL ${item.recallAt.slice(11)}` : item.kind === 'retry' ? `RELANCE n°${item.attempt}` : BADGES[item.kind][0];
const nameOf = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
const typing = event => ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || event.target.isContentEditable;
const ghost = 'rounded-lg px-3 py-2 font-medium text-text-muted hover:bg-surface hover:text-text-strong';

function Goal({ label, value, goal, tone, children }) {
  const pct = goal ? Math.min(100, (value / goal) * 100) : 0;
  const done = goal > 0 && value >= goal;
  return <div className="space-y-1.5">
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-sm font-medium text-text-muted">{label}</span>
      <span className="text-text-strong"><span className="text-2xl font-bold">{value}</span>{goal ? <span className="text-sm text-text-muted"> / {goal}</span> : null}{done ? ' ✅' : ''}</span>
    </div>
    <div className="relative h-4 overflow-hidden rounded-full bg-surface" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={goal || undefined}>
      <div className={`h-full rounded-full transition-all duration-700 ${done ? 'bg-emerald-500' : tone}`} style={{ width: `${pct}%` }} />
      {[25, 50, 75].map(mark => <span key={mark} aria-hidden="true" className="absolute top-0 h-full w-px bg-canvas/80" style={{ left: `${mark}%` }} />)}
    </div>
    {children}
  </div>;
}

const Chip = ({ label, value, hint }) => <div className="rounded-lg bg-surface px-3 py-2">
  <p className="text-xs text-text-muted">{label}</p>
  <p className="text-base font-semibold text-text-strong">{value}{hint && <span className="ml-1 text-xs font-normal text-text-muted">{hint}</span>}</p>
</div>;

export default function SmartSession({ campaign, leads, booked, bookedToday, currentUser, notice: pageNotice, onRefresh, onLeadSaved, onBook, onWhatsApp, onClose }) {
  const agent = useMemo(() => ({ id: currentUser.id, name: currentUser.displayName }), [currentUser]);
  const [tick, setTick] = useState(0);
  // Recalls become due as time passes: recompute the queue every minute.
  useEffect(() => { const timer = setInterval(() => setTick(value => value + 1), 60000); return () => clearInterval(timer); }, []);
  // Other people's writes (recalls for me, imports, reassignments): reload every 3 minutes.
  useEffect(() => { const timer = setInterval(() => onRefresh(), 180000); return () => clearInterval(timer); }, [onRefresh]);
  const agentNames = useMemo(() => new Set(campaign.agents.map(item => item.name)), [campaign.agents]);
  const [skipped, setSkipped] = useState([]), [contacting, setContacting] = useState(null), [paused, setPaused] = useState(false);
  const [notice, setNotice] = useState(''), [cheer, setCheer] = useState('');
  const [startedAt] = useState(() => new Date().toISOString());
  const queue = useMemo(() => buildQueue(leads.filter(lead => lead.source === campaign.source), { agent, now: tunisNow(), nowMs: Date.now(), booked, agentNames, includeRecalls: campaign.includeRecalls }),
    [leads, campaign.source, campaign.includeRecalls, agent, booked, agentNames, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Skipped leads go to the end of this session's queue.
  const ordered = useMemo(() => [...queue.filter(item => !skipped.includes(item.lead.id)), ...skipped.map(id => queue.find(item => item.lead.id === id)).filter(Boolean)], [queue, skipped]);
  const current = ordered[0];
  const today = tunisDay(new Date().toISOString());
  const myCalls = useMemo(() => leads.flatMap(lead => lead.history || []).filter(item => item.calledById === agent.id && item.at && tunisDay(item.at) === today),
    [leads, agent.id, today]);
  const stats = useMemo(() => dayStats(myCalls, { agentId: agent.id, day: today, bookedToday }), [myCalls, agent.id, today, bookedToday]);
  const goal = agentGoal(campaign, agent.id);
  const pace = useMemo(() => sessionPace(myCalls.map(item => item.at), goal.calls), [myCalls, goal.calls, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const thisSession = myCalls.filter(item => item.at >= startedAt).length;
  const left = Math.max(0, goal.calls - stats.calls);
  const reachRate = stats.calls ? Math.round((stats.reached / stats.calls) * 100) : 0;

  // Cheer when the day crosses 25 / 50 / 75 / 100 % of the call goal.
  const previous = useRef(stats.calls);
  useEffect(() => {
    const step = milestoneCrossed(previous.current, stats.calls, goal.calls);
    previous.current = stats.calls;
    if (!step) return undefined;
    setCheer(MILESTONES[step]);
    const timer = setTimeout(() => setCheer(''), 8000);
    return () => clearTimeout(timer);
  }, [stats.calls, goal.calls]);

  const phoneHref = current ? `tel:${current.lead.phone.replace(/[^\d+]/g, '')}` : '';
  const waHref = current ? whatsappChatLink(current.lead) : null;
  const call = channel => { setNotice(''); setContacting({ lead: current.lead, channel }); };
  const skip = () => current && setSkipped(list => [...list.filter(id => id !== current.lead.id), current.lead.id]);

  // Keyboard: T = phone, W = WhatsApp, P = pass.
  const keys = useRef({});
  keys.current = { current, contacting, paused, phoneHref, waHref, call, skip };
  useEffect(() => {
    const onKey = event => {
      const k = keys.current;
      if (!k.current || k.contacting || k.paused || typing(event) || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 't') { window.location.href = k.phoneHref; k.call('Téléphone'); }
      else if (key === 'w' && k.waHref) { window.open(k.waHref, '_blank', 'noopener'); k.call('WhatsApp'); }
      else if (key === 'p') k.skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const message = stats.calls === 0 ? 'C’est parti : premier appel ?'
    : left > 0 ? `Encore ${left} appel${left > 1 ? 's' : ''}${pace?.finishAt ? ` · à ce rythme, objectif vers ${pace.finishAt}` : ''}`
      : stats.calls >= goal.calls * 1.25 ? '🏆 Au-delà de l’objectif, journée record !' : '🎯 Objectif atteint ! Chaque appel en plus compte.';

  const header = <section className="space-y-4 rounded-2xl border border-border bg-canvas p-4 sm:p-5">
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Ma prospection</p>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-text-strong">{campaign.name}
          <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-800">{campaign.source}</span></h2>
      </div>
      <div className="ml-auto flex gap-1 text-sm">
        <button type="button" className={ghost} onClick={onRefresh} title="Recharger la file">↻ Actualiser</button>
        <button type="button" className={ghost} onClick={() => setPaused(value => !value)}>{paused ? '▶ Reprendre' : '⏸ Pause'}</button>
        <button type="button" className={ghost} onClick={onClose}>✕ Quitter</button>
      </div>
    </div>
    <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
      <Goal label="Appels aujourd’hui" value={stats.calls} goal={goal.calls} tone="bg-brand">
        <p className="text-sm font-medium text-text-strong">{message}</p>
      </Goal>
      <Goal label="Intéressés" value={stats.interested} goal={goal.interested || 0} tone="bg-emerald-500">
        {goal.interested > 0 && stats.interested < goal.interested && <p className="text-sm text-text-muted">Encore {goal.interested - stats.interested} pour l’objectif</p>}
      </Goal>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      <Chip label="Joints" value={stats.reached} hint={stats.calls ? `${reachRate} %` : ''} />
      <Chip label="Bookés" value={stats.booked} />
      <Chip label="Rythme" value={pace ? `${pace.perHour} / h` : '—'} />
      <Chip label="Cette session" value={thisSession} />
      <Chip label="Dans la file" value={queue.length} />
    </div>
    {cheer && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-center text-base font-semibold text-emerald-800">{cheer}</p>}
    {pageNotice}
  </section>;

  if (paused || !current) return <div className="space-y-4">
    {header}
    <div className="rounded-2xl border border-border bg-surface p-8 text-center">
      <p className="text-4xl" aria-hidden="true">{current ? '☕' : '🎉'}</p>
      <p className="mt-2 text-lg font-semibold text-text-strong">{current ? 'En pause' : 'Plus personne à appeler pour l’instant'}</p>
      <p className="mt-1 text-sm text-text-muted">Aujourd’hui : {stats.calls} appel(s) sur {goal.calls} · {stats.reached} joint(s) · {stats.interested} intéressé(s) · {stats.booked} booké(s).</p>
      {!current && <p className="mt-1 text-sm text-text-muted">Les rappels et relances reviennent ici à leur heure.</p>}
      {current && <button type="button" className={`${primaryClass} mt-4`} onClick={() => setPaused(false)}>▶ Reprendre ({queue.length} dans la file)</button>}
    </div>
  </div>;

  const { lead } = current;
  const [, badgeClass, badgeHelp] = BADGES[current.kind];
  const meta = [lead.age != null && lead.age !== '' && `${lead.age} ans`, lead.city, ...(lead.diplomas || [])].filter(Boolean).join(' · ');
  const lastCall = lead.history?.[0];
  return <div className="space-y-4">
    {header}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <article className="space-y-5 rounded-2xl border-2 border-brand/20 bg-surface p-5 shadow-sm" aria-label={`Lead à appeler : ${nameOf(lead)}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-md border px-2.5 py-1 text-xs font-bold tracking-wide ${badgeClass}`}>{badgeText(current)}</span>
            <span className="text-xs text-text-muted">{badgeHelp}</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-text-strong">{nameOf(lead)}</p>
          <p className="font-mono text-base text-text-muted">{lead.phone}</p>
          {meta && <p className="mt-1 text-sm text-text-muted">{meta}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge status={lead.status} /><QualificationBadge lead={lead} /></div>
        </div>
        <button type="button" className={`${buttonClass} !min-h-9 text-sm`} onClick={skip} title="Raccourci : P">Passer ⏭</button>
      </div>

      {lastCall && <p className="rounded-lg bg-canvas px-3 py-2 text-sm text-text-strong"><span className="text-text-muted">Dernier appel {when(lastCall.at)} :</span> {lastCall.label || `${lastCall.reachable} – ${lastCall.detail}`}{lastCall.note ? ` · « ${lastCall.note} »` : ''}</p>}
      {lead.note && <p className="whitespace-pre-line rounded-lg bg-canvas p-3 text-sm text-text-strong">{lead.note}</p>}

      <div>
        <p className="mb-2 text-sm font-semibold text-text-strong">Appeler via</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <a href={phoneHref} onClick={() => call('Téléphone')} className="flex min-h-16 items-center justify-center gap-3 rounded-xl bg-brand px-4 py-3 text-lg font-semibold text-white shadow-sm transition hover:brightness-110">
            <PhoneIcon size={22} />Téléphone<kbd className="ml-1 rounded bg-white/20 px-1.5 text-xs font-normal">T</kbd></a>
          {waHref ? <a href={waHref} target="_blank" rel="noopener noreferrer" onClick={() => call('WhatsApp')} className="flex min-h-16 items-center justify-center gap-3 rounded-xl bg-emerald-600 px-4 py-3 text-lg font-semibold text-white shadow-sm transition hover:brightness-110">
            <WhatsAppIcon size={22} />WhatsApp<kbd className="ml-1 rounded bg-white/20 px-1.5 text-xs font-normal">W</kbd></a>
            : <span className="flex min-h-16 items-center justify-center rounded-xl border border-dashed border-border px-4 text-sm text-text-muted">Numéro non valable pour WhatsApp</span>}
        </div>
        <p className="mt-2 text-xs text-text-muted">L’appel s’ouvre et le formulaire du résultat apparaît tout de suite.</p>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-border pt-4 text-sm">
        <button type="button" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-medium text-emerald-800 hover:bg-emerald-50" onClick={() => onWhatsApp(lead)}><WhatsAppIcon size={16} />Envoyer un message</button>
        <button type="button" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-medium text-brand hover:bg-brand/5" onClick={() => onBook(lead)}><CalendarIcon size={16} />Booker</button>
        <button type="button" className="rounded-lg px-3 py-2 font-medium text-text-muted hover:bg-canvas" onClick={() => call('')}>Saisir un résultat sans appeler</button>
      </div>

      {lead.history?.length > 0 && <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-text-strong">Historique ({lead.history.length})</summary>
        <ol className="mt-2 space-y-2">{lead.history.map(item => <li key={item.id} className="rounded-lg border border-border px-3 py-2">
          <p className="font-medium text-text-strong">{item.label || `${item.reachable} – ${item.detail}`}{item.status ? ` · ${item.status}` : ''}</p>
          <p className="text-xs text-text-muted">{when(item.at)}{item.calledBy ? ` · ${item.calledBy}` : ''}{item.channel ? ` · ${item.channel}` : ''}{item.recallDate ? ` · Rappel ${item.recallDate} ${item.recallTime || ''}` : ''}</p>
          {item.note && <p className="mt-1 whitespace-pre-line text-text-strong">{item.note}</p>}
        </li>)}</ol>
      </details>}
    </article>

    {ordered.length > 1 && <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-text-muted">Ensuite :</span>
      {ordered.slice(1, 4).map(item => <span key={item.lead.id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1">
        <span className={`rounded border px-1.5 text-[10px] font-bold ${BADGES[item.kind][1]}`}>{BADGES[item.kind][0]}</span>{nameOf(item.lead)}</span>)}
      {ordered.length > 4 && <span className="text-text-muted">+{ordered.length - 4}</span>}
      <span className="ml-auto hidden text-xs text-text-muted sm:inline">Raccourcis : T téléphone · W WhatsApp · P passer</span>
    </div>}

    {contacting && <ContactModal lead={contacting.lead} channel={contacting.channel || undefined} currentUser={currentUser} defaultAssigneeId={currentUser.id} onClose={() => setContacting(null)} onSaved={result => {
      onLeadSaved(result);
      setSkipped(list => list.filter(id => id !== result.lead.id));
      setContacting(null);
      setNotice(result.task ? `✔ Enregistré. Rappel ajouté pour ${result.task.assignee}. Lead suivant ↓` : `✔ Enregistré : ${result.lead.lastContact}. Lead suivant ↓`);
    }} />}
  </div>;
}
