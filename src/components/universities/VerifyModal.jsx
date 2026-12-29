import { useEffect, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import { CHECKED_FIELDS, CHECK_STATUSES, formatDay, parseVerification, safeUniversityUrl, verificationPrompt } from '../../lib/universities.js';
import { universitiesApi } from './universitiesApi.js';
import { input, primary, secondary } from './styles.js';

const STATUS_COLOR = { 'confirmé': 'text-[#217A50]', 'différent': 'text-[#B83232]', introuvable: 'text-[#966000]' };

/** Prompt to copy into Claude, then its answer pasted here and saved on the university. */
export default function VerifyModal({ call, today, isAdmin, onClose, onSaved }) {
  const [prompt, setPrompt] = useState(() => verificationPrompt(call, today));
  const [answer, setAnswer] = useState('');
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  let check = null, problem = '';
  if (answer.trim()) { try { check = parseVerification(answer); } catch (err) { problem = err.message; } }
  const official = safeUniversityUrl(call.official);

  async function copy(open) {
    // Opened first: browsers only allow a new tab right after the click.
    if (open) window.open('https://claude.ai/new', '_blank', 'noopener');
    try { await navigator.clipboard.writeText(prompt); setCopied('Prompt copié. Collez-le dans Claude.'); }
    catch { box.current?.select(); setCopied('Copie refusée par le navigateur : le texte est sélectionné, faites Ctrl + C.'); }
  }
  async function save() {
    setBusy(true); setError('');
    try { const saved = await universitiesApi({ action: 'verify', id: call.universityId, answer }); onSaved(call.universityId, saved); }
    catch (err) { if (alive.current) { setError(err.message); setBusy(false); } }
  }

  return <Modal title={`Vérifier ${call.name}`} subtitle={[call.call, call.city].filter(Boolean).join(' · ')} size="lg" onClose={() => { if (!busy) onClose(); }}
    footer={isAdmin && <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={secondary} disabled={busy} onClick={onClose}>Fermer</button>
      <button type="button" className={primary} disabled={busy || !check || !call.universityId} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer la vérification'}</button>
    </div>}>
    <div className="space-y-5 text-sm">
      {call.result && call.result !== 'Non vérifié' && <section className="space-y-2 rounded-xl bg-canvas p-4">
        <p className="font-semibold text-text-strong">Vérification{call.verifiedAt ? ` du ${formatDay(call.verifiedAt)}` : ''} : {call.result}</p>
        {call.summary && <p className="whitespace-pre-wrap break-words text-text-muted">{call.summary}</p>}
      </section>}
      {official && <a className={secondary} href={official} target="_blank" rel="noreferrer">Ouvrir le portail officiel</a>}
      <section className="space-y-2">
        <label className="block font-semibold text-text-strong" htmlFor="verify-prompt">1. Le prompt pour Claude</label>
        <textarea id="verify-prompt" ref={box} rows={6} className={`${input} py-2 text-xs`} value={prompt} onChange={event => setPrompt(event.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={primary} onClick={() => copy(true)}>Copier et ouvrir Claude</button>
          <button type="button" className={secondary} onClick={() => copy(false)}>Copier</button>
          <span role="status" className="text-text-muted">{copied}</span>
        </div>
      </section>
      {isAdmin && <section className="space-y-3">
        <label className="block font-semibold text-text-strong" htmlFor="verify-answer">2. Collez ici la réponse</label>
        <textarea id="verify-answer" rows={3} className={`${input} py-2 text-xs`} placeholder={'{"fields": …}'} value={answer} disabled={busy} onChange={event => setAnswer(event.target.value)} />
        {problem && <p role="alert" className="text-[#B83232]">{problem}</p>}
        {check && <>
          <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full min-w-[480px] text-left">
            <thead className="bg-canvas text-xs"><tr>{['Champ', 'Notre tableau', 'Source officielle', 'Statut'].map(title => <th key={title} scope="col" className="px-3 py-2">{title}</th>)}</tr></thead>
            <tbody>{CHECKED_FIELDS.map(([key, label, value]) => {
              const item = check.fields.find(field => field.field === key);
              return <tr key={key} className="border-t border-border align-top"><th scope="row" className="px-3 py-2 font-medium">{label}</th><td className="break-words px-3 py-2">{value(call)}</td>
                <td className="break-words px-3 py-2">{item?.source ? <a className="text-navy underline" href={item.source} target="_blank" rel="noreferrer">{item.official || 'Voir la source'}</a> : item?.official || '—'}</td>
                <td className={`px-3 py-2 font-semibold ${STATUS_COLOR[item?.status] ?? 'text-text-muted'}`}>{item ? CHECK_STATUSES[item.status] : 'Sans réponse'}</td></tr>;
            })}</tbody></table></div>
          {check.summary && <p className="text-text-muted">{check.summary}</p>}
        </>}
      </section>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-[#B83232]">{error}</p>}
    </div>
  </Modal>;
}
