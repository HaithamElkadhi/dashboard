import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { tunisDay } from '../../lib/standup.js';

const input = 'rounded-lg border border-border bg-canvas px-2 py-1.5 text-sm';
const button = 'rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white disabled:opacity-50';

async function api(date, signal, body) {
  const response = await fetch('/api/standup?date=' + encodeURIComponent(date), body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Standup indisponible.');
  return result;
}

function Metrics({ report, editable, save }) {
  const columns = [
    ['prospects', 'Nouveaux prospects', 1, 100000],
    ['payment', 'Paiements encaissés (DT)', 0.001, 1000000],
    ['visits', 'Visites au bureau', 1, 100000],
  ];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      await save({ prospects: Number(values.get('prospects')), visits: Number(values.get('visits')),
        paymentMillimes: Math.round(Number(values.get('payment')) * 1000) });
      setMessage('Enregistré');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-3 overflow-x-auto rounded-xl border border-border bg-surface p-3">
    <table className="w-full text-sm">
      <thead><tr>{columns.map(([key, label]) => <th key={key} scope="col" className="p-2 text-left">{label}</th>)}</tr></thead>
      <tbody><tr>{columns.map(([key, label, step, max]) => {
        const value = key === 'payment' ? (report?.paymentMillimes ?? 0) / 1000 : report?.[key] ?? 0;
        return <td key={key} className="p-2">{editable ?
          <input name={key} aria-label={label} type="number" min="0" max={max} step={step} required
            className={input + ' w-28'} defaultValue={value} disabled={busy} /> : report ? value : '—'}</td>;
      })}</tr></tbody>
    </table>
    {editable && <button className={button} disabled={busy}>Enregistrer</button>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </form>;
}

function MetricsHistory({ openDay }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/standup?history', { signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Historique indisponible.');
      if (!controller.signal.aborted) setHistory(result.history);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [retry]);
  const rows = history?.filter(row => (!from || row.date >= from) && (!to || row.date <= to));
  return <section className="space-y-3 rounded-xl border border-border bg-surface p-3">
    <div className="flex flex-wrap gap-3">
      <label className="grid gap-1 text-sm">Du<input type="date" className={input} value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Au<input type="date" className={input} value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label>
    </div>
    {error ? <p role="alert">{error} <button type="button" className="text-brand underline" onClick={() => { setError(''); setRetry(value => value + 1); }}>Réessayer</button></p>
      : !rows ? <p role="status">Chargement…</p>
      : !rows.length ? <p>Aucun chiffre enregistré pour cette période.</p>
      : <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr>{['Date', 'Nouveaux prospects', 'Paiements encaissés (DT)', 'Visites au bureau'].map(label =>
          <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">{rows.map(row => <tr key={row.date}>
          <th scope="row" className="p-2"><button type="button" className="text-brand underline" onClick={() => openDay(row.date)}>
            {new Date(row.date + 'T12:00:00').toLocaleDateString('fr-FR')}
          </button></th>
          <td className="p-2">{row.prospects}</td>
          <td className="p-2">{(row.paymentMillimes / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 3 })}</td>
          <td className="p-2">{row.visits}</td>
        </tr>)}</tbody>
      </table></div>}
  </section>;
}

export default function StandupSection({ user }) {
  const [tab, setTab] = useState('tasks');
  const [excludedPeople, setExcludedPeople] = useState(() => new Set());
  const [date, setDate] = useState(tunisDay);
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [adding, setAdding] = useState(false);
  const [taskMessage, setTaskMessage] = useState('');
  const data = loaded?.date === date ? loaded.result : null;
  const visiblePeople = data?.people.filter(person => !excludedPeople.has(person.id)) ?? [];
  useEffect(() => {
    const controller = new AbortController();
    api(date, controller.signal).then(result => {
      if (!controller.signal.aborted) setLoaded({ date, result });
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [date, refresh]);
  async function addTask(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setAdding(true);
    setTaskMessage('');
    try {
      await api(date, undefined, { action: 'task', userId: values.get('assignee') || user.id,
        title: values.get('title'), due: values.get('due') || null, pri: 0, notes: '' });
      form.reset();
      setTaskMessage('Tâche ajoutée à To do → Standup.');
      setRefresh(value => value + 1);
    } catch (err) { setTaskMessage(err.message); }
    finally { setAdding(false); }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Date du rapport
        <input type="date" className={input} value={date} max={tunisDay()}
          onChange={event => { if (event.target.value) { setError(''); setDate(event.target.value); } }} />
      </label>
      <Link to="/todo" className="pb-2 text-sm font-medium text-brand">Ouvrir To do</Link>
      <button type="button" className={input} onClick={() => { setError(''); setRefresh(value => value + 1); }}>Actualiser</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!data && !error && <p role="status" className="text-sm">Chargement…</p>}
    <div className="flex gap-2">
      {[['tasks', 'Tâches To do'], ['metrics', 'Chiffres du jour'], ['history', 'Historique']].map(([id, label]) =>
        <button key={id} type="button" aria-pressed={tab === id}
          className={tab === id ? button : input} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    {tab === 'history' && <MetricsHistory openDay={day => { setError(''); setDate(day); setTab('metrics'); }} />}
    {data && tab === 'metrics' && <Metrics key={date + ':' + refresh} report={data.report} editable={user.canWrite}
      save={async entry => {
        const saved = await api(date, undefined, { action: 'save', date, entry });
        setLoaded(previous => previous?.date === date ? { date, result: { ...previous.result, report: saved.report } } : previous);
      }} />}
    {data && tab === 'tasks' && <>
      <fieldset className="rounded-xl border border-border bg-surface px-3 py-2">
        <legend className="px-1 text-sm font-medium">Collaborateurs à afficher</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {data.people.map(person => <label key={person.id} className="flex items-center gap-2">
            <input type="checkbox" checked={!excludedPeople.has(person.id)} onChange={event => {
              const checked = event.target.checked;
              setExcludedPeople(previous => {
                const next = new Set(previous);
                if (checked) next.delete(person.id);
                else next.add(person.id);
                return next;
              });
            }} />
            {person.displayName}
          </label>)}
        </div>
      </fieldset>
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="bg-canvas"><tr><th scope="col" className="p-3 text-left">Collaborateur</th>
            <th scope="col" className="p-3 text-left">Tâches To do</th></tr></thead>
          <tbody className="divide-y divide-border">{visiblePeople.map(person => <tr key={person.id} className="align-top">
            <th scope="row" className="p-3 text-left">{person.displayName}</th>
            <td className="p-3">{person.tasks.length ? <ul className="list-disc space-y-1 pl-5">
              {person.tasks.map(task => <li key={task.id}>
                {task.title} · {task.done ? 'Terminée' : 'Ouverte'}{task.due ? ' · ' + task.due : ''}
              </li>)}
            </ul> : '—'}</td>
          </tr>)}
            {!visiblePeople.length && <tr><td colSpan={2} className="p-3 text-text-muted">Aucun collaborateur sélectionné.</td></tr>}
          </tbody>
        </table>
      </div>
      {user.canWrite && <form onSubmit={addTask} className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-3">
        <label className="grid gap-1 text-sm">Tâche Standup<input name="title" className={input} maxLength={300} required /></label>
        {user.isAdmin && <label className="grid gap-1 text-sm">Attribuer à<select name="assignee" className={input} defaultValue={user.id}>
          {data.people.map(person => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select></label>}
        <label className="grid gap-1 text-sm">Échéance<input name="due" type="date" className={input} /></label>
        <button className={button} disabled={adding}>Créer la tâche</button>
        {taskMessage && <p role="status" className="text-sm">{taskMessage}</p>}
      </form>}
    </>}
  </section>;
}
