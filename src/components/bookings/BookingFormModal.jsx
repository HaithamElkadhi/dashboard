import { useState } from 'react';
import ProspectPicker from '../tasks/ProspectPicker.jsx';
import { fetchProspectContact } from '../../lib/airtable.js';
import {
  fromDatetimeLocalValue,
} from '../../lib/format.js';
import {
  BOOKING_MODE_IN_PERSON,
  BOOKING_MODE_ONLINE,
  BOOKING_MOTIFS,
} from '../../lib/config.js';
import { joinBookingDateTime } from '../../lib/bookings/mode.js';
import { useBookingAgents } from '../../hooks/useBookingAgents.js';
import AgentSelect from './AgentSelect.jsx';
import BookingConfirmStep from './BookingConfirmStep.jsx';

const inputClass =
  'w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-text-strong outline-none transition placeholder:text-text-muted focus:border-border-strong';

function Field({ label, required, children }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-medium text-text-strong">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      {children}
    </label>
  );
}

function emptyForm(statuses, meetingTypes) {
  return {
    studentName: '',
    email: '',
    phone: '',
    dateTime: '',
    meetingType: meetingTypes[0] || '',
    bookingStatus: statuses.includes('Scheduled')
      ? 'Scheduled'
      : statuses[0] || '',
    meetingLink: '',
    notes: '',
    prospect: null,
    date: '',
    time: '',
    motif: '',
  };
}

function ModeChoice({ onPick }) {
  const options = [
    {
      mode: BOOKING_MODE_ONLINE,
      title: 'Online',
      text: 'Meeting à distance avec un lien (Meet, Zoom…).',
    },
    {
      mode: BOOKING_MODE_IN_PERSON,
      title: 'En présence',
      text: 'Visite à l’agence : paiement, dépôt dossier, follow up…',
    },
  ];
  return (
    <div className="space-y-3">
      <p className="text-sm text-text-muted">
        Le booking est-il online ou en présence ?
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((o) => (
          <button data-write=""
            key={o.mode}
            type="button"
            onClick={() => onPick(o.mode)}
            className="rounded-xl border border-border p-4 text-left transition hover:border-brand hover:bg-canvas"
          >
            <span className="block text-sm font-semibold text-text-strong">
              {o.title}
            </span>
            <span className="mt-1 block text-xs text-text-muted">{o.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function BookingFormModal({
  people,
  statuses,
  meetingTypes,
  initial,
  onClose,
  onSubmit,
}) {
  const [mode, setMode] = useState(null);
  const [created, setCreated] = useState(null); // booking just saved → confirmation step
  const [confirmBy, setConfirmBy] = useState({ email: true, whatsapp: true });
  const inPerson = mode === BOOKING_MODE_IN_PERSON;
  const [form, setForm] = useState(() => ({ ...emptyForm(statuses, meetingTypes), ...initial }));
  // Opened from a person (CRM row): show them as already selected instead of the search; « Changer » brings the search back.
  const [picking, setPicking] = useState(() => !initial?.selected);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  // Until somebody is chosen: the agent of the CRM lead, else the person creating the booking.
  const team = useBookingAgents();
  const [agentId, setAgentId] = useState(null);
  const forWhom = { phone: form.phone, prospectRecordIds: form.prospect ? [form.prospect.recordId] : [] };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  // Pick a prospect → fill email/phone that are still empty.
  const fillContact = async (prospect) => {
    if (!prospect || prospect.source === 'Lead') return;
    try {
      const contact = await fetchProspectContact(prospect.recordId);
      setForm((f) => (f.prospect?.recordId !== prospect.recordId ? f : {
        ...f,
        email: f.email || contact.email,
        phone: f.phone || contact.phone,
      }));
    } catch {
      // Contact stays editable by hand if the lookup fails.
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.studentName.trim()) {
      setError('Le nom de l’étudiant est requis.');
      return;
    }
    if (inPerson ? !form.date : !form.dateTime) {
      setError(inPerson ? 'La date est requise.' : 'La date et l’heure sont requises.');
      return;
    }
    if (inPerson && !form.motif) {
      setError('Le motif est requis.');
      return;
    }
    const when = inPerson
      ? joinBookingDateTime(form.date, form.time)
      : { dateTime: fromDatetimeLocalValue(form.dateTime), noTime: false };
    setSaving(true);
    setError(null);
    try {
      // For a Commercial the server gives the booking to them.
      const assignedToId = team.me?.isCommercial ? undefined : agentId ?? await team.resolveDefault(forWhom).catch(() => {
        throw new Error('L’agent n’a pas pu être vérifié. Choisissez « Assigné à » puis réessayez.');
      });
      const saved = await onSubmit({
        name: form.studentName.trim(),
        studentName: form.studentName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        dateTime: when.dateTime,
        noTime: when.noTime,
        mode,
        motif: inPerson ? form.motif : null,
        meetingType: inPerson ? null : form.meetingType || null,
        bookingStatus: form.bookingStatus || null,
        meetingLink: inPerson ? '' : form.meetingLink.trim(),
        notes: form.notes,
        prospectRecordIds: forWhom.prospectRecordIds,
        assignedToId,
      });
      if (saved?.id && (confirmBy.email || confirmBy.whatsapp)) setCreated(saved);
      else onClose(saved);
    } catch (err) {
      setError(err.message || 'Échec de la création');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 p-4 sm:items-center">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Fermer"
        onClick={onClose}
      />
      <div className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-xl scroll-thin">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {mode && !created && (
              <button
                type="button"
                onClick={() => { setMode(null); setError(null); }}
                className="rounded-lg border border-border px-2 py-1 text-xs text-text-muted hover:border-border-strong"
              >
                ← Retour
              </button>
            )}
            <h2 className="text-base font-semibold text-text-strong">
              {created
                ? 'Envoyer la confirmation'
                : mode === null
                ? 'Créer un booking'
                : inPerson
                  ? 'Créer un booking · En présence'
                  : 'Créer un booking · Online'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-2.5 py-1 text-sm text-text-muted hover:border-border-strong"
          >
            Fermer
          </button>
        </div>

        {created ? (
          <BookingConfirmStep booking={created} channels={confirmBy} onDone={() => onClose(created)} />
        ) : mode === null ? (
          <ModeChoice onPick={setMode} />
        ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {!picking ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
              <div className="min-w-0">
                <span className="block text-xs font-medium uppercase tracking-wide text-emerald-800">Personne sélectionnée</span>
                <span className="block font-semibold text-text-strong">{form.studentName || initial.selected.name}</span>
                <span className="block text-sm text-text-muted">{[form.phone, form.prospect ? 'Lié à sa fiche Students' : initial.selected.note].filter(Boolean).join(' · ')}</span>
              </div>
              <button type="button" className="text-sm font-medium text-text-muted underline-offset-2 hover:underline" onClick={() => setPicking(true)}>Changer</button>
            </div>
          ) : (
          <Field label="Prospect lié">
            <ProspectPicker
              people={people}
              sources={['Prospect']}
              value={form.prospect ? [form.prospect] : []}
              onChange={(selected) => {
                const prospect = selected[selected.length - 1] || null;
                setForm((f) => ({
                  ...f,
                  prospect,
                  studentName:
                    f.studentName || prospect?.fullName || f.studentName,
                }));
                fillContact(prospect);
              }}
            />
          </Field>
          )}

          <Field label="Nom étudiant" required>
            <input data-write=""
              className={inputClass}
              value={form.studentName}
              onChange={set('studentName')}
              required
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email">
              <input data-write=""
                type="email"
                className={inputClass}
                value={form.email}
                onChange={set('email')}
              />
            </Field>
            <Field label="Téléphone">
              <input data-write=""
                type="tel"
                className={inputClass}
                value={form.phone}
                onChange={set('phone')}
              />
            </Field>
            {inPerson ? (
              <>
                <Field label="Date" required>
                  <input data-write=""
                    type="date"
                    className={inputClass}
                    value={form.date}
                    onChange={set('date')}
                    required
                  />
                </Field>
                <Field label="Heure (facultatif)">
                  <input data-write=""
                    type="time"
                    className={inputClass}
                    value={form.time}
                    onChange={set('time')}
                  />
                </Field>
                <Field label="Motif" required>
                  <select data-write=""
                    className={inputClass}
                    value={form.motif}
                    onChange={set('motif')}
                    required
                  >
                    <option value="">— Choisir —</option>
                    {BOOKING_MOTIFS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            ) : (
            <>
            <Field label="Date & heure" required>
              <input data-write=""
                type="datetime-local"
                className={inputClass}
                value={form.dateTime}
                onChange={set('dateTime')}
                required
              />
            </Field>
            <Field label="Type de meeting">
              <select data-write=""
                className={inputClass}
                value={form.meetingType}
                onChange={set('meetingType')}
              >
                <option value="">—</option>
                {meetingTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
            </>
            )}
            <Field label="Statut">
              <select data-write=""
                className={inputClass}
                value={form.bookingStatus}
                onChange={set('bookingStatus')}
              >
                <option value="">—</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            {!team.me?.isCommercial && (
              <Field label="Assigné à">
                {team.status === 'loading' && agentId === null ? <span className={`${inputClass} block text-text-muted`}>Chargement…</span>
                  : <AgentSelect className={inputClass} users={team.users} me={team.me} lead={team.leadAgentOf(forWhom)}
                    value={agentId ?? (team.status === 'ready' ? team.defaultFor(forWhom) : '')} onChange={setAgentId} />}
              </Field>
            )}
          </div>

          {!inPerson && (
            <Field label="Lien meeting">
              <input data-write=""
                type="url"
                className={inputClass}
                value={form.meetingLink}
                onChange={set('meetingLink')}
                placeholder="https://…"
              />
            </Field>
          )}

          <Field label="Notes">
            <textarea data-write=""
              rows={3}
              className={inputClass}
              value={form.notes}
              onChange={set('notes')}
            />
          </Field>

          <fieldset className="rounded-xl border border-border bg-canvas/60 p-3">
            <legend className="px-1 text-sm font-medium text-text-strong">Envoyer la confirmation à l’étudiant</legend>
            <div className="flex flex-wrap gap-4 text-sm text-text-strong">
              <label className="flex items-center gap-2">
                <input data-write="" type="checkbox" checked={confirmBy.email}
                  onChange={(e) => setConfirmBy((c) => ({ ...c, email: e.target.checked }))} />
                Email {form.email.trim() ? <span className="text-text-muted">({form.email.trim()})</span> : <span className="text-text-muted">(à saisir)</span>}
              </label>
              <label className="flex items-center gap-2">
                <input data-write="" type="checkbox" checked={confirmBy.whatsapp}
                  onChange={(e) => setConfirmBy((c) => ({ ...c, whatsapp: e.target.checked }))} />
                WhatsApp {form.phone.trim() ? <span className="text-text-muted">({form.phone.trim()})</span> : <span className="text-text-muted">(à saisir)</span>}
              </label>
            </div>
            <p className="mt-1.5 text-xs text-text-muted">
              L’email part dès la création ; WhatsApp s’ouvre ensuite avec le message prêt.
            </p>
          </fieldset>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-muted transition hover:border-border-strong hover:text-text-strong disabled:opacity-50"
            >
              Annuler
            </button>
            <button data-write=""
              type="submit"
              disabled={saving}
              className="rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {saving
                ? 'Création…'
                : confirmBy.email || confirmBy.whatsapp
                  ? 'Créer et envoyer la confirmation'
                  : 'Créer le booking'}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
