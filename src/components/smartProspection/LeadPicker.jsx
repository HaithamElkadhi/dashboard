import { useMemo, useState } from 'react';
import FilterSelect from '../facebookAds/FilterSelect.jsx';
import { StatusBadge } from '../facebookAds/badges.jsx';
import { SearchIcon } from '../icons.jsx';
import { buttonClass, inputClass } from '../prospection/controls.jsx';
import { CRM_STATUSES, LEAD_SOURCES, sourceLabel } from '../../lib/facebookAds.js';
import { NO_FILTERS, NO_STATUS, filterLeads } from '../../lib/crmFilters.js';
import { bookedReason } from '../../lib/smartProspection.js';

const PAGE = 100;
const leadName = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
const dayFr = value => (value ? new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: 'Africa/Tunis' }) : '');
const countBy = (leads, key) => { const counts = new Map(); for (const lead of leads) counts.set(key(lead), (counts.get(key(lead)) || 0) + 1); return counts; };

/** Same filters as the CRM, then tick the leads. `leads`: the ones that can be chosen; the ticks stay when a filter changes. */
export default function LeadPicker({ leads, hidden, flags, booked, filters, onFilters, selected, onSelect }) {
  const [limit, setLimit] = useState(PAGE), [first, setFirst] = useState('');
  const sources = useMemo(() => [...countBy(leads, lead => lead.source)].sort((a, b) => b[1] - a[1]), [leads]);
  const statuses = useMemo(() => countBy(leads, lead => flags.get(lead.id)?.status || NO_STATUS), [leads, flags]);
  const shown = useMemo(() => filterLeads(leads, filters, flags), [leads, filters, flags]);
  const set = key => value => { setLimit(PAGE); onFilters({ ...filters, [key]: value }); };
  const add = list => onSelect(new Set([...selected, ...list.map(lead => lead.id)]));
  const toggle = id => { const next = new Set(selected); if (next.has(id)) next.delete(id); else next.add(id); onSelect(next); };
  const picked = shown.filter(lead => selected.has(lead.id)).length, all = shown.length > 0 && picked === shown.length;
  const free = shown.filter(lead => !selected.has(lead.id));
  const takeFirst = () => { add(free.slice(0, Number(first))); setFirst(''); };
  const filtering = Object.keys(NO_FILTERS).some(key => filters[key] !== NO_FILTERS[key]);

  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <label className="relative min-w-0 grow basis-full sm:basis-48">
        <SearchIcon size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
        <input type="search" aria-label="Rechercher un lead" placeholder="Nom, téléphone, email, ville" value={filters.query} onChange={event => set('query')(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} className={`${inputClass} h-11 !border-border-strong !pl-10`} />
      </label>
      <FilterSelect label="Source des leads" value={filters.source} onChange={set('source')}>
        <option value="all">Source : toutes</option>{sources.map(([id, count]) => <option key={id} value={id}>{sourceLabel(id)} ({count})</option>)}
      </FilterSelect>
      <FilterSelect label="Statut des leads" value={filters.status} onChange={set('status')}>
        <option value="all">Statut : tous</option>
        {[...CRM_STATUSES, NO_STATUS].filter(id => statuses.has(id) || filters.status === id).map(id => <option key={id} value={id}>{id === NO_STATUS ? 'Sans statut' : id} ({statuses.get(id) || 0})</option>)}
      </FilterSelect>
      <FilterSelect label="Qualification des leads" value={filters.qualification} onChange={set('qualification')}>
        <option value="all">Qualification : toutes</option><option value="qualified">Qualifié</option><option value="incomplete">À qualifier</option>
      </FilterSelect>
      <FilterSelect label="Booking des leads" value={filters.booked} onChange={set('booked')}>
        <option value="all">Booking : tous</option><option value="yes">Booké</option><option value="no">Non booké</option>
      </FilterSelect>
      <FilterSelect label="Facturation des leads" value={filters.converted} onChange={set('converted')}>
        <option value="all">Facturation : tous</option><option value="yes">Facturé</option><option value="no">Non facturé</option>
      </FilterSelect>
      <FilterSelect label="Activité des leads" value={filters.activity} onChange={set('activity')}>
        <option value="all">Activité : toutes</option><option value="today">Aujourd’hui</option><option value="week">Cette semaine</option><option value="month">Ce mois</option><option value="none">Jamais contacté</option>
      </FilterSelect>
    </div>

    <div className="rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-canvas px-3 py-2">
        <label className="flex min-h-9 items-center gap-2 text-sm font-medium text-text-strong">
          <input type="checkbox" checked={all} disabled={!shown.length} onChange={() => (all ? onSelect(new Set([...selected].filter(id => !shown.some(lead => lead.id === id)))) : add(shown))} />
          Tout cocher ({shown.length})
        </label>
        {free.length > 1 && <span className="flex items-center gap-2 text-sm text-text-muted">ou les
          <input type="number" min="1" max={free.length} aria-label="Nombre de leads à cocher" placeholder="50" value={first} onChange={event => setFirst(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (Number(first) >= 1) takeFirst(); } }} className="h-9 w-20 rounded-md border border-border bg-surface px-2 text-sm text-text-strong focus:border-brand focus:outline-none" />
          premiers <button type="button" className={`${buttonClass} !min-h-9 !py-1`} disabled={!(Number(first) >= 1)} onClick={takeFirst}>Cocher</button></span>}
        <span className="ml-auto flex items-center gap-3 text-sm"><b className="text-text-strong">{selected.size} choisi{selected.size > 1 ? 's' : ''}</b>
          {selected.size > 0 && <button type="button" className="font-medium text-brand hover:underline" onClick={() => onSelect(new Set())}>Tout décocher</button>}</span>
      </div>
      <ul aria-label="Leads non assignés" className="max-h-80 divide-y divide-border overflow-y-auto">
        {shown.slice(0, limit).map(lead => { const on = selected.has(lead.id), last = lead.history?.[0], status = flags.get(lead.id)?.status;
          return <li key={lead.id} className={on ? 'bg-brand/5' : ''}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
              <input type="checkbox" checked={on} onChange={() => toggle(lead.id)} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2"><span className="truncate text-sm font-medium text-text-strong">{leadName(lead)}</span>
                  {booked.has(lead.id) && <span title="Il a déjà un booking : il ne sera pas à appeler." className="flex-none rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{bookedReason(booked.get(lead.id))}</span>}</span>
                <span className="block truncate text-xs text-text-muted">{[LEAD_SOURCES[lead.source] || lead.source, lead.phone, lead.city, last ? `dernier appel ${dayFr(last.at)} : ${last.label || [last.reachable, last.detail].filter(Boolean).join(' – ')}` : 'jamais appelé'].filter(Boolean).join(' · ')}</span>
              </span>
              {status && <StatusBadge status={status} />}
            </label>
          </li>; })}
        {shown.length > limit && <li className="p-2 text-center"><button type="button" className="min-h-9 text-sm font-medium text-brand hover:underline" onClick={() => setLimit(limit + PAGE)}>Afficher la suite ({shown.length - limit})</button></li>}
        {!shown.length && <li className="px-3 py-6 text-center text-sm text-text-muted">{leads.length ? <>Aucun lead non assigné avec ces filtres. {filtering && <button type="button" className="font-medium text-brand hover:underline" onClick={() => onFilters({ ...NO_FILTERS })}>Retirer les filtres</button>}</> : 'Aucun lead non assigné à appeler.'}</li>}
      </ul>
    </div>
    {hidden > 0 && <p className="text-xs text-text-muted">{hidden} autre{hidden > 1 ? 's' : ''} lead{hidden > 1 ? 's' : ''} non assigné{hidden > 1 ? 's' : ''} sans appel à faire : perdu, non intéressé, 3 fois injoignable ou déjà dans Students.</p>}
  </div>;
}
