import { useEffect, useRef, useState } from 'react';
import {
  buildBookingEmail,
  bookingWhatsAppLink,
  bookingWhatsAppText,
} from '../../lib/bookings/emailTemplates.js';
import { formatBookingWhen, isInPerson } from '../../lib/bookings/mode.js';
import { MailIcon, WhatsAppIcon } from '../icons.jsx';

const inputClass =
  'w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-text-strong outline-none transition placeholder:text-text-muted focus:border-border-strong';

/**
 * Shown right after a booking is created: send the confirmation by email
 * (sent at once) and/or open WhatsApp with the message typed in.
 */
export default function BookingConfirmStep({ booking, channels = { email: true, whatsapp: true }, onDone }) {
  const [email, setEmail] = useState(booking.email || '');
  const [message, setMessage] = useState(() => bookingWhatsAppText(booking));
  const [emailState, setEmailState] = useState('idle'); // idle | sending | sent
  const [whatsappOpened, setWhatsappOpened] = useState(false);
  const [error, setError] = useState('');
  const whatsappLink = bookingWhatsAppLink(booking, message);
  // "Créer et envoyer" already asked for the email: send it once, right away.
  const autoSent = useRef(false);
  useEffect(() => {
    if (autoSent.current || !channels.email || !email.trim()) return;
    autoSent.current = true;
    sendEmail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendEmail = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Adresse email invalide.');
      return;
    }
    const draft = buildBookingEmail(booking, 'confirmation');
    setEmailState('sending');
    setError('');
    try {
      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toName: booking.studentName || booking.name || email.trim(),
          toEmail: email.trim(),
          subject: draft.subject,
          body: draft.html,
          fromKey: 'contact',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Échec de l’envoi');
      setEmailState('sent');
    } catch (err) {
      setError(err.message || 'Échec de l’envoi. Réessaie.');
      setEmailState('idle');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
        <p className="font-semibold">Booking créé ✓</p>
        <p>
          {booking.studentName || 'Étudiant'} · {isInPerson(booking) ? 'En présence' : 'Online'} ·{' '}
          {formatBookingWhen(booking)}
          {booking.motif ? ` · ${booking.motif}` : ''}
        </p>
      </div>

      <p className="text-sm font-medium text-text-strong">Envoyer la confirmation à l’étudiant</p>

      {channels.email && <section className="space-y-2 rounded-xl border border-border p-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-text-strong">
          <MailIcon size={16} /> Email
        </div>
        <div className="flex flex-wrap gap-2">
          <input data-write=""
            type="email"
            className={`${inputClass} min-w-[12rem] flex-1`}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@exemple.com"
            disabled={emailState !== 'idle'}
          />
          <button data-write=""
            type="button"
            onClick={sendEmail}
            disabled={emailState !== 'idle' || !email.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {emailState === 'sending' ? 'Envoi…' : emailState === 'sent' ? 'Email envoyé ✓' : 'Envoyer l’email'}
          </button>
        </div>
      </section>}

      {channels.whatsapp && <section className="space-y-2 rounded-xl border border-border p-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-text-strong">
          <WhatsAppIcon size={16} /> WhatsApp {booking.phone ? `· ${booking.phone}` : ''}
        </div>
        <textarea data-write=""
          rows={7}
          className={inputClass}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        {whatsappLink ? (
          <a
            href={whatsappLink}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setWhatsappOpened(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2 text-sm font-semibold text-white transition hover:opacity-90"
          >
            <WhatsAppIcon size={15} />
            {whatsappOpened ? 'WhatsApp ouvert ✓ (rouvrir)' : 'Envoyer sur WhatsApp'}
          </a>
        ) : (
          <p className="text-xs text-text-muted">Pas de numéro de téléphone valide sur ce booking.</p>
        )}
        <p className="text-xs text-text-muted">WhatsApp s’ouvre avec le message prêt : appuie sur Envoyer dans WhatsApp.</p>
      </section>}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onDone}
          disabled={emailState === 'sending'}
          className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-strong transition hover:border-border-strong disabled:opacity-50"
        >
          {emailState === 'sent' || whatsappOpened ? 'Terminer' : 'Passer'}
        </button>
      </div>
    </div>
  );
}
