import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext.jsx';

const blank = { platform: '', login: '', password: '', owner: '', backup: '', grants: [], archived: false };
const control = 'rounded-lg border border-border bg-canvas px-3 py-2 text-sm';
const button = 'rounded-lg border border-border px-3 py-2 text-sm font-medium disabled:opacity-50';

async function request(body, signal) {
  const response = await fetch('/api/jeexpert-access', body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

export default function JeexpertAccessPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [reload, setReload] = useState(0);
  const [revealed, setRevealed] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => setRevealed(null), 20000);
    return () => clearTimeout(timer);
  }, [revealed]);

  useEffect(() => {
    const controller = new AbortController();
    request(null, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [reload]);

  const name = id => data?.users.find(member => member.id === id)?.displayName || '—';
  const filtered = (data?.accounts || []).filter(account =>
    (showArchived || !account.archived) && `${account.platform} ${account.login}`.toLowerCase().includes(query.trim().toLowerCase()));

  function edit(account) {
    setEditing({ account, input: Object.fromEntries(Object.keys(blank).map(key => [key, account?.[key] ?? blank[key]])) });
  }

  async function submit(action, account, input) {
    setBusy(true);
    setError('');
    setNotice('');
    setRevealed(null);
    try {
      const { account: saved, password } = await request({ action, id: account?.id, revision: account?.revision, input });
      setData(previous => ({ ...previous, accounts: [...previous.accounts.filter(item => item.id !== saved.id), saved]
        .sort((a, b) => a.platform.localeCompare(b.platform, 'fr')) }));
      if (action === 'save') setEditing(null);
      if (action === 'reveal') setRevealed({ id: saved.id, password });
      if (action === 'copy') {
        try {
          await navigator.clipboard.writeText(password);
          setNotice('Mot de passe copié.');
        } catch {
          setNotice('Copie automatique indisponible. Utilisez Afficher pour le copier manuellement.');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">Rechercher un compte
          <input type="search" className={control} value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        {user?.isAdmin && data && <>
          <button type="button" className={button + ' bg-brand text-white'} onClick={() => edit(null)} disabled={busy}>Ajouter un compte</button>
          <label className="py-2 text-sm"><input type="checkbox" checked={showArchived}
            onChange={event => setShowArchived(event.target.checked)} /> Afficher les comptes archivés</label>
        </>}
      </div>
      {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
        {error} <button type="button" className="underline" onClick={() => { setError(''); setRevealed(null); setEditing(null); setReload(reload + 1); }}>Recharger</button>
      </div>}
      {notice && <p role="status" className="text-sm text-text-muted">{notice}</p>}
      {editing && <AccountForm key={editing.account?.id || 'new'} input={editing.input} users={data.users} roles={data.roles} busy={busy}
        hasPassword={editing.account?.hasPassword}
        onCancel={() => setEditing(null)} onSave={input => submit('save', editing.account, input)} />}
      {!data && !error && <p role="status" className="text-sm text-text-muted">Chargement…</p>}
      {data && !filtered.length && <p className="text-sm text-text-muted">Aucun compte à afficher.</p>}
      {filtered.map(account => {
        const approver = [account.owner, account.backup].includes(user.id);
        const pending = account.request?.status === 'pending';
        return (
          <section key={account.id} className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-semibold">{account.platform}</h2><p className="break-all text-sm text-text-muted">{account.login}</p></div>
              <div className="flex flex-wrap gap-2">
                {account.canReveal && <>
                  <button type="button" className={button} disabled={busy}
                    onClick={() => revealed?.id === account.id ? setRevealed(null) : submit('reveal', account)}>
                    {revealed?.id === account.id ? 'Masquer' : 'Afficher'}
                  </button>
                  <button type="button" className={button} disabled={busy} onClick={() => submit('copy', account)}>Copier</button>
                </>}
                {user.isAdmin && <button type="button" className={button} onClick={() => edit(account)} disabled={busy}>Modifier</button>}
              </div>
            </header>
            {revealed?.id === account.id && account.canReveal &&
              <p className="select-all break-all whitespace-pre-wrap rounded-lg bg-canvas p-2 font-mono text-sm">{revealed.password}</p>}
            <dl className="grid gap-2 text-sm sm:grid-cols-3">
              <div><dt className="text-text-muted">Responsable</dt><dd>{name(account.owner)}</dd></div>
              <div><dt className="text-text-muted">Remplaçant</dt><dd>{name(account.backup)}</dd></div>
              <div><dt className="text-text-muted">Connexion</dt><dd>{account.archived ? 'Compte archivé' : pending
                ? `Confirmation demandée par ${name(account.request.requestedBy)}`
                : account.request ? `Confirmée par ${name(account.request.confirmedBy)}` : 'Aucune demande'}</dd></div>
            </dl>
            <div className="text-sm"><p className="text-text-muted">Accès attribués</p>
              {account.grants.length ? <ul>{account.grants.map(grant => <li key={grant.userId}>{name(grant.userId)} · {grant.role}</li>)}</ul> : <p>Aucun</p>}
            </div>
            {!account.archived && user.canWrite && (!pending || approver) && (
              <button type="button" className={button} disabled={busy} onClick={() => submit(pending ? 'confirm' : 'request', account)}>
                {pending ? 'Marquer la connexion comme confirmée' : 'Demander une confirmation'}
              </button>
            )}
            {user.isAdmin && <details className="text-sm">
              <summary className="cursor-pointer">Historique</summary>
              <ul className="mt-2 space-y-1">
                {account.history.slice().reverse().map(entry => <li key={entry.at + entry.event}>
                  {new Date(entry.at).toLocaleString('fr-FR')} · {entry.actor} · {entry.event}
                  {entry.grants && <div className="text-xs text-text-muted">
                    Responsable {name(entry.owner)} · Remplaçant {name(entry.backup)} · {entry.archived ? 'Archivé' : 'Actif'}
                    {entry.grants.map(grant => <span key={grant.userId}> · {name(grant.userId)} ({grant.role})</span>)}
                  </div>}
                </li>)}
              </ul>
            </details>}
          </section>
        );
      })}
    </div>
  );
}

function AccountForm({ input, users, roles, busy, hasPassword, onCancel, onSave }) {
  const [form, setForm] = useState(input);
  const change = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const personOptions = value => users.filter(member => member.isActive || member.id === value)
    .map(member => <option key={member.id} value={member.id}>{member.displayName}{!member.isActive && ' (inactif)'}</option>);
  return (
    <form className="space-y-3 rounded-xl border border-border bg-surface p-4"
      onSubmit={event => { event.preventDefault(); onSave(form); }}>
      <fieldset disabled={busy} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {[['platform', 'Service (Gmail, Facebook, Airtable…)'], ['login', 'Adresse ou identifiant']].map(([key, label]) => (
            <label key={key} className="grid gap-1 text-sm">{label}
              <input className={control} value={form[key]} maxLength={160} required onChange={event => change(key, event.target.value)} />
            </label>
          ))}
          <label className="grid gap-1 text-sm">{hasPassword ? 'Nouveau mot de passe (facultatif)' : 'Mot de passe (facultatif)'}
            <input className={control} type="password" autoComplete="new-password" maxLength={1024}
              value={form.password} onChange={event => change('password', event.target.value)} />
          </label>
          {[['owner', 'Responsable de validation'], ['backup', 'Remplaçant']].map(([key, label]) => (
            <label key={key} className="grid gap-1 text-sm">{label}
              <select className={control} value={form[key]} required={key === 'owner'} onChange={event => change(key, event.target.value)}>
                <option value="">Sélectionner</option>{personOptions(form[key])}
              </select>
            </label>
          ))}
        </div>
        <div className="space-y-2"><p className="text-sm font-medium">Attributions</p>
          {form.grants.map((grant, index) => (
            <div key={index} className="flex flex-wrap items-center gap-2">
              <select aria-label="Collaborateur" className={control} required value={grant.userId}
                onChange={event => change('grants', form.grants.map((item, i) => i === index ? { ...item, userId: event.target.value } : item))}>
                <option value="">Sélectionner</option>{personOptions(grant.userId)}
              </select>
              <select aria-label="Rôle" className={control} value={grant.role}
                onChange={event => change('grants', form.grants.map((item, i) => i === index ? { ...item, role: event.target.value } : item))}>
                {roles.map(role => <option key={role}>{role}</option>)}
              </select>
              <button type="button" className={button} onClick={() => change('grants', form.grants.filter((_, i) => i !== index))}>Retirer</button>
            </div>
          ))}
          <button type="button" className={button} onClick={() => change('grants', [...form.grants, { userId: '', role: roles[0] }])}>Ajouter une attribution</button>
        </div>
        <label className="block text-sm"><input type="checkbox" checked={form.archived} onChange={event => change('archived', event.target.checked)} /> Archiver la fiche</label>
        <div className="flex gap-2"><button type="submit" className={button + ' bg-brand text-white'}>Enregistrer</button>
          <button type="button" className={button} onClick={onCancel}>Annuler</button></div>
      </fieldset>
    </form>
  );
}
