import { useEffect, useState } from 'react';
import Modal from '../Modal.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { BASE_ID } from '../../lib/config.js';
import { COURSE_LINK_FIELD, PRE_CANDIDATURE_COLUMNS, PRE_CANDIDATURE_TABLE, courseLink } from '../../lib/preCandidatures.js';

const actionClass = 'rounded-lg border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50';
const primaryClass = 'rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';

function emailText(name, rows) {
  const [university, program, , fee, deadline, opening, , , status] = PRE_CANDIDATURE_COLUMNS;
  const list = rows.map(({ fields, confirmed }, index) => [
    `${index + 1}. ${fields[program.id] || 'Formation'} — ${fields[university.id] || 'Université'}`,
    ...(confirmed ? ['Choix confirmé'] : []),
    ...[status, fee, opening, deadline].filter(({ id }) => fields[id])
      .map(({ id, label }) => `${label} : ${fields[id]}`),
    courseLink(fields[COURSE_LINK_FIELD]),
  ].filter(Boolean).join('\n')).join('\n\n');
  return `Bonjour ${name},\n\nVoici les formations envisagées pour votre projet d’études en Italie.\n\n${list}\n\nBien cordialement,\nL’équipe JEEXPERT`;
}

function CellText({ value }) {
  const [expanded, setExpanded] = useState(false);
  const content = String(value ?? '—');
  const summary = content.replace(/\s+/g, ' ').trim();
  const hasMore = summary.length > 90 || content.split('\n').length > 3;
  const preview = summary.length > 90 ? `${summary.slice(0, 90).trimEnd()}…` : summary;

  return (
    <>
      <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{hasMore && !expanded ? preview : content}</div>
      {hasMore && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className="mt-1.5 text-xs font-semibold text-brand underline underline-offset-2">
          {expanded ? 'Lire moins' : 'Lire la suite'}
        </button>
      )}
    </>
  );
}

function ConfirmationCell({ row, studentId, onConfirmed }) {
  const { readOnly } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/pre-candidatures', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, rowId: row.id }),
      });
      const result = await response.json();
      if (!response.ok || result.confirmed !== true) {
        setError(result.error || "Impossible d'enregistrer la confirmation.");
        return;
      }
      onConfirmed(row.id);
    } catch {
      setError("Impossible d'enregistrer la confirmation.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <td className="w-40 px-4 py-3">
      <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${row.confirmed ? 'bg-emerald-100 text-emerald-800' : 'bg-canvas text-text-muted'}`} role="status">
        {row.confirmed ? 'Confirmé' : 'Non confirmé'}
      </span>
      {!row.confirmed && !readOnly && (
        <button type="button" disabled={saving} onClick={confirm} className="mt-2 block rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60">
          {saving ? 'Enregistrement…' : 'Confirmer'}
        </button>
      )}
      {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
    </td>
  );
}

export default function PreCandidaturesModal({ prospect, onClose }) {
  const { readOnly } = useAuth();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [panel, setPanel] = useState(null);
  const [scope, setScope] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const recipient = String(prospect.email || '').trim();
  const validRecipient = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient);
  const chosen = (rows || []).filter(row => scope === 'all' ||
    (scope === 'confirmed' ? row.confirmed : selectedIds.includes(row.id)));
  const subject = 'Vos formations envisagées en Italie — JEEXPERT';
  const preview = panel === 'email' ? emailText(prospect.fullName, chosen) : '';

  function showPanel(type) {
    setPanel(type);
    setScope('all');
    setSelectedIds([]);
    setFeedback(null);
  }

  async function applyAction() {
    setFeedback(null);
    setBusy(true);
    try {
      if (panel === 'pdf') {
        const { downloadPreCandidaturesPdf } = await import('../../lib/preCandidaturesPdf.js');
        await downloadPreCandidaturesPdf(prospect.fullName, chosen, scope === 'confirmed');
      } else {
        const body = preview.replace(/[&<>"']/g, character => ({
          '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        })[character]);
        const response = await fetch('/api/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ toName: prospect.fullName, toEmail: recipient, subject, body }),
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || 'Envoi impossible.');
        setFeedback({ text: result.warning ? `E-mail envoyé. ${result.warning}` : 'E-mail envoyé à l’étudiant.' });
      }
      setPanel(null);
    } catch (error) {
      setFeedback({ error: true, text: error.message || 'Action impossible.' });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ studentId: prospect.id });
    async function load() {
      try {
        const response = await fetch(`/api/pre-candidatures?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) setRows(result.rows);
      } catch {
        if (!controller.signal.aborted) setError('Impossible de charger les pré-candidatures.');
      }
    }
    load();
    return () => controller.abort();
  }, [prospect.id, attempt]);

  function markConfirmed(rowId) {
    setRows(current => current.map(row => row.id === rowId ? { ...row, confirmed: true } : row));
  }

  return (
    <Modal title="Candidature" subtitle={prospect.fullName} size="xl" onClose={() => { if (!busy) onClose(); }}>
      {!!rows?.length && (
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" className={actionClass} disabled={busy} onClick={() => showPanel('pdf')}>Télécharger le PDF</button>
          {!readOnly && <button type="button" className={actionClass} disabled={busy} onClick={() => showPanel('email')}>Envoyer par e-mail</button>}
        </div>
      )}
      {panel && (
        <section className="mb-5 space-y-3 rounded-xl border border-border bg-canvas p-4" aria-label={panel === 'pdf' ? 'Options du PDF' : 'Aperçu de l’e-mail'}>
          <label className="block text-sm font-semibold">
            Formations à inclure
            <select className="ml-2 rounded-lg border border-border bg-surface p-2" value={scope} disabled={busy} onChange={event => setScope(event.target.value)}>
              <option value="all">Toutes</option>
              <option value="confirmed">Confirmées par l’étudiant</option>
              {panel === 'email' && <option value="custom">Sélection manuelle</option>}
            </select>
          </label>
          {scope === 'custom' && (
            <fieldset disabled={busy} className="max-h-36 space-y-1 overflow-auto text-sm">
              <legend className="sr-only">Choisir les formations à envoyer</legend>
              {rows.map(row => (
                <label key={row.id} className="flex items-start gap-2">
                  <input type="checkbox" checked={selectedIds.includes(row.id)} onChange={event => {
                    const checked = event.target.checked;
                    setSelectedIds(current => checked ? [...current, row.id] : current.filter(id => id !== row.id));
                  }} />
                  {row.fields[PRE_CANDIDATURE_COLUMNS[1].id]} — {row.fields[PRE_CANDIDATURE_COLUMNS[0].id]}
                </label>
              ))}
            </fieldset>
          )}
          {panel === 'email' && (
            <div className="rounded-lg border border-border bg-surface p-3 text-sm">
              <p><strong>Destinataire</strong> {recipient || 'Adresse manquante'}</p>
              <p><strong>Objet</strong> {subject}</p>
              {chosen.length > 0 && <div className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-border pt-3">{preview}</div>}
              {!validRecipient && <p className="mt-2 text-red-700">Renseignez une adresse e-mail valide dans la fiche de l’étudiant.</p>}
            </div>
          )}
          <p className="text-sm text-text-muted" role="status">{chosen.length ? `${chosen.length} formation(s) à inclure` : 'Aucune formation dans cette sélection.'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryClass} disabled={busy || !chosen.length || (panel === 'email' && !validRecipient)} onClick={applyAction}>
              {busy ? 'En cours…' : panel === 'pdf' ? 'Télécharger' : 'Confirmer et envoyer'}
            </button>
            <button type="button" className={actionClass} disabled={busy} onClick={() => setPanel(null)}>Annuler</button>
          </div>
        </section>
      )}
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className={`mb-4 text-sm ${feedback.error ? 'text-red-700' : 'text-emerald-800'}`}>{feedback.text}</p>}
      {error ? (
        <div className="flex items-center gap-3 text-sm" role="alert">
          <p>{error}</p>
          <button type="button" className="font-medium underline" onClick={() => {
            setError('');
            setAttempt(value => value + 1);
          }}>Réessayer</button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label="Formations envisagées">
          <table className="w-full min-w-[1280px] table-fixed text-left text-sm text-text-strong">
            <colgroup>
              {['w-36', 'w-40', 'w-48', 'w-24', 'w-24', 'w-24', 'w-44', 'w-20', 'w-28', 'w-32', 'w-40'].map((width, index) => <col key={index} className={width} />)}
            </colgroup>
            <thead className="border-b border-border bg-canvas text-xs text-text-muted">
              <tr>
                {PRE_CANDIDATURE_COLUMNS.map(({ id, label }) => (
                  <th key={id} scope="col" className="px-3 py-3 font-semibold">{label}</th>
                ))}
                <th scope="col" className="px-4 py-3 font-semibold">Choix de l’étudiant</th>
              </tr>
            </thead>
            <tbody>
              {rows?.map(row => (
                <tr key={row.id} className="border-b border-border align-top last:border-b-0 hover:bg-canvas/50">
                  {PRE_CANDIDATURE_COLUMNS.map((column, index) => (
                    <td key={column.id} className={`px-3 py-3 ${index < 2 ? 'font-semibold' : 'text-text-muted'}`}>
                      {column.id === COURSE_LINK_FIELD ? (
                        courseLink(row.fields[column.id]) ? (
                          <a className="font-semibold text-brand underline" href={courseLink(row.fields[column.id])} target="_blank" rel="noreferrer">Fiche officielle</a>
                        ) : '—'
                      ) : <CellText value={row.fields[column.id]} />}
                    </td>
                  ))}
                  <ConfirmationCell row={row} studentId={prospect.id} onConfirmed={markConfirmed} />
                </tr>
              ))}
              {!rows?.length && (
                <tr>
                  <td colSpan={PRE_CANDIDATURE_COLUMNS.length + 1} className="px-3 py-4 text-text-muted">
                    <span role="status">{rows ? 'Aucune formation enregistrée pour cet étudiant.' : 'Chargement des formations…'}</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <a className="mt-4 inline-block text-sm font-medium underline" href={`https://airtable.com/${BASE_ID}/${PRE_CANDIDATURE_TABLE}`} target="_blank" rel="noreferrer">
        Ouvrir PreCandidature dans Airtable
      </a>
    </Modal>
  );
}
