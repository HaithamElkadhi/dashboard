import { useEffect, useMemo, useRef, useState } from 'react';
import { ContactForm } from '../facebookAds/ContactModal.jsx';
import { PhoneIcon, CalendarIcon, WhatsAppIcon, UserIcon } from '../icons.jsx';
import { qualification } from '../../lib/facebookAds.js';
import { buildQueue, queueOverview, dayStats, tunisDay, tunisNow, agentGoal, sessionPace, milestoneCrossed } from '../../lib/smartProspection.js';

// Layout and colours follow the "Ma prospection, nouvelle interface" mock-up.
const NAVY = '#06284A';
const KIND = {
  recall: item => `Rappel prévu à ${item.recallAt.slice(11)}`,
  followup: () => 'À suivre, lead chaud à relancer',
  retry: item => `Relance n°${item.attempt}, n’a pas répondu la dernière fois`,
  new: () => 'Nouveau, premier appel',
  early: item => `En avance · ${item.reason}`,
};
const SHORT = { recall: 'Rappel', followup: 'À suivre', retry: 'Relance', new: 'Nouveau', early: 'En avance' };
const MILESTONES = { 25: '🚀 25 % de l’objectif, bon départ !', 50: '🔥 La moitié de l’objectif !', 75: '💪 75 %, plus que quelques appels !', 100: '🎯 Objectif du jour atteint, bravo !' };
const when = value => value ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const hhmm = value => new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const nameOf = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
const initialsOf = lead => ((lead.firstName?.[0] || '') + (lead.lastName?.[0] || '')).toUpperCase() || '?';
const profileDone = lead => Boolean(lead.lastName && lead.age != null && lead.age !== '' && lead.city && lead.diplomas?.length && lead.studyFields?.length);
const clock = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
const typing = event => ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || event.target.isContentEditable;
const ghost = 'min-h-11 rounded-lg px-3 font-medium text-text-muted hover:bg-surface hover:text-text-strong';
const kbd = 'rounded px-1.5 py-0.5 text-xs font-normal';

function Avatar({ lead, size }) {
  const box = size === 'lg' ? 'h-24 w-24 text-4xl sm:h-[104px] sm:w-[104px]' : 'h-12 w-12 text-xl';
  const shift = size === 'lg' ? 'left-5 top-5 sm:left-[26px] sm:top-[26px]' : 'left-3 top-3';
  return <div aria-hidden="true" className={`relative flex-none ${size === 'lg' ? 'h-[116px] w-[116px] sm:h-[130px] sm:w-[130px]' : 'h-[60px] w-[60px]'}`}>
    <div className={`absolute ${shift} ${box} bg-[#66C6EE]`} />
    <div className={`absolute left-0 top-0 flex items-center justify-center bg-white font-semibold text-[#06284A] ${box}`}>{initialsOf(lead)}</div>
  </div>;
}

// Goal shown as segments (at most 10), like the mock-up.
function Meter({ label, value, goal, color }) {
  const count = Math.max(1, Math.min(goal || 1, 10));
  const filled = goal ? Math.min(count, Math.floor((value / goal) * count)) : 0;
  return <div className="flex min-w-[200px] flex-1 flex-col gap-2">
    <div className="flex items-baseline justify-between"><span className="font-medium">{label}</span>
      <span className="text-lg font-semibold text-[#06284A]">{value}{goal ? ` / ${goal}` : ''}{goal && value >= goal ? ' ✅' : ''}</span></div>
    <div className="flex gap-[5px]" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={goal || undefined}>
      {Array.from({ length: count }, (_, index) => <span key={index} className="h-3 flex-1 rounded-[3px] transition-colors duration-300" style={{ background: index < filled ? color : '#D5E0EA' }} />)}
    </div>
  </div>;
}

export default function SmartSession({ campaign, leads, booked, bookedToday, currentUser, notice: pageNotice, onRefresh, onLeadSaved, onBook, onWhatsApp, onClose, canConvert = () => false, onConvert, campaigns = [], queueSizes = new Map(), onSwitchCampaign }) {
  // Qualified (under 35 with at least the Bac), not yet in Students: offer "Convertir en lead".
  const convertible = lead => Boolean(onConvert) && qualification(lead) === 'qualified' && canConvert(lead);
  const agent = useMemo(() => ({ id: currentUser.id, name: currentUser.displayName }), [currentUser]);
  const [tick, setTick] = useState(0);
  // Recalls become due as time passes: recompute the queue every minute.
  useEffect(() => { const timer = setInterval(() => setTick(value => value + 1), 60000); return () => clearInterval(timer); }, []);
  // Other people's writes (recalls for me, imports, reassignments): reload every 3 minutes.
  useEffect(() => { const timer = setInterval(() => onRefresh(), 180000); return () => clearInterval(timer); }, [onRefresh]);
  const agentNames = useMemo(() => new Set(campaign.agents.map(item => item.name)), [campaign.agents]);
  const [skipped, setSkipped] = useState([]), [pinned, setPinned] = useState(null), [paused, setPaused] = useState(false);
  // 'list': all my prospects with their buttons; 'flow': one contact at a time (« Commencer »).
  const [mode, setMode] = useState('list'), [search, setSearch] = useState('');
  const [calling, setCalling] = useState(null); // { lead, channel, startedAt }
  const [toast, setToast] = useState(''), [toastLead, setToastLead] = useState(null), [cheer, setCheer] = useState(''), [seconds, setSeconds] = useState(0);
  const [startedAt] = useState(() => new Date().toISOString());

  const queueOptions = useMemo(() => ({ agent, now: tunisNow(), nowMs: Date.now(), booked, agentNames, includeRecalls: campaign.includeRecalls }),
    [agent, booked, agentNames, campaign.includeRecalls, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const sourceLeads = useMemo(() => leads.filter(lead => lead.source === campaign.source), [leads, campaign.source]);
  // Queue, held back for now (recall later, retry in a few hours, called today) and closed (booked, refused…):
  // every client given to me shows somewhere, with the reason.
  const overview = useMemo(() => queueOverview(sourceLeads, queueOptions), [sourceLeads, queueOptions]);
  const { due: queue, later, closed } = overview;
  // Picked lead first, skipped leads last.
  const ordered = useMemo(() => {
    const rest = [...queue.filter(item => !skipped.includes(item.lead.id)), ...skipped.map(id => queue.find(item => item.lead.id === id)).filter(Boolean)];
    // A held-back lead can be called early by picking it.
    const early = later.find(item => item.lead.id === pinned) || closed.find(item => item.lead.id === pinned);
    const first = rest.find(item => item.lead.id === pinned) || (early && { lead: early.lead, kind: 'early', reason: early.reason });
    return first ? [first, ...rest.filter(item => item.lead.id !== first.lead.id)] : rest;
  }, [queue, later, closed, skipped, pinned]);
  const current = ordered[0];
  const next = ordered.slice(1);

  const today = tunisDay(new Date().toISOString());
  const myCalls = useMemo(() => leads.flatMap(lead => (lead.history || []).map(item => ({ ...item, leadName: nameOf(lead) })))
    .filter(item => item.calledById === agent.id && item.at && tunisDay(item.at) === today).sort((a, b) => b.at.localeCompare(a.at)), [leads, agent.id, today]);
  const stats = useMemo(() => dayStats(myCalls, { agentId: agent.id, day: today, bookedToday }), [myCalls, agent.id, today, bookedToday]);
  const goal = agentGoal(campaign, agent.id);
  const pace = useMemo(() => sessionPace(myCalls.map(item => item.at), goal.calls), [myCalls, goal.calls, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const thisSession = myCalls.filter(item => item.at >= startedAt).length;
  const left = Math.max(0, goal.calls - stats.calls);
  const assignedToMe = useMemo(() => leads.some(lead => lead.campaignId === campaign.id && lead.assignedToId === agent.id), [leads, campaign.id, agent.id]);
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

  // Call timer.
  useEffect(() => {
    if (!calling) return undefined;
    setSeconds(0);
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - calling.startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [calling]);

  const call = (channel, lead = current?.lead, recall = false) => { if (!lead) return; setToast(''); setToastLead(null); setCalling({ lead, channel, recall, startedAt: Date.now() }); };
  const skip = () => { if (!current) return; setPinned(null); setSkipped(list => [...list.filter(id => id !== current.lead.id), current.lead.id]); setToast(`${nameOf(current.lead)} passe en fin de file`); };

  // Keyboard: T = phone, W = WhatsApp, P = pass (only while waiting for the next call).
  const keys = useRef({});
  keys.current = { current, calling, paused, call, skip, mode };
  useEffect(() => {
    const onKey = event => {
      const k = keys.current;
      if (k.mode !== 'flow' || !k.current || k.calling || k.paused || typing(event) || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      // The agent dials on their own device: the buttons only note the channel and open the result form.
      if (key === 't') k.call('Téléphone');
      else if (key === 'w') k.call('WhatsApp');
      else if (key === 'p') k.skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const headline = left > 0 ? `Encore ${left} appel${left > 1 ? 's' : ''} aujourd’hui` : stats.calls >= goal.calls * 1.25 ? 'Au-delà de l’objectif, journée record 🏆' : 'Objectif d’appels atteint 🎯';
  const subline = stats.calls === 0 ? 'C’est parti : premier appel ?' : left > 0 && pace?.finishAt ? `À ce rythme, objectif vers ${pace.finishAt}` : '';

  const topBar = <div className="flex flex-wrap items-center justify-between gap-2">
    {campaigns.length > 1 && onSwitchCampaign
      ? <div role="tablist" aria-label="Mes campagnes" className="flex flex-wrap gap-2">
        {campaigns.map(item => { const on = item.id === campaign.id; return <button key={item.id} type="button" role="tab" aria-selected={on} onClick={() => onSwitchCampaign(item.id)}
          className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium ${on ? 'border-[#06284A] bg-[#06284A] text-white' : 'border-[#D9E3EC] bg-white text-text-strong hover:bg-[#F3F7FA]'}`}>
          {item.name}<span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${on ? 'bg-white/15' : 'bg-[#DDEFF9] text-[#06284A]'}`}>{item.source}</span>
          <span className={`text-xs ${on ? 'text-[#A9DDF5]' : 'text-text-muted'}`}>{queueSizes.get(item.id) ?? 0} à appeler</span>
        </button>; })}
      </div>
      : <div className="flex items-center gap-2 font-medium text-text-muted"><span>{campaign.name}</span>
        <span className="rounded px-2 py-0.5 text-xs font-semibold" style={{ background: '#DDEFF9', color: NAVY }}>{campaign.source}</span></div>}
    <div className="flex gap-1 text-sm">
      {mode === 'flow' && !calling && <button type="button" className={ghost} onClick={() => { setMode('list'); setPaused(false); }}>← Liste</button>}
      <button type="button" className={ghost} onClick={onRefresh}>Actualiser</button>
      {mode === 'flow' && <button type="button" className={ghost} onClick={() => { setCalling(null); setPaused(value => !value); }}>{paused ? 'Reprendre' : 'Pause'}</button>}
      <button type="button" className={ghost} onClick={onClose}>Quitter</button>
    </div>
  </div>;

  const goals = <div className="flex flex-wrap items-end gap-x-10 gap-y-5">
    <div className="min-w-0 flex-[1_1_300px]">
      <h1 className="text-[28px] font-semibold leading-tight tracking-tight" style={{ color: NAVY }}>{headline}</h1>
      {subline && <p className="mt-1 text-sm text-text-muted">{subline}</p>}
    </div>
    <div className="flex min-w-0 flex-[2_1_460px] flex-wrap gap-x-8 gap-y-4">
      <Meter label="Appels" value={stats.calls} goal={goal.calls} color={NAVY} />
      <Meter label="Intéressés" value={stats.interested} goal={goal.interested} color="#217A50" />
    </div>
  </div>;

  const closedSummary = Object.entries(closed.reduce((acc, item) => ({ ...acc, [item.reason]: (acc[item.reason] || 0) + 1 }), {})).map(([reason, n]) => `${n} ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`).join(', ');
  const laterShown = later.filter(item => item.lead.id !== current?.lead.id);
  const closedShown = closed.filter(item => item.lead.id !== current?.lead.id);
  const aside = <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-6">
    <div>
      <h2 className="mb-2.5 text-lg font-semibold" style={{ color: NAVY }}>Ensuite ({next.length})</h2>
      <div className="overflow-hidden rounded-xl border border-[#D9E3EC] bg-white">
        {next.slice(0, 6).map(item => <button key={item.lead.id} type="button" onClick={() => { setPinned(item.lead.id); setToast(''); }}
          className="flex min-h-16 w-full items-center gap-3 border-b border-[#E6EDF3] px-4 py-2.5 text-left last:border-0 hover:bg-[#F3F7FA]">
          <span aria-hidden="true" className="flex h-9 w-9 flex-none items-center justify-center text-[15px] font-semibold" style={{ background: '#DDEFF9', color: NAVY }}>{initialsOf(item.lead)}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium" style={{ color: NAVY }}>{nameOf(item.lead)}</span>
            <span className="block text-[13px] text-text-muted">{SHORT[item.kind]}{item.kind === 'recall' ? ` ${item.recallAt.slice(11)}` : ''}</span></span>
          <span aria-hidden="true" className="text-text-muted">›</span>
        </button>)}
        {next.length > 6 && <p className="px-4 py-3 text-sm text-text-muted">+{next.length - 6} autres</p>}
        {!next.length && <p className="px-4 py-5 text-text-muted">Plus personne après ce contact.</p>}
      </div>
    </div>
    {closedShown.length > 0 && <details className="group">
      <summary className="cursor-pointer list-none text-lg font-semibold" style={{ color: NAVY }}>Terminés ({closedShown.length}) <span className="text-sm font-normal text-text-muted group-open:hidden">· voir</span></summary>
      <div className="mt-2.5 overflow-hidden rounded-xl border border-[#D9E3EC] bg-white">
        {closedShown.map(item => <button key={item.lead.id} type="button" title="Appeler quand même" onClick={() => { setPinned(item.lead.id); setPaused(false); setToast(''); }}
          className="flex min-h-14 w-full items-center gap-3 border-b border-[#E6EDF3] px-4 py-2 text-left last:border-0 hover:bg-[#F3F7FA]">
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium" style={{ color: NAVY }}>{nameOf(item.lead)}</span>
            <span className="block text-[13px] text-text-muted">{item.reason}</span></span>
          <span className="text-xs font-medium text-[#1B6FA8]">Appeler</span>
        </button>)}
      </div>
    </details>}
    {laterShown.length > 0 && <div>
      <h2 className="mb-2.5 text-lg font-semibold" style={{ color: NAVY }}>Plus tard ({laterShown.length})</h2>
      <div className="overflow-hidden rounded-xl border border-[#D9E3EC] bg-white">
        {laterShown.slice(0, 6).map(item => <button key={item.lead.id} type="button" title="Appeler maintenant" onClick={() => { setPinned(item.lead.id); setPaused(false); setToast(''); }}
          className="flex min-h-14 w-full items-center gap-3 border-b border-[#E6EDF3] px-4 py-2 text-left last:border-0 hover:bg-[#F3F7FA]">
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium" style={{ color: NAVY }}>{nameOf(item.lead)}</span>
            <span className="block text-[13px] text-text-muted">{item.reason}</span></span>
          <span className="text-xs font-medium text-[#1B6FA8]">Appeler</span>
        </button>)}
        {laterShown.length > 6 && <p className="px-4 py-3 text-sm text-text-muted">+{laterShown.length - 6} autres</p>}
      </div>
    </div>}
    <div>
      <h2 className="mb-2.5 text-lg font-semibold" style={{ color: NAVY }}>Aujourd’hui</h2>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 border-b border-[#D9E3EC] pb-3.5">
        {[['Joints', stats.calls ? `${stats.reached} (${reachRate} %)` : '0'], ['Bookés', stats.booked], ['Rythme', pace ? `${pace.perHour} / h` : '—'], ['Cette session', thisSession]].map(([label, value]) =>
          <div key={label}><div className="text-[13px] text-text-muted">{label}</div><div className="text-lg font-semibold" style={{ color: NAVY }}>{value}</div></div>)}
      </div>
      {myCalls.slice(0, 8).map(item => <div key={item.id} className="flex justify-between gap-3 border-b border-[#D9E3EC] py-2.5">
        <span className="min-w-0 truncate font-medium">{item.leadName}</span>
        <span className="flex-none text-text-muted">{item.status || (item.reachable === 'Injoignable' ? 'Injoignable' : item.detail === 'Rappeler' ? 'À rappeler' : item.detail)} · {hhmm(item.at)}</span>
      </div>)}
    </div>
  </aside>;

  const toastBar = (toast || cheer) && <div role="status" className="sticky bottom-4 flex flex-wrap items-center gap-x-4 gap-y-1 self-center rounded-lg py-1.5 pl-5 pr-2 font-medium text-white shadow-[0_8px_24px_rgba(6,40,74,.25)]" style={{ background: NAVY }}>
    <span className="py-2">{cheer || toast}</span>
    {!cheer && toastLead && convertible(toastLead) && <button type="button" className="min-h-11 rounded-md bg-[#66C6EE] px-3 text-sm font-semibold" style={{ color: NAVY }}
      onClick={() => { onConvert(toastLead); setToast(''); setToastLead(null); }}>Convertir en lead</button>}
    <button type="button" aria-label="Fermer" className="h-11 w-11 rounded-md text-xl" onClick={() => { setToast(''); setToastLead(null); setCheer(''); }}>×</button>
  </div>;

  const shell = children => <div className="-mx-1 flex flex-col gap-5 rounded-2xl bg-[#F3F7FA] p-4 text-[#23384C] sm:p-6">{children}</div>;

  // ---- Call in progress: result form inline.
  if (calling) {
    const { lead } = calling;
    return shell(<>
      {topBar}
      {pageNotice}
      <section aria-label="Appel en cours" className="overflow-hidden rounded-xl border border-[#D9E3EC] bg-white">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4 px-4 py-5 text-white sm:px-8" style={{ background: NAVY }}>
          <Avatar lead={lead} />
          <div className="min-w-0 flex-[1_1_150px]">
            <h2 className="break-words text-[26px] font-semibold leading-tight">{nameOf(lead)}</h2>
            <div className="text-[#D5E3EF]">{lead.phone}{calling.channel ? ` · via ${calling.channel}` : ''}</div>
          </div>
          <div className="text-[26px] font-semibold tabular-nums" aria-label="Durée de l’appel">{clock(seconds)}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[#6E8AA6] px-4 text-[15px] font-semibold hover:bg-white/10" onClick={() => onWhatsApp(lead)}><WhatsAppIcon size={18} />Envoyer un message</button>
            <button type="button" className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[#6E8AA6] px-4 text-[15px] font-semibold hover:bg-white/10" onClick={() => onBook(lead)}><CalendarIcon size={18} />Booker</button>
            {convertible(lead) && <button type="button" className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-[#66C6EE] px-4 text-[15px] font-semibold" style={{ color: NAVY }} onClick={() => onConvert(lead)}><UserIcon size={18} />Convertir en lead</button>}
          </div>
        </div>
        <div className="px-4 py-6 sm:px-8">
          <ContactForm key={`${lead.id}-${calling.recall ? 'recall' : 'call'}`} lead={lead} channel={calling.channel || undefined} startWithRecall={calling.recall} currentUser={currentUser} defaultAssigneeId={currentUser.id}
            canConvert={onConvert ? canConvert : undefined}
            onCancel={() => setCalling(null)} onSaved={(result, { convert } = {}) => {
              onLeadSaved(result);
              setSkipped(list => list.filter(id => id !== result.lead.id));
              setPinned(null); setCalling(null);
              setToast(result.task ? `${nameOf(result.lead)} : rappel ajouté pour ${result.task.assignee}` : `${nameOf(result.lead)} : ${result.lead.lastContact}`);
              setToastLead(result.lead);
              if (convert) onConvert({ ...result.lead, history: [result.call, ...(lead.history || [])] });
            }} />
          {lead.history?.length > 0 && <details className="mt-6 border-t border-[#D9E3EC] pt-4 text-sm">
            <summary className="cursor-pointer font-semibold" style={{ color: NAVY }}>Historique ({lead.history.length})</summary>
            <ol className="mt-2 space-y-2">{lead.history.map(item => <li key={item.id} className="rounded-lg border border-[#D9E3EC] px-3 py-2">
              <p className="font-medium">{item.label || `${item.reachable} – ${item.detail}`}{item.status ? ` · ${item.status}` : ''}</p>
              <p className="text-xs text-text-muted">{when(item.at)}{item.calledBy ? ` · ${item.calledBy}` : ''}{item.channel ? ` · ${item.channel}` : ''}</p>
              {item.note && <p className="mt-1 whitespace-pre-line">{item.note}</p>}
            </li>)}</ol>
          </details>}
        </div>
      </section>
      {toastBar}
    </>);
  }

  // ---- List: every prospect given to me, with its buttons; « Commencer » starts the one-by-one flow.
  if (mode === 'list') {
    const words = search.trim().toLowerCase();
    const match = item => !words || [nameOf(item.lead), item.lead.phone, item.lead.city].join(' ').toLowerCase().includes(words);
    const groups = [
      ['À appeler', queue.filter(match).map(item => ({ ...item, why: item.kind === 'recall' ? `Rappel à ${item.recallAt.slice(11)}` : SHORT[item.kind] }))],
      ['Plus tard', later.filter(match).map(item => ({ ...item, why: item.reason }))],
      ['Terminés', closed.filter(match).map(item => ({ ...item, why: item.reason }))],
    ];
    const total = queue.length + later.length + closed.length;
    const rowButton = 'inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold';
    return shell(<>
      {topBar}
      {goals}
      {pageNotice}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl px-5 py-5 text-white sm:px-8" style={{ background: NAVY }}>
        <div><h2 className="text-xl font-semibold">{queue.length ? `${queue.length} client${queue.length > 1 ? 's' : ''} à appeler maintenant` : 'Personne à appeler maintenant'}</h2>
          <p className="text-sm text-[#A9DDF5]">« Commencer » vous présente les clients un par un, dans le bon ordre.</p></div>
        <button type="button" disabled={!queue.length} onClick={() => { setMode('flow'); setPaused(false); setPinned(null); }}
          className="inline-flex min-h-[52px] items-center gap-2 rounded-lg bg-[#66C6EE] px-7 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-50" style={{ color: NAVY }}>▶ Commencer</button>
      </section>
      <section aria-label="Mes prospects" className="overflow-hidden rounded-xl border border-[#D9E3EC] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EDF3] px-4 py-3">
          <h2 className="text-lg font-semibold" style={{ color: NAVY }}>Mes prospects ({total})</h2>
          {total > 6 && <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Rechercher nom, téléphone, ville" aria-label="Rechercher un prospect"
            className="min-h-10 w-64 rounded-lg border border-[#D9E3EC] px-3 text-sm focus:border-[#06284A] focus:outline-none" />}
        </div>
        {!total && <p className="px-4 py-8 text-center text-text-muted">{assignedToMe ? 'Aucun prospect.' : `Aucun client de « ${campaign.name} » ne vous est encore attribué. L’admin peut en ajouter dans l’onglet Campagnes.`}</p>}
        {groups.map(([title, items]) => items.length > 0 && <div key={title}>
          <h3 className="bg-[#F3F7FA] px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">{title} ({items.length})</h3>
          <ul className="divide-y divide-[#E6EDF3]">{items.map(item => { const last = item.lead.history?.[0];
            return <li key={item.lead.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center text-sm font-semibold" style={{ background: '#DDEFF9', color: NAVY }}>{initialsOf(item.lead)}</span>
              <span className="min-w-0 flex-[1_1_220px]">
                <span className="flex flex-wrap items-center gap-2"><span className="text-[15px] font-semibold" style={{ color: NAVY }}>{nameOf(item.lead)}</span>
                  {item.lead.status && <span className="rounded-full bg-[#DDEFF9] px-2 py-0.5 text-[11px] font-semibold" style={{ color: NAVY }}>{item.lead.status}</span>}
                  {qualification(item.lead) === 'qualified' && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Qualifié</span>}</span>
                <span className="block text-[13px] text-text-muted">{[item.lead.phone, item.why, last && `dernier appel ${when(last.at)}`].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                <button type="button" className={`${rowButton} bg-[#66C6EE]`} style={{ color: NAVY }} onClick={() => call('Téléphone', item.lead)} aria-label={`Appeler ${nameOf(item.lead)}`}><PhoneIcon size={16} />Appeler</button>
                <button type="button" className={`${rowButton} bg-[#217A50] text-white`} onClick={() => call('WhatsApp', item.lead)} aria-label={`WhatsApp ${nameOf(item.lead)}`}><WhatsAppIcon size={16} />WhatsApp</button>
                <button type="button" className={`${rowButton} border border-[#D9E3EC] bg-white`} style={{ color: NAVY }} onClick={() => call('', item.lead, true)} aria-label={`Fixer un rappel pour ${nameOf(item.lead)}`}>⏰ Rappel</button>
                <button type="button" className={`${rowButton} border border-[#D9E3EC] bg-white`} style={{ color: NAVY }} onClick={() => onBook(item.lead)} aria-label={`Booking pour ${nameOf(item.lead)}`}><CalendarIcon size={16} />Booking</button>
                {convertible(item.lead) && <button type="button" className={`${rowButton} border border-[#66C6EE] bg-white`} style={{ color: NAVY }} onClick={() => onConvert(item.lead)}><UserIcon size={16} />Convertir</button>}
              </span>
            </li>; })}</ul>
        </div>)}
      </section>
      {toastBar}
    </>);
  }

  // ---- Paused, or nobody left.
  if (paused || !current) return shell(<>
    {topBar}
    {goals}
    {pageNotice}
    <main className="flex flex-wrap items-stretch gap-5">
      <section className="flex min-w-0 flex-[999_1_560px] flex-col items-center justify-center gap-3 rounded-xl border border-[#D9E3EC] bg-white px-6 py-16 text-center">
        <h2 className="text-[28px] font-semibold" style={{ color: NAVY }}>{paused ? 'En pause' : !assignedToMe ? 'Aucun client attribué' : 'File terminée 🎉'}</h2>
        <p className="mb-3 max-w-md text-base">{paused ? 'Votre file vous attend.' : !assignedToMe ? `Aucun client de « ${campaign.name} » ne vous est encore attribué. L’admin peut en ajouter avec « Ajouter / attribuer des clients » dans l’onglet Campagnes.` : `${stats.calls} appel${stats.calls > 1 ? 's' : ''} aujourd’hui, dont ${stats.interested} intéressé${stats.interested > 1 ? 's' : ''}. ${later.length ? ` ${later.length} client${later.length > 1 ? 's' : ''} reviendr${later.length > 1 ? 'ont' : 'a'} plus tard (voir « Plus tard »), vous pouvez ${later.length > 1 ? 'les' : 'l’'}appeler dès maintenant.` : ''}${closedSummary ? ` Terminés : ${closedSummary}.` : ''}${!later.length && !closed.length ? ' Les rappels et relances reviendront ici à leur heure.' : ''}`}</p>
        {paused && current && <button type="button" className="min-h-[52px] rounded-lg px-7 text-base font-semibold text-white" style={{ background: NAVY }} onClick={() => setPaused(false)}>Reprendre les appels</button>}
        <button type="button" className="text-sm font-medium underline-offset-2 hover:underline" style={{ color: NAVY }} onClick={() => { setMode('list'); setPaused(false); }}>← Retour à la liste</button>
      </section>
      {aside}
    </main>
    {toastBar}
  </>);

  // ---- Ready: who to call now.
  const { lead } = current;
  const lastCall = lead.history?.[0];
  return shell(<>
    {topBar}
    {goals}
    {pageNotice}
    <main className="flex flex-wrap items-stretch gap-5">
      <section aria-label="Contact à appeler" className="flex min-w-0 flex-[999_1_560px] flex-col justify-between gap-8 rounded-xl p-5 text-white sm:p-9" style={{ background: NAVY }}>
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium text-[#A9DDF5]">{KIND[current.kind](current)}</span>
          <button type="button" onClick={skip} className="inline-flex min-h-11 items-center gap-2.5 rounded-lg border border-[#4B6886] px-3.5 text-sm font-medium hover:bg-white/10">Passer <span className={`${kbd} bg-[#23456A]`}>P</span></button>
        </div>
        <div className="flex flex-wrap items-center gap-x-9 gap-y-6">
          <Avatar lead={lead} size="lg" />
          <div className="min-w-0 flex-[1_1_220px]">
            <h2 className="break-words text-[clamp(36px,4.4vw,60px)] font-semibold leading-[1.1] tracking-tight">{nameOf(lead)}</h2>
            <div className="mt-2 text-xl text-[#D5E3EF]">{lead.phone}</div>
            <div className="mt-1 text-[#A9DDF5]">{profileDone(lead) ? 'Profil complet' : 'Profil à compléter'}{lead.status ? ` · ${lead.status}` : ''}{qualification(lead) === 'qualified' ? ' · Qualifié ✓' : ''}</div>
            {convertible(lead) && <button type="button" onClick={() => onConvert(lead)} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#66C6EE] px-4 text-sm font-semibold text-[#A9DDF5] hover:bg-white/10">
              <UserIcon size={16} />Convertir en lead Students</button>}
          </div>
        </div>
        {(lastCall || lead.note) && <div className="space-y-1 rounded-lg bg-white/5 px-4 py-3 text-sm text-[#D5E3EF]">
          {lastCall && <p>Dernier appel {when(lastCall.at)} : {lastCall.label || `${lastCall.reachable} – ${lastCall.detail}`}{lastCall.note ? ` · « ${lastCall.note} »` : ''}</p>}
          {lead.note && <p className="whitespace-pre-line">{lead.note}</p>}
        </div>}
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => call('Téléphone')} className="flex min-h-[76px] items-center justify-center gap-3.5 rounded-lg bg-[#66C6EE] text-[22px] font-semibold hover:brightness-95" style={{ color: NAVY }}>
              <PhoneIcon size={26} />Téléphone <span className={`${kbd} bg-[#A9DDF5]`}>T</span></button>
            <button type="button" onClick={() => call('WhatsApp')} className="flex min-h-[76px] items-center justify-center gap-3.5 rounded-lg bg-[#217A50] text-[22px] font-semibold text-white hover:brightness-110">
              <WhatsAppIcon size={26} />WhatsApp <span className={`${kbd} bg-white/20`}>W</span></button>
          </div>
          <button type="button" className="text-sm text-[#A9DDF5] underline-offset-2 hover:underline" onClick={() => call('')}>Saisir un résultat sans appeler</button>
        </div>
      </section>
      {aside}
    </main>
    {toastBar}
  </>);
}
