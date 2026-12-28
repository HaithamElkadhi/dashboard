import { useState } from 'react';
import Modal from '../../Modal.jsx';

const CC = 'contact@jeexpert-study.com';

/** Sends the PDF made with Claude, read from Airtable by the server, with a short plain message. */
export default function SendProposalModal({ data, report, onSent, onClose }) {
  const firstName = data.studentName.trim().split(/\s+/)[0];
  const [to, setTo] = useState(data.email);
  const [subject, setSubject] = useState('Votre Proposal JEEXPERT');
  const [message, setMessage] = useState(`Bonjour ${firstName},

Vous trouverez en pièce jointe votre Proposal pour vos études en Italie. Lisez-la tranquillement : nous sommes là pour en parler et répondre à vos questions.

Jeexpert Team - +393520880880`);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const send = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(to.trim())) {
      setError('Saisis une adresse e-mail valide.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toName: data.studentName.trim(), toEmail: to.trim(), cc: CC, subject: subject.trim(), body: message,
          orientationReport: { studentId: data.prospectRecordId, attachmentId: report.id },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'L’envoi a échoué. Réessaie.');
      onSent(to.trim(), json.warning);
    } catch (err) {
      setError(err.message || 'L’envoi a échoué. Réessaie.');
      setSending(false);
    }
  };

  return (
    <Modal title="Envoyer la Proposal" onClose={onClose} size="lg">
      <form className="oi stackF" onSubmit={send} noValidate>
        <div className="f"><label htmlFor="oiTo">À</label><input id="oiTo" type="email" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="f"><label htmlFor="oiSu">Objet</label><input id="oiSu" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div className="f"><label htmlFor="oiMe">Message</label><textarea id="oiMe" rows={8} value={message} onChange={(e) => setMessage(e.target.value)} /></div>
        <p className="small muted">Pièce jointe : {report.filename} · Copie à {CC}</p>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="line">
          <button className="btn p" type="submit" data-write="" disabled={sending}>{sending ? 'Envoi…' : 'Envoyer'}</button>
          <button className="btn" type="button" onClick={onClose}>Annuler</button>
        </div>
      </form>
    </Modal>
  );
}
