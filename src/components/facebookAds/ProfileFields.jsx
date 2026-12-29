import { STATUSES } from '../../lib/facebookAds.js';
import { STATUS_STYLES } from './badges.jsx';

export function CheckGroup({ legend, options, value, onChange }) {
  const toggle = option => onChange(value.includes(option) ? value.filter(item => item !== option) : [...value, option]);
  return <fieldset>
    <legend className="mb-2 text-sm font-medium text-text-strong">{legend}</legend>
    <div className="flex flex-wrap gap-2">
      {options.map(option => {
        const checked = value.includes(option);
        return <label key={option} className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${checked ? 'border-brand bg-brand/10 text-brand' : 'border-border bg-surface text-text-strong hover:bg-canvas'}`}>
          <input type="checkbox" className="h-4 w-4 accent-current" checked={checked} onChange={() => toggle(option)} />{option}
        </label>;
      })}
    </div>
  </fieldset>;
}

/** Status buttons. With allowClear, clicking the selected status again clears it. */
export function StatusPicker({ value, onChange, required = false, allowClear = false, hint = '' }) {
  return <fieldset>
    <legend className="mb-2 text-sm font-medium text-text-strong">Statut{required ? ' *' : ''}</legend>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STATUSES.map(status => {
        const style = STATUS_STYLES[status], selected = value === status;
        return <button key={status} type="button" aria-pressed={selected} onClick={() => onChange(selected && allowClear ? '' : status)}
          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${selected ? style.className + ' ring-2 ring-current' : 'border-border bg-surface text-text-strong hover:bg-canvas'}`}>
          <style.icon size={16} />{status}
        </button>;
      })}
    </div>
    {hint && <p className="mt-2 text-xs text-text-muted">{hint}</p>}
  </fieldset>;
}
