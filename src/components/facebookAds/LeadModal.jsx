import { useEffect, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import LeadFields from './LeadFields.jsx';
import { CheckGroup, StatusPicker } from './ProfileFields.jsx';
import StudentFileFields from '../operations/orientationItaly/StudentFileFields.jsx';
import '../../pages/operations/orientationItaly.css';
import { Field, ErrorMessage, buttonClass, inputClass, primaryClass } from '../prospection/controls.jsx';
import { createLeadProspect, fetchOrientationFromProspect, findProspectIdByEmail, saveOrientationToAirtable } from '../../lib/airtable.js';
import { DIPLOMAS, STUDY_FIELDS, facebookLeadError, leadToStudent, normalizeFacebookInput, normalizeSource, profileExtrasError } from '../../lib/facebookAds.js';
import { ageWithFile, fileFromLead, hasLetters, leadForm, leadMissing, leadName, withLeadChanges } from '../../lib/leadFile.js';
import { orientationCompletion } from '../../lib/orientationItaly/orientationMapping.js';
import { NEED_LABELS, REPORT_STEP, STEPS, missingBySteps } from '../../lib/orientationItaly/orientationSteps.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Everything known about a CRM lead, to read, correct and complete. The first tab is the lead,
 * the others are its student file (the one Orientation reads), created on the first answer saved.
 * `studentId`: its Students record. `doubt`: that record only has the same name, so it is not opened here.
 * `blocked(draft)` says why a record cannot be created yet. `onLinked(lead, id)` ties both records.
 */
export default function LeadModal({ lead, studentId, doubt, autoStatus, sources, canWrite, blocked, api, fileUrl, onClose, onLeadUpdated, onLinked, onSaved }) {
  const [tab, setTab] = useState(-1); // -1: the lead; 0 to 3: the steps of the student file
  const [form, setForm] = useState(() => leadForm(lead));
  const [loaded, setLoaded] = useState(null); // the file as Students has it
  const [edited, setEdited] = useState(null); // the file with the answers typed here
  const [loadError, setLoadError] = useState('');
  const [removed, setRemoved] = useState(null); // { message, undo }
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  // What is already saved: trying again after an error never creates a second record.
  const saved = useRef({ lead, studentId: doubt ? '' : studentId, linked: false });
  const running = useRef(false);
  const hasFile = !!studentId && !doubt;

  useEffect(() => {
    if (!hasFile) return undefined;
    let active = true;
    fetchOrientationFromProspect(studentId).then(file => active && setLoaded(file)).catch(err => active && setLoadError(err.message || 'Impossible de charger la fiche étudiant.'));
    return () => { active = false; };
  }, [hasFile, studentId]);
  useEffect(() => {
    if (!removed) return undefined;
    const timer = setTimeout(() => setRemoved(null), 7000);
    return () => clearTimeout(timer);
  }, [removed]);

  const before = leadForm(lead);
  const current = edited || loaded || (hasFile ? null : fileFromLead({ ...lead, ...form, age: form.age === '' ? null : Number(form.age) }));
  const file = current && withLeadChanges(current, before, form);
  const draftForm = { ...form, age: ageWithFile(form, edited) };
  const draft = { ...lead, ...draftForm, ...normalizeFacebookInput(draftForm), source: normalizeSource(form.source) };
  const locked = hasFile ? '' : doubt ? 'Une fiche Students a le même nom, mais pas le même téléphone. Vérifie que c’est la même personne avec Actions → Orientation (Proposal).' : blocked(draft);
  const missing = leadMissing(form);
  const completion = file && orientationCompletion(file);
  // The name is on the first tab, so it is not counted in the student file.
  const lacks = completion ? missingBySteps(completion).map(list => list.filter(item => item !== 'Full name')) : [];
  const dirty = !same(form, before) || !!edited;
  const edit = change => { setError(''); setEdited(previous => { const from = previous || current; return typeof change === 'function' ? change(from) : change; }); };
  const close = () => { if (!busy && (!dirty || window.confirm('Fermer sans enregistrer les modifications ?'))) onClose(); };
  const setField = (key, value) => setForm(previous => ({ ...previous, [key]: value }));

  async function save() {
    if (running.current) return;
    const invalid = facebookLeadError(draft) || profileExtrasError(draftForm);
    if (invalid) { setTab(-1); setError(invalid); return; }
    if (edited && locked && !saved.current.studentId) { setError(locked); return; }
    running.current = true; setBusy(true); setError('');
    const done = saved.current;
    try {
      const creating = !!edited && !done.studentId;
      if (creating && draft.email && await findProspectIdByEmail(draft.email)) throw new Error('Un étudiant a déjà cet email dans Students.');
      if (!same(leadForm(done.lead), draftForm)) {
        done.lead = (await api({ action: 'update', id: lead.id, lead: draftForm })).lead;
        onLeadUpdated(done.lead);
      }
      if (creating) { done.studentId = await createLeadProspect(leadToStudent({ ...draft, history: lead.history })); done.created = true; }
      if (done.studentId && (edited || (loaded && !same(file, loaded)))) {
        if (done.created && !done.linked) { await onLinked(lead, done.studentId); done.linked = true; }
        const renamed = done.created || leadName(before) !== leadName(form);
        // One name alone never erases the other one in Students; it only replaces a phone used as a name.
        const enough = (draft.firstName && draft.lastName) || (leadName(draft) && !done.created && !hasLetters(loaded?.studentName));
        await saveOrientationToAirtable({ ...file, studentName: file.studentName || draft.phone, prospectRecordId: done.studentId }, loaded, renamed && enough ? { firstName: draft.firstName, lastName: draft.lastName } : null);
      }
      onSaved(leadName(form) || form.phone);
    } catch (err) {
      setError(err.message || 'Impossible d’enregistrer.');
      running.current = false; setBusy(false);
    }
  }

  const tabs = [{ id: -1, label: 'Lead', count: missing.length }, ...STEPS.slice(0, REPORT_STEP).map((step, id) => ({ id, label: step.label, count: locked || !file ? 0 : lacks[id].length, closed: !!locked || !file }))];
  const todo = tab < 0 ? missing : locked || !file ? [] : lacks[tab].map(item => NEED_LABELS[item] || item);

  return <Modal title={leadName(form) || form.phone} size="xl" onClose={close}
    subtitle={`${form.phone} · ${form.source}${completion && !locked ? ` · Fiche étudiant ${completion.pct} %` : ''}`}
    footer={<div className="space-y-2">
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {removed && <p role="status" className="mr-auto text-sm text-text-strong">{removed.message} <button type="button" className="font-medium underline" onClick={() => { removed.undo?.(); setRemoved(null); }}>Annuler</button></p>}
        {hasFile && !removed && <a href={fileUrl(studentId)} target="_blank" rel="noopener noreferrer" className="mr-auto text-sm font-medium text-brand hover:underline">Ouvrir la fiche complète</a>}
        <button type="button" className={buttonClass} disabled={busy} onClick={close}>Fermer</button>
        {canWrite && <button type="button" className={primaryClass} disabled={busy || !dirty} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>}
      </div>
    </div>}>
    <div role="tablist" aria-label="Informations du lead" className="-mt-2 mb-4 flex gap-x-5 overflow-x-auto border-b border-border">
      {tabs.map(({ id, label, count, closed }) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
        className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-[3px] text-sm ${tab === id ? 'border-[#06284A] font-semibold text-[#06284A]' : 'border-transparent font-medium text-text-muted hover:text-text-strong'}`}>
        {label}{!closed && (count > 0
          ? <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900" title={`${count} à compléter`}>{count}</span>
          : <span className="text-emerald-700" title="Complet">✓</span>)}</button>)}
    </div>
    {todo.length > 0 && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"><b className="font-semibold">Il manque :</b> {todo.join(' · ')}</p>}
    <fieldset disabled={!canWrite || busy} className="min-h-[24rem] min-w-0">
      {tab < 0 ? <div className="space-y-4">
        <LeadFields className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" sources={sources} value={form} onChange={setForm} />
        <CheckGroup legend="Diplômes" options={DIPLOMAS} value={form.diplomas} onChange={value => setField('diplomas', value)} />
        <CheckGroup legend="Domaine d’étude" options={STUDY_FIELDS} value={form.studyFields} onChange={value => setField('studyFields', value)} />
        <StatusPicker allowClear hint={autoStatus?.why && `Affiché « ${autoStatus.status} » dans le CRM : ${autoStatus.why}.`} value={form.status} onChange={value => setField('status', value)} />
        <Field label="Note"><textarea className={`${inputClass} min-h-20`} value={form.note} onChange={event => setField('note', event.target.value)} /></Field>
      </div>
        : locked ? <p className="rounded-xl bg-canvas p-4 text-sm text-text-strong">{locked}</p>
          : loadError ? <ErrorMessage>{loadError}</ErrorMessage>
            : !file ? <p className="text-sm text-text-muted">Chargement de la fiche étudiant…</p>
              : <div className="oi stackF"><StudentFileFields step={tab} data={file} setData={edit} notify={(message, undo) => setRemoved({ message, undo })} contact={false} /></div>}
    </fieldset>
  </Modal>;
}
