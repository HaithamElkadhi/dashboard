import { useEffect, useMemo, useState } from 'react';
import { useAccountsData } from '../hooks/useAccountsData.js';
import { usePageRefreshRegistration } from '../contexts/PageRefreshContext.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { ErrorState } from '../components/states.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Toast from '../components/Toast.jsx';
import Avatar from '../components/Avatar.jsx';
import StatsCard from '../components/tasks/StatsCard.jsx';
import SituationBadge from '../components/accounts/SituationBadge.jsx';
import SituationFilter from '../components/prospects/SituationFilter.jsx';
import { SITUATION_CHOICES } from '../lib/config.js';
import AccountRow from '../components/accounts/AccountRow.jsx';
import AccountForm from '../components/accounts/AccountForm.jsx';
import {
  KeyIcon,
  SearchIcon,
  UsersIcon,
} from '../components/icons.jsx';

const EMAIL_CANDIDATURE = 'Email Candidature';
const NO_SITUATION = '__none__';

// Account-status filters; the situation is filtered separately (all prospects
// are listed, filterable by Prospect Situation).
const STATUS_FILTERS = [
  { value: 'all', label: 'Tous' },
  { value: 'noAccount', label: 'Sans compte' },
  { value: 'emailNoDelegation', label: 'Email sans délégation' },
];

const SITUATION_DOTS = {
  Lead: '#1D9E75',
  Prospect: '#378ADD',
  Candidate: '#639922',
  Student: '#7F77DD',
  Lost: '#D4537E',
};

// Accent- and case-insensitive text for search ("Hélène" matches "helene").
const fold = (v) =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function isEmailSansDelegation(account) {
  return (
    account.labels.includes(EMAIL_CANDIDATURE) && !String(account.delegation || '').trim()
  );
}

function FilterPill({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition ${
        active
          ? 'border-transparent bg-brand text-white shadow-sm'
          : 'border-border bg-surface text-text-strong hover:border-border-strong'
      }`}
    >
      {label}
    </button>
  );
}

// Compact chip for the "Comptes par type" breakdown — same visual weight as
// the status filter pills below it, not a full StatsCard, since it's a
// secondary breakdown of the headline KPIs above, not a headline itself.
function TypePill({ label, count, total, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
        active
          ? 'border-transparent bg-brand text-white shadow-sm'
          : 'border-border bg-surface text-text-strong hover:border-border-strong'
      }`}
    >
      {label}
      <span
        className={`rounded-full px-1.5 text-xs tabular-nums ${
          active ? 'bg-black/10' : 'bg-canvas text-text-muted'
        }`}
      >
        {count}/{total}
      </span>
    </button>
  );
}

function ProspectRow({ prospect, accountCount, active, onClick, needsDelegation }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${
        active ? 'bg-brand/10' : 'hover:bg-canvas'
      }`}
    >
      <Avatar fullName={prospect.fullName} seed={prospect.fullName} size={32} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-text-strong">
          {prospect.fullName || '—'}
        </p>
        <p className="truncate text-xs text-text-muted">{prospect.prospectId || '—'}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <div className="flex items-center gap-1.5">
          {needsDelegation && (
            <span
              title="Email Candidature sans délégation"
              className="h-2 w-2 rounded-full bg-[#c47a12]"
            />
          )}
          <SituationBadge situations={prospect.situations} />
        </div>
        <span className="text-[11px] tabular-nums text-text-muted">
          {accountCount} compte{accountCount > 1 ? 's' : ''}
        </span>
      </div>
    </button>
  );
}

export default function AccountsPage() {
  const { user } = useAuth();
  const {
    prospects,
    accounts,
    labelChoices,
    delegationChoices,
    status,
    error,
    lastUpdated,
    refresh,
    create,
    update,
    remove,
  } = useAccountsData();
  usePageRefreshRegistration({ lastUpdated, refresh, loading: status === 'loading' });

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [situationFilter, setSituationFilter] = useState([]); // empty = all situations
  const [selectedId, setSelectedId] = useState(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  const accountsByProspect = useMemo(() => {
    const map = new Map();
    for (const account of accounts) {
      for (const prospectId of account.prospectRecordIds) {
        if (!map.has(prospectId)) map.set(prospectId, []);
        map.get(prospectId).push(account);
      }
    }
    return map;
  }, [accounts]);

  // Every prospect, narrowed by the Situation filter (KPIs follow it too).
  const scopedProspects = useMemo(
    () =>
      situationFilter.length === 0
        ? prospects
        : prospects.filter((p) =>
            situationFilter.some((s) =>
              s === NO_SITUATION ? p.situations.length === 0 : p.situations.includes(s)
            )
          ),
    [prospects, situationFilter]
  );

  const situationOptions = useMemo(() => {
    const counts = {};
    let none = 0;
    for (const p of prospects) {
      if (!p.situations.length) none += 1;
      p.situations.forEach((s) => {
        counts[s] = (counts[s] || 0) + 1;
      });
    }
    const names = [
      ...SITUATION_CHOICES.filter((s) => counts[s]),
      ...Object.keys(counts).filter((s) => !SITUATION_CHOICES.includes(s)),
    ];
    const opts = names.map((s) => ({
      id: s,
      label: s,
      count: counts[s],
      color: { bg: SITUATION_DOTS[s] || '#888780' },
    }));
    if (none) opts.push({ id: NO_SITUATION, label: 'Sans situation', count: none, color: { bg: '#B4B2A9' } });
    return opts;
  }, [prospects]);

  const filteredProspects = useMemo(() => {
    // Every word must match somewhere in name, ID, email or phone.
    const words = fold(debouncedQuery).split(/\s+/).filter(Boolean);
    return scopedProspects
      .filter((p) => {
        const prospectAccounts = accountsByProspect.get(p.id) || [];
        const count = prospectAccounts.length;
        if (statusFilter === 'noAccount' && count > 0) return false;
        if (
          statusFilter === 'emailNoDelegation' &&
          !prospectAccounts.some(isEmailSansDelegation)
        ) {
          return false;
        }
        if (
          typeFilter !== 'all' &&
          !prospectAccounts.some((a) => a.labels.includes(typeFilter))
        ) {
          return false;
        }
        if (words.length) {
          const haystack = fold(
            [p.fullName, p.prospectId, p.email, p.phone, String(p.phone || '').replace(/\D/g, '')].join(' ')
          );
          if (!words.every((w) => haystack.includes(w))) return false;
        }
        return true;
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'fr'));
  }, [scopedProspects, accountsByProspect, statusFilter, typeFilter, debouncedQuery]);

  useEffect(() => {
    if (selectedId && filteredProspects.some((p) => p.id === selectedId)) return;
    setSelectedId(filteredProspects[0]?.id ?? null);
  }, [filteredProspects, selectedId]);

  const selectedProspect = scopedProspects.find((p) => p.id === selectedId) || null;
  const selectedAccounts = selectedProspect
    ? accountsByProspect.get(selectedProspect.id) || []
    : [];

  const accountGroups = useMemo(() => {
    const known = labelChoices;
    const extras = [];
    for (const account of selectedAccounts) {
      for (const label of account.labels) {
        if (!known.includes(label) && !extras.includes(label)) extras.push(label);
      }
    }
    const groups = [...known, ...extras]
      .map((label) => ({
        label,
        items: selectedAccounts.filter((a) => a.labels.includes(label)),
      }))
      .filter((g) => g.items.length > 0);
    const unlabeled = selectedAccounts.filter((a) => a.labels.length === 0);
    if (unlabeled.length > 0) groups.push({ label: 'Autre', items: unlabeled });
    return groups;
  }, [labelChoices, selectedAccounts]);

  const kpis = useMemo(() => {
    let withAccounts = 0;
    let emailNoDelegation = 0;
    for (const p of scopedProspects) {
      const prospectAccounts = accountsByProspect.get(p.id) || [];
      if (prospectAccounts.length > 0) withAccounts += 1;
      if (prospectAccounts.some(isEmailSansDelegation)) emailNoDelegation += 1;
    }
    return {
      total: scopedProspects.length,
      withAccounts,
      withoutAccounts: scopedProspects.length - withAccounts,
      emailNoDelegation,
    };
  }, [scopedProspects, accountsByProspect]);

  // Distinct students per account type — a student with two Universitaly
  // accounts still only counts once.
  const typeCounts = useMemo(() => {
    const counts = Object.fromEntries(labelChoices.map((l) => [l, 0]));
    for (const p of scopedProspects) {
      const labelsPresent = new Set();
      for (const account of accountsByProspect.get(p.id) || []) {
        for (const label of account.labels) labelsPresent.add(label);
      }
      for (const label of labelsPresent) {
        counts[label] = (counts[label] || 0) + 1;
      }
    }
    return counts;
  }, [labelChoices, scopedProspects, accountsByProspect]);

  const handleAssign = async (formValues) => {
    if (!selectedProspect) return;
    const created = await create({
      mailUser: formValues.mailUser,
      label: formValues.label,
      password: formValues.password,
      link: formValues.link,
      delegation: formValues.delegation,
      prospectRecordId: selectedProspect.id,
    });
    showToast(created.mailUser ? `Compte assigné — ${created.mailUser}` : 'Compte assigné');
  };

  const handleUpdate = async (account, formValues) => {
    const updated = await update(account.id, {
      mailUser: formValues.mailUser,
      label: formValues.label,
      password: formValues.password,
      link: formValues.link,
      delegation: formValues.delegation,
    });
    showToast(updated.mailUser ? `Compte mis à jour — ${updated.mailUser}` : 'Compte mis à jour');
  };

  const handleDelete = async (account) => {
    const ok = window.confirm(
      `Supprimer le compte « ${account.mailUser || account.id} » ?`
    );
    if (!ok) return;
    try {
      await remove(account.id);
      showToast('Compte supprimé');
    } catch (err) {
      showToast(err.message || 'Suppression impossible');
    }
  };

  const loading = status === 'loading' && prospects.length === 0;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      {status === 'error' && (
        <div className="mb-4">
          <ErrorState message={error} onRetry={refresh} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatsCard label="Étudiants" value={kpis.total} icon={UsersIcon} />
        <StatsCard label="Avec comptes" value={kpis.withAccounts} icon={KeyIcon} tone="green" />
        <StatsCard
          label="Sans compte"
          value={kpis.withoutAccounts}
          icon={KeyIcon}
          tone={kpis.withoutAccounts > 0 ? 'gold' : 'default'}
          active={statusFilter === 'noAccount'}
          onClick={() =>
            setStatusFilter((f) => (f === 'noAccount' ? 'all' : 'noAccount'))
          }
        />
        <StatsCard
          label="Email sans délégation"
          value={kpis.emailNoDelegation}
          icon={KeyIcon}
          tone={kpis.emailNoDelegation > 0 ? 'gold' : 'default'}
          active={statusFilter === 'emailNoDelegation'}
          onClick={() =>
            setStatusFilter((f) =>
              f === 'emailNoDelegation' ? 'all' : 'emailNoDelegation'
            )
          }
        />
      </div>

      {labelChoices.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Comptes par type
          </span>
          {labelChoices.map((label) => (
            <TypePill
              key={label}
              label={label}
              count={typeCounts[label] || 0}
              total={kpis.total}
              active={typeFilter === label}
              onClick={() => setTypeFilter((f) => (f === label ? 'all' : label))}
            />
          ))}
        </div>
      )}

      {loading ? (
        <div className="mt-5 space-y-2 rounded-2xl border border-border bg-surface p-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton h-12 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-start">
          <div className="w-full space-y-3 lg:w-80 lg:shrink-0">
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted">
                <SearchIcon size={14} />
              </span>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nom, ID, email ou téléphone…"
                className="w-full rounded-lg border border-border bg-surface py-2 pl-8 pr-3 text-sm text-text-strong outline-none transition placeholder:text-text-muted focus:border-border-strong"
              />
            </div>

            <SituationFilter
              options={situationOptions}
              value={situationFilter}
              onChange={setSituationFilter}
            />

            <div className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <FilterPill
                  key={f.value}
                  label={f.label}
                  active={statusFilter === f.value}
                  onClick={() => setStatusFilter(f.value)}
                />
              ))}
            </div>

            <div className="space-y-1 rounded-2xl border border-border bg-surface p-2 lg:max-h-[calc(100vh-19rem)] lg:overflow-y-auto scroll-thin">
              {filteredProspects.length === 0 ? (
                <EmptyState
                  icon={SearchIcon}
                  title={
                    statusFilter === 'emailNoDelegation'
                      ? 'Aucun email sans délégation.'
                      : 'Aucun étudiant ne correspond.'
                  }
                  description={
                    statusFilter === 'emailNoDelegation'
                      ? 'Tous les comptes Email Candidature ont une délégation.'
                      : 'Essayez une autre recherche ou un autre filtre.'
                  }
                />
              ) : (
                filteredProspects.map((p) => {
                  const prospectAccounts = accountsByProspect.get(p.id) || [];
                  return (
                    <ProspectRow
                      key={p.id}
                      prospect={p}
                      accountCount={prospectAccounts.length}
                      needsDelegation={prospectAccounts.some(isEmailSansDelegation)}
                      active={p.id === selectedId}
                      onClick={() => setSelectedId(p.id)}
                    />
                  );
                })
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1 border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            {!selectedProspect ? (
              <div className="rounded-2xl border border-border bg-surface">
                <EmptyState
                  icon={UsersIcon}
                  title="Sélectionnez un étudiant."
                  description="Choisissez un étudiant dans la liste pour voir et gérer ses comptes."
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border border-border bg-surface p-4">
                  <div className="flex items-start gap-3">
                    <Avatar
                      fullName={selectedProspect.fullName}
                      seed={selectedProspect.fullName}
                      size={44}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-base font-semibold text-text-strong">
                          {selectedProspect.fullName || '—'}
                        </h2>
                        <SituationBadge situations={selectedProspect.situations} />
                      </div>
                      <p className="text-xs text-text-muted">{selectedProspect.prospectId}</p>
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-text-muted">
                        {selectedProspect.email && <span>{selectedProspect.email}</span>}
                        {selectedProspect.phone && <span>{selectedProspect.phone}</span>}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-border bg-surface p-4">
                  <p className="mb-3 text-sm font-semibold text-text-strong">Comptes</p>
                  {selectedAccounts.length === 0 ? (
                    <EmptyState
                      icon={KeyIcon}
                      title="Aucun compte pour cet étudiant."
                      description="Assignez son premier compte avec le formulaire ci-dessous."
                    />
                  ) : (
                    <div className="space-y-4">
                      {accountGroups.map(({ label, items }) => (
                        <div key={label}>
                          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                            {label}
                          </p>
                          <div className="space-y-1.5">
                            {items.map((account) => (
                              <AccountRow
                                key={account.id}
                                account={account}
                                canCheckVisa={label === 'Universitaly' && user?.canWrite}
                                labelChoices={labelChoices}
                                delegationChoices={delegationChoices}
                                onSave={(values) => handleUpdate(account, values)}
                                onDelete={() => handleDelete(account)}
                                onToast={showToast}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <AccountForm
                  onSubmit={handleAssign}
                  labelChoices={labelChoices}
                  delegationChoices={delegationChoices}
                />
              </div>
            )}
          </div>
        </div>
      )}

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
