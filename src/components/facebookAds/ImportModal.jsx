import { useMemo, useState } from 'react';
import Modal from '../Modal.jsx';
import { readLeadWorkbook } from '../../lib/prospectionImport.js';
import { normalizeFacebookInput, facebookLeadError, normalizeSource } from '../../lib/facebookAds.js';
import AssignToMe from './AssignToMe.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';

// CRM import: Excel/CSV rows → CRM leads with the chosen source code.
const COLUMNS = [['phone', 'Téléphone *'], ['lastName', 'Nom'], ['firstName', 'Prénom'], ['email', 'Email'], ['city', 'Ville'], ['age', 'Âge']];
const fold = value => String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const aliases = {
  phone: ['telephone', 'phone', 'phone number', 'numero', 'numero de telephone', 'whatsapp', 'tel'],
  lastName: ['nom', 'last name', 'lastname', 'name', 'nom et prenom', 'full name'], firstName: ['prenom', 'first name', 'firstname'],
  email: ['email', 'e-mail', 'mail', 'adresse mail'], city: ['ville', 'city'], age: ['age'],
};

async function importBatch(body) {
  const response = await fetch('/api/facebook-ads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'import', ...body }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Import impossible.');
  return result;
}

export default function ImportModal({ commercial = false, onClose, onImported }) {
  const [assignToMe, setAssignToMe] = useState(false);
  const [sheets, setSheets] = useState([]), [sheet, setSheet] = useState(0), [mapping, setMapping] = useState({});
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(0);
  const [created, setCreated] = useState(0), [skipped, setSkipped] = useState(0);
  const [started, setStarted] = useState(false), [complete, setComplete] = useState(false);
  const rows = sheets[sheet]?.rows || [], headers = rows[0] || [];
  const mapped = useMemo(() => rows.slice(1).map((row, index) => {
    const input = Object.fromEntries(COLUMNS.map(([key]) => [key, mapping[key] !== '' && mapping[key] != null ? String(row[Number(mapping[key])] ?? '').trim() : '']));
    if (/^\d{8}$/.test(input.phone.replace(/\s/g, ''))) input.phone = `+216 ${input.phone}`; // Tunisian numbers without prefix
    return { index, input, error: facebookLeadError(normalizeFacebookInput(input)) };
  }), [rows, mapping]);
  const valid = mapped.filter(row => !row.error), invalid = mapped.filter(row => row.error);
  const code = source.trim() ? normalizeSource(source) : '';

  const selectSheet = (index, workbook = sheets) => {
    setSheet(index);
    const columns = workbook[index]?.rows[0] || [];
    setMapping(Object.fromEntries(COLUMNS.map(([key]) => [key, String(columns.findIndex(column => aliases[key].includes(fold(column)))).replace(/^-1$/, '')])));
  };
  async function load(event) {
    const file = event.target.files?.[0]; if (!file) return;
    setBusy(true); setError(''); setSheets([]); setDone(0); setCreated(0); setSkipped(0); setStarted(false); setComplete(false);
    try {
      const workbook = (await readLeadWorkbook(file)).map(item => ({ ...item, rows: item.rows.filter(row => row.some(cell => String(cell ?? '').trim())) }));
      if (!workbook.length || workbook.every(item => item.rows.length < 2)) throw new Error('Le fichier doit contenir une ligne d’en-têtes et des données.');
      if (workbook.some(item => item.rows.length > 5001)) throw new Error('Maximum 5 000 lignes par feuille.');
      setSheets(workbook); selectSheet(0, workbook);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function run() {
    if (busy || !valid.length || !code || complete) return;
    setBusy(true); setStarted(true); setError('');
    let cursor = done;
    try {
      for (; cursor < valid.length; cursor += 10) {
        const result = await importBatch({ source: code, ...(commercial ? { assignToMe } : {}), rows: valid.slice(cursor, cursor + 10).map(row => row.input) });
        if (!commercial || assignToMe) onImported(result.leads);
        setCreated(value => value + result.leads.length); setSkipped(value => value + result.skipped.length);
        setDone(Math.min(cursor + 10, valid.length));
      }
      setComplete(true);
    } catch (err) { setError(`${err.message} ${Math.min(cursor, valid.length)} lignes traitées. Cliquez sur Reprendre : les numéros déjà enregistrés ne seront pas recréés.`); }
    finally { setBusy(false); }
  }

  return <Modal title="Importer des leads" onClose={() => { if (!busy) onClose(); }} size="xl">
    <div className="space-y-4">
      <p className="text-sm text-text-muted">Excel .xlsx ou CSV · 5 Mo maximum. Première ligne : noms des colonnes. Le téléphone est obligatoire ; les numéros déjà présents dans le CRM sont ignorés.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Source (code) *"><input className={`${inputClass} uppercase`} maxLength={20} placeholder="ex. SALON01" value={source} disabled={started} onChange={event => setSource(event.target.value)} /></Field>
        <Field label="Fichier"><input aria-label="Fichier Excel ou CSV" type="file" accept=".xlsx,.csv" onChange={load} disabled={busy || started} className={inputClass} /></Field>
      </div>
      {commercial && <AssignToMe many checked={assignToMe} disabled={busy || started} onChange={setAssignToMe} />}
      {!!sheets.length && <>
        {sheets.length > 1 && <Field label="Feuille"><select className={inputClass} value={sheet} disabled={busy || started} onChange={event => selectSheet(Number(event.target.value))}>{sheets.map((item, index) => <option key={index} value={index}>{item.name}</option>)}</select></Field>}
        <fieldset disabled={busy || started} className="grid gap-3 sm:grid-cols-3">{COLUMNS.map(([key, label]) => <Field key={key} label={label}>
          <select className={inputClass} value={mapping[key] ?? ''} onChange={event => setMapping(previous => ({ ...previous, [key]: event.target.value }))}>
            <option value="">Ne pas importer</option>
            {headers.map((header, index) => <option key={index} value={index}>{header || `Colonne ${index + 1}`}</option>)}
          </select>
        </Field>)}</fieldset>
        <p role="status" className="text-sm text-text-strong">{valid.length} lignes valides · {invalid.length} ignorées{started ? ` · ${done}/${valid.length} traitées (${created} créées, ${skipped} déjà dans le CRM)` : ''}</p>
        {!!invalid.length && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><p>Lignes invalides (non importées) :</p>{invalid.slice(0, 5).map(row => <p key={row.index}>Ligne {row.index + 2} : {row.error}</p>)}</div>}
        <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-left text-sm"><caption className="p-3 text-left text-text-muted">Aperçu des 5 premières lignes</caption>
          <thead className="bg-canvas"><tr>{COLUMNS.map(([key, label]) => <th key={key} className="whitespace-nowrap px-3 py-2">{label}</th>)}</tr></thead>
          <tbody>{mapped.slice(0, 5).map(row => <tr key={row.index} className="border-t border-border">{COLUMNS.map(([key]) => <td key={key} className="max-w-48 truncate px-3 py-2">{row.input[key] || '—'}</td>)}</tr>)}</tbody>
        </table></div>
      </>}
      <ErrorMessage>{error}</ErrorMessage>
      {complete && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Import terminé : {created} leads créés en {code}{skipped ? `, ${skipped} déjà présents ignorés` : ''}.{commercial && created > 0 && (assignToMe ? ' Ils vous sont assignés.' : ' Ils ne s’affichent pas chez vous, car ils ne vous sont pas assignés.')}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>{complete ? 'Fermer' : 'Annuler'}</button>
        {!complete && <button type="button" className={primaryClass} disabled={busy || !valid.length || !code} onClick={run}>{busy ? 'Import…' : started ? 'Reprendre l’import' : `Importer ${valid.length} leads`}</button>}
      </div>
    </div>
  </Modal>;
}
