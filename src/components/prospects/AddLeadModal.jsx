import { useId, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import { createLeadProspect } from '../../lib/airtable.js';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass } from '../prospection/controls.jsx';

const airtableStatuses = [
  ['Student', 'Études'], ['Employed', 'Emploi'], ['Freelancer', 'Freelance'], ['Unemployed', 'Recherche d’emploi'],
];
const statuses = [...airtableStatuses, ['internship', 'Stage'], ['training', 'Formation'], ['inactive', 'Aucune activité']];
const diplomas = ['Bac', 'BTS', 'BTP', 'Licence', 'Master', 'Engineering Degree', 'PhD'];
const languages = [['English', 'Anglais'], ['Italian', 'Italien']];
const levels = ['Aucun', 'A2', 'B1', 'B2', 'C1', 'C2'];
const year = new Date().getFullYear();

function LeadInput({ label, ...props }) {
  return <Field label={label}><input className={inputClass} {...props} /></Field>;
}

function LeadSelect({ label, options, ...props }) {
  return (
    <Field label={label}>
      <select className={inputClass} {...props}>
        <option value="">Sélectionner</option>
        {options.map(option => {
          const [value, text] = Array.isArray(option) ? option : [option, option];
          return <option key={value} value={value}>{text}</option>;
        })}
      </select>
    </Field>
  );
}

function Section({ title, children }) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-border p-4">
      <legend className="px-2 text-sm font-semibold text-navy">{title}</legend>
      {children}
    </fieldset>
  );
}

export default function AddLeadModal({ onClose, onSaved }) {
  const formId = useId();
  const nextId = useRef(1);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [academic, setAcademic] = useState([{ id: 0, diploma: 'Bac' }]);
  const [experience, setExperience] = useState([]);
  const close = () => { if (!saving.current) onClose(); };

  async function submit(event) {
    event.preventDefault();
    if (saving.current) return;
    const form = new FormData(event.currentTarget);
    const read = key => String(form.get(key) ?? '').trim();
    const academicRecords = academic.map(({ id }) => {
      const diploma = read(`diploma-${id}`).replace(/:/g, ' –');
      const score = read(`score-${id}`);
      const details = [read(`specialty-${id}`), read(`year-${id}`), read(`school-${id}`)]
        .filter(Boolean).join(' · ');
      return { diploma, score, maxScore: '20', details };
    }).filter((record, index) => record.diploma && (index > 0 || record.score || record.details));
    const jobs = experience.map(({ id }) => {
      const start = read(`start-${id}`);
      const end = read(`end-${id}`);
      const ongoing = form.has(`ongoing-${id}`);
      return { role: read(`role-${id}`), description: read(`description-${id}`), start, end, ongoing };
    });
    if (jobs.some(job => !job.ongoing && job.start && job.end && Number(job.end) < Number(job.start))) {
      setError('L’année de fin d’une expérience doit suivre son année de début.');
      return;
    }

    const status = read('status');
    const languageRecords = languages.map(([language]) => ({
      language, level: read(`level-${language}`), certificate: read(`certificate-${language}`),
    })).filter(record => record.level || record.certificate);
    const note = [
      read('age') && `Âge déclaré : ${read('age')} ans`,
      read('city') && `Ville actuelle : ${read('city')}`,
      status && `Situation actuelle : ${statuses.find(([value]) => value === status)?.[1]}`,
      read('changeField') && `Ouverture à une réorientation basée sur l’expérience : ${read('changeField')}`,
      ...jobs.map(({ role, description, start, end, ongoing }) => {
        const period = [start, ongoing ? 'En cours' : end].filter(Boolean).join(' – ');
        const detail = [role, period, description].filter(Boolean).join(' · ');
        return detail && `Expérience : ${detail}`;
      }),
    ].filter(Boolean).join('\n');

    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await createLeadProspect({
        firstName: read('firstName'),
        lastName: read('lastName'),
        email: read('email'),
        phone: read('phone'),
        profile: {
          currentStatus: airtableStatuses.some(([value]) => value === status) ? status : '',
          obtainedDiploma: [...new Set(academicRecords.map(record => record.diploma).filter(diploma => diplomas.includes(diploma)))],
          academicRecords,
          languages: languageRecords.filter(record => record.level !== 'Aucun' || record.certificate).map(record => record.language),
          languageRecords,
          note,
        },
        preferences: {
          programLanguages: form.getAll('programLanguage'),
          fieldOfStudyPrimary: read('interests'),
        },
      });
    } catch (err) {
      setError(err.message || 'Impossible d’enregistrer le lead.');
      return;
    } finally {
      saving.current = false;
      setBusy(false);
    }
    onSaved();
  }

  return (
    <Modal title="Ajouter un lead" size="xl" onClose={close}
      footer={<div className="flex flex-wrap items-center justify-between gap-3">
        <ErrorMessage>{error}</ErrorMessage>
        <div className="ml-auto flex gap-2">
          <button type="button" className={buttonClass} onClick={close} disabled={busy}>Annuler</button>
          <button type="submit" form={formId} className={primaryClass} disabled={busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer le lead'}
          </button>
        </div>
      </div>}>
      <form id={formId} onSubmit={submit}>
        <fieldset disabled={busy} className="space-y-4">
          <Section title="Identité">
            <div className="grid gap-3 sm:grid-cols-2">
              <LeadInput label="Prénom" name="firstName" required autoComplete="given-name" maxLength={150} />
              <LeadInput label="Nom" name="lastName" required autoComplete="family-name" maxLength={150} />
              <LeadInput label="Âge" name="age" type="number" min="1" max="120" />
              <LeadInput label="Ville actuelle" name="city" autoComplete="address-level2" maxLength={150} />
              <LeadInput label="Téléphone / WhatsApp" name="phone" type="tel" autoComplete="tel" maxLength={60} />
              <LeadInput label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
            </div>
          </Section>
          <Section title="Bac et autres diplômes">
            <datalist id={`${formId}-diplomas`}>
              {diplomas.filter(diploma => diploma !== 'Bac').map(diploma => <option key={diploma} value={diploma} />)}
            </datalist>
            {academic.map(({ id, diploma }) => (
              <div key={id} className="grid gap-3 rounded-lg bg-canvas p-3 sm:grid-cols-2 lg:grid-cols-3">
                {id === 0
                  ? <div className="self-center text-sm font-semibold">Bac<input type="hidden" name="diploma-0" value="Bac" /></div>
                  : <LeadInput label="Diplôme" name={`diploma-${id}`} defaultValue={diploma} list={`${formId}-diplomas`} required maxLength={100} />}
                <LeadInput label="Spécialité" name={`specialty-${id}`} maxLength={150} />
                <LeadInput label="Année" name={`year-${id}`} type="number" min="1900" max={year + 1} />
                <LeadInput label="Moyenne sur 20" name={`score-${id}`} type="number" min="0" max="20" step="any" />
                <LeadSelect label="Établissement" name={`school-${id}`} options={['Public', 'Privé']} />
                {id !== 0 && <button type="button" className={`${buttonClass} self-end`} onClick={() => setAcademic(rows => rows.filter(row => row.id !== id))}>Retirer ce diplôme</button>}
              </div>
            ))}
            <button type="button" className={buttonClass} onClick={() => setAcademic([...academic, { id: nextId.current++ }])}>Ajouter un diplôme</button>
          </Section>
          <Section title="Situation actuelle">
            <LeadSelect label="Activité actuelle" name="status" options={statuses} />
          </Section>
          <Section title="Expérience professionnelle">
            {experience.map(({ id }) => (
              <div key={id} className="space-y-3 rounded-lg bg-canvas p-3">
                <LeadInput label="Poste ou stage" name={`role-${id}`} maxLength={150} />
                <Field label="Courte description"><textarea className={inputClass} name={`description-${id}`} rows={2} maxLength={1000} /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <LeadInput label="Année de début" name={`start-${id}`} type="number" min="1900" max={year} />
                  <LeadInput label="Année de fin" name={`end-${id}`} type="number" min="1900" max={year} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`ongoing-${id}`} /> En cours</label>
                  <button type="button" className={buttonClass} onClick={() => setExperience(rows => rows.filter(row => row.id !== id))}>Retirer cette expérience</button>
                </div>
              </div>
            ))}
            <button type="button" className={buttonClass} onClick={() => setExperience([...experience, { id: nextId.current++ }])}>Ajouter une expérience</button>
          </Section>
          <Section title="Langues">
            <fieldset className="flex flex-wrap gap-4 text-sm">
              <legend className="mb-2 font-medium">Langue souhaitée pour les études</legend>
              <label className="flex items-center gap-2"><input type="checkbox" name="programLanguage" value="EN" /> Anglais</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="programLanguage" value="IT" /> Italien</label>
            </fieldset>
            {languages.map(([language, label]) => (
              <div key={language} className="grid gap-3 sm:grid-cols-2">
                <LeadSelect label={`Niveau · ${label}`} name={`level-${language}`} options={levels} />
                <LeadInput label={`Certificat officiel · ${label}`} name={`certificate-${language}`} maxLength={100}
                  placeholder={language === 'English' ? 'IELTS, TOEFL…' : 'CILS, CELI…'} />
              </div>
            ))}
          </Section>
          <Section title="Orientation">
            <LeadInput label="Domaines ou métiers d’intérêt" name="interests" maxLength={1000} />
            <LeadSelect label="Ouvert à changer de domaine en s’appuyant sur son expérience ?" name="changeField" options={['Oui', 'Non', 'À discuter']} />
          </Section>
        </fieldset>
      </form>
    </Modal>
  );
}
