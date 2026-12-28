import { useRef, useState } from 'react';
import Modal from '../../Modal.jsx';
import SendProposalModal from './SendProposalModal.jsx';
import { buildConversationPrompt } from '../../../lib/orientationItaly/orientationEngine.js';
import { NEED_LABELS, NEED_SCORE } from '../../../lib/orientationItaly/orientationSteps.js';
import { deleteOrientationReport, markOrientationPromptDate, uploadOrientationReport } from '../../../lib/airtable.js';

const MAX_MB = 5; // Airtable's limit for one upload
const sizeLabel = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1e3))} Ko`);

/** Last step: copy the prompt, add Claude's PDF, then send or download it. */
export default function ReportStep({ data, profile, missing, noScore, copied, onCopied, onGo, onEdit, onReports, beforeUpload, notify }) {
  const [promptOpen, setPromptOpen] = useState(false);
  const [busy, setBusy] = useState(''); // 'upload' or the id of the PDF being deleted
  const [over, setOver] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [sendOpen, setSendOpen] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const fileRef = useRef(null);
  const pickRef = useRef(null);
  const reports = [...(data.orientationReports || [])].reverse(); // newest first
  const latest = reports[0];
  const blocked = missing.length > 0;
  const prompt = blocked ? '' : buildConversationPrompt(profile);

  const markPrompt = () => {
    if (data.prospectRecordId) {
      markOrientationPromptDate(data.prospectRecordId).catch((err) => console.warn('Could not save the prompt date:', err));
    }
  };
  const copy = async () => {
    markPrompt();
    try {
      await navigator.clipboard.writeText(prompt);
      setPromptOpen(false);
      onCopied();
      notify('Prompt copié. Colle-le dans Claude.');
    } catch {
      setPromptOpen(true); // no clipboard access: show the text, to copy by hand
      notify('Copie refusée : sélectionne le texte, puis Ctrl+C.');
    }
  };

  const add = async (files) => {
    // Read-only accounts have this button disabled; dropping a file must not get around it.
    if (!files.length || busy || pickRef.current?.disabled) return;
    setBusy('upload');
    const errors = [];
    try {
      const id = await beforeUpload();
      if (!id) errors.push('Enregistre d’abord l’étudiant : nom et email.');
      for (const file of id ? files : []) {
        if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) errors.push(`${file.name} n’est pas un PDF.`);
        else if (file.size > MAX_MB * 1024 * 1024) errors.push(`${file.name} dépasse ${MAX_MB} Mo.`);
        else {
          try {
            onReports(id, await uploadOrientationReport(id, file));
            setSentTo('');
          } catch {
            errors.push(`${file.name} n’a pas été ajouté. Réessaie.`);
          }
        }
      }
    } finally {
      setBusy('');
      setPdfError(errors.join(' '));
      if (!errors.length) notify('PDF ajouté');
    }
  };
  const remove = async (x) => {
    if (!window.confirm(`Supprimer « ${x.filename} » d’Airtable ? Tu ne pourras pas l’annuler.`)) return;
    setBusy(x.id);
    setPdfError('');
    try {
      onReports(data.prospectRecordId, await deleteOrientationReport(data.prospectRecordId, x.id));
      setSentTo('');
    } catch (err) {
      setPdfError(`Le PDF n’a pas été supprimé. ${err.message || ''}`);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <section className="card">
        <div className="line"><h2>1. Copier le prompt</h2><span className={`badge push ${blocked ? 'warn' : 'ok'}`}>{blocked ? 'Bloqué' : copied ? 'Copié' : 'Prêt'}</span></div>
        <div className="gap" role="group" aria-labelledby="oiLang">
          <span className="lab" id="oiLang">Langue du rapport</span>
          <div className="chips">
            {[['English', 'Anglais'], ['French', 'Français']].map(([v, l]) => (
              <button key={v} type="button" className="chip" data-write="" aria-pressed={data.orientation.reportLanguage === v} onClick={() => onEdit((p) => ({ ...p, orientation: { ...p.orientation, reportLanguage: v } }))}>{l}</button>
            ))}
          </div>
        </div>
        {blocked && (
          <div className="lock" id="oiLock">
            <strong>Il manque {missing.length} champ{missing.length > 1 ? 's' : ''} ★ pour débloquer le prompt.</strong>
            <div className="chips">{missing.map((m) => <button key={m} type="button" className="chip" onClick={() => onGo(m)}>{NEED_LABELS[m]}</button>)}</div>
          </div>
        )}
        {!blocked && noScore && <p className="help">Sans moyenne, le rapport sera moins précis. <button type="button" className="link" onClick={() => onGo(NEED_SCORE)}>Ajouter une moyenne</button></p>}
        <div className="line gap">
          <button type="button" className="btn p" disabled={blocked} aria-describedby={blocked ? 'oiLock' : undefined} onClick={copy}>Copier le prompt</button>
          <button type="button" className="btn" disabled={blocked} onClick={() => { setPromptOpen(true); markPrompt(); }}>Voir</button>
        </div>
        <p className="help">Colle-le ensuite dans Claude : il renvoie le rapport en PDF.</p>
      </section>

      <section className="card">
        <div className="line"><h2>2. Ajouter le PDF de Claude</h2>{latest && <span className="badge ok push">{reports.length} PDF ajouté{reports.length > 1 ? 's' : ''}</span>}</div>
        <div
          className={`drop ${over ? 'on' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add([...e.dataTransfer.files]); }}
        >
          <p>Glisse le PDF ici, ou</p>
          <button ref={pickRef} type="button" className={`btn ${blocked || latest ? '' : 'p'}`} data-write="" disabled={Boolean(busy)} onClick={() => fileRef.current?.click()}>{busy === 'upload' ? 'Ajout…' : 'Choisir le PDF'}</button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; add(files); }} />
          <p className="help">PDF uniquement, {MAX_MB} Mo maximum</p>
          <p className="err" role="alert">{pdfError}</p>
        </div>
        {latest && (
          <ul className="list">{reports.map((x, i) => (
            <li key={x.id || x.url}>
              <span className="n"><a href={x.url} target="_blank" rel="noreferrer">{x.filename || 'Rapport.pdf'}</a><span className="small muted">{[x.size && sizeLabel(x.size), i === 0 && 'version à donner'].filter(Boolean).join(' · ')}</span></span>
              <button type="button" className="link" data-write="" disabled={Boolean(busy)} aria-label={`Supprimer ${x.filename}`} onClick={() => remove(x)}>{busy === x.id ? 'Suppression…' : 'Supprimer'}</button>
            </li>
          ))}</ul>
        )}
      </section>

      <section className="card">
        <h2>3. Donner la Proposal</h2>
        <p className="muted">{latest ? `Dernier PDF : ${latest.filename}${sentTo ? ` · envoyé à ${sentTo}` : ''}` : 'Ajoute d’abord le PDF de Claude.'}</p>
        <div className="line gap">
          <button type="button" className={`btn ${latest ? 'p' : ''}`} data-write="" disabled={!latest} onClick={() => setSendOpen(true)}>Envoyer</button>
          {latest ? <a className="btn" href={latest.url} target="_blank" rel="noreferrer" download={latest.filename}>Télécharger</a> : <button type="button" className="btn" disabled>Télécharger</button>}
        </div>
      </section>

      {promptOpen && (
        <Modal title="Prompt" onClose={() => setPromptOpen(false)} size="xl" footer={<div className="oi"><button type="button" className="btn p" onClick={copy}>Copier le prompt</button></div>}>
          <div className="oi"><textarea className="pText" aria-label="Prompt" readOnly rows={18} value={prompt} onFocus={(e) => e.target.select()} /></div>
        </Modal>
      )}
      {sendOpen && latest && (
        <SendProposalModal
          data={data}
          report={latest}
          onClose={() => setSendOpen(false)}
          onSent={(to, warning) => { setSendOpen(false); setSentTo(to); if (warning) window.alert(warning); else notify(`Proposal envoyée à ${to}`); }}
        />
      )}
    </>
  );
}
