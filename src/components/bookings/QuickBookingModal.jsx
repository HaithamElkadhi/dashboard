import { useEffect, useState } from 'react';
import BookingFormModal from './BookingFormModal.jsx';
import {
  createBooking,
  fetchBookingSelectChoices,
  fetchPeopleForPicker,
} from '../../lib/airtable.js';
import { BOOKING_STATUSES, MEETING_TYPES } from '../../lib/config.js';

/**
 * Shortcut to the Bookings "Créer un booking" flow from another page.
 * Same form and same save as the Bookings page; loads the picker data itself.
 */
export default function QuickBookingModal({ initial, onClose, onCreated }) {
  const [people, setPeople] = useState([]);
  const [choices, setChoices] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchPeopleForPicker().catch(() => []),
      fetchBookingSelectChoices().catch(() => ({})),
    ]).then(([nextPeople, nextChoices]) => {
      if (!active) return;
      setPeople(nextPeople);
      setChoices({
        statuses: nextChoices.statuses?.length ? nextChoices.statuses : BOOKING_STATUSES,
        meetingTypes: nextChoices.meetingTypes?.length ? nextChoices.meetingTypes : MEETING_TYPES,
      });
    });
    return () => { active = false; };
  }, []);

  if (!choices) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4">
        <p role="status" className="rounded-xl border border-border bg-surface px-5 py-4 text-sm text-text-muted shadow-xl">
          Chargement du formulaire de booking…
        </p>
      </div>
    );
  }

  return (
    <BookingFormModal
      people={people}
      statuses={choices.statuses}
      meetingTypes={choices.meetingTypes}
      initial={initial}
      onClose={onClose}
      onSubmit={async (payload) => {
        const created = await createBooking(payload);
        onCreated?.(created);
        return created;
      }}
    />
  );
}
