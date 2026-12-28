import { useState } from 'react';
import Modal from '../Modal.jsx';
import { QualificationBadge } from './badges.jsx';
import { CheckGroup } from './ProfileFields.jsx';
import { buttonClass, ErrorMessage, Field, inputClass, primaryClass } from '../prospection/controls.jsx';
import { DIPLOMAS, normalizeFacebookInput, quickChanges } from '../../lib/facebookAds.js';

const CHOICES = [['', 'Automatique'], ['qualified', 'Qualifié'], ['unqualified', 'Non qualifié']];

/** Age and diplomas give the qualification; the team can also decide it itself. */
export default function QualificationModal({ lead, name, api, onClose, onSaved }) {
  const [age, setAge] = useState(lead.age ?? ''), [diplomas, setDiplomas] = useState(lead.diplomas || []), [forced, setForced] = useState(lead.forcedQualification || '');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const typed = { age: normalizeFacebookInput({ age }).age, diplomas };

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const changes = { age, diplomas, forcedQualification: forced }, [, invalid] = quickChanges(changes);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError('');
    try { onSaved((await api({ action: 'quick', id: lead.id, changes })).lead); }
    catch (err) { setError(err.message); setBusy(false); }
  }

  return <Modal title={`Qualification — ${name}`} subtitle="Qualifié : moins de 35 ans et au moins le Bac." onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className="space-y-5" noValidate>
      <div className="w-32"><Field label="Âge"><input className={inputClass} type="number" inputMode="numeric" min="10" max="99" autoFocus value={age} onChange={event => setAge(event.target.value)} /></Field></div>
      <CheckGroup legend="Diplômes" options={DIPLOMAS} value={diplomas} onChange={setDiplomas} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-text-strong">Décision</legend>
        <div className="grid grid-cols-3 gap-2">
          {CHOICES.map(([value, text]) => <button key={value} type="button" aria-pressed={forced === value} onClick={() => setForced(value)}
            className={`min-h-11 rounded-lg border px-2 py-2 text-sm font-medium transition ${forced === value ? 'border-brand bg-brand/10 text-brand' : 'border-border bg-surface text-text-strong hover:bg-canvas'}`}>{text}</button>)}
        </div>
      </fieldset>
      <div role="status" className="flex items-center gap-3 rounded-lg bg-canvas px-3 py-2.5 text-sm"><span className="text-text-muted">Résultat</span><QualificationBadge lead={{ ...typed, forcedQualification: forced }} /></div>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Annuler</button><button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
    </form>
  </Modal>;
}
