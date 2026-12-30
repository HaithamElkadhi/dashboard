import { useEffect, useRef, useState } from 'react';
import SendProposalModal from './SendProposalModal.jsx';
import { Select } from './StudentFileFields.jsx';
import { DOMAINS } from '../../../lib/orientationItaly/fieldRules.js';
import { NEED_LABELS, NEED_SCORE } from '../../../lib/orientationItaly/orientationSteps.js';
import { countLabel, englishWarning, fieldReason, keptIds, reportCode, scoreWith, selectedFields, weakLabel } from '../../../lib/orientationItaly/recommend.js';
import { deleteOrientationReport, uploadOrientationReport } from '../../../lib/airtable.js';

const MAX_MB = 5; // Airtable's limit for one upload
const sizeLabel = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1e3))} Ko`);
const DOMAIN_OPTIONS = DOMAINS.map((d) => [d, d]);
const BOTH = 'both'; // the answer names two domains
const unread = (text) => (String(text || '').trim() ? `« ${String(text).trim()} » non reconnu : choisir` : '');

/** One wished domain: the student's words, and the domain they mean. */
function Wish({ label, text, domains, onChange }) {
  const two = domains.length === 2;
  return (
    <Select
      label={label}
      options={two ? [[BOTH, domains.join(' + ')], ...DOMAIN_OPTIONS] : DOMAIN_OPTIONS}
      value={two ? BOTH : domains[0] || ''}
      error={domains.length ? '' : unread(text)}
      help={text && !DOMAINS.includes(text) ? `Réponse : ${text}` : ''}
      onChange={(v) => { if (v !== BOTH) onChange(v); }}
    />
  );
}

/** Last step: check the domains, choose the degrees, create the PDF, then send or download it. */
export default function ReportStep({
  data, profile, rec, score, excluded, onExclude, counts, loadCounts, stale, busy, begin,
  missing, noScore, onGo, onEdit, onReports, beforeUpload, notify,
}) {
  // busy = 'create', 'upload' or the id of the PDF being deleted. The page keeps it: leaving this step does not stop the work.
  const [over, setOver] = useState(false);
  const [createError, setCreateError] = useState('');
  const [pdfError, setPdfError] = useState('');
  const [sendOpen, setSendOpen] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const fileRef = useRef(null);
  const pickRef = useRef(null);
  const createRef = useRef(null);
  const shown = useRef(true);
  const reports = [...(data.orientationReports || [])].reverse(); // newest first
  const latest = reports[0];
  const kept = selectedFields(rec, excluded);
  const noEnglish = englishWarning(rec, counts, profile.form.tlang);
  const alerts = score.alerts.filter((a) => a.rule);
  const reason = missing.length ? 'Remplis d’abord les champs ★ qui manquent.'
    : rec.needs.includes('diploma') ? 'Choisis d’abord le domaine du diplôme.'
      : rec.needs.includes('wish') ? 'Choisis d’abord le domaine souhaité.'
        : !kept.length ? 'Garde au moins une filière.' : '';

  useEffect(() => {
    shown.current = true;
    loadCounts();
    return () => { shown.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setOrientation = (u) => onEdit((p) => ({ ...p, orientation: { ...p.orientation, ...u } }));
  const setWish = (u) => onEdit((p) => ({ ...p, studyPreferences: { ...p.studyPreferences, ...u } }));
  const setDomain = (d, slot, value) => {
    const domains = [0, 1].map((i) => (i === slot ? value : d.domains[i])).filter(Boolean);
    onEdit((p) => ({ ...p, orientation: { ...p.orientation, diplomas: p.orientation.diplomas.map((x, i) => (i === d.index ? { ...x, domains: [...new Set(domains)] } : x)) } }));
  };

  const create = async () => {
    if (createRef.current?.disabled) return;
    const end = begin('create'); // null while something is running, even on a double click
    if (!end) return;
    setCreateError('');
    // The answers at the time of the click: what is typed meanwhile makes this PDF out of date.
    const input = { profile, rec, excluded, score: scoreWith(profile, rec, excluded) };
    const made = { code: reportCode(profile, rec), kept: keptIds(rec, excluded) };
    const fail = (message) => { if (shown.current) setCreateError(message); else window.alert(`${data.studentName} : ${message}`); };
    let built = false;
    try {
      const id = await beforeUpload();
      if (!id) { fail('Enregistre d’abord l’étudiant : nom et email.'); return; }
      const [{ buildOrientationPdf, reportFilename }, courses] = await Promise.all([import('../../../lib/orientationItaly/reportPdf.js'), loadCounts()]);
      const doc = await buildOrientationPdf({ ...input, counts: courses });
      const file = new File([doc.output('blob')], reportFilename(data.studentName, made.code), { type: 'application/pdf' });
      built = true;
      if (!onReports(id, await uploadOrientationReport(id, file), made)) return; // another student is shown now
      setSentTo('');
      notify('PDF créé et ajouté au dossier');
    } catch (err) {
      console.error(err);
      if (err.code === 'letters') fail(`Le PDF ne peut pas écrire « ${err.text.slice(0, 60)} ». Écris ce texte en lettres latines dans le dossier.`);
      else fail(built ? 'Le PDF est créé mais n’a pas été ajouté au dossier. Réessaie.' : 'Le PDF n’a pas été créé. Réessaie.');
    } finally {
      end();
    }
  };

  const add = async (files) => {
    // Read-only accounts have this button disabled; dropping a file must not get around it.
    if (!files.length || pickRef.current?.disabled) return;
    const end = begin('upload');
    if (!end) return;
    const errors = [];
    try {
      const id = await beforeUpload();
      if (!id) errors.push('Enregistre d’abord l’étudiant : nom et email.');
      for (const file of id ? files : []) {
        if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) errors.push(`${file.name} n’est pas un PDF.`);
        else if (file.size > MAX_MB * 1024 * 1024) errors.push(`${file.name} dépasse ${MAX_MB} Mo.`);
        else {
          try {
            onReports(id, await uploadOrientationReport(id, file));
            setSentTo('');
          } catch {
            errors.push(`${file.name} n’a pas été ajouté. Réessaie.`);
          }
        }
      }
    } finally {
      end();
      setPdfError(errors.join(' '));
      if (!errors.length) notify('PDF ajouté');
    }
  };
  const remove = async (x) => {
    if (!window.confirm(`Supprimer « ${x.filename} » d’Airtable ? Tu ne pourras pas l’annuler.`)) return;
    const end = begin(x.id);
    if (!end) return;
    setPdfError('');
    try {
      onReports(data.prospectRecordId, await deleteOrientationReport(data.prospectRecordId, x.id));
      setSentTo('');
    } catch (err) {
      setPdfError(`Le PDF n’a pas été supprimé. ${err.message || ''}`);
    } finally {
      end();
    }
  };

  const row = (x) => {
    const { id, code, name, italian } = x.field, out = excluded.has(id), courses = countLabel(counts, code);
    return (
      <li key={id} className={out ? 'off' : ''}>
        <label>
          <input type="checkbox" checked={!out} onChange={(e) => onExclude(id, !e.target.checked)} />
          <span className="n">
            <b>{name.fr}</b>
            <span className="small muted">{code} · {italian}</span>
            {x.weak && <span className="small weak">{weakLabel(x)}</span>}
            <span className="small">{fieldReason(x)}</span>
            {courses && <span className={`small ${noEnglish.includes(code) ? 'weak' : 'muted'}`}>{courses}</span>}
          </span>
        </label>
        <span className="fit">{x.fit} %<span>Lien avec le profil</span></span>
      </li>
    );
  };

  return (
    <>
      <section className="card">
        <h2>1. Vérifier le profil</h2>
        {missing.length > 0 && (
          <div className="lock">
            <strong>Il manque {missing.length} champ{missing.length > 1 ? 's' : ''} ★ pour créer le rapport.</strong>
            <div className="chips">{missing.map((m) => <button key={m} type="button" className="chip" onClick={() => onGo(m)}>{NEED_LABELS[m]}</button>)}</div>
          </div>
        )}
        <div className="gap" role="group" aria-labelledby="oiLang">
          <span className="lab" id="oiLang">Langue du rapport</span>
          <div className="chips">
            {[['English', 'Anglais'], ['French', 'Français']].map(([v, l]) => (
              <button key={v} type="button" className="chip" data-write="" aria-pressed={data.orientation.reportLanguage === v} onClick={() => setOrientation({ reportLanguage: v })}>{l}</button>
            ))}
          </div>
        </div>
        {rec.supported && (
          <div className="grid">
            {rec.diplomas.map((d) => [
              <Select key={`${d.index}a`} label={`${d.title || 'Diplôme'} : domaine`} options={DOMAIN_OPTIONS} value={d.domains[0] || ''}
                error={d.domains.length ? '' : unread(data.orientation.diplomas[d.index]?.name) || 'Choisir le domaine de ce diplôme.'} onChange={(v) => setDomain(d, 0, v)} />,
              <Select key={`${d.index}b`} label="Deuxième domaine" empty="Aucun" options={DOMAIN_OPTIONS.filter(([v]) => v !== d.domains[0])} value={d.domains[1] || ''} onChange={(v) => setDomain(d, 1, v)} />,
            ])}
            <Wish label="Domaine souhaité" text={data.studyPreferences.fieldOfStudyPrimary} domains={rec.wish} onChange={(v) => setWish({ fieldOfStudyPrimary: v })} />
            <Wish label="Deuxième choix" text={data.studyPreferences.alternativeField} domains={rec.second} onChange={(v) => setWish({ alternativeField: v })} />
          </div>
        )}
        {!missing.length && noScore && <p className="help">Sans moyenne, le rapport sera moins précis. <button type="button" className="link" onClick={() => onGo(NEED_SCORE)}>Ajouter une moyenne</button></p>}
      </section>

      <section className="card">
        <div className="line"><h2>2. Filières proposées</h2>{rec.supported && <span className="badge push">Score {score.total}/100</span>}</div>
        {!rec.supported ? (
          <p className="muted">{data.studyPreferences.targetDegreeLevel ? 'Les filières automatiques existent pour le Bachelor et le Master. Importe un PDF pour ce niveau.' : 'Choisis d’abord le niveau visé.'}</p>
        ) : (
          <>
            {!rec.needs.includes('diploma') && !rec.fields.some((x) => !x.weak) && <p className="lock">Aucune filière n’a un lien suffisant avec le profil. Fais vérifier le dossier par un conseiller.</p>}
            {rec.fields.length > 0 && <ul className="list fields">{rec.fields.map(row)}</ul>}
            {rec.career.length > 0 && <><h3 className="gap">Reconversion</h3><p className="small muted">Selon l’expérience professionnelle.</p><ul className="list fields">{rec.career.map(row)}</ul></>}
            {alerts.length > 0 && <ul className="points gap">{alerts.map((a) => <li key={a.title} className={a.level}><b>{a.title}</b><p className="small">{a.detail}</p></li>)}</ul>}
            <div className="line gap">
              <button ref={createRef} type="button" className={`btn ${latest && !stale ? '' : 'p'}`} data-write="" disabled={Boolean(busy || reason)} aria-describedby="oiWhy" onClick={create}>{busy === 'create' ? 'Création…' : 'Créer le PDF'}</button>
              <span className="small muted" id="oiWhy">{reason}</span>
            </div>
            <p className="err" role="alert">{createError}</p>
            <p className="help">Le lien n’est pas une chance d’admission.</p>
          </>
        )}
      </section>

      <section className="card">
        <div className="line"><h2>3. Donner la Proposal</h2>{latest && <span className="badge ok push">{reports.length} PDF</span>}</div>
        {!latest && <p className="muted">Crée d’abord le PDF.</p>}
        {stale && latest && <p className="lock" role="status">Le dossier a changé depuis ce PDF. Crée un nouveau PDF.</p>}
        {latest && (
          <ul className="list">{reports.map((x, i) => (
            <li key={x.id || x.url}>
              <span className="n"><a href={x.url} target="_blank" rel="noreferrer">{x.filename || 'Rapport.pdf'}</a><span className="small muted">{[x.size && sizeLabel(x.size), i === 0 && 'version à donner', i === 0 && sentTo && `envoyé à ${sentTo}`].filter(Boolean).join(' · ')}</span></span>
              <button type="button" className="link" data-write="" disabled={Boolean(busy)} aria-label={`Supprimer ${x.filename}`} onClick={() => remove(x)}>{busy === x.id ? 'Suppression…' : 'Supprimer'}</button>
            </li>
          ))}</ul>
        )}
        <div
          className={`drop plain ${over ? 'on' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add([...e.dataTransfer.files]); }}
        >
          <div className="line">
            <button type="button" className={`btn ${latest && !stale ? 'p' : ''}`} data-write="" disabled={!latest || Boolean(busy)} onClick={() => setSendOpen(true)}>Envoyer</button>
            {latest ? <a className="btn" href={latest.url} target="_blank" rel="noreferrer" download={latest.filename}>Télécharger</a> : <button type="button" className="btn" disabled>Télécharger</button>}
            <button ref={pickRef} type="button" className="link" data-write="" disabled={Boolean(busy)} onClick={() => fileRef.current?.click()}>{busy === 'upload' ? 'Ajout…' : 'Importer un PDF'}</button>
          </div>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; add(files); }} />
          <p className="err" role="alert">{pdfError}</p>
        </div>
      </section>

      {sendOpen && latest && (
        <SendProposalModal
          data={data}
          report={latest}
          onClose={() => setSendOpen(false)}
          onSent={(to, warning) => { setSendOpen(false); setSentTo(to); if (warning) window.alert(warning); else notify(`Proposal envoyée à ${to}`); }}
        />
      )}
    </>
  );
}
