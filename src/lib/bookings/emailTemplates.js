import { formatDateTime } from '../format.js';
import { JEEXPERT_OFFICE } from '../config.js';

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapEmail({ greeting, paragraphs, cta }) {
  const paras = paragraphs
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#1d1f25;">${p}</p>`
    )
    .join('');

  const button = cta?.href
    ? `<p style="margin:24px 0;">
        <a href="${escapeHtml(cta.href)}"
           style="display:inline-block;background:#185FA5;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:600;">
          ${escapeHtml(cta.label || 'Ouvrir')}
        </a>
      </p>
      <p style="margin:0 0 16px;font-size:13px;color:#5f5e5a;word-break:break-all;">
        ${escapeHtml(cta.href)}
      </p>`
    : '';

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;background:#f7f7f5;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e5e5e2;border-radius:12px;padding:28px;">
    <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#1d1f25;">
      ${escapeHtml(greeting)}
    </p>
    ${paras}
    ${button}
    <p style="margin:28px 0 0;font-size:15px;line-height:1.55;color:#1d1f25;">
      Cordialement,<br/>
      <strong>L’équipe Jeexpert</strong>
    </p>
  </div>
</body>
</html>`.trim();
}

function officeBlock() {
  const lines = [JEEXPERT_OFFICE.name, JEEXPERT_OFFICE.address, JEEXPERT_OFFICE.city]
    .filter(Boolean)
    .map(escapeHtml)
    .concat(JEEXPERT_OFFICE.phone ? [`📞 ${escapeHtml(JEEXPERT_OFFICE.phone)}`] : [])
    .join('<br/>');
  return `<span style="display:block;padding:12px 14px;border-radius:8px;background:#f1efe8;">📍 ${lines}</span>`;
}

function officeMapsCta() {
  if (!JEEXPERT_OFFICE.address) return null;
  const q = encodeURIComponent(`${JEEXPERT_OFFICE.address}, ${JEEXPERT_OFFICE.city}`);
  return { href: `https://www.google.com/maps/search/?api=1&query=${q}`, label: 'Voir l’itinéraire' };
}

function inPersonEmail(booking, kind, greeting, when) {
  const motif = booking.motif ? ` (motif : <strong>${escapeHtml(booking.motif)}</strong>)` : '';
  const timeHint = booking.noTime
    ? 'Vous pouvez passer à l’heure qui vous convient pendant nos horaires d’ouverture.'
    : null;
  if (kind === 'rappel') {
    return {
      subject: `Rappel — votre rendez-vous à l’agence Jeexpert le ${when}`,
      html: wrapEmail({
        greeting,
        paragraphs: [
          `Petit rappel : nous vous attendons à notre bureau de Tunis le <strong>${escapeHtml(when)}</strong>${motif}.`,
          timeHint,
          `Adresse :<br/>${officeBlock()}`,
          'Pensez à apporter les documents nécessaires. En cas d’empêchement, merci de nous prévenir au ' + escapeHtml(JEEXPERT_OFFICE.phone) + '.',
        ],
        cta: officeMapsCta(),
      }),
    };
  }
  return {
    subject: `Confirmation de votre rendez-vous à l’agence Jeexpert — ${when}`,
    html: wrapEmail({
      greeting,
      paragraphs: [
        `Nous vous confirmons votre rendez-vous en présence à notre bureau de Tunis le <strong>${escapeHtml(when)}</strong>${motif}.`,
        timeHint,
        `Adresse :<br/>${officeBlock()}`,
        'Pensez à apporter les documents nécessaires. En cas d’empêchement, merci de nous prévenir au ' + escapeHtml(JEEXPERT_OFFICE.phone) + '.',
      ],
      cta: officeMapsCta(),
    }),
  };
}

function studentFirstName(booking) {
  const name = (booking.studentName || '').trim();
  if (!name) return '';
  return name.split(/\s+/)[0];
}

/** Build subject + HTML for booking emails. kind: 'meeting-link' | 'rappel' */
export function buildBookingEmail(booking, kind) {
  const first = studentFirstName(booking);
  const greeting = first ? `Bonjour ${first},` : 'Bonjour,';
  const when = booking.noTime
    ? formatDateTime(booking.dateTime).replace(/\s+\d{1,2}:\d{2}$/, '').replace(/,$/, '')
    : formatDateTime(booking.dateTime);
  const type = booking.meetingType || 'consultation';
  const link = (booking.meetingLink || '').trim();

  if (booking.mode === 'En présence') return inPersonEmail(booking, kind, greeting, when);

  if (kind === 'confirmation') {
    return {
      subject: `Confirmation de votre ${type} Jeexpert — ${when}`,
      html: wrapEmail({
        greeting,
        paragraphs: [
          `Nous vous confirmons votre <strong>${escapeHtml(type)}</strong> en ligne avec Jeexpert le <strong>${escapeHtml(when)}</strong>.`,
          link
            ? 'Vous pourrez rejoindre la réunion via le lien ci-dessous :'
            : 'Nous vous enverrons le lien de la réunion avant le rendez-vous.',
        ],
        cta: link ? { href: link, label: 'Rejoindre le meeting' } : null,
      }),
    };
  }

  if (kind === 'meeting-link') {
    return {
      subject: `Lien de votre meeting Jeexpert — ${when}`,
      html: wrapEmail({
        greeting,
        paragraphs: [
          `Voici le lien pour rejoindre votre <strong>${escapeHtml(type)}</strong> prévue le <strong>${escapeHtml(when)}</strong>.`,
          link
            ? 'Cliquez sur le bouton ci-dessous pour ouvrir la réunion :'
            : '<span style="color:#a32d2d;">Aucun lien de meeting n’est encore renseigné pour ce booking.</span>',
        ],
        cta: link ? { href: link, label: 'Rejoindre le meeting' } : null,
      }),
    };
  }

  // rappel
  return {
    subject: `Rappel — votre consultation Jeexpert le ${when}`,
    html: wrapEmail({
      greeting,
      paragraphs: [
        `Petit rappel : votre <strong>${escapeHtml(type)}</strong> avec Jeexpert est prévue le <strong>${escapeHtml(when)}</strong>.`,
        link
          ? 'Vous pourrez rejoindre la réunion via le lien ci-dessous :'
          : 'Nous vous enverrons le lien de meeting avant le rendez-vous si ce n’est pas déjà fait.',
      ],
      cta: link ? { href: link, label: 'Rejoindre le meeting' } : null,
    }),
  };
}

const IN_PERSON_EMAIL_KINDS = [
  {
    id: 'confirmation',
    label: 'Send confirmation',
    description: 'Confirmer la date et l’adresse de l’agence',
  },
  {
    id: 'rappel',
    label: 'Send rappel',
    description: 'Rappel du rendez-vous à l’agence',
  },
];

/** Email choices for a booking: in-person bookings have no meeting link. */
export function bookingEmailKinds(booking) {
  return booking?.mode === 'En présence' ? IN_PERSON_EMAIL_KINDS : BOOKING_EMAIL_KINDS;
}

export const BOOKING_EMAIL_KINDS = [
  {
    id: 'confirmation',
    label: 'Send confirmation',
    description: 'Confirmer la date du meeting',
  },
  {
    id: 'meeting-link',
    label: 'Send meeting link',
    description: 'Envoyer le lien de la réunion',
  },
  {
    id: 'rappel',
    label: 'Send rappel',
    description: 'Envoyer un rappel du rendez-vous',
  },
];

/** Plain-text confirmation for WhatsApp (same content as the confirmation email). */
export function bookingWhatsAppText(booking) {
  const first = studentFirstName(booking);
  const when = booking.noTime
    ? formatDateTime(booking.dateTime).replace(/\s+\d{1,2}:\d{2}$/, '').replace(/,$/, '')
    : formatDateTime(booking.dateTime);
  const lines = [first ? `Bonjour ${first},` : 'Bonjour,', ''];
  if (booking.mode === 'En présence') {
    lines.push(`Nous vous confirmons votre rendez-vous à notre bureau de Tunis le ${when}${booking.motif ? ` (motif : ${booking.motif})` : ''}.`);
    if (booking.noTime) lines.push('Vous pouvez passer à l’heure qui vous convient pendant nos horaires d’ouverture.');
    lines.push('', `📍 ${[JEEXPERT_OFFICE.address, JEEXPERT_OFFICE.city].filter(Boolean).join(', ')}`);
    if (JEEXPERT_OFFICE.address) {
      lines.push(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${JEEXPERT_OFFICE.address}, ${JEEXPERT_OFFICE.city}`)}`);
    }
    lines.push('', 'Pensez à apporter les documents nécessaires. En cas d’empêchement, merci de nous prévenir.');
  } else {
    const link = (booking.meetingLink || '').trim();
    lines.push(`Nous vous confirmons votre ${booking.meetingType || 'consultation'} en ligne avec Jeexpert le ${when}.`);
    lines.push(link ? `Lien de la réunion : ${link}` : 'Nous vous enverrons le lien de la réunion avant le rendez-vous.');
  }
  lines.push('', 'L’équipe Jeexpert');
  return lines.join('\n');
}

/** wa.me link with the message typed in. Tunisian 8-digit numbers get +216. Null if the number is unusable. */
export function bookingWhatsAppLink(booking, text = bookingWhatsAppText(booking)) {
  let digits = String(booking.phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (digits.length === 8) digits = `216${digits}`;
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
