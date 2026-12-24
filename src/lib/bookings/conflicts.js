// The agenda holds one appointment at a time, whatever the mode: an online
// booking and an in-person one can never share a slot.

const MINUTE_MS = 60 * 1000;

// Length assumed when "Duration (min)" is empty, as it is on bookings created
// here. Matches the slot length of the public booking page.
export const DEFAULT_BOOKING_MINUTES = 15;

// Only Scheduled bookings with a fixed time occupy the agenda.
function interval(booking) {
  if (booking?.bookingStatus !== 'Scheduled' || booking.noTime || !booking.dateTime) return null;
  const start = Date.parse(booking.dateTime);
  if (Number.isNaN(start)) return null;
  return { start, end: start + (Number(booking.duration) || DEFAULT_BOOKING_MINUTES) * MINUTE_MS };
}

/** The booking already occupying the candidate's time, or null. */
export function findBookingConflict(bookings, candidate) {
  const wanted = interval(candidate);
  if (!wanted) return null;
  return bookings.find((other) => {
    if (candidate.id && other.id === candidate.id) return false;
    const taken = interval(other);
    return taken && wanted.start < taken.end && wanted.end > taken.start;
  }) || null;
}

/**
 * Same check for an edit. Bookings that already overlap must stay editable
 * (notes, link, cancellation…), so only an edit that takes a new time is checked.
 */
export function findUpdateConflict(bookings, recordId, changes) {
  const current = bookings.find((b) => b.id === recordId);
  const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
  const next = { ...current, ...defined, id: recordId };
  const before = interval(current);
  const after = interval(next);
  if (!after) return null;
  if (before && before.start === after.start && after.end <= before.end) return null;
  return findBookingConflict(bookings, next);
}

export function bookingConflictMessage(conflict) {
  const when = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
    .format(new Date(conflict.dateTime));
  const who = conflict.studentName || conflict.name;
  const details = [who, conflict.mode].filter(Boolean).join(', ');
  return `Ce créneau est déjà pris : ${when}${details ? ` (${details})` : ''}. Choisissez une autre heure.`;
}
