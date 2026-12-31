import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { createAccount, fetchAccountSelectChoices, fetchStudentAccounts } from '../../lib/airtable.js';
import { ACCOUNT_LABELS, DELEGATION_CHOICES } from '../../lib/config.js';
import AccountForm from '../accounts/AccountForm.jsx';

/** Accounts of the student. Those added here are the ones of Client Accounts: same table, same form. */
export default function PreparationIdentity({ number, studentId, onUpdated }) {
  const { canWrite, user } = useAuth();
  const [data, setData] = useState(null), [error, setError] = useState(false), [revision, setRevision] = useState(0);
  const [adding, setAdding] = useState(false), [choices, setChoices] = useState({ labels: ACCOUNT_LABELS, delegations: DELEGATION_CHOICES }), [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    setError(false);
    fetchStudentAccounts(studentId).then(result => { if (active) setData(result); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [studentId, revision]);
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  const open = () => {
    setAdding(true); setNotice('');
    fetchAccountSelectChoices().then(result => setChoices(old => ({ labels: result.labels.length ? result.labels : old.labels, delegations: result.delegations })), () => {});
  };
  const add = async values => {
    await createAccount({ ...values, prospectRecordId: studentId });
    setAdding(false); setNotice(user?.isCommercial ? 'Identifiant ajouté.' : 'Identifiant ajouté. Il est aussi dans Client Accounts.');
    setRevision(value => value + 1); onUpdated?.();
  };
  return <div className="relative flex items-start gap-3 before:absolute before:bottom-[-12px] before:left-[15px] before:top-4 before:w-0.5 before:bg-[#80C4EA]">
    <span aria-hidden="true" className={`relative flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${data?.email ? 'bg-emerald-600 text-white' : 'bg-[#E8F4FB] text-[#173B65]'}`}>{number}</span>
    <div className="min-w-0 flex-1 rounded-xl border border-border p-3">
      <h3 className="text-sm font-semibold text-text-strong">Identifiants</h3>
      {data ? <>
        {!data.email && <p className="mt-1 text-sm text-text-muted">E-mail de candidature à renseigner.</p>}
        {data.accounts.length > 0 && <ul className="mt-2 space-y-1.5">{data.accounts.map(account => <li key={account.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-canvas px-3 py-2 text-sm">
          <span className="break-all font-medium text-text-strong">{account.mailUser || '—'}</span><span className="text-xs text-text-muted">{account.labels.join(', ') || 'Sans type'}</span></li>)}</ul>}
      </> : !error && <p role="status" className="mt-1 text-sm text-text-muted">Chargement des identifiants…</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">Identifiants indisponibles. <button type="button" className="min-h-11 rounded underline" onClick={() => setRevision(value => value + 1)}>Réessayer</button></p>}
      {notice && <p role="status" className="mt-2 text-sm text-emerald-800">{notice}</p>}
      {adding ? <div className="mt-3"><AccountForm onSubmit={add} onCancel={() => setAdding(false)} defaultLabel={data && !data.email ? 'Email Candidature' : ''} labelChoices={choices.labels} delegationChoices={choices.delegations} /></div>
      : <div className="mt-2 flex flex-wrap items-center gap-x-4">
        {canWrite && <button type="button" data-write="" disabled={!data} onClick={open} className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium text-navy hover:bg-canvas disabled:opacity-50">+ Ajouter un identifiant</button>}
        {!user?.isCommercial && <Link to="/accounts" className="inline-flex min-h-11 items-center text-sm text-brand hover:underline">Ouvrir Client Accounts</Link>}
      </div>}
    </div>
  </div>;
}
