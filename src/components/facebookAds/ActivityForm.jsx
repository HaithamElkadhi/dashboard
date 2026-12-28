import { useState } from 'react';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';
import { ACTIVITY_TYPES, activityInput } from '../../lib/facebookAds.js';

const OTHER = 'Autre';
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** Writes by hand something that happened with a lead: what, when, and a comment. */
export default function ActivityForm({ leadId, api, onCancel, onSaved }) {
  const [type, setType] = useState(''), [other, setOther] = useState(''), [at, setAt] = useState(localNow), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const when = new Date(at);
    const input = { type: type === OTHER ? other : type, at: Number.isNaN(when.getTime()) ? '' : when.toISOString(), note };
    const [, invalid] = activityInput(input);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError('');
    try { onSaved((await api({ action: 'activity', id: leadId, ...input })).call); }
    catch (err) { setError(err.message); setBusy(false); }
  }
  return <form onSubmit={save} noValidate className="space-y-4 rounded-xl border border-border bg-canvas p-4">
    <fieldset><legend className="mb-1.5 text-sm font-medium text-text-strong">Quelle activité ?</legend>
      <div className="flex flex-wrap gap-2">{[...ACTIVITY_TYPES, OTHER].map(item => <label key={item} className={`inline-flex min-h-10 cursor-pointer items-center rounded-lg border px-3 text-sm focus-within:ring-2 focus-within:ring-brand/40 ${type === item ? 'border-brand bg-brand font-medium text-white' : 'border-border bg-surface text-text-strong'}`}>
        <input type="radio" name="activity" className="sr-only" checked={type === item} onChange={() => { setType(item); setError(''); }} />{item}</label>)}</div>
    </fieldset>
    {type === OTHER && <Field label="Nom de l’activité"><input className={inputClass} value={other} maxLength={60} autoFocus onChange={event => setOther(event.target.value)} /></Field>}
    <Field label="Date et heure"><input type="datetime-local" className={inputClass} value={at} max={localNow()} onChange={event => setAt(event.target.value)} /></Field>
    <Field label="Commentaire (facultatif)"><textarea className={inputClass} rows={2} maxLength={2000} value={note} onChange={event => setNote(event.target.value)} /></Field>
    <ErrorMessage>{error}</ErrorMessage>
    <div className="flex flex-wrap items-center justify-end gap-2">
      <p className="mr-auto text-xs text-text-muted">Pour un appel : Actions → Contacter.</p>
      <button type="button" className={buttonClass} disabled={busy} onClick={onCancel}>Annuler</button>
      <button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : 'Ajouter'}</button>
    </div>
  </form>;
}
