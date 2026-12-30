import { useEffect, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import LeadFields from './LeadFields.jsx';
import CommissionFields from '../finance/CommissionFields.jsx';
import { useBookingAgents } from '../../hooks/useBookingAgents.js';
import { commissionError, commissionInput, defaultCommission } from '../../lib/finance/commission.js';
import { Field, ErrorMessage, buttonClass, inputClass, primaryClass } from '../prospection/controls.jsx';
import { createLeadProspect, createPaiement, fetchPaiementChoices, fetchPaiements, findProspectIdByEmail, updateProspect } from '../../lib/airtable.js';
import { facebookLeadError, leadToStudent, normalizeFacebookInput, normalizeSource } from '../../lib/facebookAds.js';
import { hasLetters, leadName } from '../../lib/leadFile.js';
import { CURRENCIES, DUE_STATUS, PURPOSE_CHOICES } from '../../lib/config.js';
import { formatBookingWhen } from '../../lib/bookings/mode.js';
import { tunisDay } from '../../lib/smartProspection.js';

const BASE = ['lastName', 'firstName', 'phone', 'email', 'age', 'city'];

/**
 * From a CRM lead: `invoice` creates its first invoice ("À payer") and makes it a Prospect;
 * otherwise only the Students record that Orientation needs is created, still a lead (`send`: to send its form next).
 * `student` is the record it already has. `problem(draft)` says why a new one cannot be created.
 * `onLinked(lead, id)` ties the CRM lead and its bookings to the record.
 */
export default function StudentFileModal({ lead, invoice, send, student, sameNameOnly, sources, bookings, problem, api, onClose, onLeadUpdated, onLinked, onDone }) {
  // A record made for the form may have one name only, or a phone instead: an invoice asks for the real ones.
  const [nameless] = useState(!!(invoice && student && !(hasLetters(student.firstName) && hasLetters(student.lastName))));
  const known = key => (nameless && hasLetters(student[key]) ? student[key] : lead[key]);
  const [form, setForm] = useState({ source: lead.source, phone: lead.phone, lastName: known('lastName'), firstName: known('firstName'), email: lead.email || '', age: lead.age ?? '', city: lead.city || '' });
  const [bill, setBill] = useState({ amount: '', currency: 'EUR', purpose: [], purposeComment: '', dueDate: '' });
  // The commission is decided here, except by a Commercial: theirs is « à décider » by an admin.
  const team = useBookingAgents({ enabled: !!invoice });
  const commercial = !!team.me?.isCommercial;
  const [picked, setPicked] = useState(null);
  const commission = picked || defaultCommission(team, lead.assignedToId);
  const [choices, setChoices] = useState({ currencies: CURRENCIES, purposes: PURPOSE_CHOICES });
  const [unpaid, setUnpaid] = useState(''); // invoices this person already has
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  // What is already saved: trying again after an error never creates a second record or invoice.
  const saved = useRef({ lead, studentId: student?.id || '', linked: false, payment: null });
  const running = useRef(false);

  useEffect(() => {
    if (!invoice) return undefined;
    let active = true;
    fetchPaiementChoices().then(({ currencies, purposes }) => active && setChoices({ currencies: currencies.length ? currencies : CURRENCIES, purposes: purposes.length ? purposes : PURPOSE_CHOICES })).catch(() => {});
    if (student) fetchPaiements().then(list => {
      const mine = list.filter(item => item.prospectRecordIds.includes(student.id));
      if (active && mine.length) setUnpaid(`Attention : ${mine.length} facture(s) déjà enregistrée(s) pour cette personne (${mine.map(item => `${item.amount} ${item.currency} · ${item.status}`).join(', ')}).`);
    }).catch(() => {});
    return () => { active = false; };
  }, [invoice, student]);

  const draft = { ...lead, ...normalizeFacebookInput(form), source: normalizeSource(form.source) };
  const amount = Number(String(bill.amount).replace(',', '.'));
  // Once the record is created, only the invoice is left to finish. The names are printed on an invoice only.
  const unnamed = invoice && (!hasLetters(draft.firstName) || !hasLetters(draft.lastName)) ? 'Indiquez le prénom et le nom.' : '';
  const identity = student ? (nameless ? unnamed : '') : saved.current.studentId ? '' : unnamed || facebookLeadError(draft) || problem(draft);
  const invalid = identity || (invoice && !(amount > 0) ? 'Indiquez le montant de la facture.' : invoice && !commercial ? commissionError(commission) : '');
  const setBillField = key => event => setBill(previous => ({ ...previous, [key]: event.target.value }));
  const togglePurpose = name => setBill(previous => ({ ...previous, purpose: previous.purpose.includes(name) ? previous.purpose.filter(item => item !== name) : [...previous.purpose, name] }));

  async function submit(event) {
    event.preventDefault();
    if (running.current || invalid) return;
    running.current = true; setBusy(true); setError('');
    const done = saved.current;
    try {
      if (!done.studentId) {
        if (draft.email && await findProspectIdByEmail(draft.email)) throw new Error('Un étudiant a déjà cet email dans Students.');
        // Corrections are saved in the CRM too, so both records say the same thing.
        if (draft.source !== done.lead.source || BASE.some(key => (draft[key] ?? '') !== (done.lead[key] ?? ''))) {
          done.lead = (await api({ action: 'update', id: lead.id, lead: { ...draft, age: draft.age ?? '' } })).lead;
          onLeadUpdated(done.lead);
        }
        done.studentId = await createLeadProspect(leadToStudent(draft));
      }
      if (nameless && !done.named) {
        await updateProspect(student.id, { name: draft.firstName, surname: draft.lastName });
        if (draft.firstName !== lead.firstName || draft.lastName !== lead.lastName) {
          done.lead = (await api({ action: 'update', id: lead.id, lead: { ...draft, age: draft.age ?? '' } })).lead;
          onLeadUpdated(done.lead);
        }
        done.named = true;
      }
      if (!done.linked) { await onLinked(lead, done.studentId); done.linked = true; }
      if (invoice) {
        if (!done.payment) done.payment = await createPaiement({ prospectRecordIds: [done.studentId], amount, currency: bill.currency, status: DUE_STATUS, purpose: bill.purpose, purposeComment: bill.purposeComment, dueDate: bill.dueDate || null, ...(commercial ? {} : commissionInput(commission)) });
        try { await updateProspect(done.studentId, { situations: ['Prospect'], dateProspect: tunisDay(new Date().toISOString()) }); }
        catch (err) { throw new Error(`La facture est créée, mais le passage en Prospect a échoué : ${err.message} Cliquez encore pour réessayer, la facture ne sera pas créée deux fois.`); }
      }
      onDone({ id: done.studentId, name: (!nameless && student?.fullName) || leadName(draft) || draft.phone, email: draft.email, phone: draft.phone, payment: done.payment });
    } catch (err) {
      setError(err.message || 'Impossible d’enregistrer.');
      running.current = false; setBusy(false);
    }
  }

  const locked = busy || !!saved.current.studentId;
  const calls = lead.history?.length || 0;
  const kept = [
    ['Diplômes', lead.diplomas?.join(', ')], ['Domaine', lead.studyFields?.join(', ')],
    ['Booking', bookings.map(formatBookingWhen).join(', ')],
    ['Appels', calls ? `${calls} dans l’historique` : ''], ['Note', lead.note],
  ].filter(([, value]) => value);

  return <Modal title={invoice ? 'Facturer' : send ? 'Envoyer le formulaire' : 'Ouvrir l’orientation'} size="lg" onClose={() => { if (!busy) onClose(); }}
    subtitle={invoice ? 'La personne passe en Prospect, avec une facture à payer.' : send ? 'Vérifiez les informations : elles seront déjà remplies dans son formulaire.' : 'Vérifiez les informations. La personne reste un lead du CRM.'}>
    <form onSubmit={submit} className="space-y-4" noValidate>
      {invoice && <fieldset disabled={busy || !!saved.current.payment} className="space-y-3 rounded-xl border border-border p-3">
        <legend className="px-1 text-sm font-semibold text-text-strong">Facture</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Montant *"><input className={inputClass} inputMode="decimal" autoComplete="off" value={bill.amount} onChange={setBillField('amount')} /></Field>
          <Field label="Devise"><select className={inputClass} value={bill.currency} onChange={setBillField('currency')}>{choices.currencies.map(name => <option key={name}>{name}</option>)}</select></Field>
          <Field label="À payer avant le"><input className={inputClass} type="date" value={bill.dueDate} onChange={setBillField('dueDate')} /></Field>
        </div>
        <div role="group" aria-label="Motif" className="space-y-1.5"><p className="text-sm font-medium text-text-strong">Motif</p>
          <div className="flex flex-wrap gap-1.5">{choices.purposes.map(name => <button key={name} type="button" aria-pressed={bill.purpose.includes(name)} onClick={() => togglePurpose(name)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium ${bill.purpose.includes(name) ? 'border-brand bg-brand text-white' : 'border-border bg-canvas text-text-strong hover:border-border-strong'}`}>{name}</button>)}</div></div>
        <Field label="Précision du motif (affichée sur la facture)"><input className={inputClass} value={bill.purposeComment} onChange={setBillField('purposeComment')} /></Field>
        {!commercial && <CommissionFields value={commission} onChange={setPicked} team={team} />}
        {unpaid && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{unpaid}</p>}
      </fieldset>}
      {student && sameNameOnly && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Même nom, mais le téléphone est différent ({lead.phone} dans le CRM). Vérifiez que c’est bien la même personne avant de continuer.</p>}
      {student ? <p className="rounded-xl bg-canvas p-3 text-sm text-text-strong">Fiche Students déjà créée : <b>{student.fullName || 'sans nom'}</b>{student.phone ? ` · ${student.phone}` : ''}</p> : null}
      {nameless && <fieldset disabled={busy || !!saved.current.payment} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[['lastName', 'Nom *'], ['firstName', 'Prénom *']].map(([key, name]) => <Field key={key} label={name}><input className={inputClass} autoComplete="off" value={form[key] || ''} onChange={event => setForm(previous => ({ ...previous, [key]: event.target.value }))} /></Field>)}
      </fieldset>}
      {!student && <>
        <fieldset disabled={locked}><LeadFields className="grid grid-cols-1 gap-3 sm:grid-cols-2" sources={sources} value={form} onChange={setForm} /></fieldset>
        {kept.length > 0 && <section className="rounded-xl bg-canvas p-3">
          <h3 className="text-sm font-semibold text-text-strong">Repris automatiquement</h3>
          <dl className="mt-1.5 space-y-1 text-sm">{kept.map(([name, value]) => <div key={name} className="flex gap-2"><dt className="w-20 shrink-0 text-text-muted">{name}</dt><dd className="min-w-0 whitespace-pre-line break-words text-text-strong">{value}</dd></div>)}</dl>
        </section>}
      </>}
      {error ? <ErrorMessage>{error}</ErrorMessage> : identity ? <ErrorMessage>{identity}</ErrorMessage> : invalid && <p className="text-sm text-text-muted">{invalid}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>{saved.current.payment ? 'Fermer' : 'Annuler'}</button>
        <button type="submit" className={primaryClass} disabled={busy || !!invalid}>{busy ? 'Enregistrement…' : invoice ? 'Créer la facture' : send ? 'Continuer vers l’envoi' : 'Continuer vers l’orientation'}</button>
      </div>
    </form>
  </Modal>;
}
