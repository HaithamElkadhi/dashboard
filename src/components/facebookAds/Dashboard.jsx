import { useMemo, useState } from 'react';
import { PERIODS, computeMetrics } from '../../lib/facebookAdsMetrics.js';
import { STATUS_STYLES } from './badges.jsx';

const number = value => value == null ? '—' : value.toLocaleString('fr-FR');
const rate = value => value == null ? '—' : `${value} %`;

function Tile({ label, value, hint, tone = '', icon: Icon }) {
  return <div className={`flex min-w-0 flex-col gap-1 rounded-xl border p-4 ${tone || 'border-border bg-surface'}`}>
    <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">{Icon && <Icon size={14} />}{label}</p>
    <p className="text-2xl font-semibold tabular-nums text-text-strong">{value}</p>
    {hint && <p className="text-xs text-text-muted">{hint}</p>}
  </div>;
}

export default function FacebookAdsDashboard({ leads, loading }) {
  const [period, setPeriod] = useState('7d');
  const [showAgents, setShowAgents] = useState(false);
  const m = useMemo(() => computeMetrics(leads, period), [leads, period]);
  const periodLabel = PERIODS.find(item => item.id === period).label.toLowerCase();

  return <section aria-labelledby="fb-dashboard-title" className="space-y-4 rounded-2xl border border-border bg-canvas/40 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="fb-dashboard-title" className="text-base font-semibold text-text-strong">Tableau de bord{loading ? <span className="ml-2 text-xs font-normal text-text-muted">Chargement…</span> : null}</h2>
      <div role="group" aria-label="Période" className="inline-flex rounded-lg border border-border bg-surface p-1">
        {PERIODS.map(item => <button key={item.id} type="button" aria-pressed={period === item.id} onClick={() => setPeriod(item.id)}
          className={`min-h-9 rounded-md px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${period === item.id ? 'bg-brand text-white' : 'text-text-strong hover:bg-canvas'}`}>{item.label}</button>)}
      </div>
    </div>

    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Activité · {periodLabel}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Tile label="Nouveaux leads" value={number(m.newLeads)} />
        <Tile label="Appels" value={number(m.calls)} hint={`${number(m.contactedLeads)} leads contactés`} />
        <Tile label="Joignables" value={rate(m.reachableRate)} hint={`${number(m.reachable)} sur ${number(m.calls)} appels`} />
        <Tile label="Ont pu parler" value={number(m.talked)} />
        <Tile label="Rappels à venir" value={number(m.upcomingRecalls)} hint="Dernier contact = Rappeler" />
      </div>
    </div>

    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Pipeline · {number(m.totalLeads)} leads au total</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Object.entries(m.status).map(([status, count]) => <Tile key={status} label={status} value={number(count)} icon={STATUS_STYLES[status].icon} tone={STATUS_STYLES[status].className} />)}
        <Tile label="Qualifiés" value={number(m.qualification.qualified)} hint={m.qualifiedRate == null ? 'Âge à compléter' : `${m.qualifiedRate} % des leads avec âge`} tone="border-emerald-200 bg-emerald-50 text-emerald-800" />
        <Tile label="Qualifiés intéressés" value={number(m.qualifiedInterested)} hint="Priorité pour la suite" tone="border-brand/30 bg-brand/5" />
        <Tile label="Jamais contactés" value={number(m.neverContacted)} hint={m.qualification.incomplete ? `${number(m.qualification.incomplete)} à compléter (âge)` : undefined} />
      </div>
    </div>

    <div>
      <button type="button" aria-expanded={showAgents} onClick={() => setShowAgents(value => !value)} className="text-sm font-medium text-brand hover:underline">
        {showAgents ? 'Masquer le détail par conseiller' : 'Voir le détail par conseiller'}
      </button>
      {showAgents && (m.agents.length ? <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[560px] text-left text-sm">
          <caption className="sr-only">Activité par conseiller, {periodLabel}</caption>
          <thead className="bg-canvas text-xs uppercase text-text-muted"><tr>
            {['Conseiller', 'Leads ajoutés', 'Appels', 'Joignables', 'Intéressés', 'Rappels'].map((label, index) => <th key={label} className={`px-4 py-2.5 font-medium ${index ? 'text-right' : ''}`}>{label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-border">
            {m.agents.map(row => <tr key={row.name}>
              <td className="px-4 py-2.5 font-medium text-text-strong">{row.name}</td>
              {[row.added, row.calls, row.reachable, row.interested, row.recalls].map((value, index) => <td key={index} className="px-4 py-2.5 text-right tabular-nums">{number(value)}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div> : <p className="mt-3 text-sm text-text-muted">Aucune activité sur la période.</p>)}
    </div>
  </section>;
}
