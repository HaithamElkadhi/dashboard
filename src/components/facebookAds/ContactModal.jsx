import { useEffect, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass, actionClasses } from '../prospection/controls.jsx';
import { CONTACT_OUTCOMES, qualification, RECALL_REASONS, RECALL_NOTE_MAX, DIPLOMAS, STUDY_FIELDS, contactError, profileFromInput, leadDisplayName, whatsappMissedCallLink } from '../../lib/facebookAds.js';
import { WhatsAppIcon, CalendarIcon } from '../icons.jsx';
import { CheckGroup, StatusPicker } from './ProfileFields.jsx';

const choiceClass = selected => `flex min-h-14 w-full items-center justify-center rounded-xl border px-4 py-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${selected ? 'border-brand bg-brand text-white' : 'border-border bg-surface text-text-strong hover:bg-canvas'}`;
const QUESTIONS = { Joignable: 'Disponible pour parler ?', Injoignable: 'Le téléphone sonne ?' };
const tomorrow = () => { const date = new Date(); date.setDate(date.getDate() + 1); return date.toLocaleDateString('sv-SE'); };

let usersCache = null;
async function loadUsers() {
  if (!usersCache) {
    usersCache = fetch('/api/facebook-ads?users').then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de charger les utilisateurs.');
      return result.users;
    }).catch(error => { usersCache = null; throw error; });
  }
  return usersCache;
}

export default function ContactModal({ lead, currentUser, defaultAssigneeId, channel, canConvert, onClose, onSaved }) {
  const busy = useRef(false);
  return <Modal title={channel ? `Résultat de l’appel · ${channel}` : 'Contacter'} subtitle={`${leadDisplayName(lead) || 'Lead'} · ${lead.phone}`} onClose={() => { if (!busy.current) onClose(); }}>
    <ContactForm lead={lead} currentUser={currentUser} defaultAssigneeId={defaultAssigneeId} channel={channel} canConvert={canConvert} onCancel={onClose} onSaved={onSaved} onBusy={value => { busy.current = value; }} />
  </Modal>;
}

/** The call result form (reachable, detail, profile or recall), without its dialog: used inline by Smart Prospection. */
// « Fixer un rappel » saves the call as Joignable – Rappeler with a recall task; `startWithRecall` opens the form on it.
// `canConvert(lead)`: when it allows, an interested and qualified contact gets « Enregistrer et convertir » (onSaved(result, { convert: true })).
export function ContactForm({ lead, currentUser, defaultAssigneeId, channel, startWithRecall = false, canConvert, onCancel, onSaved, onBusy }) {
  const [reachable, setReachable] = useState(startWithRecall ? 'Joignable' : null);
  const [detail, setDetail] = useState(startWithRecall ? 'Rappeler' : null);
  const [recallDate, setRecallDate] = useState(tomorrow);
  const [recallTime, setRecallTime] = useState('10:00');
  const [assignee, setAssignee] = useState('');
  const [recallReason, setRecallReason] = useState(''), [recallNote, setRecallNote] = useState('');
  const [users, setUsers] = useState([]);
  const [busy, setBusyState] = useState(false), [error, setError] = useState('');
  const setBusy = value => { setBusyState(value); onBusy?.(value); };
  const recall = detail === 'Rappeler';
  const talk = detail === 'Disponible pour parler';
  const [profile, setProfile] = useState(() => ({ lastName: lead.lastName, firstName: lead.firstName, age: lead.age ?? '', city: lead.city,
    diplomas: lead.diplomas || [], studyFields: lead.studyFields || [], note: '', status: '' }));
  const setField = key => event => setProfile(previous => ({ ...previous, [key]: event.target.value }));

  useEffect(() => {
    if (!recall || users.length) return;
    let active = true;
    loadUsers().then(list => {
      if (!active) return;
      setUsers(list);
      // Default: the person who registered the number, else whoever is contacting.
      const registrant = list.find(user => user.id === lead.registeredById) || list.find(user => user.displayName === lead.registeredBy);
      // Smart Prospection: the caller in a session, else the lead's campaign agent.
      const preferred = list.find(user => user.id === defaultAssigneeId) || list.find(user => user.id === lead.assignedToId);
      setAssignee(previous => previous || preferred?.id || registrant?.id || currentUser?.id || '');
    }).catch(err => active && setError(err.message));
    return () => { active = false; };
  }, [recall, users.length, lead, currentUser, defaultAssigneeId]);

  const chooseReachable = value => { setReachable(value); setDetail(value === 'Joignable' ? 'Disponible pour parler' : null); setError(''); };
  const chooseRecall = () => { setReachable('Joignable'); setDetail('Rappeler'); setError(''); };

  async function save(convert = false) {
    if (busy) return;
    const outcome = { reachable, detail, recallDate, recallTime, assignee, ...(recall ? { recallReason, recallNote: recallNote.trim() } : {}) };
    const invalid = contactError(outcome);
    if (invalid) { setError(invalid); return; }
    if (talk) { const [, profileError] = profileFromInput(profile); if (profileError) { setError(profileError); return; } }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/facebook-ads', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'contact', id: lead.id, ...outcome, ...(channel ? { channel } : {}), ...(talk ? { profile } : {}) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible d’enregistrer le contact.');
      onSaved(result, { convert });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const blocked = !detail || (recall && (!assignee || !recallReason)) || (talk && !profile.status);
  const age = /^\d+$/.test(String(profile.age ?? '').trim()) ? Number(profile.age) : null;
  const convertReady = talk && profile.status === 'Intéressé' && qualification({ age, diplomas: profile.diplomas }) === 'qualified' && Boolean(canConvert?.(lead));
  const hint = !reachable ? 'Indiquez si le contact est joignable, ou fixez un rappel.' : !detail ? 'Répondez à la deuxième question.'
    : recall && !recallReason ? 'Choisissez le motif du rappel.' : recall && !assignee ? 'Choisissez qui rappellera.' : talk && !profile.status ? 'Choisissez un statut.' : '';
  return <div className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-text-strong">Le contact est-il joignable ?</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {Object.keys(CONTACT_OUTCOMES).map(value => <button key={value} type="button" aria-pressed={reachable === value && !recall} className={choiceClass(reachable === value && !recall)} onClick={() => chooseReachable(value)}>{value}</button>)}
          <button type="button" aria-pressed={recall} className={`${choiceClass(recall)} inline-flex items-center justify-center gap-2`} onClick={chooseRecall}><CalendarIcon size={16} />Fixer un rappel</button>
        </div>
      </fieldset>
      {reachable === 'Injoignable' && <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-text-strong">{QUESTIONS[reachable]}</legend>
        <div className="grid grid-cols-2 gap-3">
          {CONTACT_OUTCOMES[reachable].filter(value => value !== 'Rappeler').map(value => <button key={value} type="button" aria-pressed={detail === value} className={choiceClass(detail === value)} onClick={() => { setDetail(value); setError(''); }}>{value}</button>)}
        </div>
      </fieldset>}
      {talk && <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nom"><input className={inputClass} value={profile.lastName} onChange={setField('lastName')} /></Field>
          <Field label="Prénom"><input className={inputClass} value={profile.firstName} onChange={setField('firstName')} /></Field>
          <Field label="Âge"><input className={inputClass} type="number" inputMode="numeric" min="10" max="99" value={profile.age} onChange={setField('age')} /></Field>
          <Field label="Ville"><input className={inputClass} value={profile.city} onChange={setField('city')} /></Field>
        </div>
        <CheckGroup legend="Diplômes" options={DIPLOMAS} value={profile.diplomas} onChange={diplomas => setProfile(previous => ({ ...previous, diplomas }))} />
        <CheckGroup legend="Domaine d’étude" options={STUDY_FIELDS} value={profile.studyFields} onChange={studyFields => setProfile(previous => ({ ...previous, studyFields }))} />
        <Field label="Note"><textarea className={`${inputClass} min-h-24`} value={profile.note} onChange={setField('note')} placeholder="Ce qu’il recherche, ses questions…" /></Field>
        <StatusPicker required value={profile.status} onChange={status => setProfile(previous => ({ ...previous, status }))} />
      </div>}
      {reachable === 'Injoignable' && detail && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/60 p-3">
        <p className="text-sm text-red-800"><strong>Non joignable</strong> : laissez-lui un message WhatsApp pour qu’il vous rappelle.</p>
        <a href={whatsappMissedCallLink(lead)} target="_blank" rel="noopener noreferrer" className={`${actionClasses.whatsapp} gap-2`} title={new URL(whatsappMissedCallLink(lead)).searchParams.get('text')}><WhatsAppIcon size={18} />Envoyer sur WhatsApp</a>
      </div>}
      {recall && <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p className="text-sm text-amber-900"><strong>Joignable, pas disponible pour parler.</strong> Une tâche sera ajoutée dans la liste <strong>Rappel</strong> du To do, et le client reviendra dans la file à cette heure.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Rappeler le"><input type="date" className={inputClass} value={recallDate} onChange={event => setRecallDate(event.target.value)} /></Field>
          <Field label="À"><input type="time" step="300" className={inputClass} value={recallTime} onChange={event => setRecallTime(event.target.value)} /></Field>
          <Field label="Assigné à"><select className={inputClass} value={assignee} disabled={!users.length} onChange={event => setAssignee(event.target.value)}>
            {!users.length && <option value="">Chargement…</option>}
            {users.map(user => <option key={user.id} value={user.id}>{user.displayName}</option>)}
          </select></Field>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-text-strong">Motif du rappel *</legend>
          <div className="flex flex-wrap gap-2">
            {RECALL_REASONS.map(reason => <button key={reason.value} type="button" aria-pressed={recallReason === reason.value} onClick={() => { setRecallReason(reason.value); setError(''); }}
              className={`min-h-10 rounded-full border px-3 text-sm font-medium ${recallReason === reason.value ? 'border-amber-700 bg-amber-700 text-white' : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'}`}>{reason.value}</button>)}
          </div>
        </fieldset>
        <Field label="Description (facultatif)"><textarea className={`${inputClass} min-h-20`} maxLength={RECALL_NOTE_MAX} value={recallNote} onChange={event => setRecallNote(event.target.value)}
          placeholder="Ex. : rappeler après 18h, veut le prix du Master à Milan…" /></Field>
      </div>}
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {hint && <span className="mr-auto text-sm text-text-muted">{hint}</span>}
        <button type="button" className={buttonClass} disabled={busy} onClick={onCancel}>Annuler</button>
        <button type="button" className={convertReady ? buttonClass : primaryClass} disabled={busy || blocked} onClick={() => save()}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        {convertReady && <button type="button" className={primaryClass} disabled={busy || blocked} onClick={() => save(true)} title="Intéressé et qualifié : enregistre l’appel puis ouvre la fiche lead Students">Enregistrer et convertir en lead</button>}
      </div>
    </div>;
}
