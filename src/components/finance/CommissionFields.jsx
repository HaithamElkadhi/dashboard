import { COMMISSION_TYPES, MOEZ } from '../../lib/finance/commission.js';

const inputClass = 'w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-text-strong outline-none transition focus:border-border-strong';
const Label = ({ text, children }) => <label className="block space-y-1.5"><span className="block text-sm font-medium text-text-strong">{text}</span>{children}</label>;

/** Who gets the commission of a payment, and how much. `saved`: { id, name } already on the payment, even if the account is closed. */
export default function CommissionFields({ value, onChange, team, saved }) {
  const people = team.users.filter(user => user.commercial).map(user => ({ id: user.id, name: user.displayName }));
  if (saved?.id && !people.some(person => person.id === saved.id)) people.push(saved);
  const set = change => onChange({ ...value, ...change });
  return (
    <div className="space-y-1.5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Label text="Commission pour">
          <select data-write="" className={inputClass} value={value.to ?? '?'} onChange={event => set({ to: event.target.value })}>
            {value.to === null && <option value="?" disabled>{team.status === 'error' ? 'À choisir' : 'Chargement…'}</option>}
            <option value="">Personne</option>
            <option value={MOEZ}>Moez</option>
            {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </Label>
        {value.to && <>
          <Label text="Type">
            <select data-write="" className={inputClass} value={value.type} onChange={event => set({ type: event.target.value })}>
              {COMMISSION_TYPES.map(type => <option key={type} value={type}>{type === '%' ? '% du net' : 'Montant fixe'}</option>)}
            </select>
          </Label>
          <Label text={value.type === '%' ? 'Commission (%)' : 'Commission (montant)'}>
            <input data-write="" className={inputClass} inputMode="decimal" autoComplete="off" value={value.value} onChange={event => set({ value: event.target.value })} placeholder="À décider" />
          </Label>
        </>}
      </div>
      {team.status === 'error' && <p className="text-xs text-text-muted">La liste des commerciaux n’a pas pu être chargée.</p>}
    </div>
  );
}
