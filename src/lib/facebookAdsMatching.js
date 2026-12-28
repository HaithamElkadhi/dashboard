// Match Facebook Ads leads with Students and Bookings by phone or by name.

/** Last 8 digits: Tunisian numbers are 8 digits, with or without +216 / 00216. */
export function phoneMatchKey(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-8) : '';
}

/** Lower case, no accents, words sorted: "Ben Ali Sami" === "sami ben ali". */
export function nameMatchKey(...parts) {
  const words = parts.join(' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, ' ')
    .trim().split(/\s+/).filter(Boolean);
  // A single word is too common to identify someone.
  return words.length >= 2 ? [...words].sort().join(' ') : '';
}

const leadKeys = lead => ({
  phone: phoneMatchKey(lead.phone),
  name: nameMatchKey(lead.firstName || '', lead.lastName || ''),
});

/** Index students: { phones: Map<key, student>, names: Map<key, student> }. */
export function indexStudents(students) {
  const phones = new Map();
  const names = new Map();
  for (const student of students) {
    for (const phone of [student.phone, student.whatsapp]) {
      const key = phoneMatchKey(phone);
      if (key && !phones.has(key)) phones.set(key, student);
    }
    for (const key of [nameMatchKey(student.fullName || ''), nameMatchKey(student.firstName || '', student.lastName || '')]) {
      if (key && !names.has(key)) names.set(key, student);
    }
  }
  return { phones, names };
}

/** The Students record that is this lead, or null. `by` says how it matched. */
export function findExistingStudent(lead, index) {
  const { phone, name } = leadKeys(lead);
  if (phone && index.phones.has(phone)) return { student: index.phones.get(phone), by: 'phone' };
  if (name && index.names.has(name)) return { student: index.names.get(name), by: 'name' };
  return null;
}

/**
 * Bookings of this lead, newest first: same phone, same name, or linked to the
 * Students record the lead was converted into / matches.
 */
export function bookingsForLead(lead, bookings, studentIds = []) {
  const { phone, name } = leadKeys(lead);
  const ids = new Set(studentIds.filter(Boolean));
  return bookings
    .filter(booking => (phone && phoneMatchKey(booking.phone) === phone) ||
      (name && nameMatchKey(booking.studentName || booking.name || '') === name) ||
      (booking.prospectRecordIds || []).some(id => ids.has(id)))
    .sort((a, b) => String(b.dateTime || '').localeCompare(String(a.dateTime || '')));
}

/** The booking that counts for a lead: the latest one, cancelled ones last. `bookings` is newest first. */
export const mainBooking = bookings => bookings.find(item => item.bookingStatus !== 'Cancelled') || bookings[0];

/** Where a booking stands: 'upcoming', 'past' (date gone, result not noted yet), 'done', 'absent' or 'cancelled'. */
export function bookingStage(booking, nowMs) {
  const noted = { Completed: 'done', 'No-show': 'absent', Cancelled: 'cancelled' }[booking.bookingStatus];
  if (noted) return noted;
  const date = new Date(booking.dateTime || NaN);
  // Without a fixed time, the booking lasts until the end of its day.
  if (booking.noTime) date.setHours(23, 59, 59, 999);
  return date.getTime() < nowMs ? 'past' : 'upcoming';
}
