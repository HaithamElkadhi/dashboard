import { useEffect, useMemo, useRef, useState } from 'react';
import Badge from '../Badge.jsx';
import Pagination from '../Pagination.jsx';
import MetricCard from './MetricCard.jsx';
import { formatMoney } from '../../lib/format.js';
import { COMMISSION_TYPES, MOEZ, PERIODS, commissionAgents, commissionOf } from '../../lib/finance/commission.js';
import { generateCommissionInvoice } from '../../lib/finance/commissionInvoice.js';
import { usePagination } from '../../hooks/usePagination.js';

function InvoiceButton({ paiements, who }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    const onDocDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);
  return (
    <div ref={rootRef} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-strong transition hover:border-border-strong">
        📄 Facture PDF
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
          {PERIODS.map((s) => (
            <button key={s.key} type="button" onClick={() => { generateCommissionInvoice(paiements, s.key, who); setOpen(false); }}
              className="block w-full px-3 py-2 text-left text-sm text-text-strong transition hover:bg-canvas">
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function totalsLabel(rows, pick) {
  const totals = {};
  for (const r of rows) totals[r.currency] = (totals[r.currency] || 0) + pick(r);
  const entries = Object.entries(totals);
  return entries.length ? entries.map(([cur, val]) => formatMoney(val, cur)).join(' · ') : '—';
}
const amount = (p) => commissionOf(p).amount;
const active = (rows) => rows.filter((p) => p.soldeConfirme);
const suspended = (rows) => rows.filter((p) => !p.soldeConfirme);
const countLabel = (rows) => `${rows.length} paiement${rows.length > 1 ? 's' : ''}`;

function Row({ p, onSave, showAgent }) {
  const commission = commissionOf(p);
  const [editing, setEditing] = useState(false);
  const [type, setType] = useState(commission.type);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);

  const start = () => { setType(commission.type); setValue(commission.value ? String(commission.value) : ''); setEditing(true); };
  const save = async () => {
    const next = Number(value) || 0;
    if (next < 0 || (type === '%' && next > 100)) return;
    setSaving(true);
    try {
      await onSave(p.id, commission.to === MOEZ ? { moezType: type, moezValeur: next } : { agentType: type, agentValeur: next });
      setEditing(false);
    } catch { /* the page shows the error; the field stays open */ } finally {
      setSaving(false);
    }
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
      <div className="min-w-0">
        <p className="font-medium text-text-strong">{p.fullName || '—'}</p>
        <p className="text-xs text-text-muted">{showAgent ? `${commission.name} · ` : ''}{p.reference}</p>
      </div>
      {editing ? (
        <div className="flex items-center gap-1.5">
          <select data-write="" aria-label="Type de commission" value={type} onChange={(e) => setType(e.target.value)} className="rounded-lg border border-border bg-surface px-1.5 py-1 text-xs">
            {[...COMMISSION_TYPES, ...(commission.to === MOEZ ? ['Aucune'] : [])].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input data-write="" aria-label="Valeur de la commission" type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} disabled={type === 'Aucune'}
            className="w-20 rounded-lg border border-border bg-surface px-1.5 py-1 text-xs" />
          <button data-write="" type="button" onClick={save} disabled={saving} className="rounded-lg bg-brand px-2 py-1 text-xs font-medium text-white disabled:opacity-60">{saving ? '…' : 'OK'}</button>
          <button type="button" aria-label="Annuler" onClick={() => setEditing(false)} className="rounded-lg border border-border px-2 py-1 text-xs text-text-muted">×</button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          {commission.undecided
            ? <span className="text-xs font-medium text-amber-700">À décider</span>
            : <>
              <span className="font-semibold tabular-nums text-text-strong">{formatMoney(commission.amount, p.currency)}</span>
              <Badge label={commission.type === '%' ? `${commission.value} %` : 'Fixe'} bg="#F1EFE8" text="#5F5E5A" />
            </>}
          {!p.soldeConfirme && <span className="text-xs font-medium text-text-muted">⏸ Suspendu</span>}
          {onSave && (
            <button data-write="" type="button" onClick={start}
              className="rounded-lg border border-border px-2 py-1 text-xs text-text-muted transition hover:border-border-strong hover:text-text-strong">
              Éditer
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Panel({ title, rows, who, empty, onSave, showAgent, children }) {
  const pagination = usePagination(rows, { pageSize: 10, resetKey: `${rows.length}:${rows[0]?.id ?? ''}` });
  return (
    <section className="rounded-2xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
        <h3 className="text-sm font-semibold text-text-strong">{title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {children}
          <span className="text-sm font-semibold tabular-nums text-text-strong">{totalsLabel(active(rows), amount)}</span>
          {who && rows.length > 0 && <InvoiceButton paiements={rows} who={who} />}
        </div>
      </div>
      {rows.length === 0 ? <p className="px-4 py-3 text-sm text-text-muted sm:px-5">{empty}</p> : (
        <>
          <ul className="mt-2 divide-y divide-border px-4 sm:px-5">
            {pagination.pageItems.map((p) => <Row key={p.id} p={p} onSave={onSave} showAgent={showAgent} />)}
          </ul>
          <Pagination page={pagination.page} pageCount={pagination.pageCount} total={pagination.total} from={pagination.from} to={pagination.to}
            pageSize={pagination.pageSize} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
        </>
      )}
    </section>
  );
}

/** A Commercial (`me`) only reads their own commissions; an admin sees Moez and every Commercial. */
export default function CommissionsView({ paiements, onUpdate, me }) {
  const { moez, agents, people } = useMemo(() => {
    const rows = paiements.filter(commissionOf);
    return { moez: rows.filter((p) => !p.agentId), agents: rows.filter((p) => p.agentId), people: commissionAgents(rows) };
  }, [paiements]);
  const [picked, setPicked] = useState('');
  const confirmed = useMemo(() => paiements.filter((p) => p.soldeConfirme), [paiements]);

  if (me) {
    const mine = agents.filter((p) => p.agentId === me.id), undecided = mine.filter((p) => commissionOf(p).undecided);
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
          <MetricCard label="Commission active" value={totalsLabel(active(mine), amount)} hint="Paiement de l’étudiant confirmé" />
          <MetricCard label="Commission suspendue" value={totalsLabel(suspended(mine), amount)} hint="Paiement pas encore confirmé" />
          <MetricCard label="À décider" value={String(undecided.length)} hint={countLabel(undecided)} />
        </div>
        <Panel title="Mes commissions" rows={mine} who={{ id: me.id, name: me.displayName }} empty="Aucune commission pour le moment" />
      </div>
    );
  }

  const person = people.find((item) => item.id === picked) || (people.length === 1 ? people[0] : null);
  const shown = person ? agents.filter((p) => p.agentId === person.id) : agents;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5">
        <MetricCard label="Moez active" value={totalsLabel(active(moez), amount)} />
        <MetricCard label="Moez suspendue" value={totalsLabel(suspended(moez), amount)} hint={countLabel(suspended(moez))} />
        <MetricCard label="Commerciaux active" value={totalsLabel(active(agents), amount)} />
        <MetricCard label="Commerciaux suspendue" value={totalsLabel(suspended(agents), amount)} hint={countLabel(suspended(agents))} />
        <MetricCard label="Net disponible" value={totalsLabel(confirmed, (r) => r.netARecevoir)} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Commission Moez" rows={moez} who={{ id: MOEZ, name: 'Moez' }} onSave={onUpdate} empty="Aucune commission Moez configurée" />
        <Panel title="Commission Commerciaux" rows={shown} who={person} onSave={onUpdate} showAgent={!person} empty="Aucune commission pour un commercial">
          {people.length > 0 && (
            <select aria-label="Commercial" value={person?.id || ''} onChange={(e) => setPicked(e.target.value)} className="rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-text-strong">
              {people.length > 1 && <option value="">Tous</option>}
              {people.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          )}
        </Panel>
      </div>
    </div>
  );
}
