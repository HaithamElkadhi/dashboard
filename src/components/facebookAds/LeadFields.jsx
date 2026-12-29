import { Field, inputClass } from '../prospection/controls.jsx';
import SourceField from './SourceField.jsx';

// `sources`: [[code, number of leads]] already in the CRM, offered in the Source list. `sourceRequired`: marked as required.
export default function LeadFields({ value, onChange, className, sources = [], sourceRequired = false }) {
  const set = key => event => onChange({ ...value, [key]: event.target.value });
  return <div className={className}>
    <SourceField value={value.source} sources={sources} required={sourceRequired} onChange={source => onChange({ ...value, source })} />
    <Field label="Téléphone *"><input className={inputClass} type="tel" inputMode="tel" autoComplete="off" placeholder="+216 …" value={value.phone} onChange={set('phone')} required /></Field>
    <Field label="Nom"><input className={inputClass} value={value.lastName} onChange={set('lastName')} /></Field>
    <Field label="Prénom"><input className={inputClass} value={value.firstName} onChange={set('firstName')} /></Field>
    <Field label="Email"><input className={inputClass} type="email" autoComplete="off" value={value.email ?? ''} onChange={set('email')} /></Field>
    <Field label="Âge"><input className={inputClass} type="number" inputMode="numeric" min="10" max="99" value={value.age} onChange={set('age')} /></Field>
    <Field label="Ville"><input className={inputClass} value={value.city} onChange={set('city')} /></Field>
  </div>;
}
