import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useFinanceData } from '../hooks/useFinanceData.js';
import PaiementDeleteDialog from '../components/finance/PaiementDeleteDialog.jsx';
import { usePageRefreshRegistration } from '../contexts/PageRefreshContext.jsx';
import { ErrorState } from '../components/states.jsx';
import Badge from '../components/Badge.jsx';
import MetricCard from '../components/finance/MetricCard.jsx';
import PaiementsTable from '../components/finance/PaiementsTable.jsx';
import PaiementModal from '../components/finance/PaiementModal.jsx';
import CommissionsView from '../components/finance/CommissionsView.jsx';
import { formatMoney } from '../lib/format.js';
import { PAID_STATUS, DUE_STATUS } from '../lib/config.js';
import { CheckCircleIcon, XIcon } from '../components/icons.jsx';

const TABS = [
  { id: 'overview', label: 'Vue générale' },
  { id: 'paiements', label: 'Paiements' },
  { id: 'commissions', label: 'Commissions' },
];
const COMMERCIAL_TABS = [
  { id: 'paiements', label: 'Paiements' },
  { id: 'commissions', label: 'Mes commissions' },
];

function Toast({ message, onClose }) {
  if (!message) return null;
  return (
    <div className="fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-lg">
      <span className="mt-0.5 text-emerald-600">
        <CheckCircleIcon size={16} />
      </span>
      <p className="flex-1 text-sm text-text-strong">{message}</p>
      <button
        type="button"
        onClick={onClose}
        className="text-text-muted hover:text-text-strong"
        aria-label="Fermer"
      >
        <XIcon size={14} />
      </button>
    </div>
  );
}

function sumByCurrency(rows, pick) {
  const totals = {};
  for (const r of rows) totals[r.currency] = (totals[r.currency] || 0) + pick(r);
  return totals;
}

function currencyTotalsLabel(rows, pick) {
  const totals = sumByCurrency(rows, pick);
  const entries = Object.entries(totals);
  if (entries.length === 0) return '—';
  return entries.map(([cur, val]) => formatMoney(val, cur)).join(' · ');
}

function isThisMonth(dateStr, now) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

function OverviewTab({ paiements, statusColors }) {
  const stats = useMemo(() => {
    const paid = paiements.filter((p) => p.status === PAID_STATUS);
    const unpaid = paiements.filter((p) => p.status === DUE_STATUS);
    const now = new Date();
    const paidThisMonth = paid.filter((p) => isThisMonth(p.paymentDate, now));
    const invoicedThisMonth = paiements.filter((p) => isThisMonth(p.dueDate, now));
    return { paid, unpaid, paidThisMonth, invoicedThisMonth };
  }, [paiements]);

  const recent = useMemo(
    () =>
      [...paiements]
        .sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1))
        .slice(0, 8),
    [paiements]
  );

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted sm:text-xs">
            Total facturé
          </p>
          <p className="mt-1.5 text-2xl font-semibold tabular-nums text-text-strong sm:text-3xl">
            {currencyTotalsLabel(paiements, (r) => r.amount)}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <MetricCard label="Payé" value={currencyTotalsLabel(stats.paid, (r) => r.amount)} />
          <MetricCard label="Non payé" value={currencyTotalsLabel(stats.unpaid, (r) => r.amount)} />
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <MetricCard
            label="Payé ce mois"
            value={currencyTotalsLabel(stats.paidThisMonth, (r) => r.amount)}
          />
          <MetricCard
            label="Facturé ce mois"
            value={currencyTotalsLabel(stats.invoicedThisMonth, (r) => r.amount)}
          />
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-text-strong">Derniers paiements</h3>
        </div>
        <div className="overflow-x-auto scroll-thin">
          <table className="min-w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase tracking-wide text-text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Référence</th>
                <th className="px-4 py-2.5 font-medium">Étudiant</th>
                <th className="px-4 py-2.5 font-medium">Montant</th>
                <th className="px-4 py-2.5 font-medium">Taxe</th>
                <th className="px-4 py-2.5 font-medium">Net</th>
                <th className="px-4 py-2.5 font-medium">Statut</th>
                <th className="px-4 py-2.5 font-medium">Confirmé</th>
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-text-muted">
                    Aucun paiement
                  </td>
                </tr>
              ) : (
                recent.map((p) => {
                  const color = statusColors[p.status] || {
                    bg: '#F1EFE8',
                    text: '#5F5E5A',
                  };
                  return (
                    <tr key={p.id} className="border-t border-border">
                      <td className="px-4 py-3 text-xs font-medium text-text-muted">
                        {p.reference || '—'}
                      </td>
                      <td className="px-4 py-3 font-medium text-text-strong">
                        {p.fullName || '—'}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">{p.taxe || 0}%</td>
                      <td className="px-4 py-3 font-semibold tabular-nums">
                        {formatMoney(p.netARecevoir, p.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge label={p.status || '—'} bg={color.bg} text={color.text} />
                      </td>
                      <td className="px-4 py-3">{p.soldeConfirme ? '✓' : '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function FinancePage() {
  const { user } = useAuth();
  const commercial = !!user?.isCommercial;
  const {
    paiements,
    people,
    purposeChoices,
    statusChoices,
    statusColors,
    currencyChoices,
    status,
    error,
    lastUpdated,
    refresh,
    create,
    update,
    remove,
  } = useFinanceData();
  usePageRefreshRegistration({ lastUpdated, refresh, loading: status === 'loading' });

  // The document page links back with { tab: 'paiements' } so the user lands
  // where they left.
  const location = useLocation();
  const [tab, setTab] = useState(location.state?.tab || (commercial ? 'paiements' : 'overview'));
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState(null); // { mode: 'create' | 'edit', paiement? }
  const [toDelete, setToDelete] = useState(null);

  const loading = status === 'loading';

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  const handleToggleConfirmed = async (paiement, checked) => {
    try {
      await update(paiement.id, { soldeConfirme: checked });
    } catch (err) {
      showToast(err.message || 'Mise à jour impossible');
    }
  };

  const handleUpdateCommission = async (id, payload) => {
    try {
      await update(id, payload);
    } catch (err) {
      showToast(err.message || 'Mise à jour impossible');
      throw err;
    }
    showToast('Commission mise à jour');
  };

  const handleDelete = async () => {
    try {
      await remove(toDelete.id);
      showToast(
        toDelete.reference ? `Paiement supprimé — ${toDelete.reference}` : 'Paiement supprimé'
      );
    } catch (err) {
      showToast(err.message || 'Suppression impossible');
    } finally {
      setToDelete(null);
    }
  };

  const handleDuplicate = async (paiement) => {
    try {
      const created = await create({
        prospectRecordIds: paiement.prospectRecordIds,
        amount: paiement.amount,
        currency: paiement.currency,
        status: paiement.status,
        purpose: paiement.purpose,
        purposeComment: paiement.purposeComment,
        dueDate: paiement.dueDate,
        paymentDate: paiement.paymentDate,
        paymentMethod: paiement.paymentMethod,
        comment: paiement.comment,
        exemptionReason: paiement.exemptionReason,
        billingAddress: paiement.billingAddress,
        taxe: paiement.taxe,
        commCommercial: paiement.commCommercial,
        moezType: paiement.moezType,
        moezValeur: paiement.moezValeur,
        agentId: paiement.agentId,
        agentType: paiement.agentType,
        agentValeur: paiement.agentValeur,
        // A duplicate starts unconfirmed regardless of the source — confirming
        // a payment means money was actually received, which isn't true yet
        // for the copy.
        soldeConfirme: false,
      });
      showToast(`Paiement dupliqué — ${created.reference || 'nouvelle ligne'}`);
      setModal({ mode: 'edit', paiement: created });
    } catch (err) {
      showToast(err.message || 'Duplication impossible');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">

      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1 rounded-xl border border-border bg-surface p-1">
            {(commercial ? COMMERCIAL_TABS : TABS).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  tab === t.id
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-text-muted hover:text-text-strong'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {tab === 'paiements' && (
            <button data-write=""
              type="button"
              onClick={() => setModal({ mode: 'create' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white transition hover:opacity-90"
            >
              + Nouveau paiement
            </button>
          )}
        </div>

        {status === 'error' && (
          <div className="mt-4">
            <ErrorState message={error} onRetry={refresh} />
          </div>
        )}

        <div className="mt-5">
          {tab === 'overview' && <OverviewTab paiements={paiements} statusColors={statusColors} />}
          {tab === 'paiements' && (
            <PaiementsTable
              paiements={paiements}
              commercial={commercial}
              loading={loading && paiements.length === 0}
              purposeChoices={purposeChoices}
              statusChoices={statusChoices}
              currencyChoices={currencyChoices}
              statusColors={statusColors}
              onEdit={(p) => setModal({ mode: 'edit', paiement: p })}
              onDuplicate={handleDuplicate}
              onDelete={setToDelete}
              onToggleConfirmed={handleToggleConfirmed}
            />
          )}
          {tab === 'commissions' && (
            <CommissionsView
              paiements={paiements}
              onUpdate={handleUpdateCommission}
              me={commercial ? user : null}
            />
          )}
        </div>
      </div>

      {modal && (
        <PaiementModal
          open
          mode={modal.mode}
          paiement={modal.paiement}
          people={people}
          purposeChoices={purposeChoices}
          statusChoices={statusChoices}
          currencyChoices={currencyChoices}
          onClose={() => setModal(null)}
          onSubmit={async (payload) => {
            if (modal.mode === 'create') {
              await create(payload);
              showToast('Paiement créé');
            } else {
              await update(modal.paiement.id, payload);
              showToast('Paiement mis à jour');
            }
          }}
        />
      )}

      {toDelete && (
        <PaiementDeleteDialog
          paiement={toDelete}
          onClose={() => setToDelete(null)}
          onConfirm={handleDelete}
        />
      )}

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
