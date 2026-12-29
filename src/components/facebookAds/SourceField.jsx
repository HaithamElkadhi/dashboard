import { useState } from 'react';
import { Field, inputClass } from '../prospection/controls.jsx';
import { LEAD_SOURCES, normalizeSource, sourceLabel } from '../../lib/facebookAds.js';

const OTHER = '__other__';

/** Where the lead comes from: the usual choices, the codes already in the CRM (`sources`: [[code, number of leads]]), or a new code. */
export default function SourceField({ value, onChange, sources = [], required = false }) {
  // While a new code is typed: { text, before }. An empty text keeps the source there was before.
  const [typing, setTyping] = useState(null);
  const current = value ? normalizeSource(value) : '';
  const others = [...new Set([...sources.map(([code]) => code), ...(current && !typing ? [current] : [])])].filter(code => !Object.hasOwn(LEAD_SOURCES, code));
  const pick = code => {
    if (code === OTHER) { setTyping({ text: '', before: value ?? '' }); return; }
    setTyping(null); onChange(code);
  };
  const type = text => { setTyping(previous => ({ ...previous, text })); onChange(/[a-z0-9]/i.test(text) ? normalizeSource(text) : typing.before); };
  return <Field label={`Source${required ? ' *' : ''}`}>
    <select aria-label="Source" className={inputClass} value={typing ? OTHER : current} onChange={event => pick(event.target.value)}>
      {!current && !typing && <option value="" disabled>Choisir la source…</option>}
      {Object.entries(LEAD_SOURCES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      {others.length > 0 && <optgroup label="Déjà dans le CRM">{others.map(code => <option key={code} value={code}>{sourceLabel(code)}</option>)}</optgroup>}
      <option value={OTHER}>Autre source…</option>
    </select>
    {typing && <input aria-label="Nouvelle source" className={`${inputClass} mt-2 uppercase`} maxLength={20} placeholder="ex. SALON01" autoComplete="off" autoFocus value={typing.text} onChange={event => type(event.target.value)} />}
  </Field>;
}
