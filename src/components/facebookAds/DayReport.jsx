import { useMemo, useState } from 'react';
import Modal from '../Modal.jsx';
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon, PhoneIcon, ReceiptIcon, UserIcon, PencilIcon } from '../icons.jsx';
import { addDays, compareLabel, crmEvents, dayName, dayReport, daySentences, plural, reportText } from '../../lib/crmReport.js';
import { leadDisplayName } from '../../lib/facebookAds.js';
import { tunisNow } from '../../lib/smartProspection.js';
import { bookingStage } from '../../lib/facebookAdsMatching.js';

// One accent for what counts (people reached), a quiet gray for the rest.
const REACHED = '#2a78d6', OTHER = '#b8c8d9';
const STAGES = { upcoming: ['Prévu', 'bg-violet-50 text-violet-800'], past: ['À noter', 'bg-amber-50 text-amber-900'], done: ['Fait', 'bg-emerald-50 text-emerald-800'], absent: ['Absent', 'bg-amber-50 text-amber-900'], cancelled: ['Annulé', 'bg-red-50 text-red-800'] };
const cardClass = 'rounded-xl border border-border bg-surface p-4';
const nameOf = lead => leadDisplayName(lead) || lead.phone;

function Tile({ label, value, hint, previous, base }) {
  const gap = previous == null ? null : value - previous;
  return <div className={cardClass}>
    <p className="text-sm text-text-muted">{label}</p>
    <p className="mt-1 flex items-baseline gap-2"><span className="text-3xl font-semibold leading-none text-text-strong">{value.toLocaleString('fr-FR')}</span>
      {gap !== null && <span title={`${base} : ${previous}`} className={`text-sm font-medium ${gap > 0 ? 'text-emerald-700' : gap < 0 ? 'text-red-700' : 'text-text-muted'}`}>{gap > 0 ? `▲ ${gap}` : gap < 0 ? `▼ ${-gap}` : '='}</span>}</p>
    <p className="mt-1.5 min-h-4 text-xs text-text-muted">{hint}</p>
  </div>;
}

// Calls of each hour: people reached at the bottom, the others above.
function HoursChart({ hours }) {
  const max = Math.max(...hours.map(row => row.calls)), top = Math.max(2, Math.ceil(max / 2) * 2);
  return <>
    <div className="mb-3 flex gap-4 text-xs text-text-muted" aria-hidden="true">
      {[[REACHED, 'Joints'], [OTHER, 'Pas joints']].map(([color, text]) => <span key={text} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />{text}</span>)}
    </div>
    <div className="relative h-36 pl-7" aria-hidden="true">
      {[top, top / 2, 0].map(tick => <div key={tick} className="absolute inset-x-0 flex items-center" style={{ bottom: `${(tick / top) * 100}%`, transform: 'translateY(50%)' }}>
        <span className="w-7 text-xs tabular-nums text-text-muted">{tick}</span><span className="h-px flex-1 bg-border" /></div>)}
      <div className="relative flex h-full">
        {hours.map(row => <div key={row.hour} className="group relative flex h-full flex-1 flex-col items-center justify-end">
          {row.calls > row.reached && <div className="w-3/5 max-w-6 rounded-t" style={{ height: `${((row.calls - row.reached) / top) * 100}%`, background: OTHER, marginBottom: row.reached ? 2 : 0 }} />}
          {row.reached > 0 && <div className={`w-3/5 max-w-6 ${row.calls > row.reached ? '' : 'rounded-t'}`} style={{ height: `${(row.reached / top) * 100}%`, background: REACHED }} />}
          <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-strong shadow-lg group-hover:block">
            <strong>{row.hour} h – {row.hour + 1} h</strong><br />{plural(row.calls, 'appel')}, {plural(row.reached, 'joint')}</div>
        </div>)}
      </div>
    </div>
    <div className="mt-1.5 flex pl-7 text-xs tabular-nums text-text-muted" aria-hidden="true">{hours.map((row, index) => <span key={row.hour} className="flex-1 text-center">{index % 2 ? '' : `${row.hour}h`}</span>)}</div>
    <div className="sr-only"><table><caption>Appels par heure</caption><thead><tr><th>Heure</th><th>Appels</th><th>Joints</th></tr></thead>
      <tbody>{hours.filter(row => row.calls).map(row => <tr key={row.hour}><td>{row.hour} h</td><td>{row.calls}</td><td>{row.reached}</td></tr>)}</tbody></table></div>
  </>;
}

const EVENTS = {
  call: event => [PhoneIcon, event.call.reachable === 'Joignable' ? 'text-emerald-700' : 'text-red-700', nameOf(event.lead), [event.call.detail || event.call.label || 'Appel', event.call.status].filter(Boolean).join(' · ')],
  activity: event => [PencilIcon, 'text-violet-700', nameOf(event.lead), event.call.label || 'Activité'],
  booking: event => [CalendarIcon, 'text-sky-700', nameOf(event.lead), 'Booking pris'],
  invoice: event => [ReceiptIcon, 'text-emerald-700', nameOf(event.lead), 'Facture créée'],
  lead: event => [UserIcon, 'text-text-muted', event.count > 1 ? `${event.count} nouveaux leads` : nameOf(event.lead), event.count > 1 ? event.lead.source : `Nouveau lead · ${event.lead.source}`],
};

/** What happened in the CRM on one day, in numbers. `todo`: [{ key, label, count, onSelect }] left to do now. */
export default function DayReport({ leads, person = '', bookings, invoices, loading, todo, onOpenLead, onClose }) {
  const now = tunisNow(), today = now.slice(0, 10);
  const [day, setDay] = useState(today), [copied, setCopied] = useState('');
  const events = useMemo(() => crmEvents({ leads, bookings, invoices: invoices || [] }), [leads, bookings, invoices]);
  const report = useMemo(() => dayReport(events, day, now), [events, day, now]);
  const meetings = useMemo(() => bookings.filter(({ booking }) => booking.dateTime && tunisNow(new Date(booking.dateTime)).startsWith(day))
    .sort((a, b) => a.booking.dateTime.localeCompare(b.booking.dateTime)), [bookings, day]);
  const [headline, ...sentences] = daySentences(report);
  const base = compareLabel(report), before = report.previous || {};
  const go = next => { setDay(next); setCopied(''); };
  const weekMax = Math.max(1, ...report.week.map(item => item.calls)), topCalls = report.agents[0]?.calls || 1;
  async function copy() {
    try { await navigator.clipboard.writeText(reportText(report, person)); setCopied('Copié'); } catch { setCopied('Copie impossible'); }
  }
  const arrow = 'grid h-9 w-9 place-items-center rounded-lg bg-white/10 transition hover:bg-white/20 disabled:opacity-30';

  return <Modal title="Rapport" subtitle={loading ? 'Mise à jour…' : person ? `Seulement les ${person}, jour par jour` : 'Ce qui s’est passé dans le CRM, jour par jour'} size="xl" onClose={onClose}>
    <div className="space-y-4">
      <section className="grid grid-cols-1 gap-5 rounded-2xl bg-[#06284A] p-5 text-white md:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label="Jour précédent" className={arrow} onClick={() => go(addDays(day, -1))}><ChevronLeftIcon size={18} /></button>
            <button type="button" aria-label="Jour suivant" className={arrow} disabled={day >= today} onClick={() => go(addDays(day, 1))}><ChevronRightIcon size={18} /></button>
            <h3 className="ml-1 text-base font-medium first-letter:uppercase">{report.isToday ? `Aujourd’hui, ${dayName(day)}` : dayName(day)}</h3>
            {!report.isToday && <button type="button" className="rounded-lg bg-white/10 px-2.5 py-1.5 text-sm hover:bg-white/20" onClick={() => go(today)}>Aujourd’hui</button>}
          </div>
          <div aria-live="polite"><p className="mt-4 text-xl font-semibold leading-snug sm:text-2xl">{headline}</p>
            {sentences.length > 0 && <p className="mt-2 text-sm leading-relaxed text-white/80">{sentences.join(' ')}</p>}</div>
          <button type="button" onClick={copy} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-white px-3 text-sm font-medium text-[#06284A] hover:bg-white/90"><CopyIcon size={16} />{copied || 'Copier pour WhatsApp'}</button>
        </div>
        <div>
          <p className="mb-2 text-xs text-white/70">Appels par jour</p>
          <div className="flex h-32 gap-1.5">
            {report.week.map(item => <button key={item.day} type="button" aria-pressed={item.day === day} aria-label={`${dayName(item.day)} : ${plural(item.calls, 'appel')}`} onClick={() => go(item.day)}
              className="flex min-w-0 flex-1 flex-col md:w-9 md:flex-none items-center justify-end rounded-lg pb-1 hover:bg-white/10">
              <span className={`mb-1 text-xs tabular-nums ${item.day === day ? 'font-semibold' : 'text-white/60'}`}>{item.calls}</span>
              <span className="flex w-full flex-1 items-end justify-center"><span className={`w-3/5 max-w-5 rounded-t ${item.day === day ? 'bg-[#66C6EE]' : 'bg-white/30'}`} style={{ height: `max(2px, ${(item.calls / weekMax) * 100}%)` }} /></span>
              <span className={`mt-1 text-xs ${item.day === day ? 'font-semibold' : 'text-white/70'}`}>{dayName(item.day, { weekday: 'short' }).replace('.', '')}</span></button>)}
          </div>
        </div>
      </section>

      <section aria-label="Chiffres du jour">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <Tile label="Appels" value={report.calls} previous={before.calls} base={base} hint={report.called ? plural(report.called, 'personne') : ''} />
          <Tile label="Joints" value={report.reached} previous={before.reached} base={base} hint={report.called ? `${report.reachedRate} % des appelés` : ''} />
          <Tile label="Intéressés" value={report.interested} previous={before.interested} base={base} hint={`${report.hesitant} hésitent · ${report.refused} non${report.lost ? ` · ${plural(report.lost, 'perdu')}` : ''}`} />
          <Tile label="Bookings pris" value={report.bookings} previous={before.bookings} base={base} />
          <Tile label="Nouveaux leads" value={report.newLeads} previous={before.newLeads} base={base} />
          {invoices ? <Tile label="Factures" value={report.invoices} previous={before.invoices} base={base} /> : <div className={cardClass}><p className="text-sm text-text-muted">Factures</p><p className="mt-1 text-sm text-text-muted">Non chargées</p></div>}
        </div>
        {base && <p className="mt-2 text-xs text-text-muted">▲ ▼ comparé à {base}.</p>}
      </section>

      {report.calls > 0 && <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className={cardClass}><h3 className="mb-2 font-semibold text-text-strong">Appels par heure</h3><HoursChart hours={report.hours} /></section>
        <section className={cardClass}><h3 className="mb-3 font-semibold text-text-strong">Équipe</h3>
          <ul className="max-h-48 space-y-3.5 overflow-y-auto scroll-thin">{report.agents.map(agent => <li key={agent.name}>
            <p className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-medium text-text-strong">{agent.name}</span><span className="shrink-0 text-xs text-text-muted">{plural(agent.reached, 'joint')} · {plural(agent.interested, 'intéressé')}</span></p>
            <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><div className="h-3 rounded-r" style={{ width: `${(agent.calls / topCalls) * 100}%`, background: REACHED }} /></div><span className="w-20 text-right text-sm font-semibold tabular-nums text-text-strong">{plural(agent.calls, 'appel')}</span></div>
          </li>)}</ul></section>
      </div>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className={cardClass}><h3 className="mb-3 font-semibold text-text-strong">Fil de la journée</h3>
          {report.timeline.length ? <ol className="max-h-64 overflow-y-auto scroll-thin">{report.timeline.map(event => {
            const [Icon, tone, title, detail] = EVENTS[event.kind](event);
            const row = <><span className="w-11 shrink-0 text-xs tabular-nums text-text-muted">{event.when.slice(11)}</span><Icon size={16} className={`shrink-0 ${tone}`} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-text-strong">{title}</span><span className="block truncate text-xs text-text-muted">{[detail, event.by].filter(Boolean).join(' · ')}</span></span></>;
            return <li key={`${event.kind}${event.id}`}>{event.count > 1 ? <div className="flex items-center gap-2.5 px-2 py-1.5">{row}</div>
              : <button type="button" onClick={() => onOpenLead(event.lead)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-canvas">{row}</button>}</li>;
          })}</ol> : <p className="text-sm text-text-muted">Rien d’enregistré.</p>}</section>
        <div className="space-y-4">
          <section className={cardClass}><h3 className="mb-3 font-semibold text-text-strong">Réunions du jour</h3>
            {meetings.length ? <ul className="max-h-40 space-y-2 overflow-y-auto scroll-thin">{meetings.map(({ booking, lead }) => {
              const [text, tone] = STAGES[bookingStage(booking, Date.now())];
              return <li key={booking.id} className="flex items-center gap-2.5 text-sm"><span className="w-11 shrink-0 text-xs tabular-nums text-text-muted">{booking.noTime ? '—' : tunisNow(new Date(booking.dateTime)).slice(11)}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-text-strong">{nameOf(lead)}</span><span className={`rounded-md px-2 py-0.5 text-xs font-medium ${tone}`}>{text}</span></li>;
            })}</ul> : <p className="text-sm text-text-muted">Aucune réunion.</p>}</section>
          {report.isToday && <section className={cardClass}><h3 className="mb-3 font-semibold text-text-strong">Reste à faire</h3>
            <div className="grid grid-cols-2 gap-2">{todo.map(item => <button key={item.key} type="button" disabled={!item.count} onClick={item.onSelect}
              className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2 text-left transition enabled:hover:border-brand disabled:opacity-50"><span className="text-xl font-semibold text-text-strong">{item.count}</span><span className="text-xs leading-tight text-text-muted">{item.label}</span></button>)}</div></section>}
        </div>
      </div>
    </div>
  </Modal>;
}
