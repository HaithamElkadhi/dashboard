import { useState } from 'react';
import Modal from '../../Modal.jsx';
import { bookingWhatsAppLink } from '../../../lib/bookings/emailTemplates.js';
import { STUDENT_FORM_SUBJECT, studentFormLink, studentFormMessage } from '../../../lib/orientationItaly/studentLink.js';

/** Sends the student their personal form, by email or WhatsApp. Their answers fill this same file. */
export default function SendFormModal({ data, onSent, onClose }) {
  const link = studentFormLink(data.prospectRecordId);
  const [to, setTo] = useState(data.email || '');
  const [phone, setPhone] = useState(data.phone || '');
  const [subject, setSubject] = useState(STUDENT_FORM_SUBJECT);
  const [message, setMessage] = useState(() => studentFormMessage(data.studentName, link));
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const hasLink = message.includes(link);
  const whatsapp = hasLink && bookingWhatsAppLink({ phone }, message);

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); }
    catch { setError('Le lien n’a pas pu être copié. Sélectionne-le à la main.'); }
  };
  const send = async (e) => {
    e.preventDefault();
    if (sending) return;
    if (!hasLink) { setError('Le lien du formulaire n’est plus dans le message.'); return; }
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to.trim())) { setError('Saisis une adresse e-mail valide.'); return; }
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toName: data.studentName.trim(), toEmail: to.trim(), fromKey: 'contact', subject: subject.trim(), body: message, plainText: true }),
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
    <Modal title="Envoyer le formulaire à l’étudiant" subtitle="Ses réponses rempliront directement ce dossier." onClose={() => { if (!sending) onClose(); }} size="lg">
      <form className="oi stackF" onSubmit={send} noValidate>
        <div className="f"><label htmlFor="oiFl">Lien personnel</label><div className="line" style={{ flexWrap: 'nowrap' }}>
          <input id="oiFl" type="text" readOnly value={link} onFocus={(e) => e.target.select()} />
          <button className="btn" type="button" onClick={copy}>{copied ? 'Copié' : 'Copier'}</button></div></div>
        <div className="two">
          <div className="f"><label htmlFor="oiFe">Email</label><input id="oiFe" type="email" placeholder="nom@exemple.com" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <div className="f"><label htmlFor="oiFp">WhatsApp</label><input id="oiFp" type="tel" placeholder="+216 …" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        </div>
        <div className="f"><label htmlFor="oiFs">Objet du mail</label><input id="oiFs" type="text" maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div className="f"><label htmlFor="oiFm">Message</label><textarea id="oiFm" rows={7} value={message} onChange={(e) => setMessage(e.target.value)} /></div>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="line">
          <button className="btn p" type="submit" data-write="" disabled={sending || !to.trim()}>{sending ? 'Envoi…' : 'Envoyer par mail'}</button>
          {whatsapp ? <a className="btn" href={whatsapp} target="_blank" rel="noopener noreferrer">Ouvrir WhatsApp</a> : <button className="btn" type="button" disabled>Ouvrir WhatsApp</button>}
          {!whatsapp && <span className="small muted">{hasLink ? 'Numéro WhatsApp manquant ou invalide' : 'Le lien n’est plus dans le message'}</span>}
        </div>
      </form>
    </Modal>
  );
}
