import { useState } from 'react';
import Modal from '../Modal.jsx';
import { WhatsAppIcon } from '../icons.jsx';
import { actionClasses, buttonClass, ErrorMessage, Field, inputClass } from '../prospection/controls.jsx';
import { whatsappChatLink, leadDisplayName, phoneKey } from '../../lib/facebookAds.js';

/** Check (and optionally correct) the number before opening a plain WhatsApp chat. */
export default function WhatsAppCheckModal({ lead, canWrite, onClose, onSaved }) {
  const [number, setNumber] = useState(lead.phone || '');
  const [saveNumber, setSaveNumber] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const url = whatsappChatLink({ phone: number });
  const changed = phoneKey(number) !== phoneKey(lead.phone);
  const close = () => { if (!busy) onClose(); };

  async function open(event) {
    event.preventDefault();
    if (!url || busy) return;
    window.open(url, '_blank', 'noopener,noreferrer');
    if (canWrite && saveNumber && changed) {
      setBusy(true); setError('');
      try {
        const response = await fetch('/api/facebook-ads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          action: 'update', id: lead.id, lead: { phone: number.trim(), lastName: lead.lastName, firstName: lead.firstName, age: lead.age ?? '', city: lead.city,
            diplomas: lead.diplomas || [], studyFields: lead.studyFields || [], note: lead.note || '', status: lead.status || '' } }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Le numéro n’a pas pu être enregistré.');
        onSaved(result.lead);
      } catch (err) { setError(err.message); setBusy(false); return; }
    }
    onClose();
  }

  return <Modal title={`WhatsApp — ${leadDisplayName(lead) || lead.phone}`} subtitle="Vérifiez le numéro avant d’ouvrir la conversation." size="sm" onClose={close}>
    <form onSubmit={open} className="space-y-4">
      <Field label="Numéro WhatsApp"><input type="tel" className={inputClass} value={number} readOnly={!canWrite} disabled={busy} maxLength={30} placeholder="+216 90 704 420" onChange={event => { setNumber(event.target.value); setError(''); }} /></Field>
      <p className="text-xs text-text-muted">{url ? `Ouvrira ${url}` : 'Indiquez un numéro valide avec son indicatif pays (ex. +216, +39).'}</p>
      {canWrite && changed && url && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={saveNumber} disabled={busy} onChange={event => setSaveNumber(event.target.checked)} />Enregistrer ce numéro comme téléphone du lead</label>}
      <ErrorMessage>{error}</ErrorMessage>
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={close}>Annuler</button><button className={`${actionClasses.whatsapp} gap-2`} disabled={busy || !url}><WhatsAppIcon size={16} />{busy ? 'Enregistrement…' : 'Ouvrir la conversation'}</button></div>
    </form>
  </Modal>;
}
