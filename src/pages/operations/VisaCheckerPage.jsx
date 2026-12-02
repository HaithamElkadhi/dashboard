import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useAccountsData } from '../../hooks/useAccountsData.js';
import { ErrorState } from '../../components/states.jsx';
import VisaStatusBadges from '../../components/accounts/VisaStatusBadges.jsx';
import { checkStudentsInOrder } from '../../lib/visaChecker.js';

const button = 'rounded-lg border border-border px-3 py-2 text-sm font-medium disabled:opacity-50';

export default function VisaCheckerPage() {
  const { user } = useAuth();
  return user?.canWrite ? <VisaChecker /> : (
    <p className="p-6 text-sm text-text-muted">Votre rôle ne permet pas de lancer une vérification.</p>
  );
}

function VisaChecker() {
  const { accounts, prospects, status, error, refresh } = useAccountsData();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState('');
  const [running, setRunning] = useState(false);
  const activeRun = useRef(null);
  useEffect(() => () => activeRun.current?.abort(), []);

  const students = useMemo(() => {
    const byStudent = new Map();
    for (const account of accounts.filter(item => item.labels.includes('Universitaly'))) {
      for (const id of account.prospectRecordIds) {
        const linked = byStudent.get(id) || [];
        linked.push(account);
        byStudent.set(id, linked);
      }
    }
    return prospects.filter(student => byStudent.has(student.id))
      .map(student => ({ ...student, fullName: student.fullName || student.prospectId || 'Étudiant sans nom',
        accounts: byStudent.get(student.id) }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'fr'));
  }, [accounts, prospects]);
  const search = query.trim().toLowerCase();
  const visible = students.filter(student => student.fullName.toLowerCase().includes(search));
  const checked = students.filter(student => selected.has(student.id));
  const percent = total ? Math.floor(results.length * 100 / total) : 0;

  function setSelection(ids, include) {
    setSelected(previous => {
      const next = new Set(previous);
      for (const id of ids) {
        if (include) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function start() {
    if (activeRun.current || !checked.length) return;
    const controller = new AbortController();
    activeRun.current = controller;
    setRunning(true);
    setResults([]);
    setTotal(checked.length);
    try {
      await checkStudentsInOrder(checked, {
        signal: controller.signal,
        onStudent: student => setCurrent(student.fullName),
        onResult: result => setResults(previous => [...previous, result]),
      });
    } finally {
      activeRun.current = null;
      if (!controller.signal.aborted) {
        setCurrent('');
        setRunning(false);
      }
    }
  }

  if (status === 'error') return <ErrorState message={error} onRetry={refresh} />;
  if (status !== 'ready') return <p className="p-6 text-sm text-text-muted">Chargement des comptes Universitaly…</p>;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="grid gap-1 text-sm font-medium text-text-strong">
            Rechercher un étudiant
            <input type="search" value={query} onChange={event => setQuery(event.target.value)}
              className="rounded-lg border border-border bg-canvas px-3 py-2 font-normal" />
          </label>
          <button type="button" className={button + ' bg-brand text-white'} onClick={start}
            disabled={running || !checked.length}>
            Vérifier la sélection ({checked.length})
          </button>
        </div>
        <div className="my-3 flex flex-wrap gap-2">
          <button type="button" className={button} disabled={running || !visible.length}
            onClick={() => setSelection(visible.map(student => student.id), true)}>
            Sélectionner les résultats affichés
          </button>
          <button type="button" className={button} disabled={running || !checked.length}
            onClick={() => setSelected(new Set())}>
            Effacer la sélection
          </button>
        </div>
        <ul className="max-h-72 overflow-y-auto divide-y divide-border">
          {visible.map(student => (
            <li key={student.id}>
              <label className="flex items-center gap-3 px-1 py-2 text-sm text-text-strong">
                <input type="checkbox" checked={selected.has(student.id)} disabled={running}
                  onChange={event => setSelection([student.id], event.target.checked)} />
                {student.fullName}
                {student.accounts.length > 1 && <span className="text-xs text-text-muted">{student.accounts.length} comptes</span>}
              </label>
            </li>
          ))}
        </ul>
        {!visible.length && <p className="text-sm text-text-muted">Aucun étudiant avec un compte Universitaly trouvé.</p>}
      </section>
      {total > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="font-semibold text-text-strong">Résultats</h2>
          <p role="status" className="mt-1 text-sm text-text-muted">
            {results.length} / {total} étudiants traités · {percent}%
            {current && ' · Vérification de ' + current}
          </p>
          <progress aria-label="Progression des vérifications" value={results.length} max={total}
            className="my-2 w-full accent-brand" />
          {results.length > 0 && (
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-border">
                <th scope="col" className="py-2 pr-3">Étudiant</th>
                <th scope="col" className="py-2">Résultat Universitaly</th>
              </tr></thead>
              <tbody className="divide-y divide-border">
                {results.map(result => (
                  <tr key={result.id} className="align-top">
                    <th scope="row" className="py-2 pr-3 font-medium">{result.fullName}</th>
                    <td className="space-y-1 break-words py-2">
                      {result.outcomes.map(outcome => (
                        <div key={outcome.id}>
                          <VisaStatusBadges status={outcome.status}
                            username={result.outcomes.length > 1 ? outcome.username : undefined} />
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}
