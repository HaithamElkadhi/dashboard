// The commission of a payment goes to one person: Moez, or a Commercial of the dashboard.
// Same rule for both: a % of the net, or a fixed amount; paid once the "Solde confirmé" box is ticked.
export const COMMISSION_TYPES = ['%', 'Fixe'];
export const MOEZ = 'moez';
export const PERIODS = [{ key: 'all', label: 'Toutes' }, { key: 'suspended', label: 'Suspendues' }, { key: 'active', label: 'Actives' }];

const amountOf = (type, value, net) => (type === '%' ? ((net || 0) * (value || 0)) / 100 : type === 'Fixe' ? value || 0 : 0);

/** { to, name, type, value, amount, active, undecided } or null when nobody has a commission on this payment. */
export function commissionOf(p) {
  const build = (to, name, type, value) => ({ to, name, type, value: value || 0, amount: amountOf(type, value, p.netARecevoir), active: !!p.soldeConfirme, undecided: !(value > 0) });
  if (p.agentId) return build(p.agentId, p.agentName || 'Commercial', p.agentType || '%', p.agentValeur);
  if (p.moezType && p.moezType !== 'Aucune') return build(MOEZ, 'Moez', p.moezType, p.moezValeur);
  return null;
}

/** The Commercials having at least one commission: [{ id, name }]. */
export function commissionAgents(paiements) {
  const found = new Map();
  for (const p of paiements) if (p.agentId && !found.has(p.agentId)) found.set(p.agentId, p.agentName || 'Commercial');
  return [...found].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

// ── Form: { to: '' | 'moez' | user id | null (not known yet), type, value } ──
export const commissionForm = p => {
  const saved = commissionOf(p);
  return saved ? { to: saved.to, type: saved.type, value: saved.value ? String(saved.value) : '' } : { to: '', type: '%', value: '' };
};
/** Proposed on a new payment: the student's Commercial, if there is one. The amount is always decided by hand. */
export function defaultCommission(team, agentId) {
  if (team.status !== 'ready') return { to: null, type: '%', value: '' };
  return { to: team.users.some(user => user.commercial && user.id === agentId) ? agentId : '', type: '%', value: '' };
}
export function commissionError({ to, type, value }) {
  if (to === null) return 'Choisissez pour qui est la commission.';
  const number = Number(String(value).replace(',', '.') || 0);
  if (to && (!(number >= 0) || (type === '%' && number > 100))) return 'Commission invalide.';
  return '';
}
/** What is saved: choosing one person always removes the other. */
export function commissionInput({ to, type, value }) {
  const number = Number(String(value).replace(',', '.')) || 0, agent = to && to !== MOEZ;
  return {
    moezType: to === MOEZ ? type : 'Aucune', moezValeur: to === MOEZ ? number : 0,
    agentId: agent ? to : '', agentType: agent ? type : 'Aucune', agentValeur: agent ? number : 0,
  };
}
