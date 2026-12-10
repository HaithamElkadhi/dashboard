import { BOOKING_MODE_IN_PERSON } from '../config.js';

const pad = (n) => String(n).padStart(2, '0');

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });
const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function isInPerson(booking) {
  return booking?.mode === BOOKING_MODE_IN_PERSON;
}

/** ISO → { date: 'YYYY-MM-DD', time: 'HH:mm' | '' } in local time. */
export function splitBookingDateTime(iso, noTime = false) {
  if (!iso) return { date: '', time: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '', time: '' };
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return { date, time: noTime ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** Date + optional time → { dateTime: ISO | null, noTime }. A missing time is stored at local midnight. */
export function joinBookingDateTime(date, time) {
  if (!date) return { dateTime: null, noTime: false };
  const d = new Date(`${date}T${time || '00:00'}`);
  if (Number.isNaN(d.getTime())) return { dateTime: null, noTime: false };
  return { dateTime: d.toISOString(), noTime: !time };
}

/** Display date & time, or the date alone when the booking has no fixed time. */
export function formatBookingWhen(booking) {
  if (!booking?.dateTime) return '—';
  const d = new Date(booking.dateTime);
  if (Number.isNaN(d.getTime())) return booking.dateTime;
  return booking.noTime
    ? `${dateFmt.format(d)} · heure libre`
    : dateTimeFmt.format(d);
}
