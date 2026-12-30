import { ChevronDownIcon } from '../icons.jsx';

/** Compact filter, as wide as its current choice where the browser allows it. */
export default function FilterSelect({ label, value, onChange, children }) {
  return <span className="relative flex min-w-0 grow basis-[45%] sm:grow-0 sm:basis-auto">
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}
      className={`h-11 w-full min-w-0 cursor-pointer appearance-none truncate rounded-lg border bg-surface pl-3 pr-8 text-[13px] text-text-strong outline-none [field-sizing:content] focus:border-brand focus:ring-2 focus:ring-brand/15 ${['all', 'created'].includes(value) ? 'border-border-strong' : 'border-brand font-semibold'}`}>
      {children}
    </select>
    <ChevronDownIcon size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />
  </span>;
}
