import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePageRefreshRegistration } from '../contexts/PageRefreshContext.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { ChevronDownIcon, RefreshIcon } from '../components/icons.jsx';
import CallTimeline from '../components/universities/CallTimeline.jsx';
import SyncModal from '../components/universities/SyncModal.jsx';
import VerifyModal from '../components/universities/VerifyModal.jsx';
import { universitiesApi } from '../components/universities/universitiesApi.js';
import { input, primary, secondary } from '../components/universities/styles.js';
import { callStatus, cgpaLabel, compareCalls, countdown, EMPTY_FILTERS, feesLabel, formatDay, matchesFilters, safeUniversityUrl, STATUSES, statusOf, todayKey } from '../lib/universities.js';

const COPY_KEY = 'jeexpert-universities-copy', FILTERS_KEY = 'jeexpert-universities-filters';
const RETRY_SECONDS = 30;
const stored = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing: nothing is remembered. */ } };
const savedFilters = () => { const saved = stored(FILTERS_KEY); return Object.fromEntries(Object.entries(EMPTY_FILTERS).map(([key, value]) => [key, typeof saved?.[key] === typeof value ? saved[key] : value])); };
const clock = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const SHIELDS = { 'Confirmé': 'text-[#217A50]', 'Différent': 'text-[#B83232]', Partiel: 'text-[#966000]' };

function Shield({ call, onVerify }) {
  const result = SHIELDS[call.result] ? call.result : 'Non vérifié';
  return <button type="button" onClick={() => onVerify(call)} aria-label={`Vérifier ${call.name}`} title={`Vérifier · ${result}`}
    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition hover:bg-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy ${SHIELDS[result] ?? 'text-slate-400'}`}>
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z" />
      {result === 'Confirmé' && <path d="M9 12l2 2 4-4" />}{result === 'Différent' && <path d="M10 10l4 4m0-4l-4 4" />}{result === 'Partiel' && <path d="M12 8v5m0 3v.01" />}</svg>
  </button>;
}
function Name({ call }) {
  return <div className="min-w-0"><p className="break-words font-semibold text-text-strong">{call.name}{call.cimea && <span title="CIMEA ou DOV demandé" className="text-[#B83232]"> *<span className="sr-only">CIMEA ou DOV demandé</span></span>}</p>
    <p className="text-xs text-text-muted">{[call.call, [call.city, call.region].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
    {call.note && <p className="mt-0.5 text-xs text-[#966000]">{call.note}</p>}</div>;
}
const Status = ({ status }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusOf(status).badge}`}>{statusOf(status).label}</span>;
function Dates({ call, today }) {
  const left = countdown(call, call.status, today);
  const range = [call.opening && formatDay(call.opening, today), call.deadline && formatDay(call.deadline, today)];
  return <div>{(range[0] || range[1]) && <p className="font-medium text-text-strong">{call.estimated && <span title="Date estimée">≈ <span className="sr-only">date estimée</span></span>}{range[0] || '?'}{range[1] && ` → ${range[1]}`}</p>}
    <p className={`text-xs ${left.urgent ? 'font-semibold text-[#B83232]' : 'text-text-muted'}`}>{left.text}</p></div>;
}
function Apply({ call }) {
  const link = safeUniversityUrl(call.link), guide = safeUniversityUrl(call.guide);
  const universitaly = /Universitaly/.test(call.linkType || '');
  const button = 'inline-flex min-h-[44px] items-center rounded-lg px-3 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy';
  const outline = `${button} border border-border bg-surface text-navy hover:bg-canvas`;
  // The status written on the source site is already in our own Statut column.
  const procedure = /^Statut publié/.test(call.notes || '') || call.notes === 'Pas de lien publié' ? '' : call.notes;
  return <div className="space-y-1"><div className="flex flex-wrap gap-1.5">
    {link && <a className={`${button} bg-navy text-white hover:bg-navy-strong`} href={link} target="_blank" rel="noreferrer">{call.linkType === 'Tutoriel vidéo' ? 'Tutoriel vidéo' : 'Postuler'}</a>}
    {universitaly && <a className={outline} href="https://www.universitaly.it/" target="_blank" rel="noreferrer">Universitaly</a>}
    {guide && guide !== link && <a className={outline} href={guide} target="_blank" rel="noreferrer">Guide</a>}
  </div>{procedure ? <p className="text-xs text-text-muted">{procedure}</p> : !link && !universitaly && <p className="text-xs text-text-muted">Pas de lien publié</p>}</div>;
}

export default function UniversitiesPage() {
  const { user } = useAuth();
  const isAdmin = !!user?.isAdmin;
  const [data, setData] = useState(() => { const copy = stored(COPY_KEY); return Array.isArray(copy?.calls) && copy.at ? { ...copy, old: true } : null; });
  const [filters, setFilters] = useState(savedFilters);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryIn, setRetryIn] = useState(0);
  const [timeline, setTimeline] = useState(false);
  const [verifying, setVerifying] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState('');
  const request = useRef(null), filtersRef = useRef(null);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setRetryIn(0);
    try {
      const { calls } = await universitiesApi(null, controller.signal);
      if (request.current !== controller) return;
      const next = { calls, at: Date.now() };
      setData(next); store(COPY_KEY, next); setError('');
    } catch (err) {
      if (request.current !== controller || err.name === 'AbortError') return;
      setError(err.message);
      if (![401, 403].includes(err.status)) setRetryIn(RETRY_SECONDS);
    } finally {
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  }, []);
  useEffect(() => { refresh(); return () => { request.current?.abort(); request.current = null; }; }, [refresh]);
  useEffect(() => {
    if (!retryIn) return undefined;
    const timer = setTimeout(() => { if (retryIn === 1) refresh(); else setRetryIn(retryIn - 1); }, 1000);
    return () => clearTimeout(timer);
  }, [retryIn, refresh]);
  useEffect(() => store(FILTERS_KEY, filters), [filters]);
  // Kept between renders: a new Date each time would register the page again and again.
  const at = data && !data.old ? data.at : null;
  const lastUpdated = useMemo(() => (at ? new Date(at) : null), [at]);
  usePageRefreshRegistration({ lastUpdated, refresh, loading });

  const today = todayKey();
  const rows = useMemo(() => (data?.calls ?? []).map(call => ({ ...call, status: callStatus(call, today) })).sort(compareCalls), [data, today]);
  const shown = rows.filter(row => matchesFilters(row, row.status, filters));
  const shownIds = new Set(shown.map(row => row.id));
  const change = patch => setFilters(previous => ({ ...previous, ...patch }));
  const count = test => rows.filter(test).length;
  const focusFilters = patch => { setFilters({ ...EMPTY_FILTERS, ...patch }); filtersRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const checkedAt = rows.reduce((latest, row) => (row.checkedAt > latest ? row.checkedAt : latest), '');
  const filtered = Object.keys(EMPTY_FILTERS).some(key => filters[key] !== EMPTY_FILTERS[key]);
  const reset = <button type="button" className={secondary} onClick={() => setFilters(EMPTY_FILTERS)}>Réinitialiser les filtres</button>;

  const cards = [
    ['Appels ouverts ou à vérifier', count(row => ['open', 'check'].includes(row.status)), { status: 'now' }],
    ['Ouvrent dans 30 jours', count(row => row.status === 'soon'), { status: 'soon' }],
    ['Appels sans frais', count(row => row.fees === 0), { free: true }],
  ];
  const chips = [['all', 'Tous', rows.length], ...STATUSES.map(status => [status.key, status.filter, count(row => row.status === status.key)]).filter(([key, , total]) => total > 0 || filters.status === key)];

  return <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-semibold text-navy">Universités publiques italiennes</h1>
        <p className="mt-1 text-sm text-text-muted">Appels à candidatures{checkedAt && ` · données du ${formatDay(checkedAt)}`}</p></div>
      {isAdmin && <button type="button" className={primary} disabled={!data || !!error || loading} onClick={() => { setNotice(''); setSyncing(true); }}><RefreshIcon size={16} aria-hidden="true" />{loading && !data ? 'Connexion en cours…' : 'Synchroniser avec la source'}</button>}
    </header>

    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p><span className="font-semibold">Données momentanément indisponibles.</span> {error}{retryIn > 0 && ` Nouvel essai dans ${retryIn} s.`}{data && ` Copie du ${clock.format(data.at)} affichée.`}</p>
      <button type="button" className={secondary} disabled={loading} onClick={refresh}>Réessayer</button></div>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

    <section aria-label="Chiffres clés" className="grid grid-cols-3 gap-2 sm:gap-4">
      {cards.map(([label, value, patch]) => <button key={label} type="button" disabled={!data} onClick={() => focusFilters(patch)}
        className="rounded-xl border border-border bg-surface p-3 text-left transition hover:border-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy disabled:opacity-60 sm:p-4">
        <span className="block text-2xl font-semibold text-navy sm:text-3xl">{data ? value : '–'}</span><span className="block text-xs text-text-muted sm:text-sm">{label}</span></button>)}
    </section>

    {data && <section className="rounded-xl border border-border bg-surface">
      <button type="button" aria-expanded={timeline} onClick={() => setTimeline(value => !value)} className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-4 text-sm font-semibold text-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy">
        Calendrier des ouvertures<ChevronDownIcon size={16} aria-hidden="true" className={`transition ${timeline ? 'rotate-180' : ''}`} /></button>
      {timeline && <CallTimeline rows={rows} shownIds={shownIds} today={today} onPick={row => focusFilters({ query: row.name })} />}
    </section>}

    <section ref={filtersRef} aria-label="Recherche et filtres" className="scroll-mt-4 space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="search" aria-label="Rechercher" className={`${input} sm:flex-1`} placeholder="Université, ville ou appel" value={filters.query} onChange={event => change({ query: event.target.value })} />
        <select aria-label="Région" className={`${input} sm:!w-48`} value={filters.region} onChange={event => change({ region: event.target.value })}><option value="">Toutes les régions</option>{['Nord', 'Centre', 'Sud et îles'].map(region => <option key={region}>{region}</option>)}</select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Statut" className="flex flex-wrap gap-2">{chips.map(([key, label, total]) => {
          const active = filters.status === key || (filters.status === 'now' && ['open', 'check'].includes(key));
          return <button key={key} type="button" aria-pressed={active} onClick={() => change({ status: key })} className={`min-h-[44px] rounded-full border px-4 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${active ? 'border-navy bg-navy text-white' : 'border-border bg-surface text-navy hover:bg-canvas'}`}>{label} <span className="opacity-70">{total}</span></button>;
        })}</div>
        <span aria-hidden="true" className="mx-1 hidden h-6 border-l border-border lg:block" />
        {[['free', 'Sans frais'], ['noIelts', 'Sans IELTS obligatoire'], ['noAverage', 'Sans moyenne exigée']].map(([key, label]) => <label key={key} className="flex min-h-[44px] cursor-pointer items-center gap-2 px-1 text-sm text-text-strong"><input type="checkbox" className="h-5 w-5 accent-[#06284A]" checked={filters[key]} onChange={event => change({ [key]: event.target.checked })} />{label}</label>)}
      </div>
    </section>

    {loading && !data && <div role="status" className="space-y-2"><span className="sr-only">Chargement des appels…</span>{[1, 2, 3, 4, 5].map(item => <div key={item} aria-hidden="true" className="h-16 animate-pulse rounded-xl bg-slate-200/70" />)}</div>}

    {data && <section aria-label="Appels à candidatures" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm font-semibold text-navy">{shown.length} appel{shown.length > 1 ? 's' : ''} sur {rows.length}</p>{filtered && shown.length > 0 && reset}</div>
      {!shown.length ? <div className="space-y-3 rounded-xl border border-border bg-surface p-8 text-center text-sm text-text-muted"><p>Aucun appel ne correspond.</p>{filtered && reset}</div> : <>
        <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface scroll-thin md:block"><table className="w-full min-w-[1000px] text-left text-sm">
          <caption className="sr-only">Appels à candidatures</caption>
          <thead className="border-b border-border bg-canvas text-xs text-navy"><tr>{['Université', 'Statut', 'Dates', 'Frais', 'Anglais', 'Moyenne', 'Postuler'].map((title, index) => <th key={title} scope="col" className={`px-3 py-3 font-semibold ${index ? '' : 'w-[29%]'}`}>{title}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">{shown.map(call => <tr key={call.id} className={`align-top ${call.status === 'closed' ? 'bg-slate-50 opacity-70' : ''}`}>
            <th scope="row" className="px-3 py-3 font-normal"><div className="flex items-start gap-1"><Shield call={call} onVerify={setVerifying} /><Name call={call} /></div></th>
            <td className="px-3 py-3"><Status status={call.status} /></td><td className="whitespace-nowrap px-3 py-3"><Dates call={call} today={today} /></td>
            <td className="px-3 py-3 font-medium">{feesLabel(call)}</td><td className="px-3 py-3">{call.english || 'Non publié'}</td><td className="px-3 py-3">{cgpaLabel(call.cgpa)}</td><td className="px-3 py-3"><Apply call={call} /></td></tr>)}</tbody>
        </table></div>
        <ul className="space-y-3 md:hidden">{shown.map(call => <li key={call.id} className={`space-y-3 rounded-xl border border-border bg-surface p-4 text-sm ${call.status === 'closed' ? 'opacity-70' : ''}`}>
          <div className="flex items-start justify-between gap-2"><Name call={call} /><Shield call={call} onVerify={setVerifying} /></div>
          <div className="flex items-start gap-3"><Status status={call.status} /><Dates call={call} today={today} /></div>
          <p className="text-text-muted">{feesLabel(call)} · {call.english || 'Anglais non publié'} · Moyenne : {cgpaLabel(call.cgpa).toLowerCase()}</p>
          <Apply call={call} /></li>)}</ul>
      </>}
    </section>}
    <p className="text-xs text-text-muted">Données issues de hussainsilat.com, source tierce non officielle. Vérifiez sur le site de l’université avant de conseiller un étudiant. * CIMEA ou DOV demandé. ≈ date estimée.</p>

    {verifying && <VerifyModal call={verifying} today={today} isAdmin={isAdmin} onClose={() => setVerifying(null)} onSaved={(universityId, saved) => {
      setData(previous => { const next = { ...previous, calls: previous.calls.map(call => (call.universityId === universityId ? { ...call, ...saved } : call)) }; store(COPY_KEY, next); return next; });
      setNotice(`Vérification enregistrée : ${verifying.name} – ${saved.result}.`); setVerifying(null);
    }} />}
    {syncing && <SyncModal onClose={() => setSyncing(false)} onDone={refresh} />}
  </div>;
}
