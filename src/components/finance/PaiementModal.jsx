import { useState } from 'react';
import CommissionFields from './CommissionFields.jsx';
import { useBookingAgents } from '../../hooks/useBookingAgents.js';
import { commissionError, commissionForm, commissionInput, defaultCommission } from '../../lib/finance/commission.js';
import ProspectPicker from '../tasks/ProspectPicker.jsx';
import {
  CURRENCIES,
  PAYMENT_STATUSES,
  DUE_STATUS,
} from '../../lib/config.js';

const inputClass =
  'w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-text-strong outline-none transition placeholder:text-text-muted focus:border-border-strong';

function Field({ label, required, children }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-medium text-text-strong">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      {children}
    </label>
  );
}

// Options for a select, keeping the record's current value selectable even if
// it's no longer an option in Airtable (so saving doesn't silently change it).
function withCurrent(options, current) {
  return current && !options.includes(current) ? [...options, current] : options;
}

function emptyForm() {
  return {
    prospect: null,
    amount: '',
    currency: 'EUR',
    status: DUE_STATUS,
    paymentMethod: '',
    taxe: '',
    dueDate: '',
    paymentDate: '',
    purpose: [],
    purposeComment: '',
    comment: '',
    exemptionReason: '',
    billingAddress: '',
    soldeConfirme: false,
  };
}

export default function PaiementModal({
  open,
  mode,
  paiement,
  people,
  purposeChoices,
  statusChoices = PAYMENT_STATUSES,
  currencyChoices = CURRENCIES,
  onClose,
  onSubmit,
}) {
  const [form, setForm] = useState(() => {
    if (mode !== 'edit' || !paiement) return emptyForm();
    return {
      prospect: null,
      amount: String(paiement.amount ?? ''),
      currency: paiement.currency || 'EUR',
      status: paiement.status || DUE_STATUS,
      paymentMethod: paiement.paymentMethod || '',
      taxe: String(paiement.taxe ?? ''),
      dueDate: paiement.dueDate || '',
      paymentDate: paiement.paymentDate || '',
      purpose: paiement.purpose || [],
      purposeComment: paiement.purposeComment || '',
      comment: paiement.comment || '',
      exemptionReason: paiement.exemptionReason || '',
      billingAddress: paiement.billingAddress || '',
      soldeConfirme: !!paiement.soldeConfirme,
    };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // A Commercial only creates an invoice to pay; the rest, commission included, is for the admins.
  const team = useBookingAgents();
  const commercial = !!team.me?.isCommercial;
  const [picked, setPicked] = useState(null); // null: not touched
  const leadAgent = form.prospect && team.leadAgentOf({ phone: form.prospect.phone, prospectRecordIds: [form.prospect.recordId] });
  const commission = picked || (mode === 'edit' ? commissionForm(paiement) : defaultCommission(team, leadAgent?.id));

  if (!open) return null;

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setChecked = (key) => (e) =>
    setForm((f) => ({ ...f, [key]: e.target.checked }));
  const togglePurpose = (label) =>
    setForm((f) => ({
      ...f,
      purpose: f.purpose.includes(label)
        ? f.purpose.filter((p) => p !== label)
        : [...f.purpose, label],
    }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === 'create' && !form.prospect) {
      setError('Sélectionne un prospect.');
      return;
    }
    if (!form.amount || Number.isNaN(Number(form.amount))) {
      setError('Montant invalide.');
      return;
    }
    if (!commercial && commissionError(commission)) {
      setError(commissionError(commission));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = commercial ? {
        amount: Number(form.amount),
        currency: form.currency,
        status: DUE_STATUS,
        dueDate: form.dueDate || null,
        purpose: form.purpose,
        purposeComment: form.purposeComment,
      } : {
        amount: Number(form.amount),
        currency: form.currency,
        status: form.status,
        paymentMethod: form.paymentMethod,
        taxe: Number(form.taxe) || 0,
        // Left alone when not touched: an old payment may be for a closed account.
        ...(mode === 'create' || picked ? commissionInput(commission) : {}),
        dueDate: form.dueDate || null,
        paymentDate: form.paymentDate || null,
        purpose: form.purpose,
        purposeComment: form.purposeComment,
        comment: form.comment,
        exemptionReason: form.exemptionReason,
        billingAddress: form.billingAddress,
        soldeConfirme: form.soldeConfirme,
      };
      if (mode === 'create') {
        payload.prospectRecordIds = [form.prospect.recordId];
      }
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(err.message || 'Échec de l’enregistrement');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 p-4 sm:items-center">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Fermer"
        onClick={onClose}
      />
      <div className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-xl scroll-thin">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-text-strong">
              {mode === 'create' ? 'Nouveau paiement' : 'Modifier le paiement'}
            </h2>
            {paiement?.reference && (
              <p className="text-xs text-text-muted">{paiement.reference}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-2.5 py-1 text-sm text-text-muted hover:border-border-strong"
          >
            Fermer
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'create' ? (
            <Field label="Prospect" required>
              <ProspectPicker
                people={people}
                sources={['Prospect']}
                value={form.prospect ? [form.prospect] : []}
                onChange={(selected) =>
                  setForm((f) => ({ ...f, prospect: selected[selected.length - 1] || null }))
                }
              />
            </Field>
          ) : (
            <div className="rounded-xl border border-border bg-canvas px-3 py-2.5 text-sm">
              <p className="font-medium text-text-strong">{paiement?.fullName}</p>
              <p className="text-xs text-text-muted">{paiement?.prospectId}</p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Montant" required>
              <input data-write=""
                type="number"
                step="0.01"
                className={inputClass}
                value={form.amount}
                onChange={set('amount')}
                placeholder="0.00"
              />
            </Field>
            <Field label="Devise">
              <select data-write="" className={inputClass} value={form.currency} onChange={set('currency')}>
                {withCurrent(currencyChoices, form.currency).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            {!commercial && <><Field label="Statut">
              <select data-write="" className={inputClass} value={form.status} onChange={set('status')}>
                {withCurrent(statusChoices, form.status).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Méthode de paiement">
              <input data-write=""
                className={inputClass}
                value={form.paymentMethod}
                onChange={set('paymentMethod')}
                placeholder="Virement, carte…"
              />
            </Field>
            <Field label="Taxe %">
              <input data-write=""
                type="number"
                step="0.01"
                className={inputClass}
                value={form.taxe}
                onChange={set('taxe')}
                placeholder="0"
              />
            </Field>
            </>}
            <Field label="Date d'échéance">
              <input data-write=""
                type="date"
                className={inputClass}
                value={form.dueDate || ''}
                onChange={set('dueDate')}
              />
            </Field>
            {!commercial && <Field label="Date de paiement">
              <input data-write=""
                type="date"
                className={inputClass}
                value={form.paymentDate || ''}
                onChange={set('paymentDate')}
              />
            </Field>}
          </div>

          {!commercial && (
            <div className="rounded-xl border border-border bg-canvas p-3">
              <CommissionFields value={commission} onChange={setPicked} team={team} saved={paiement?.agentId ? { id: paiement.agentId, name: paiement.agentName || 'Commercial' } : null} />
            </div>
          )}

          <Field label="Purpose">
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-canvas px-2.5 py-2">
              {purposeChoices.map((label) => {
                const active = form.purpose.includes(label);
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => togglePurpose(label)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? 'border-transparent bg-brand text-white'
                        : 'border-border bg-surface text-text-strong hover:border-border-strong'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </Field>

          <Field label="Commentaire du motif (affiché sur la facture)">
            <input data-write=""
              className={inputClass}
              value={form.purposeComment}
              onChange={set('purposeComment')}
              placeholder="Précise le motif, avec ou sans Purpose sélectionné…"
            />
          </Field>

          {!commercial && <>{form.status === 'Exonéré' && (
            <Field label="Raison d'exonération">
              <textarea data-write=""
                rows={2}
                className={inputClass}
                value={form.exemptionReason}
                onChange={set('exemptionReason')}
              />
            </Field>
          )}

          <Field label="Adresse de facturation">
            <input data-write=""
              className={inputClass}
              value={form.billingAddress}
              onChange={set('billingAddress')}
            />
          </Field>

          <Field label="Commentaire">
            <textarea data-write=""
              rows={3}
              className={inputClass}
              value={form.comment}
              onChange={set('comment')}
              placeholder="Notes (reprises sur le reçu, pas sur la facture)…"
            />
          </Field>

          <label className="flex items-center gap-2.5 rounded-xl border border-border bg-canvas px-3 py-2.5">
            <input
              type="checkbox"
              checked={form.soldeConfirme}
              onChange={setChecked('soldeConfirme')}
              className="h-4 w-4 rounded border-border-strong accent-current"
            />
            <span className="text-sm text-text-strong">
              Solde confirmé — paiement validé et encaissé définitivement
            </span>
          </label></>}

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button data-write=""
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-60"
            >
              {saving ? 'Enregistrement…' : mode === 'create' ? 'Créer le paiement' : 'Enregistrer'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-strong transition hover:border-border-strong"
            >
              Annuler
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
