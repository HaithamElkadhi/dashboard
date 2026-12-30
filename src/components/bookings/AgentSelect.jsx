/** « Assigné à » of a booking. `lead`: the agent of the CRM lead, who has the booking when nobody is chosen. `saved`: the name kept with `value`. */
export default function AgentSelect({ value, onChange, users, me, lead, saved, className, disabled }) {
  const known = users.some(user => user.id === value);
  const sorted = [...users].sort((a, b) => (b.id === me?.id) - (a.id === me?.id));
  return <select data-write="" aria-label="Assigné à" className={className} value={value || ''} disabled={disabled} onChange={event => onChange(event.target.value)}>
    <option value="">{lead ? `${lead.name || 'Agent du lead'} (agent du lead)` : 'Non assigné'}</option>
    {value && !known && <option value={value}>{saved || 'Agent'}</option>}
    {sorted.map(user => <option key={user.id} value={user.id}>{user.displayName}{user.id === me?.id ? ' (moi)' : ''}</option>)}
  </select>;
}
