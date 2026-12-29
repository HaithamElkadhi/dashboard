// Shown to a Commercial who adds leads: without the tick, the leads go to the CRM but not to their list.
export default function AssignToMe({ checked, onChange, disabled = false, many = false }) {
  return <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-canvas p-3">
    <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#06284A]" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
    <span className="text-sm"><span className="block font-semibold text-text-strong">Assigner à moi</span>
      <span className="block text-text-muted">{many ? 'Sinon, ils seront dans le CRM, mais pas dans votre liste.' : 'Sinon, il sera dans le CRM, mais pas dans votre liste.'}</span></span>
  </label>;
}
