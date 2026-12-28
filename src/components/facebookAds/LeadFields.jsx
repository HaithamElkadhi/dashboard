import { useId } from 'react';
import { Field, inputClass } from '../prospection/controls.jsx';

// `sources`: [[code, number of leads]] already in the CRM, offered in the Source field (a new code can still be typed).
export default function LeadFields({ value, onChange, className, sources = [] }) {
  const set = key => event => onChange({ ...value, [key]: event.target.value });
  const listId = useId();
  const current = String(value.source ?? '').trim().toUpperCase();
  return <div className={className}>
    <Field label="Source">
      <input className={`${inputClass} uppercase`} maxLength={20} placeholder="FB01" list={listId} autoComplete="off" value={value.source ?? ''} onChange={set('source')} />
      <datalist id={listId}>{sources.map(([code, count]) => <option key={code} value={code}>{count} lead(s)</option>)}</datalist>
      {sources.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Sources existantes">
        {sources.slice(0, 8).map(([code]) => <button key={code} type="button" onClick={() => onChange({ ...value, source: code })}
          className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${current === code ? 'border-brand bg-brand text-white' : 'border-border bg-canvas text-text-muted hover:text-text-strong'}`}>{code}</button>)}
      </div>}
    </Field>
    <Field label="Téléphone *"><input className={inputClass} type="tel" inputMode="tel" autoComplete="off" placeholder="+216 …" value={value.phone} onChange={set('phone')} required /></Field>
    <Field label="Nom"><input className={inputClass} value={value.lastName} onChange={set('lastName')} /></Field>
    <Field label="Prénom"><input className={inputClass} value={value.firstName} onChange={set('firstName')} /></Field>
    <Field label="Email"><input className={inputClass} type="email" autoComplete="off" value={value.email ?? ''} onChange={set('email')} /></Field>
    <Field label="Âge"><input className={inputClass} type="number" inputMode="numeric" min="10" max="99" value={value.age} onChange={set('age')} /></Field>
    <Field label="Ville"><input className={inputClass} value={value.city} onChange={set('city')} /></Field>
  </div>;
}
